// Orders and reorder requests (spec 4.4.2, workflow 5.2 WF-201..214).
import { all, get, run, insert, update, tx, nowIso, nextRef } from '../../db.js';
import { today, addDays, money, notFound, ruleViolation, badRequest, conflict, forbidden, paging, sortClause } from '../../lib/http.js';
import { assertMarket, seesCommercial } from '../../lib/scope.js';
import { can } from '../../auth/permissions.js';
import { event, eventsFor, notify, audit } from '../../lib/activity.js';
import { orderWhere } from '../kpi.js';
import { stockLines } from './stock.js';

export const ORDER_STATES = ['draft', 'submitted', 'confirmed', 'in_production', 'dispatched', 'delivered', 'closed', 'on_hold', 'rejected', 'cancelled'];
export const OPEN_STATES = ['submitted', 'confirmed', 'in_production', 'dispatched', 'on_hold'];
const DONE_STATES = ['delivered', 'closed'];

/** nextRef that also skips numbers already used by seeded/imported rows (the sequence may lag behind them). */
export function freshRef(prefix, table) {
  const year = +today().slice(0, 4);
  const max = get(`SELECT MAX(CAST(substr(ref, ${prefix.length + 7}) AS INTEGER)) AS n FROM ${table} WHERE ref LIKE ?`, `${prefix}-${year}-%`)?.n || 0;
  const seq = get('SELECT next FROM sequences WHERE prefix = ? AND year = ?', prefix, year);
  if (!seq || seq.next <= max) run('INSERT INTO sequences (prefix, year, next) VALUES (?, ?, ?) ON CONFLICT(prefix, year) DO UPDATE SET next = excluded.next', prefix, year, max + 1);
  return nextRef(prefix, year);
}

// ───────── list ─────────
/**
 * Filters: f (global), status csv, origin, q, chip (open|awaiting|delivered|delivered30|all), otif (yes|no), sku.
 * Date basis: 'open'/'awaiting' chips ignore the date range; 'delivered' uses delivered date in range;
 * 'delivered30' the last 30 days; otherwise order date in range.
 */
export function orderQuery(req, f, query) {
  const parts = []; const params = [];
  const w = orderWhere(f); parts.push(w.sql); params.push(...w.params);
  // Drafts are visible to their author only (WF-201)
  parts.push("(o.status <> 'draft' OR o.created_by = ?)"); params.push(req.user.id);
  const chip = query.chip || (query.status ? 'all' : 'open');
  const r = f.range;
  if (chip === 'open') { parts.push(`o.status IN (${OPEN_STATES.map(() => '?').join(',')})`); params.push(...OPEN_STATES); }
  else if (chip === 'awaiting') parts.push("o.status = 'submitted'");
  else if (chip === 'delivered') { parts.push("o.status IN ('delivered','closed') AND o.delivered_date BETWEEN ? AND ?"); params.push(r.dayFrom, r.dayTo); }
  else if (chip === 'delivered30') { parts.push("o.status IN ('delivered','closed') AND o.delivered_date >= ?"); params.push(addDays(today(), -30)); }
  else { parts.push('(o.order_date BETWEEN ? AND ? OR o.order_date IS NULL)'); params.push(r.dayFrom, r.dayTo); }
  const statuses = String(query.status || '').split(',').filter(s => ORDER_STATES.includes(s));
  if (statuses.length) { parts.push(`o.status IN (${statuses.map(() => '?').join(',')})`); params.push(...statuses); }
  if (query.origin && ['portal', 'zeus_cs'].includes(query.origin)) { parts.push('o.origin = ?'); params.push(query.origin); }
  if (query.otif === 'yes') parts.push('o.on_time = 1 AND o.in_full = 1');
  if (query.otif === 'no') parts.push("o.status IN ('delivered','closed') AND NOT (o.on_time = 1 AND o.in_full = 1)");
  if (query.batch) { parts.push(`EXISTS (SELECT 1 FROM order_shipments xb JOIN shipment_items sib ON sib.shipment_id = xb.shipment_id JOIN batches bb ON bb.id = sib.batch_id
    WHERE xb.order_id = o.id AND bb.batch = ? COLLATE NOCASE)`); params.push(String(query.batch)); }
  if (query.sku) { parts.push('EXISTS (SELECT 1 FROM order_lines l2 JOIN products p2 ON p2.id = l2.product_id WHERE l2.order_id = o.id AND p2.sku = ?)'); params.push(query.sku); }
  if (query.q) {
    const q = `%${String(query.q).trim()}%`;
    parts.push('(o.ref LIKE ? OR o.po_number LIKE ? OR EXISTS (SELECT 1 FROM order_lines l3 JOIN products p3 ON p3.id = l3.product_id WHERE l3.order_id = o.id AND (p3.sku LIKE ? OR p3.name LIKE ?)))');
    params.push(q, q, q, q);
  }
  return { where: parts.join(' AND '), params, chip };
}

const SORT = { ref: 'o.ref', orderDate: 'o.order_date', requestedDate: 'o.requested_date', promisedDate: 'o.promised_date', deliveredDate: 'o.delivered_date',
  status: 'o.status', market: 'o.market_code', wholesaler: 'w.name', cases: 'cases', value: 'value_minor', lines: 'lines' };

export function listOrders(req, f, query, { all: everything = false } = {}) {
  const { where, params, chip } = orderQuery(req, f, query);
  const pg = paging(query);
  const order = sortClause(query, SORT, chip === 'delivered' || chip === 'delivered30' ? 'o.delivered_date DESC, o.ref DESC' : 'o.order_date DESC, o.ref DESC');
  const base = `FROM orders o LEFT JOIN wholesalers w ON w.id = o.wholesaler_id JOIN markets m ON m.code = o.market_code WHERE ${where}`;
  const total = get(`SELECT COUNT(*) AS n ${base}`, ...params).n;
  const rows = all(`SELECT o.*, w.name AS wholesaler_name, m.name AS market_name,
      (SELECT COUNT(*) FROM order_lines l WHERE l.order_id = o.id) AS lines,
      (SELECT SUM(COALESCE(l.cases_confirmed, l.cases)) FROM order_lines l WHERE l.order_id = o.id) AS cases,
      (SELECT SUM(COALESCE(l.cases_confirmed, l.cases) * COALESCE(l.price_minor, 0)) FROM order_lines l WHERE l.order_id = o.id) AS value_calc
    ${base} ORDER BY ${order} ${everything ? '' : 'LIMIT ? OFFSET ?'}`, ...params, ...(everything ? [] : [pg.limit, pg.offset]));
  // Summary for the delivered views: reconciles with the OTIF KPI (WF-212)
  const summary = get(`SELECT COUNT(*) AS n, SUM(CASE WHEN o.status IN ('delivered','closed') THEN 1 ELSE 0 END) AS delivered,
      SUM(CASE WHEN o.on_time = 1 AND o.in_full = 1 AND o.status IN ('delivered','closed') THEN 1 ELSE 0 END) AS otif ${base}`, ...params);
  const commercial = seesCommercial(req);
  return { items: rows.map(o => orderSummary(o, commercial)), total, pg, summary: { orders: summary.n, delivered: summary.delivered || 0, onTimeInFull: summary.otif || 0,
    otifPct: summary.delivered ? Math.round((summary.otif / summary.delivered) * 1000) / 10 : null }, chip };
}

function orderSummary(o, commercial) {
  const s = {
    id: o.id, ref: o.ref, poNumber: o.po_number, market: o.market_code, marketName: o.market_name, wholesalerId: o.wholesaler_id, wholesaler: o.wholesaler_name,
    origin: o.origin, orderDate: o.order_date, requestedDate: o.requested_date, promisedDate: o.promised_date, dispatchedDate: o.dispatched_date,
    deliveredDate: o.delivered_date, status: o.status, urgent: !!o.urgent, amended: !!o.amended, lines: o.lines, cases: o.cases,
    onTime: o.on_time == null ? null : !!o.on_time, inFull: o.in_full == null ? null : !!o.in_full, updatedAt: o.updated_at,
  };
  if (commercial) s.value = money(o.value_minor ?? o.value_calc, o.currency || 'EUR');
  return s;
}

export const EXPORT_COLUMNS = [
  { key: 'ref', label: 'Reference' }, { key: 'poNumber', label: 'PO number' }, { key: 'marketName', label: 'Market' }, { key: 'wholesaler', label: 'Wholesaler' },
  { key: 'origin', label: 'Source' }, { key: 'orderDate', label: 'Order date' }, { key: 'requestedDate', label: 'Requested delivery' },
  { key: 'promisedDate', label: 'Promised delivery' }, { key: 'deliveredDate', label: 'Delivered' }, { key: 'status', label: 'Status' },
  { key: 'lines', label: 'Lines' }, { key: 'cases', label: 'Cases' }, { key: 'onTime', label: 'On time' }, { key: 'inFull', label: 'In full' },
];

// ───────── detail ─────────
export function loadOrder(req, ref) {
  const o = get(`SELECT o.*, w.name AS wholesaler_name, w.address AS wholesaler_address, m.name AS market_name
    FROM orders o LEFT JOIN wholesalers w ON w.id = o.wholesaler_id JOIN markets m ON m.code = o.market_code WHERE o.ref = ?`, ref);
  if (!o) throw notFound('Order not found.');
  assertMarket(req, o.market_code);
  if (o.status === 'draft' && o.created_by !== req.user.id) throw notFound('Order not found.');
  return o;
}

export function orderDetail(req, ref) {
  const o = loadOrder(req, ref);
  const commercial = seesCommercial(req);
  const lines = all(`SELECT l.*, p.sku, p.name, p.art, p.category_id, p.case_qty, p.pallet_cases, p.cbm, p.status AS product_status
    FROM order_lines l JOIN products p ON p.id = l.product_id WHERE l.order_id = ? ORDER BY l.id`, o.id).map(l => {
    const x = { id: l.id, sku: l.sku, name: l.name, art: l.art, categoryId: l.category_id, caseQty: l.case_qty, palletCases: l.pallet_cases,
      cases: l.cases, casesConfirmed: l.cases_confirmed, casesDelivered: l.cases_delivered, amendReason: l.amend_reason,
      lineStatus: lineStatus(o, l) };
    if (commercial) { x.pricePerCase = money(l.price_minor); x.lineValue = money(l.price_minor == null ? null : l.price_minor * (l.cases_delivered ?? l.cases_confirmed ?? l.cases)); }
    return x;
  });
  const shipments = all(`SELECT s.ref, s.status, s.mode, s.eta, s.eta_original, s.delayed, s.departed, s.arrived, s.dest_type,
      os.code AS origin_code, os.display_name AS origin_name,
      CASE s.dest_type WHEN 'warehouse' THEN (SELECT display_name FROM sites WHERE id = s.dest_id) ELSE (SELECT name FROM wholesalers WHERE id = s.dest_id) END AS dest_name
    FROM order_shipments x JOIN shipments s ON s.id = x.shipment_id LEFT JOIN sites os ON os.id = s.origin_site_id WHERE x.order_id = ? ORDER BY s.departed`, o.id)
    .map(s => ({ ref: s.ref, status: s.status, mode: s.mode, eta: s.eta, etaOriginal: s.eta_original, delayed: !!s.delayed, departed: s.departed, arrived: s.arrived,
      origin: s.origin_name, destination: s.dest_name, route: `${s.origin_name || '–'} → ${s.dest_name || '–'}` }));
  const documents = all("SELECT id, file_name AS name, mime, size, created_at AS createdAt FROM attachments WHERE entity = 'order' AND entity_id = ? ORDER BY created_at", o.id);
  const comments = all(`SELECT c.id, c.body, c.created_at AS createdAt, u.first_name AS firstName, u.last_name AS lastName, u.org,
      u.first_name || ' ' || u.last_name AS author FROM comments c JOIN users u ON u.id = c.user_id WHERE c.entity = 'order' AND c.entity_id = ? AND c.internal = 0 ORDER BY c.created_at DESC`, o.id);
  const events = eventsFor('order', o.id).reverse();
  const user = (id) => id ? get("SELECT first_name || ' ' || last_name AS name, org FROM users WHERE id = ?", id) : null;
  const totals = {
    cases: lines.reduce((a, l) => a + l.cases, 0), casesConfirmed: lines.some(l => l.casesConfirmed != null) ? lines.reduce((a, l) => a + (l.casesConfirmed ?? 0), 0) : null,
    casesDelivered: lines.some(l => l.casesDelivered != null) ? lines.reduce((a, l) => a + (l.casesDelivered ?? 0), 0) : null,
  };
  if (commercial) totals.value = money(lines.reduce((a, l) => a + (l.lineValue?.amount ?? 0) * 100, 0));
  const steps = stepper(o, lines, events);
  const detail = {
    ...orderSummary({ ...o, lines: lines.length, cases: totals.casesConfirmed ?? totals.cases, value_minor: totals.value ? totals.value.amount * 100 : null }, commercial),
    deliveryAddress: o.delivery_address, notes: o.notes, holdReason: o.hold_reason, rejectReason: o.reject_reason, priorStatus: o.prior_status,
    amendmentAck: o.amendment_ack, requestedBy: user(o.created_by), zeusContact: user(o.zeus_contact), createdBy: o.created_by,
    amendmentPending: !!o.amended && !o.amendment_ack && o.status !== 'draft' && o.created_by === req.user.id,
    lines, totals, shipments, documents, comments, events, steps,
    allowedTransitions: allowedTransitions(req.user, o),
    canComment: true, canUpload: can(req.user, 'orders.process'),
  };
  if (!commercial) delete detail.value;
  return detail;
}

function lineStatus(o, l) {
  if (['cancelled', 'rejected'].includes(o.status)) return o.status;
  if (l.cases_delivered != null) return l.cases_delivered >= (l.cases_confirmed ?? l.cases) ? 'delivered' : 'short';
  if (l.cases_confirmed != null) return l.cases_confirmed === l.cases ? 'confirmed' : 'amended';
  return o.status === 'draft' ? 'draft' : 'requested';
}

/** SUP-015 stepper: Submitted → Confirmed → (In production) → Dispatched → Delivered with dates. */
function stepper(o, lines, events) {
  const at = to => events.filter(e => e.to === to).map(e => e.at).sort()[0] || null;
  const steps = [{ key: 'submitted', label: 'Submitted', date: at('submitted') || o.order_date }, { key: 'confirmed', label: 'Confirmed', date: at('confirmed') }];
  if (at('in_production') || o.status === 'in_production') steps.push({ key: 'in_production', label: 'In production', date: at('in_production') });
  steps.push({ key: 'dispatched', label: 'Dispatched', date: o.dispatched_date || at('dispatched') }, { key: 'delivered', label: 'Delivered', date: o.delivered_date || at('delivered') });
  const order = ['draft', 'submitted', 'confirmed', 'in_production', 'dispatched', 'delivered', 'closed'];
  const cur = o.status === 'on_hold' ? (o.prior_status || 'submitted') : o.status;
  const idx = order.indexOf(cur);
  return steps.map(s => ({ ...s, done: idx >= order.indexOf(s.key) && cur !== 'draft' }));
}

// ───────── workflow ─────────
const T = (to, label, requires = [], extra = {}) => ({ to, label, requires, ...extra });

export function allowedTransitions(user, o) {
  const proc = can(user, 'orders.process'); const author = o.created_by === user.id;
  const out = [];
  switch (o.status) {
    case 'draft':
      if (author) out.push(T('submitted', 'Submit request'), T('cancelled', 'Cancel request', [], { danger: true }));
      break;
    case 'submitted':
      if (proc) out.push(T('confirmed', 'Confirm', ['promisedDate', 'lines'], { primary: true }), T('on_hold', 'Put on hold', ['comment']), T('rejected', 'Reject', ['comment'], { danger: true }));
      if (author || proc) out.push(T('cancelled', 'Cancel request', author ? [] : ['comment'], { danger: true }));
      break;
    case 'confirmed':
      if (proc) out.push(T('dispatched', 'Mark dispatched', [], { primary: true }), T('amend', 'Amend', ['promisedDate', 'lines']), T('in_production', 'Mark in production'),
        T('on_hold', 'Put on hold', ['comment']), T('cancelled', 'Cancel order', ['comment'], { danger: true }));
      break;
    case 'in_production':
      if (proc) out.push(T('dispatched', 'Mark dispatched', [], { primary: true }), T('amend', 'Amend', ['promisedDate', 'lines']), T('on_hold', 'Put on hold', ['comment']));
      break;
    case 'on_hold':
      if (proc) out.push(T(o.prior_status || 'submitted', 'Release hold', [], { primary: true, release: true }), T('cancelled', 'Cancel order', ['comment'], { danger: true }));
      break;
    case 'dispatched':
      if (proc) out.push(T('delivered', 'Mark delivered', ['deliveredDate', 'lines'], { primary: true }));
      break;
    case 'delivered':
      if (proc) out.push(T('closed', 'Close'));
      break;
    default:
  }
  return out;
}

function notifyRequester(o, title, detail, exclude) {
  if (o.created_by) notify([o.created_by], { type: 'order_update', group: 'orders', title, detail, link: `/supply-chain/orders/${o.ref}`, entity: 'order', entityId: o.id, exclude });
}

export function transition(req, ref, body) {
  const o = loadOrder(req, ref);
  if (body.expectedUpdatedAt && o.updated_at && body.expectedUpdatedAt !== o.updated_at) throw conflict('This order was changed by someone else. Reload and try again.');
  const allowed = allowedTransitions(req.user, o);
  const t = allowed.find(a => a.to === body.to);
  if (!t) throw conflict(`This order cannot move from ${o.status.replace('_', ' ')} to ${String(body.to).replace('_', ' ')}.`, 'invalid_transition');
  const comment = body.comment?.trim() || null;
  if (t.requires.includes('comment') && !comment) throw badRequest('A reason is required.', { comment: 'Enter a reason.' });
  const now = nowIso(); const uid = req.user.id;
  const lines = all('SELECT * FROM order_lines WHERE order_id = ?', o.id);

  tx(() => {
    const set = (changes) => update('orders', o.id, { ...changes, updated_at: now });
    switch (body.to) {
      case 'submitted':
        if (t.release) { set({ status: 'submitted', prior_status: null, hold_reason: null }); break; }
        validateDraft(o, lines);
        set({ status: 'submitted', order_date: today() });
        notify({ roles: ['zeus_am'] }, { type: 'order_submitted', group: 'orders', title: `Reorder request ${o.ref} submitted`, detail: `${o.market_name} · ${lines.length} lines`,
          link: `/supply-chain/orders/${o.ref}`, entity: 'order', entityId: o.id, exclude: uid });
        break;
      case 'confirmed':
      case 'amend': {
        if (t.release) { set({ status: o.prior_status, prior_status: null, hold_reason: null }); break; }
        const promised = body.promisedDate || o.promised_date;
        if (!promised || !/^\d{4}-\d{2}-\d{2}$/.test(promised)) throw badRequest('Promised delivery date is required.', { promisedDate: 'Enter a date.' });
        const byId = new Map((body.lines || []).map(l => [Number(l.id), l]));
        let differs = promised !== o.requested_date && body.to === 'confirmed';
        const reasons = [];
        for (const l of lines) {
          const inp = byId.get(l.id);
          const qty = inp?.casesConfirmed ?? l.cases_confirmed ?? l.cases;
          if (!Number.isInteger(qty) || qty < 0) throw badRequest('Confirmed cases must be whole numbers.', { lines: 'Check confirmed cases.' });
          const prev = body.to === 'amend' ? (l.cases_confirmed ?? l.cases) : l.cases;
          const reason = inp?.amendReason?.trim() || null;
          if (qty !== prev) { differs = true; if (!reason && !comment) throw badRequest('Give a reason for each changed quantity.',{ lines: 'A reason is required for each changed quantity.' }); reasons.push(reason); }
          run('UPDATE order_lines SET cases_confirmed = ?, amend_reason = COALESCE(?, amend_reason) WHERE id = ?', qty, qty !== prev ? (reason || comment) : null, l.id);
        }
        if (body.to === 'amend' && promised !== o.promised_date) differs = true;
        if (differs && !comment && !reasons.some(Boolean)) throw badRequest('A reason is required when the date or quantities change.', { comment: 'Enter a reason.' });
        const value = all('SELECT cases_confirmed, price_minor FROM order_lines WHERE order_id = ?', o.id).reduce((a, l) => a + (l.cases_confirmed || 0) * (l.price_minor || 0), 0);
        set({ status: body.to === 'amend' ? o.status : 'confirmed', promised_date: promised, value_minor: value, zeus_contact: o.zeus_contact || uid,
          ...(differs ? { amended: 1, amendment_ack: null } : {}) });
        notifyRequester(o, differs ? `Zeus amended order ${o.ref}` : `Order ${o.ref} confirmed`,
          differs ? 'Quantities or the delivery date changed. Please accept or query the amendment.' : `Promised delivery ${promised}`, uid);
        break;
      }
      case 'rejected': set({ status: 'rejected', reject_reason: comment }); notifyRequester(o, `Order ${o.ref} rejected`, comment, uid); break;
      case 'cancelled': set({ status: 'cancelled', hold_reason: null }); notify({ roles: ['zeus_am'] }, { type: 'order_cancelled', group: 'orders', title: `Order ${o.ref} cancelled`, detail: comment, link: `/supply-chain/orders/${o.ref}`, exclude: uid }); notifyRequester(o, `Order ${o.ref} cancelled`, comment, uid); break;
      case 'on_hold': set({ status: 'on_hold', prior_status: o.status, hold_reason: comment }); notifyRequester(o, `Order ${o.ref} put on hold`, comment, uid); break;
      case 'in_production':
        if (t.release) { set({ status: 'in_production', prior_status: null, hold_reason: null }); break; }
        set({ status: 'in_production' }); break;
      case 'dispatched': {
        if (t.release) { set({ status: 'dispatched', prior_status: null, hold_reason: null }); break; }
        const linked = get('SELECT COUNT(*) AS n FROM order_shipments WHERE order_id = ?', o.id).n;
        if (!linked) createDispatchShipment(o, lines, uid);
        else run(`UPDATE shipments SET status = 'departed', departed = COALESCE(departed, ?), updated_at = ? WHERE id IN (SELECT shipment_id FROM order_shipments WHERE order_id = ?) AND status = 'booked'`, today(), now, o.id);
        set({ status: 'dispatched', dispatched_date: today() });
        notifyRequester(o, `Order ${o.ref} dispatched`, null, uid);
        break;
      }
      case 'delivered': {
        const d = body.deliveredDate || today();
        if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) throw badRequest('Delivered date is required.', { deliveredDate: 'Enter a date.' });
        const byId = new Map((body.lines || []).map(l => [Number(l.id), l]));
        let inFull = true;
        for (const l of lines) {
          const qty = byId.get(l.id)?.casesDelivered ?? l.cases_confirmed ?? l.cases;
          if (!Number.isInteger(qty) || qty < 0) throw badRequest('Delivered cases must be whole numbers.', { lines: 'Check delivered cases.' });
          if (qty < (l.cases_confirmed ?? l.cases)) inFull = false;
          run('UPDATE order_lines SET cases_delivered = ? WHERE id = ?', qty, l.id);
        }
        const onTime = o.promised_date ? d <= o.promised_date : true;
        const value = all('SELECT cases_delivered, price_minor FROM order_lines WHERE order_id = ?', o.id).reduce((a, l) => a + (l.cases_delivered || 0) * (l.price_minor || 0), 0);
        set({ status: 'delivered', delivered_date: d, on_time: onTime ? 1 : 0, in_full: inFull ? 1 : 0, value_minor: value });
        run(`UPDATE shipments SET status = 'delivered', arrived = COALESCE(arrived, ?), updated_at = ? WHERE id IN (SELECT shipment_id FROM order_shipments WHERE order_id = ?) AND dest_type = 'wholesaler'`, d, now, o.id);
        notifyRequester(o, `Order ${o.ref} delivered`, `${onTime ? 'On time' : 'Late'} · ${inFull ? 'in full' : 'short'}`, uid);
        break;
      }
      case 'closed': set({ status: 'closed' }); break;
      default: throw conflict('Unsupported transition.', 'invalid_transition');
    }
    event('order', o.id, { kind: body.to === 'amend' ? 'edit' : 'status', from: o.status, to: body.to === 'amend' ? null : (t.release ? body.to : body.to), comment: body.to === 'amend' ? `Amended: ${comment || 'quantities/date changed'}` : comment, userId: uid });
    audit(req, `order.${body.to}`, 'order', o.id, `${o.ref}: ${o.status} → ${body.to}`, { status: o.status }, { status: body.to });
  });
  return orderDetail(req, ref);
}

/** Mark dispatched without a booked shipment: create the DC → wholesaler road shipment (WF-207 "shipment linked"). */
function createDispatchShipment(o, lines, uid) {
  const dc = get(`SELECT s.id FROM stock st JOIN sites s ON s.id = st.location_id WHERE st.location_type = 'warehouse' AND st.market_code = ? LIMIT 1`, o.market_code)
    || get("SELECT id FROM sites WHERE kind = 'warehouse' ORDER BY id LIMIT 1");
  const year = +today().slice(0, 4);
  const ref = freshRef('SHP', 'shipments');
  const cases = lines.reduce((a, l) => a + (l.cases_confirmed ?? l.cases), 0);
  const eta = o.promised_date || addDays(today(), 3);
  const id = insert('shipments', { ref, origin_site_id: dc?.id ?? null, dest_type: 'wholesaler', dest_id: o.wholesaler_id, market_code: o.market_code, mode: 'road',
    carrier: 'Zeus contracted haulier', status: 'departed', delayed: 0, departed: today(), eta, eta_original: eta, cases,
    pallets: Math.ceil(lines.reduce((a, l) => a + (l.cases_confirmed ?? l.cases) / (get('SELECT pallet_cases FROM products WHERE id = ?', l.product_id)?.pallet_cases || 40), 0)),
    created_at: nowIso(), updated_at: nowIso(), source: 'portal' });
  for (const l of lines) insert('shipment_items', { shipment_id: id, product_id: l.product_id, cases: l.cases_confirmed ?? l.cases });
  const ms = [['booked', today(), today()], ['departed', today(), today()], ['arrived', eta, null], ['delivered', eta, null]];
  ms.forEach(([code, planned, actual], i) => insert('shipment_milestones', { shipment_id: id, code, planned, actual, sort: i + 1 }));
  insert('order_shipments', { order_id: o.id, shipment_id: id });
  event('shipment', id, { from: null, to: 'departed', comment: `Created on dispatch of ${o.ref}`, userId: uid });
}

/** Requester's answer to a Zeus amendment (WF-203). */
export function acknowledgeAmendment(req, ref, { response, comment }) {
  const o = loadOrder(req, ref);
  if (!o.amended || o.amendment_ack) throw conflict('There is no amendment waiting for an answer.');
  if (o.created_by !== req.user.id) throw forbidden('Only the requester can answer the amendment.');
  if (!['accept', 'query'].includes(response)) throw badRequest('Choose accept or query.', { response: 'Choose accept or query.' });
  let enquiryRef = null;
  tx(() => {
    update('orders', o.id, { amendment_ack: response === 'accept' ? 'accepted' : 'queried', updated_at: nowIso() });
    event('order', o.id, { kind: 'note', comment: response === 'accept' ? `Amendment accepted${comment ? `: ${comment}` : ''}` : `Amendment queried: ${comment || ''}`, userId: req.user.id });
    if (response === 'query') {
      enquiryRef = freshRef('ENQ', 'enquiries');
      const eid = insert('enquiries', { ref: enquiryRef, subject: `Query on amendment to ${o.ref}`, category: 'orders', context_type: 'order', context_id: o.ref,
        market_code: o.market_code, priority: 'normal', status: 'open', shared: 1, created_by: req.user.id, last_message_at: nowIso(), created_at: nowIso(), updated_at: nowIso() });
      insert('enquiry_messages', { enquiry_id: eid, user_id: req.user.id, kind: 'message', internal: 0, body: comment || `Please explain the amendment to ${o.ref}.`, created_at: nowIso() });
    }
    notify({ roles: ['zeus_am'] }, { type: 'order_amendment', group: 'orders', title: `Amendment ${response === 'accept' ? 'accepted' : 'queried'} – ${o.ref}`, detail: comment || null,
      link: `/supply-chain/orders/${o.ref}`, entity: 'order', entityId: o.id, exclude: req.user.id });
    audit(req, `order.amendment.${response}`, 'order', o.id, `${o.ref}: amendment ${response}`);
  });
  return { ...orderDetail(req, ref), enquiryRef };
}

export function addComment(req, ref, text) {
  const o = loadOrder(req, ref);
  const body = String(text || '').trim();
  if (!body) throw badRequest('Write a comment.', { body: 'Write a comment.' });
  if (body.length > 2000) throw badRequest('Comments are limited to 2,000 characters.', { body: 'Maximum 2,000 characters.' });
  const id = insert('comments', { entity: 'order', entity_id: o.id, user_id: req.user.id, internal: 0, body, created_at: nowIso() });
  const other = req.user.org === 'zeus' ? [o.created_by] : null;
  if (other?.[0]) notify(other, { type: 'order_comment', group: 'orders', title: `New comment on ${o.ref}`, detail: body.slice(0, 140), link: `/supply-chain/orders/${o.ref}`, exclude: req.user.id });
  else if (req.user.org !== 'zeus') notify({ roles: ['zeus_am'] }, { type: 'order_comment', group: 'orders', title: `New comment on ${o.ref}`, detail: body.slice(0, 140), link: `/supply-chain/orders/${o.ref}`, exclude: req.user.id });
  return get(`SELECT c.id, c.body, c.created_at AS createdAt, u.first_name AS firstName, u.last_name AS lastName, u.org, u.first_name || ' ' || u.last_name AS author
    FROM comments c JOIN users u ON u.id = c.user_id WHERE c.id = ?`, id);
}

// ───────── create / edit reorder request ─────────
export function earliestDate(skus = []) {
  const lead = skus.length ? Math.max(0, ...all(`SELECT lead_time_days FROM products WHERE sku IN (${skus.map(() => '?').join(',')})`, ...skus).map(p => p.lead_time_days || 0)) : 0;
  return lead ? addDays(today(), lead) : addWorkingDays(today(), 10);
}
function addWorkingDays(d, n) { let x = d; let k = 0; while (k < n) { x = addDays(x, 1); const wd = new Date(x + 'T00:00:00Z').getUTCDay(); if (wd !== 0 && wd !== 6) k++; } return x; }

function validateDraft(o, lines) {
  if (!lines.length) throw ruleViolation('Add at least one line before submitting.');
  if (!o.wholesaler_id) throw ruleViolation('Choose a wholesaler before submitting.');
  if (!o.requested_date) throw ruleViolation('Choose a requested delivery date before submitting.');
}

/** POST /orders and PATCH /orders/:ref (draft): validated reorder request. */
export function saveRequest(req, body, existingRef = null) {
  const market = String(body.market || '');
  assertMarket(req, market);
  if (!get('SELECT 1 AS x FROM markets WHERE code = ? AND active = 1', market)) throw badRequest('Choose a market.', { market: 'Choose a market.' });
  const wid = Number(body.wholesalerId);
  if (!wid || !get('SELECT 1 AS x FROM wholesaler_markets WHERE wholesaler_id = ? AND market_code = ?', wid, market))
    throw badRequest('Choose a wholesaler that serves this market.', { wholesalerId: 'Choose a wholesaler that serves this market.' });
  const lines = (body.lines || []).filter(l => l && l.sku);
  if (!lines.length) throw badRequest('Add at least one line.', { lines: 'Add at least one line.' });
  const fields = {};
  const prods = lines.map((l, i) => {
    const p = get('SELECT id, sku, status, price_minor FROM products WHERE sku = ?', l.sku);
    if (!p) fields[`lines.${i}.sku`] = 'Unknown product.';
    else if (p.status === 'discontinued') fields[`lines.${i}.sku`] = 'This product is discontinued.';
    if (!Number.isInteger(Number(l.cases)) || Number(l.cases) < 1) fields[`lines.${i}.cases`] = 'Enter a whole number of cases (1 or more).';
    return p;
  });
  const dupes = lines.map(l => l.sku).filter((s, i, a) => a.indexOf(s) !== i);
  if (dupes.length) fields.lines = `${dupes[0]} appears more than once.`;
  if (body.poNumber && String(body.poNumber).length > 40) fields.poNumber = 'Maximum 40 characters.';
  if (body.notes && String(body.notes).length > 2000) fields.notes = 'Maximum 2,000 characters.';
  const requested = body.requestedDate;
  if (body.submit && (!requested || !/^\d{4}-\d{2}-\d{2}$/.test(requested))) fields.requestedDate = 'Choose a requested delivery date.';
  if (requested && requested <= today()) fields.requestedDate = 'Must be a future date.';
  if (Object.keys(fields).length) throw badRequest('Some fields are not valid.', fields);
  const earliest = earliestDate(lines.map(l => l.sku));
  if (body.submit && requested < earliest && !body.urgent)
    throw ruleViolation(`Earliest standard delivery is ${earliest}. For urgent supply tick "This is urgent" and add a note; Zeus will confirm what is possible.`);
  if (body.submit && requested < earliest && body.urgent && !String(body.notes || '').trim())
    throw badRequest('Add a note explaining the urgency.', { notes: 'Explain the urgency so Zeus can confirm what is possible.' });

  const now = nowIso(); const status = body.submit ? 'submitted' : 'draft';
  const value = lines.reduce((a, l, i) => a + Number(l.cases) * (prods[i].price_minor || 0), 0);
  const row = { market_code: market, wholesaler_id: wid, po_number: body.poNumber || null, requested_date: requested || null, urgent: body.urgent ? 1 : 0,
    delivery_address: body.deliveryAddress || null, notes: body.notes || null, status, value_minor: value, updated_at: now,
    order_date: body.submit ? today() : null };
  let id, ref;
  tx(() => {
    if (existingRef) {
      const o = loadOrder(req, existingRef);
      if (o.status !== 'draft' || o.created_by !== req.user.id) throw conflict('Only your own drafts can be edited.');
      id = o.id; ref = o.ref;
      update('orders', id, row);
      run('DELETE FROM order_lines WHERE order_id = ?', id);
    } else {
      ref = freshRef('ORD', 'orders');
      id = insert('orders', { ref, origin: 'portal', currency: 'EUR', amended: 0, created_by: req.user.id, created_at: now, source: 'portal', ...row });
      event('order', id, { from: null, to: 'draft', userId: req.user.id });
    }
    lines.forEach((l, i) => insert('order_lines', { order_id: id, product_id: prods[i].id, cases: Number(l.cases), price_minor: prods[i].price_minor }));
    if (status === 'submitted') {
      event('order', id, { from: 'draft', to: 'submitted', comment: body.urgent ? 'Marked urgent' : null, userId: req.user.id });
      notify({ roles: ['zeus_am'] }, { type: 'order_submitted', group: 'orders', priority: body.urgent ? 'critical' : 'immediate', title: `Reorder request ${ref} submitted`,
        detail: `${market} · ${lines.length} lines${body.urgent ? ' · URGENT' : ''}`, link: `/supply-chain/orders/${ref}`, entity: 'order', entityId: id, exclude: req.user.id });
    }
    audit(req, existingRef ? 'order.update' : 'order.create', 'order', id, `${ref} (${status})`);
  });
  return orderDetail(req, ref);
}

/** Options for the reorder form: wholesalers of the market, products with stock/cover there. */
export function formOptions(req, market) {
  assertMarket(req, market);
  const wholesalers = all(`SELECT w.id, w.name, w.address FROM wholesalers w JOIN wholesaler_markets wm ON wm.wholesaler_id = w.id
    WHERE wm.market_code = ? AND w.active = 1 ORDER BY w.name`, market);
  const lines = new Map(stockLines({ markets: [market], category: null, wholesaler: null }).map(l => [l.sku, l]));
  const commercial = seesCommercial(req);
  const products = all(`SELECT p.id, p.sku, p.name, p.art, p.category_id, p.case_qty, p.pallet_cases, p.cbm, p.moq_cases, p.lead_time_days, p.price_minor, p.status
    FROM products p JOIN product_markets pm ON pm.product_id = p.id AND pm.market_code = ? WHERE p.status <> 'discontinued' ORDER BY p.sku`, market)
    .map(p => {
      const l = lines.get(p.sku);
      const x = { sku: p.sku, name: p.name, art: p.art, categoryId: p.category_id, caseQty: p.case_qty, palletCases: p.pallet_cases,
        cbmPerPallet: p.cbm, moqCases: p.moq_cases, leadTimeDays: p.lead_time_days, stockCases: l?.cases ?? null, daysCover: l?.daysCover ?? null, coverStatus: l?.status ?? null };
      if (commercial) x.pricePerCase = money(p.price_minor);
      return x;
    });
  return { market, wholesalers, products, today: today(), defaultEarliest: earliestDate([]) };
}
