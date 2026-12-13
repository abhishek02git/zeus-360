// Shipments (spec 4.4.3 SUP-040..043, shipment states in 5.2, WF-215).
import { all, get, run, insert, update, tx, nowIso } from '../../db.js';
import { today, daysBetween, notFound, conflict, badRequest, paging, sortClause } from '../../lib/http.js';
import { assertMarket, userMarkets } from '../../lib/scope.js';
import { can } from '../../auth/permissions.js';
import { event, eventsFor, audit, notify, raiseAlert, resolveAlert } from '../../lib/activity.js';
import { shipmentWhere, warehousesFor } from '../kpi.js';

export const SHIPMENT_STATES = ['booked', 'departed', 'in_transit', 'at_port', 'customs', 'arrived', 'delivered'];
export const IN_TRANSIT_STATES = ['departed', 'in_transit', 'at_port', 'customs'];
export const MILESTONE_LABELS = { booked: 'Booked', departed: 'Departed origin', in_transit: 'In transit', at_port: 'At port / border', customs: 'Customs cleared',
  arrived: 'Arrived', delivered: 'Delivered' };

const BASE = `FROM shipments s LEFT JOIN sites os ON os.id = s.origin_site_id LEFT JOIN markets m ON m.code = s.market_code`;
const DEST = `CASE s.dest_type WHEN 'warehouse' THEN (SELECT display_name FROM sites WHERE id = s.dest_id) ELSE (SELECT name FROM wholesalers WHERE id = s.dest_id) END`;

export function progressPct(s) {
  if (s.status === 'delivered' || s.status === 'arrived') return 100;
  if (!s.departed || s.status === 'booked') return 0;
  const planned = daysBetween(s.departed, s.eta_original || s.eta) || 1;
  return Math.max(0, Math.min(100, Math.round((daysBetween(s.departed, today()) / planned) * 100)));
}

function summary(s) {
  const delayDays = s.eta && s.eta_original ? daysBetween(s.eta_original, s.eta) : 0;
  return {
    id: s.id, ref: s.ref, status: s.status, mode: s.mode, carrier: s.carrier, containerRef: s.container_ref, delayed: !!s.delayed, delayReason: s.delay_reason,
    delayDays: delayDays > 0 ? delayDays : 0, origin: s.origin_name, originCode: s.origin_code, originId: s.origin_site_id, destination: s.dest_name, destType: s.dest_type,
    market: s.market_code, marketName: s.market_name, departed: s.departed, eta: s.eta, etaOriginal: s.eta_original, arrived: s.arrived,
    cases: s.cases, containers: s.containers, pallets: s.pallets, progress: progressPct(s), route: `${s.origin_name || '–'} → ${s.dest_name || '–'}`,
    leg: s.dest_type === 'warehouse' ? 'inbound' : 'outbound', updatedAt: s.updated_at,
  };
}

const SORT = { ref: 's.ref', eta: 's.eta', departed: 's.departed', status: 's.status', cases: 's.cases', origin: 'os.code', market: 's.market_code' };

export function listShipments(req, f, query, { all: everything = false } = {}) {
  const w = shipmentWhere(f);
  const parts = [w.sql]; const params = [...w.params];
  const statuses = String(query.status || '').split(',').filter(s => SHIPMENT_STATES.includes(s) || s === 'in_transit_all');
  if (statuses.includes('in_transit_all') || query.status === 'in_transit') { parts.push(`s.status IN (${IN_TRANSIT_STATES.map(() => '?').join(',')})`); params.push(...IN_TRANSIT_STATES); }
  else if (statuses.length) { parts.push(`s.status IN (${statuses.map(() => '?').join(',')})`); params.push(...statuses); }
  if (query.mode) { parts.push('s.mode = ?'); params.push(query.mode); }
  if (query.origin) { parts.push('(os.code = ? OR CAST(s.origin_site_id AS TEXT) = ?)'); params.push(query.origin, String(query.origin)); }
  if (query.delayed === '1' || query.delayed === 'true') parts.push('s.delayed = 1');
  if (query.order) { parts.push('EXISTS (SELECT 1 FROM order_shipments xo JOIN orders oo ON oo.id = xo.order_id WHERE xo.shipment_id = s.id AND oo.ref = ?)'); params.push(String(query.order)); }
  if (query.batch) { parts.push('EXISTS (SELECT 1 FROM shipment_items sib JOIN batches bb ON bb.id = sib.batch_id WHERE sib.shipment_id = s.id AND bb.batch = ? COLLATE NOCASE)'); params.push(String(query.batch)); }
  if (query.sku) { parts.push('EXISTS (SELECT 1 FROM shipment_items sip JOIN products pp ON pp.id = sip.product_id WHERE sip.shipment_id = s.id AND pp.sku = ?)'); params.push(String(query.sku)); }
  if (query.leg === 'inbound') parts.push("s.dest_type = 'warehouse'");
  if (query.leg === 'outbound') parts.push("s.dest_type = 'wholesaler'");
  if (query.q) { const q = `%${query.q}%`; parts.push(`(s.ref LIKE ? OR s.container_ref LIKE ? OR s.carrier LIKE ? OR EXISTS (SELECT 1 FROM order_shipments x JOIN orders o ON o.id = x.order_id WHERE x.shipment_id = s.id AND o.ref LIKE ?))`); params.push(q, q, q, q); }
  // Date range applies to departure (or ETA when not departed) unless looking at live shipments
  const live = statuses.length && statuses.every(s => !['delivered', 'arrived'].includes(s));
  if (!live && !query.status) { parts.push('(COALESCE(s.departed, s.eta) BETWEEN ? AND ? OR s.status NOT IN (\'delivered\'))'); params.push(f.range.dayFrom, f.range.dayTo); }
  const where = parts.join(' AND ');
  const pg = paging(query);
  const order = sortClause(query, SORT, "CASE WHEN s.status = 'delivered' THEN 1 ELSE 0 END, CASE WHEN s.status = 'delivered' THEN s.eta END DESC, s.eta ASC");
  const total = get(`SELECT COUNT(*) AS n ${BASE} WHERE ${where}`, ...params).n;
  const rows = all(`SELECT s.*, os.display_name AS origin_name, os.code AS origin_code, m.name AS market_name, ${DEST} AS dest_name
    ${BASE} WHERE ${where} ORDER BY ${order} ${everything ? '' : 'LIMIT ? OFFSET ?'}`, ...params, ...(everything ? [] : [pg.limit, pg.offset]));
  return { items: rows.map(summary), total, pg };
}

export const EXPORT_COLUMNS = [
  { key: 'ref', label: 'Reference' }, { key: 'origin', label: 'Origin' }, { key: 'destination', label: 'Destination' }, { key: 'marketName', label: 'Market' },
  { key: 'mode', label: 'Mode' }, { key: 'status', label: 'Status' }, { key: 'departed', label: 'Departed' }, { key: 'eta', label: 'ETA' },
  { key: 'etaOriginal', label: 'Original ETA' }, { key: 'delayed', label: 'Delayed' }, { key: 'cases', label: 'Cases' }, { key: 'containers', label: 'Containers' }, { key: 'pallets', label: 'Pallets' },
];

function loadShipment(req, ref) {
  const s = get(`SELECT s.*, os.display_name AS origin_name, os.code AS origin_code, m.name AS market_name, ${DEST} AS dest_name ${BASE} WHERE s.ref = ?`, ref);
  if (!s) throw notFound('Shipment not found.');
  if (s.market_code) assertMarket(req, s.market_code);
  else {
    // inbound factory → DC: visible when the DC serves a market in scope
    const scope = req.scope || (req.scope = userMarkets(req.user)); const dcs = warehousesFor(scope).map(w => w.id);
    if (s.dest_type === 'warehouse' && !dcs.includes(s.dest_id)) throw notFound('Shipment not found.');
  }
  return s;
}

export function shipmentDetail(req, ref) {
  const s = loadShipment(req, ref);
  const t = today();
  const milestones = all('SELECT code, planned, actual, note, sort FROM shipment_milestones WHERE shipment_id = ? ORDER BY sort, id', s.id)
    .map(m => ({ code: m.code, label: MILESTONE_LABELS[m.code] || m.code.replace(/_/g, ' ').replace(/^\w/, c => c.toUpperCase()), planned: m.planned, actual: m.actual, note: m.note,
      late: (m.actual && m.planned && m.actual > m.planned) || (!m.actual && m.planned && m.planned < t), done: !!m.actual }));
  const items = all(`SELECT si.id, si.cases, p.sku, p.name, p.art, p.category_id, b.batch, b.result AS batch_result, b.produced
    FROM shipment_items si JOIN products p ON p.id = si.product_id LEFT JOIN batches b ON b.id = si.batch_id WHERE si.shipment_id = ? ORDER BY p.sku`, s.id)
    .map(i => ({ id: i.id, sku: i.sku, name: i.name, art: i.art, categoryId: i.category_id, batch: i.batch, batchResult: i.batch_result, produced: i.produced, cases: i.cases }));
  const scope = req.scope || (req.scope = userMarkets(req.user));
  const orders = all(`SELECT o.ref, o.status, o.market_code AS market, o.requested_date AS requestedDate, o.promised_date AS promisedDate, w.name AS wholesaler
    FROM order_shipments x JOIN orders o ON o.id = x.order_id LEFT JOIN wholesalers w ON w.id = o.wholesaler_id WHERE x.shipment_id = ? ORDER BY o.ref`, s.id)
    .filter(o => scope.includes(o.market));
  const documents = all("SELECT id, file_name AS name, mime, size, created_at AS createdAt FROM attachments WHERE entity = 'shipment' AND entity_id = ? ORDER BY created_at", s.id);
  return { ...summary(s), milestones, items, orders, documents, events: eventsFor('shipment', s.id).reverse(), allowedTransitions: allowedTransitions(req.user, s),
    canEdit: can(req.user, 'shipments.edit') };
}

export function allowedTransitions(user, s) {
  if (!can(user, 'shipments.edit')) return [];
  const seq = s.mode === 'sea' ? SHIPMENT_STATES : SHIPMENT_STATES.filter(x => x !== 'at_port');
  const i = seq.indexOf(s.status);
  if (i < 0 || i === seq.length - 1) return [];
  return seq.slice(i + 1, i + 3).map((to, k) => ({ to, label: `Mark ${MILESTONE_LABELS[to].toLowerCase()}`, requires: ['actual'], primary: k === 0 }));
}

export function transition(req, ref, { to, actual, note }) {
  const s = loadShipment(req, ref);
  const t = allowedTransitions(req.user, s).find(a => a.to === to);
  if (!t) throw conflict(`This shipment cannot move from ${s.status} to ${to}.`, 'invalid_transition');
  const when = actual || today();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(when)) throw badRequest('Enter the actual date.', { actual: 'Enter a date.' });
  tx(() => {
    const changes = { status: to, updated_at: nowIso() };
    if (to === 'departed') changes.departed = when;
    if (to === 'arrived' || to === 'delivered') changes.arrived = s.arrived || when;
    update('shipments', s.id, changes);
    const ms = get('SELECT id FROM shipment_milestones WHERE shipment_id = ? AND code = ?', s.id, to);
    if (ms) run('UPDATE shipment_milestones SET actual = ?, note = COALESCE(?, note) WHERE id = ?', when, note || null, ms.id);
    else insert('shipment_milestones', { shipment_id: s.id, code: to, planned: null, actual: when, note: note || null, sort: SHIPMENT_STATES.indexOf(to) + 1 });
    if (['arrived', 'delivered'].includes(to)) { run('UPDATE shipments SET delayed = 0 WHERE id = ?', s.id); resolveAlert(`shipment_delayed:${s.ref}`); }
    event('shipment', s.id, { from: s.status, to, comment: note || null, userId: req.user.id });
    audit(req, `shipment.${to}`, 'shipment', s.id, `${s.ref}: ${s.status} → ${to}`);
  });
  return shipmentDetail(req, ref);
}

/** PATCH: ETA change (later ETA needs a delay reason → delayed flag, warning alert, notifications). */
export function patchShipment(req, ref, body) {
  const s = loadShipment(req, ref);
  const changes = { updated_at: nowIso() };
  if (body.carrier !== undefined) changes.carrier = body.carrier;
  if (body.containerRef !== undefined) changes.container_ref = body.containerRef;
  if (body.eta) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(body.eta)) throw badRequest('ETA must be a date.', { eta: 'Enter a date.' });
    if (body.eta > s.eta && !String(body.delayReason || '').trim()) throw badRequest('A later ETA needs a delay reason.', { delayReason: 'Give the delay reason.' });
    changes.eta = body.eta;
    const late = daysBetween(s.eta_original || s.eta, body.eta) > 1;
    changes.delayed = late ? 1 : 0;
    if (body.delayReason) changes.delay_reason = body.delayReason;
  }
  tx(() => {
    update('shipments', s.id, changes);
    if (changes.delayed === 1) {
      raiseAlert({ sourceKey: `shipment_delayed:${s.ref}`, level: 'warning', pillar: 'supply_chain', title: `Shipment delayed – ${s.ref}`,
        detail: `${s.origin_name || ''} → ${s.dest_name || ''}: new ETA ${changes.eta}`, link: `/supply-chain/shipments/${s.ref}`, market: s.market_code, ownerSide: 'zeus' });
      const requesters = all('SELECT DISTINCT o.created_by AS id FROM order_shipments x JOIN orders o ON o.id = x.order_id WHERE x.shipment_id = ? AND o.created_by IS NOT NULL', s.id).map(r => r.id);
      notify(requesters, { type: 'shipment_delayed', group: 'orders', title: `Shipment ${s.ref} delayed`, detail: body.delayReason, link: `/supply-chain/shipments/${s.ref}`, exclude: req.user.id });
      notify({ roles: ['zeus_am'] }, { type: 'shipment_delayed', group: 'orders', title: `Shipment ${s.ref} delayed`, detail: body.delayReason, link: `/supply-chain/shipments/${s.ref}`, exclude: req.user.id });
    } else if (changes.delayed === 0) resolveAlert(`shipment_delayed:${s.ref}`);
    event('shipment', s.id, { kind: 'edit', comment: body.eta ? `ETA ${s.eta} → ${body.eta}${body.delayReason ? ` (${body.delayReason})` : ''}` : 'Details updated', userId: req.user.id });
    audit(req, 'shipment.update', 'shipment', s.id, `${s.ref} updated`, { eta: s.eta }, { eta: changes.eta });
  });
  return shipmentDetail(req, ref);
}
