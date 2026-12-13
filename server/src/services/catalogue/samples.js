// Sample requests (spec 4.5.3, workflow 5.1, API 6.5.4).
import { z } from 'zod';
import { all, get, insert, update, tx, nowIso, nextRef } from '../../db.js';
import { parse, badRequest, forbidden, notFound, ruleViolation, paging, list, today, addDays, camel } from '../../lib/http.js';
import { can } from '../../auth/permissions.js';
import { audit, event, eventsFor, notify } from '../../lib/activity.js';
import { scopeOf, effectiveMarkets, productVisible, shortMaterial } from './common.js';

export const PURPOSES = ['Store trial', 'Quality check', 'Internal presentation', 'Artwork check', 'Other'];
export const OUTCOMES = ['approved_for_use', 'not_suitable', 'more_testing_needed'];
export const OUTCOME_LABELS = { approved_for_use: 'Approved for use', not_suitable: 'Not suitable', more_testing_needed: 'More testing needed' };
export const STATUSES = ['requested', 'approved', 'dispatched', 'delivered', 'feedback_received', 'closed', 'declined', 'cancelled'];
const MAX_ITEMS = 5; const MAX_QTY = 500;

/** n working days after a date (Mon–Fri). */
function addWorkingDays(d, n) {
  let x = d; let left = n;
  while (left > 0) { x = addDays(x, 1); const wd = new Date(x + 'T00:00:00Z').getUTCDay(); if (wd !== 0 && wd !== 6) left--; }
  return x;
}

const createSchema = z.object({
  items: z.array(z.object({ sku: z.string().min(1), qty: z.coerce.number().int('Whole units only').min(1, 'At least 1 unit').max(MAX_QTY, `At most ${MAX_QTY} units`) }))
    .min(1, 'Add at least one product').max(MAX_ITEMS, `At most ${MAX_ITEMS} products per request`),
  market: z.string().min(1, 'Choose a market'),
  purpose: z.enum(PURPOSES, { errorMap: () => ({ message: 'Choose a purpose' }) }),
  neededBy: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a valid date').optional().nullable().or(z.literal('')),
  notes: z.string().max(1000, 'At most 1,000 characters').optional().nullable(),
  delivery: z.object({
    contactName: z.string().trim().min(1, 'Required'), company: z.string().trim().min(1, 'Required'), address1: z.string().trim().min(1, 'Required'),
    address2: z.string().optional().nullable(), city: z.string().trim().min(1, 'Required'), postcode: z.string().trim().min(1, 'Required'),
    country: z.string().trim().min(1, 'Required'), phone: z.string().trim().min(5, 'Enter a phone number'),
  }),
  npdRef: z.string().optional().nullable(),
});

export function createSample(req) {
  const b = parse(createSchema, req.body);
  const fields = {};
  if (!scopeOf(req).includes(b.market)) fields.market = 'Choose one of your markets';
  const skus = b.items.map(i => i.sku.toUpperCase());
  if (new Set(skus).size !== skus.length) fields.items = 'Each product can appear only once';
  const products = skus.map(s => get('SELECT * FROM products WHERE sku = ?', s));
  products.forEach((p, i) => {
    if (!p || !productVisible(req, p)) fields[`items.${i}.sku`] = 'Unknown product';
    else if (p.status === 'discontinued') fields[`items.${i}.sku`] = 'This product is discontinued';
  });
  const minDate = addWorkingDays(today(), 5);
  if (b.neededBy && b.neededBy < minDate) fields.neededBy = `Allow at least 5 working days (from ${minDate})`;
  if (Object.keys(fields).length) throw badRequest('Some fields are not valid.', fields);
  let npdId = null;
  if (b.npdRef) { npdId = get('SELECT id FROM npd_projects WHERE ref = ?', b.npdRef)?.id; if (!npdId) throw badRequest('Some fields are not valid.', { npdRef: 'Unknown NPD project' }); }

  const year = Number(today().slice(0, 4));
  const id = tx(() => {
    const ref = nextRef('SMP', year);
    const at = nowIso();
    const d = b.delivery;
    const sid = insert('sample_requests', {
      ref, user_id: req.user.id, market_code: b.market, purpose: b.purpose, needed_by: b.neededBy || null, notes: b.notes || null,
      contact_name: d.contactName, company: d.company, address1: d.address1, address2: d.address2 || null, city: d.city, postcode: d.postcode,
      country: d.country, phone: d.phone, status: 'requested', npd_project_id: npdId, created_at: at, updated_at: at,
    });
    b.items.forEach((it, i) => insert('sample_request_items', { request_id: sid, product_id: products[i].id, qty: it.qty }));
    event('sample_request', sid, { from: null, to: 'requested', userId: req.user.id, comment: `${b.items.length} product${b.items.length > 1 ? 's' : ''} · ${b.purpose}` });
    audit(req, 'create', 'sample_request', sid, `Sample request ${ref} submitted`, null, { market: b.market, items: b.items });
    notify({ roles: ['zeus_am'] }, { type: 'sample_requested', group: 'samples', title: `Sample request ${ref} submitted`,
      detail: `${req.user.first_name} ${req.user.last_name} requested ${products.map(p => p.sku).join(', ')} for ${b.market}`,
      link: `/catalogue/samples?id=${ref}`, entity: 'sample_request', entityId: sid, dedupeKey: `sample:${ref}:requested`, exclude: req.user.id });
    return sid;
  });
  return sampleDetail(req, get('SELECT ref FROM sample_requests WHERE id = ?', id).ref);
}

/** Who may see which requests (CAT-072): Zeus all; ck_category all Circle K; other Circle K users own only. Market scope always. */
function visibilityWhere(req) {
  const w = []; const p = [];
  const scope = scopeOf(req);
  w.push(scope.length ? `s.market_code IN (${scope.map(() => '?').join(',')})` : '1 = 0'); p.push(...scope);
  if (req.user.org !== 'zeus' && req.user.role !== 'ck_category') { w.push('s.user_id = ?'); p.push(req.user.id); }
  return { w, p };
}

const SORTS = { ref: 's.ref', createdAt: 's.created_at', neededBy: 's.needed_by', status: 's.status', market: 's.market_code' };

export function listSamples(req, { all: noPaging = false } = {}) {
  const q = req.query;
  const { w, p } = visibilityWhere(req);
  const mk = effectiveMarkets(req, q.market);
  if (q.market) { w.push(mk.length ? 's.market_code = ?' : '1 = 0'); if (mk.length) p.push(mk[0]); }
  if (q.status) { const st = String(q.status).split(','); w.push(`s.status IN (${st.map(() => '?').join(',')})`); p.push(...st); }
  if (q.mine === '1') { w.push('s.user_id = ?'); p.push(req.user.id); }
  if (q.q) { const like = `%${String(q.q).toLowerCase()}%`; w.push(`(LOWER(s.ref) LIKE ? OR EXISTS (SELECT 1 FROM sample_request_items i JOIN products pr ON pr.id = i.product_id WHERE i.request_id = s.id AND (LOWER(pr.sku) LIKE ? OR LOWER(pr.name) LIKE ?)))`); p.push(like, like, like); }
  const where = w.join(' AND ');
  const [f, d] = String(q.sort || 'createdAt:desc').split(':');
  const order = `${SORTS[f] || 's.created_at'} ${d === 'asc' ? 'ASC' : 'DESC'}, s.id DESC`;
  const total = get(`SELECT COUNT(*) AS n FROM sample_requests s WHERE ${where}`, ...p).n;
  const pg = paging(q);
  const rows = all(`SELECT s.*, m.name AS market_name, u.first_name, u.last_name, u.org FROM sample_requests s
      LEFT JOIN markets m ON m.code = s.market_code LEFT JOIN users u ON u.id = s.user_id
      WHERE ${where} ORDER BY ${order} ${noPaging ? '' : 'LIMIT ? OFFSET ?'}`, ...p, ...(noPaging ? [] : [pg.limit, pg.offset]));
  const counts = Object.fromEntries(all(`SELECT s.status, COUNT(*) AS n FROM sample_requests s WHERE ${visibilityWhere(req).w.join(' AND ')} GROUP BY s.status`, ...visibilityWhere(req).p).map(r => [r.status, r.n]));
  return { ...list(rows.map(r => listItem(req, r)), total, pg, { counts }), rows };
}

function itemsOf(requestId) {
  return all(`SELECT i.qty, p.sku, p.name, p.tile_label, p.category_id, p.art, p.material, p.zone_id FROM sample_request_items i JOIN products p ON p.id = i.product_id
      WHERE i.request_id = ? ORDER BY i.id`, requestId)
    .map(r => ({ sku: r.sku, name: r.name, tileLabel: r.tile_label, categoryId: r.category_id, art: r.art, materialShort: shortMaterial(r.material), zoneId: r.zone_id, qty: r.qty }));
}

function listItem(req, r) {
  const items = itemsOf(r.id);
  return {
    id: r.id, ref: r.ref, items, qty: items.reduce((s, i) => s + i.qty, 0), market: r.market_code, marketName: r.market_name,
    requestedBy: `${r.first_name} ${r.last_name}`, requestedById: r.user_id, mine: r.user_id === req.user.id, createdAt: r.created_at,
    neededBy: r.needed_by, purpose: r.purpose, status: r.status, overdue: r.status === 'requested' && addWorkingDays(r.created_at.slice(0, 10), 2) < today(),
  };
}

function loadVisible(req, ref) {
  const { w, p } = visibilityWhere(req);
  const s = get(`SELECT s.*, m.name AS market_name, u.first_name, u.last_name, u.email, u.org FROM sample_requests s
      LEFT JOIN markets m ON m.code = s.market_code LEFT JOIN users u ON u.id = s.user_id WHERE s.ref = ? AND ${w.join(' AND ')}`, ref, ...p);
  if (!s) throw notFound('No sample request with that reference.');
  return s;
}

/** WF-102..108 transitions available to this user. */
export function allowedTransitions(user, s) {
  const proc = can(user, 'samples.process'); const owner = s.user_id === user.id;
  const t = [];
  switch (s.status) {
    case 'requested': if (proc) t.push('approved', 'declined'); if (owner) t.push('cancelled'); break;
    case 'approved': if (proc) t.push('dispatched'); break;
    case 'dispatched': if (proc || owner) t.push('delivered'); break;
    case 'delivered': if (owner) t.push('feedback_received'); if (proc) t.push('closed'); break;
    case 'feedback_received': if (proc) t.push('closed'); break;
    default: break;
  }
  return t;
}

export function sampleDetail(req, ref) {
  const s = loadVisible(req, ref);
  const npd = s.npd_project_id ? get('SELECT ref, title FROM npd_projects WHERE id = ?', s.npd_project_id) : null;
  const comments = all(`SELECT c.id, c.body, c.created_at, c.internal, u.first_name, u.last_name, u.org FROM comments c JOIN users u ON u.id = c.user_id
      WHERE c.entity = 'sample_request' AND c.entity_id = ? ${req.user.org === 'zeus' ? '' : 'AND c.internal = 0'} ORDER BY c.created_at, c.id`, s.id)
    .map(c => ({ id: c.id, body: c.body, createdAt: c.created_at, internal: !!c.internal, author: `${c.first_name} ${c.last_name}`, firstName: c.first_name, lastName: c.last_name, org: c.org }));
  return {
    ...listItem(req, s),
    requestedByEmail: s.email, requestedByOrg: s.org, notes: s.notes, purpose: s.purpose,
    delivery: { contactName: s.contact_name, company: s.company, address1: s.address1, address2: s.address2, city: s.city, postcode: s.postcode, country: s.country, phone: s.phone },
    declineReason: s.decline_reason, carrier: s.carrier, trackingRef: s.tracking_ref, dispatchedAt: s.dispatched_at, deliveredAt: s.delivered_at,
    feedback: s.feedback_outcome ? { outcome: s.feedback_outcome, outcomeLabel: OUTCOME_LABELS[s.feedback_outcome], rating: s.feedback_rating, comment: s.feedback_comment } : null,
    npd: npd ? camel(npd) : null, updatedAt: s.updated_at,
    events: eventsFor('sample_request', s.id), comments, allowedTransitions: allowedTransitions(req.user, s),
  };
}

const transitionSchema = z.object({
  to: z.enum(STATUSES), comment: z.string().max(2000).optional().nullable(),
  carrier: z.string().optional().nullable(), trackingRef: z.string().optional().nullable(),
  dispatchedAt: z.string().optional().nullable(), deliveredAt: z.string().optional().nullable(), expectedDispatch: z.string().optional().nullable(),
  feedback: z.object({ outcome: z.enum(OUTCOMES), rating: z.coerce.number().int().min(1).max(5), comment: z.string().max(2000).optional().nullable() }).optional().nullable(),
});

export function transitionSample(req, ref) {
  const b = parse(transitionSchema, req.body);
  const s = loadVisible(req, ref);
  const allowed = allowedTransitions(req.user, s);
  if (!allowed.includes(b.to)) {
    if (STATUSES.includes(b.to) && ['approved', 'declined', 'dispatched', 'closed'].includes(b.to) && !can(req.user, 'samples.process')) throw forbidden();
    throw ruleViolation(`A ${s.status.replace(/_/g, ' ')} request cannot move to ${b.to.replace(/_/g, ' ')}.`);
  }
  const ch = { status: b.to, updated_at: nowIso() };
  let comment = b.comment || null;
  const fields = {};
  if (b.to === 'declined') { if (!b.comment?.trim()) fields.comment = 'Give a reason'; ch.decline_reason = b.comment; }
  if (b.to === 'approved' && b.expectedDispatch) comment = [`Expected dispatch ${b.expectedDispatch}`, b.comment].filter(Boolean).join(' · ');
  if (b.to === 'dispatched') {
    if (!b.carrier?.trim()) fields.carrier = 'Required';
    if (!b.trackingRef?.trim()) fields.trackingRef = 'Required';
    if (!b.dispatchedAt) fields.dispatchedAt = 'Required';
    Object.assign(ch, { carrier: b.carrier, tracking_ref: b.trackingRef, dispatched_at: b.dispatchedAt });
    comment = [`${b.carrier} · ${b.trackingRef}`, b.comment].filter(Boolean).join(' · ');
  }
  if (b.to === 'delivered') { ch.delivered_at = b.deliveredAt || today(); if (s.dispatched_at && ch.delivered_at < s.dispatched_at.slice(0, 10)) fields.deliveredAt = 'Cannot be before dispatch'; }
  if (b.to === 'feedback_received') {
    if (!b.feedback) fields['feedback.outcome'] = 'Choose an outcome';
    else Object.assign(ch, { feedback_outcome: b.feedback.outcome, feedback_rating: b.feedback.rating, feedback_comment: b.feedback.comment || null });
    if (b.feedback) comment = `${OUTCOME_LABELS[b.feedback.outcome]} · ${b.feedback.rating}/5${b.feedback.comment ? ` · ${b.feedback.comment}` : ''}`;
  }
  if (Object.keys(fields).length) throw badRequest('Some fields are not valid.', fields);

  tx(() => {
    update('sample_requests', s.id, ch);
    event('sample_request', s.id, { from: s.status, to: b.to, comment, userId: req.user.id });
    audit(req, 'transition', 'sample_request', s.id, `Sample request ${s.ref}: ${s.status} → ${b.to}`, { status: s.status }, ch);
    const link = `/catalogue/samples?id=${s.ref}`;
    const base = { group: 'samples', link, entity: 'sample_request', entityId: s.id, exclude: req.user.id };
    const title = {
      approved: `Sample request ${s.ref} approved`, declined: `Sample request ${s.ref} declined`, dispatched: `Sample request ${s.ref} dispatched`,
      delivered: `Sample request ${s.ref} delivered — please give feedback`, cancelled: `Sample request ${s.ref} cancelled`,
      feedback_received: `Feedback received on sample request ${s.ref}`, closed: `Sample request ${s.ref} closed`,
    }[b.to];
    if (['approved', 'declined', 'dispatched', 'delivered'].includes(b.to)) notify([s.user_id], { ...base, type: `sample_${b.to}`, title, detail: comment, dedupeKey: `sample:${s.ref}:${b.to}` });
    if (['cancelled', 'feedback_received'].includes(b.to)) {
      notify({ roles: ['zeus_am'] }, { ...base, type: `sample_${b.to}`, title, detail: comment, dedupeKey: `sample:${s.ref}:${b.to}` });
      if (b.to === 'feedback_received' && s.npd_project_id) {
        const followers = all("SELECT user_id FROM followers WHERE entity = 'npd' AND entity_id = ?", s.npd_project_id).map(r => r.user_id);
        notify(followers, { ...base, type: 'sample_feedback_received', title, detail: comment, dedupeKey: `sample:${s.ref}:fb:npd` });
      }
    }
  });
  return sampleDetail(req, ref);
}

export function addComment(req, ref) {
  const b = parse(z.object({ body: z.string().trim().min(1, 'Write a message').max(4000), internal: z.boolean().optional() }), req.body);
  const s = loadVisible(req, ref);
  const internal = req.user.org === 'zeus' && !!b.internal;
  insert('comments', { entity: 'sample_request', entity_id: s.id, user_id: req.user.id, internal: internal ? 1 : 0, body: b.body, created_at: nowIso() });
  audit(req, 'comment', 'sample_request', s.id, `Message on ${s.ref}`);
  if (!internal) {
    const to = req.user.id === s.user_id ? { roles: ['zeus_am'] } : [s.user_id];
    notify(to, { type: 'sample_message', group: 'samples', title: `New message on sample request ${s.ref}`, detail: b.body.slice(0, 140),
      link: `/catalogue/samples?id=${s.ref}`, entity: 'sample_request', entityId: s.id, exclude: req.user.id });
  }
  return sampleDetail(req, ref);
}

/** Pre-fill for the dialog (CAT-070): the user's last delivery address. */
export function lastDelivery(req) {
  const s = get('SELECT * FROM sample_requests WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT 1', req.user.id);
  const u = req.user;
  return {
    delivery: s ? { contactName: s.contact_name, company: s.company, address1: s.address1, address2: s.address2, city: s.city, postcode: s.postcode, country: s.country, phone: s.phone }
      : { contactName: `${u.first_name} ${u.last_name}`, company: u.org === 'zeus' ? 'Zeus Packaging' : 'Circle K', address1: '', address2: '', city: '', postcode: '', country: '', phone: u.phone || '' },
    market: s?.market_code || (scopeOf(req).length === 1 ? scopeOf(req)[0] : null),
    minNeededBy: addWorkingDays(today(), 5), purposes: PURPOSES, maxItems: MAX_ITEMS, maxQty: MAX_QTY,
  };
}
