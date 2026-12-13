// Packaging reduction initiatives (SUS-030..032). Saving € only for commercial roles.
import { z } from 'zod';
import { all, get, insert, update, nowIso, tx } from '../../db.js';
import { parse, notFound, toMinor, addDays, json } from '../../lib/http.js';
import { seesCommercial } from '../../lib/scope.js';
import { audit, event, eventsFor } from '../../lib/activity.js';
import { INITIATIVE_SQL, initiativeRow, goalProgress, periods, inRange } from './overview.js';
import { deliveredLines, productMap, byProduct } from './footprint.js';
import { PRIOR_WEIGHT } from '../../../seed/world.js';

export const STATUSES = ['proposed', 'approved', 'in_progress', 'delivered', 'stopped'];
export const AREAS = ['Weight reduction', 'Recycled content', 'Material switch', 'Reuse', 'Recyclability', 'Logistics'];

export function listInitiatives(req) {
  const where = []; const params = [];
  if (req.query.status) { where.push('i.status = ?'); params.push(req.query.status); }
  if (req.query.area) { where.push('i.area = ?'); params.push(req.query.area); }
  const items = all(`${INITIATIVE_SQL} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY COALESCE(i.sort, 99), i.id`, ...params).map(r => initiativeRow(req, r));
  const allRows = all('SELECT status, products, tonnes_saved, tco2e_saved, saving_minor FROM initiatives');
  const activeAll = allRows.filter(r => ['delivered', 'in_progress'].includes(r.status));
  const active = activeAll.filter(inRange);
  const zeusWide = activeAll.filter(r => !inRange(r));
  const kpis = {
    tonnesSaved: Math.round(active.reduce((a, r) => a + (r.tonnes_saved || 0), 0)),
    tco2eSaved: Math.round(active.reduce((a, r) => a + (r.tco2e_saved || 0), 0)),
    zeusWideTonnes: Math.round(zeusWide.reduce((a, r) => a + (r.tonnes_saved || 0), 0)),
    // Counts cover every initiative in the table (Circle K range and Zeus-wide), so the KPIs match the rows; Zeus-wide share given separately.
    delivered: allRows.filter(r => r.status === 'delivered').length,
    inProgress: allRows.filter(r => r.status === 'in_progress').length,
    deliveredZeusWide: allRows.filter(r => r.status === 'delivered' && !inRange(r)).length,
    inProgressZeusWide: allRows.filter(r => r.status === 'in_progress' && !inRange(r)).length,
    goal: goalProgress(req, null),
  };
  if (seesCommercial(req)) kpis.savingMinor = active.reduce((a, r) => a + (r.saving_minor || 0), 0);
  return { items, total: items.length, kpis, areas: AREAS, statuses: STATUSES };
}

/** Products of an initiative: stored as JSON array of SKUs (or ids). */
function productsOf(raw) {
  const list = json(raw, []) || [];
  if (!list.length) return [];
  const bySku = list.filter(x => typeof x === 'string'); const byId = list.filter(x => typeof x === 'number');
  return [
    ...(bySku.length ? all(`SELECT id, sku, name, weight_g, material, recycled_pct, art FROM products WHERE sku IN (${bySku.map(() => '?').join(',')})`, ...bySku) : []),
    ...(byId.length ? all(`SELECT id, sku, name, weight_g, material, recycled_pct, art FROM products WHERE id IN (${byId.map(() => '?').join(',')})`, ...byId) : []),
  ];
}

export function getInitiative(req, id) {
  const r = get(`${INITIATIVE_SQL} WHERE i.id = ?`, Number(id));
  if (!r) throw notFound();
  const base = initiativeRow(req, r);
  // Impact calculation (SUS-032): units per year × change per unit, from the latest 12 months of deliveries.
  const pr = periods({ ...req, query: { ...req.query, range: '12m', from: undefined, to: undefined } });
  const pm = productMap();
  const fps = byProduct(deliveredLines(req, addDays(`${+pr.cutoff.slice(0, 4) - 1}${pr.cutoff.slice(4)}`, 1), pr.cutoff, {}), pm);
  const products = productsOf(r.products).map(p => {
    const units = fps[p.id]?.units || 0;
    const prior = PRIOR_WEIGHT[p.sku];
    const deltaG = prior != null ? prior - p.weight_g : null;
    return { id: p.id, sku: p.sku, name: p.name, art: p.art, material: p.material, weightG: p.weight_g, priorWeightG: prior ?? null,
      recycledPct: p.recycled_pct, unitsPerYear: units, tonnesPerYear: deltaG != null ? Math.round((units * deltaG) / 1e6 * 10) / 10 : null };
  });
  const computedTonnes = products.some(p => p.tonnesPerYear != null) ? Math.round(products.reduce((a, p) => a + (p.tonnesPerYear || 0), 0) * 10) / 10 : null;
  const savings = seesCommercial(req) ? all('SELECT id, title, status, annual_minor, delivered_minor, currency FROM savings WHERE initiative_id = ?', r.id)
    .map(s => ({ id: s.id, title: s.title, status: s.status, annual: { amount: (s.annual_minor || 0) / 100, currency: s.currency || 'EUR' }, delivered: { amount: (s.delivered_minor || 0) / 100, currency: s.currency || 'EUR' } })) : [];
  const pids = products.map(p => p.id);
  const documents = pids.length ? all(`SELECT DISTINCT d.id, d.name, d.type_id AS typeId, v.mime, v.issue_date AS issued FROM documents d
      JOIN document_products dp ON dp.document_id = d.id JOIN document_versions v ON v.id = d.current_version_id
      WHERE dp.product_id IN (${pids.map(() => '?').join(',')}) AND d.type_id IN ('weight-breakdown','recyclability','ppwr-assess','spec')
        AND d.status = 'approved' AND d.visibility = 'all' ORDER BY v.issue_date DESC LIMIT 30`, ...pids)
      .filter((d, i, a) => a.findIndex(x => x.name === d.name) === i).slice(0, 8) : [];
  return { ...base, productDetails: products, computedTonnes, savings, documents, timeline: eventsFor('initiative', r.id), commercial: seesCommercial(req) };
}

const Body = z.object({
  title: z.string().trim().min(3).max(160),
  area: z.enum(AREAS).optional().nullable(),
  description: z.string().max(4000).optional().nullable(),
  changeLabel: z.string().max(120).optional().nullable(),
  impactLabel: z.string().max(160).optional().nullable(),
  tonnesSaved: z.number().min(0).max(100000).optional().nullable(),
  tco2eSaved: z.number().min(0).max(100000).optional().nullable(),
  saving: z.number().min(0).optional().nullable(),
  status: z.enum(STATUSES),
  delivered: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  targetDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  products: z.array(z.string()).max(60).optional(),
  comment: z.string().max(1000).optional(),
});

function toRow(b) {
  const o = {};
  const map = { title: 'title', area: 'area', description: 'description', changeLabel: 'change_label', impactLabel: 'impact_label', tonnesSaved: 'tonnes_saved',
    tco2eSaved: 'tco2e_saved', status: 'status', delivered: 'delivered', targetDate: 'target_date' };
  for (const [k, c] of Object.entries(map)) if (b[k] !== undefined) o[c] = b[k];
  if (b.saving !== undefined) { o.saving_minor = b.saving == null ? null : toMinor(b.saving); o.currency = 'EUR'; }
  if (b.products !== undefined) o.products = JSON.stringify(b.products);
  return o;
}

export function createInitiative(req) {
  const b = parse(Body, req.body);
  return tx(() => {
    const row = toRow(b);
    if (!seesCommercial(req)) { delete row.saving_minor; delete row.currency; }
    const id = insert('initiatives', { ...row, owner_id: req.user.id, created_at: nowIso(), updated_at: nowIso() });
    event('initiative', id, { to: b.status, comment: b.comment || 'Initiative created', userId: req.user.id });
    audit(req, 'create', 'initiative', id, b.title, null, row);
    return getInitiative(req, id);
  });
}

export function updateInitiative(req, id) {
  const before = get('SELECT * FROM initiatives WHERE id = ?', Number(id));
  if (!before) throw notFound();
  const b = parse(Body.partial().extend({ title: z.string().trim().min(3).max(160).optional() }), req.body);
  return tx(() => {
    const row = toRow(b);
    if (!seesCommercial(req)) { delete row.saving_minor; delete row.currency; }
    if (row.status === 'delivered' && !row.delivered && !before.delivered) row.delivered = nowIso().slice(0, 10);
    update('initiatives', before.id, { ...row, updated_at: nowIso() });
    if (row.status && row.status !== before.status) event('initiative', before.id, { from: before.status, to: row.status, comment: b.comment || null, userId: req.user.id });
    else event('initiative', before.id, { kind: 'edit', comment: b.comment || 'Details updated', userId: req.user.id });
    audit(req, 'update', 'initiative', before.id, before.title, before, row);
    return getInitiative(req, before.id);
  });
}

const CredBody = z.object({
  name: z.string().trim().min(2).max(120).optional(), description: z.string().max(240).optional().nullable(),
  statusLabel: z.string().max(60).optional(), status: z.string().max(40).optional(), validUntil: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  documentId: z.number().int().optional().nullable(),
});
export function updateCredential(req, id) {
  const before = get('SELECT * FROM credentials WHERE id = ?', Number(id));
  if (!before) throw notFound();
  const b = parse(CredBody, req.body);
  const row = {};
  for (const [k, c] of Object.entries({ name: 'name', description: 'description', statusLabel: 'status_label', status: 'status', validUntil: 'valid_until', documentId: 'document_id' })) if (b[k] !== undefined) row[c] = b[k];
  if (row.document_id && !get('SELECT id FROM documents WHERE id = ?', row.document_id)) throw notFound('Document not found.');
  update('credentials', before.id, row);
  audit(req, 'update', 'credential', before.id, before.name, before, row);
  return get('SELECT * FROM credentials WHERE id = ?', before.id);
}
