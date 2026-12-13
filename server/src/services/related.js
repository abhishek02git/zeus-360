// Related records for the "Related" card (UI-FLOW-AND-NAVIGATION.md 3.7). Read-only; every group applies market scope,
// the visibility rules of its own list and the user's section permissions. At most 5 items per group plus a total.
import { all, get } from '../db.js';
import { notFound } from '../lib/http.js';
import { marketFilter, seesCommercial } from '../lib/scope.js';
import { can } from '../auth/permissions.js';
import { shipmentWhere } from './kpi.js';
import { batchScope } from './quality/common.js';
import { enquiryVisibility } from './platform/enquiries.js';
import { visibilitySql as docVisibility } from './documents/access.js';
import { regulationByCode, mapFor, TYPE_REG, slug } from './compliance/common.js';
import { productVisible } from './catalogue/common.js';
import { json } from '../lib/http.js';

const LIMIT = 5;
const e = v => encodeURIComponent(String(v ?? ''));
const isZeus = req => req.user.org === 'zeus';
const sec = (req, s) => can(req.user, `section.${s}`);
const inl = (col, vals) => vals.length ? { sql: `${col} IN (${vals.map(() => '?').join(',')})`, params: vals } : { sql: '1 = 0', params: [] };
const markets = req => marketFilter(req).markets;

/** Build one group from a full row list (already scoped). */
function group(key, label, rows, map, allTo) {
  if (!rows.length) return null;
  return { key, label, total: rows.length, ...(allTo ? { allTo } : {}), items: rows.slice(0, LIMIT).map(map) };
}

// ───────── scoped finders (each returns full row lists) ─────────
function ordersWhere(req, alias = 'o') {
  const m = inl(`${alias}.market_code`, markets(req));
  return { sql: `${m.sql} AND (${alias}.status <> 'draft' OR ${alias}.created_by = ?)`, params: [...m.params, req.user.id] };
}
function shipWhere(req) { return shipmentWhere({ markets: markets(req) }, 's'); }
function complaintsWhere(req) {
  const m = inl('c.market_code', markets(req));
  return { sql: `${m.sql} AND (c.status <> 'draft' OR c.raised_by = ?)${isZeus(req) ? '' : ' AND (c.internal = 0 OR c.shared = 1)'}`, params: [...m.params, req.user.id] };
}

const fd = d => d ? new Date(`${String(d).slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : null;
const orderItem = o => ({ to: `/supply-chain/orders/${e(o.ref)}`, title: o.ref, sub: [o.wholesaler, fd(o.order_date)].filter(Boolean).join(' · '), status: o.status });
const shipItem = s => ({ to: `/supply-chain/shipments/${e(s.ref)}`, title: s.ref, sub: [s.mode, s.eta && `ETA ${fd(s.eta)}`].filter(Boolean).join(' · '), status: s.delayed ? 'delayed' : s.status });
const batchItem = b => ({ to: `/manufacturing/batches/${e(b.batch)}`, title: b.batch, sub: [b.sku, fd(b.produced)].filter(Boolean).join(' · '), status: b.result });
const complaintItem = c => ({ to: `/complaints/${e(c.ref)}`, title: c.ref, sub: [c.sku || c.product_text, fd(c.raised_at)].filter(Boolean).join(' · '), status: c.status });
const enquiryItem = q => ({ to: `/enquiries/${e(q.ref)}`, title: q.ref, sub: q.subject, status: q.status });
const docItem = d => ({ to: `/documents/${e(d.id)}`, title: d.name, sub: [d.type_name, d.version && `v${String(d.version).replace(/^v/i, '')}`].filter(Boolean).join(' · '), status: d.display_status || d.status });
const productItem = p => ({ to: `/catalogue/products/${e(p.sku)}`, title: p.sku, sub: p.name, status: p.status && !['active', 'approved'].includes(p.status) ? p.status : undefined });
const testItem = t => ({ to: `/testing/results?id=${e(t.id)}`, title: t.test_name || 'Test', sub: [t.sku, fd(t.test_date)].filter(Boolean).join(' · '), status: t.outcome });
const npdItem = n => ({ to: `/innovation/${e(n.ref)}`, title: n.ref, sub: n.title, status: n.stage });

const ORDER_SEL = `SELECT DISTINCT o.id, o.ref, o.status, o.order_date, w.name AS wholesaler FROM orders o LEFT JOIN wholesalers w ON w.id = o.wholesaler_id`;
const SHIP_SEL = 'SELECT DISTINCT s.id, s.ref, s.status, s.delayed, s.mode, s.eta FROM shipments s';
const BATCH_SEL = 'SELECT DISTINCT b.id, b.batch, b.result, b.produced, p.sku FROM batches b JOIN products p ON p.id = b.product_id';
const COMPLAINT_SEL = 'SELECT DISTINCT c.id, c.ref, c.status, c.raised_at, c.product_text, p.sku FROM complaints c LEFT JOIN products p ON p.id = c.product_id';

function ordersBy(req, cond, params) {
  if (!sec(req, 'supply_chain')) return [];
  const w = ordersWhere(req);
  return all(`${ORDER_SEL} WHERE ${cond} AND ${w.sql} ORDER BY o.order_date DESC, o.id DESC`, ...params, ...w.params);
}
function shipmentsBy(req, cond, params) {
  if (!sec(req, 'supply_chain')) return [];
  const w = shipWhere(req);
  return all(`${SHIP_SEL} WHERE ${cond} AND ${w.sql} ORDER BY COALESCE(s.departed, s.eta) DESC, s.id DESC`, ...params, ...w.params);
}
function batchesBy(req, cond, params) {
  if (!sec(req, 'manufacturing')) return [];
  const sc = batchScope(req);
  return all(`${BATCH_SEL} WHERE ${cond} AND ${sc.sql} ORDER BY b.produced DESC, b.id DESC`, ...params, ...sc.params);
}
function complaintsBy(req, cond, params) {
  if (!sec(req, 'complaints')) return [];
  const w = complaintsWhere(req);
  return all(`${COMPLAINT_SEL} WHERE ${cond} AND ${w.sql} ORDER BY c.raised_at DESC, c.id DESC`, ...params, ...w.params);
}
function enquiriesBy(req, type, id) {
  if (!sec(req, 'enquiries')) return [];
  const v = enquiryVisibility(req, 'e');
  return all(`SELECT e.ref, e.subject, e.status FROM enquiries e WHERE e.context_type = ? AND e.context_id = ? AND ${v.sql} ORDER BY e.created_at DESC`, type, String(id), ...v.params);
}
function docsBy(req, cond, params) {
  if (!sec(req, 'documents')) return [];
  const v = docVisibility(req);
  return all(`SELECT d.id, d.name, d.status, t.name AS type_name, dv.version FROM documents d JOIN doc_types t ON t.id = d.type_id
    LEFT JOIN document_versions dv ON dv.id = d.current_version_id WHERE ${cond} AND ${v.sql} ORDER BY d.name`, ...params, ...v.params);
}
function testsBy(req, cond, params) {
  if (!sec(req, 'testing')) return [];
  return all(`SELECT t.id, t.outcome, t.test_date, tt.name AS test_name, p.sku FROM tests t JOIN products p ON p.id = t.product_id LEFT JOIN test_types tt ON tt.id = t.test_type_id
    WHERE ${cond} ${isZeus(req) ? '' : 'AND t.visible_to_customer = 1'} ORDER BY t.test_date DESC, t.id DESC`, ...params);
}
function productsBy(req, cond, params) {
  if (!sec(req, 'catalogue')) return [];
  const m = inl('pm.market_code', markets(req));
  return all(`SELECT DISTINCT p.id, p.sku, p.name, p.status FROM products p WHERE ${cond}
    AND EXISTS (SELECT 1 FROM product_markets pm WHERE pm.product_id = p.id AND ${m.sql}) ORDER BY p.sku`, ...params, ...m.params);
}
function npdVisible(req, n) {
  const m = json(n.markets, []);
  if (!m?.length) return true;
  return m.some(x => markets(req).includes(x));
}
function npdBy(req, cond, params) {
  if (!sec(req, 'innovation')) return [];
  return all(`SELECT DISTINCT n.id, n.ref, n.title, n.stage, n.markets FROM npd_projects n WHERE ${cond} ORDER BY n.ref DESC`, ...params).filter(n => npdVisible(req, n));
}

// ───────── per entity ─────────
function forOrder(req, ref) {
  const o = get('SELECT * FROM orders o WHERE o.ref = ?', String(ref));
  const w = ordersWhere(req);
  if (!o || !get(`SELECT 1 x FROM orders o WHERE o.id = ? AND ${w.sql}`, o.id, ...w.params)) throw notFound();
  const ships = shipmentsBy(req, 's.id IN (SELECT shipment_id FROM order_shipments WHERE order_id = ?)', [o.id]);
  const shipIds = ships.map(s => s.id); const si = inl('si.shipment_id', shipIds);
  return [
    group('shipments', 'Shipments', ships, shipItem, `/supply-chain/shipments?order=${e(o.ref)}`),
    group('batches', 'Batches', batchesBy(req, `b.id IN (SELECT si.batch_id FROM shipment_items si WHERE ${si.sql}) AND b.product_id IN (SELECT product_id FROM order_lines WHERE order_id = ?)`, [...si.params, o.id]), batchItem),
    group('complaints', 'Complaints', complaintsBy(req, 'c.order_id = ?', [o.id]), complaintItem, `/complaints?order=${e(o.ref)}`),
    group('enquiries', 'Enquiries', enquiriesBy(req, 'order', o.ref), enquiryItem),
  ];
}

function forShipment(req, ref) {
  const w = shipWhere(req);
  const s = get(`SELECT s.* FROM shipments s WHERE s.ref = ? AND ${w.sql}`, String(ref), ...w.params);
  if (!s) throw notFound();
  const orders = ordersBy(req, 'o.id IN (SELECT order_id FROM order_shipments WHERE shipment_id = ?)', [s.id]);
  const batches = batchesBy(req, 'b.id IN (SELECT batch_id FROM shipment_items WHERE shipment_id = ?)', [s.id]);
  const bi = inl('c.batch_id', batches.map(b => b.id)); const oi = inl('c.order_id', orders.map(o => o.id));
  return [
    group('orders', 'Orders', orders, orderItem),
    group('batches', 'Batches', batches, batchItem),
    group('complaints', 'Complaints', complaintsBy(req, `(${bi.sql} OR ${oi.sql})`, [...bi.params, ...oi.params]), complaintItem),
    group('enquiries', 'Enquiries', enquiriesBy(req, 'shipment', s.ref), enquiryItem),
  ];
}

function forBatch(req, code) {
  const sc = batchScope(req);
  const b = get(`SELECT b.* FROM batches b WHERE (b.batch = ? COLLATE NOCASE OR b.id = ?) AND ${sc.sql}`, String(code), Number(code) || -1, ...sc.params);
  if (!b) throw notFound();
  const p = get('SELECT id, sku, name, status FROM products WHERE id = ?', b.product_id);
  const site = b.site_id ? get('SELECT id, code, display_name, name, status FROM sites WHERE id = ?', b.site_id) : null;
  const ships = shipmentsBy(req, 's.id IN (SELECT shipment_id FROM shipment_items WHERE batch_id = ?)', [b.id]);
  const si = inl('x.shipment_id', ships.map(s => s.id));
  return [
    p && sec(req, 'catalogue') ? group('product', 'Product', [p], productItem) : null,
    site ? group('site', 'Site', [site], s => ({ to: `/manufacturing/sites/${e(s.id)}`, title: s.display_name || s.name, sub: s.code })) : null,
    group('shipments', 'Shipments', ships, shipItem, `/supply-chain/shipments?batch=${e(b.batch)}`),
    group('orders', 'Orders', ordersBy(req, `o.id IN (SELECT x.order_id FROM order_shipments x WHERE ${si.sql})`, si.params), orderItem, `/supply-chain/orders?batch=${e(b.batch)}`),
    group('complaints', 'Complaints', complaintsBy(req, '(c.batch_id = ? OR c.batch_code = ?)', [b.id, b.batch]), complaintItem, `/complaints?batch=${e(b.batch)}`),
    group('tests', 'Test results', testsBy(req, 't.product_id = ?', [b.product_id]), testItem, p ? `/testing/results?sku=${e(p.sku)}` : undefined),
    b.coa_document_id ? group('documents', 'Documents', docsBy(req, 'd.id = ?', [b.coa_document_id]), docItem) : null,
  ];
}

function forSite(req, id) {
  const s = get('SELECT * FROM sites WHERE id = ? OR code = ?', Number(id) || -1, String(id));
  if (!s) throw notFound();
  const audits = sec(req, 'manufacturing') ? all('SELECT a.id, a.audit_type, a.audit_date, a.next_due, a.status, a.result FROM audits a WHERE a.site_id = ? ORDER BY COALESCE(a.audit_date, a.next_due) DESC', s.id) : [];
  return [
    group('batches', 'Batches', batchesBy(req, 'b.site_id = ?', [s.id]), batchItem, `/manufacturing/batches?site=${e(s.id)}`),
    group('audits', 'Audits', audits, a => ({ to: `/manufacturing/audits?id=${e(a.id)}`, title: `${a.audit_type} audit`, sub: fd(a.audit_date) || (a.next_due && `Due ${fd(a.next_due)}`), status: a.result || a.status }), `/manufacturing/audits?site=${e(s.id)}`),
    group('documents', 'Documents', docsBy(req, 'd.id IN (SELECT document_id FROM site_certifications WHERE site_id = ? AND document_id IS NOT NULL)', [s.id]), docItem),
    group('products', 'Products', productsBy(req, 'p.site_id = ?', [s.id]), productItem),
  ];
}

function forProduct(req, sku) {
  const p = get('SELECT * FROM products WHERE sku = ?', String(sku));
  if (!p || !productVisible(req, p)) throw notFound();
  const regs = sec(req, 'compliance') ? all(`SELECT r.code, r.short_name, r.name, pr.status FROM product_regulations pr JOIN regulations r ON r.id = pr.regulation_id
    WHERE pr.product_id = ? ORDER BY r.sort, r.id`, p.id) : [];
  const notices = sec(req, 'commercial') && seesCommercial(req)
    ? all(`SELECT DISTINCT n.ref, n.title, n.status, n.effective FROM price_notices n JOIN price_notice_lines l ON l.notice_id = n.id
      WHERE l.product_id = ? ${can(req.user, 'prices.publish') ? '' : "AND n.status <> 'draft'"} ORDER BY COALESCE(n.issued_at, n.created_at) DESC`, p.id) : [];
  return [
    group('orders', 'Open orders', ordersBy(req, `o.status IN ('submitted','confirmed','in_production','dispatched','on_hold') AND EXISTS (SELECT 1 FROM order_lines l WHERE l.order_id = o.id AND l.product_id = ?)`, [p.id]), orderItem, `/supply-chain/orders?sku=${e(p.sku)}`),
    group('shipments', 'Shipments in transit', shipmentsBy(req, `s.status IN ('departed','in_transit','at_port','customs') AND EXISTS (SELECT 1 FROM shipment_items si WHERE si.shipment_id = s.id AND si.product_id = ?)`, [p.id]), shipItem, `/supply-chain/shipments?sku=${e(p.sku)}&status=in_transit`),
    group('batches', 'Batches', batchesBy(req, 'b.product_id = ?', [p.id]), batchItem, `/manufacturing/batches?sku=${e(p.sku)}`),
    group('complaints', 'Complaints', complaintsBy(req, 'c.product_id = ?', [p.id]), complaintItem, `/complaints?sku=${e(p.sku)}&view=all`),
    group('tests', 'Test results', testsBy(req, 't.product_id = ?', [p.id]), testItem, `/testing/results?sku=${e(p.sku)}`),
    group('regulations', 'Regulations', regs, r => ({ to: `/compliance/regulations/${e(r.code)}`, title: r.short_name || r.code, sub: r.name, status: r.status })),
    group('documents', 'Documents', docsBy(req, 'd.id IN (SELECT document_id FROM document_products WHERE product_id = ?)', [p.id]), docItem, `/documents/browse?sku=${e(p.sku)}`),
    group('npd', 'NPD projects', npdBy(req, '(n.product_id = ? OR n.id IN (SELECT project_id FROM npd_project_products WHERE product_id = ?))', [p.id, p.id]), npdItem),
    group('notices', 'Price notices', notices, n => ({ to: `/commercial/notices?ref=${e(n.ref)}`, title: n.ref, sub: n.title, status: n.status }), `/commercial/notices?sku=${e(p.sku)}`),
  ];
}

function forComplaint(req, ref) {
  const w = complaintsWhere(req);
  const c = get(`SELECT c.* FROM complaints c WHERE (c.ref = ? OR c.id = ?) AND ${w.sql}`, String(ref), Number(ref) || -1, ...w.params);
  if (!c) throw notFound();
  const p = c.product_id ? get('SELECT id, sku, name, status FROM products WHERE id = ?', c.product_id) : null;
  const batchId = c.batch_id || (c.batch_code ? get('SELECT id FROM batches WHERE batch = ? COLLATE NOCASE', c.batch_code)?.id : null);
  const batches = batchId ? batchesBy(req, 'b.id = ?', [batchId]) : [];
  const orders = c.order_id ? ordersBy(req, 'o.id = ?', [c.order_id]) : [];
  // The shipment that carried the batch to the complaint's market (else the order's shipments).
  let ships = batchId && c.order_id ? shipmentsBy(req, 's.id IN (SELECT shipment_id FROM shipment_items WHERE batch_id = ?) AND s.id IN (SELECT shipment_id FROM order_shipments WHERE order_id = ?)', [batchId, c.order_id]) : [];
  if (!ships.length && batchId) ships = shipmentsBy(req, 's.id IN (SELECT shipment_id FROM shipment_items WHERE batch_id = ?) AND s.market_code = ?', [batchId, c.market_code])
    .filter(s => !s.eta || !c.raised_at || s.eta <= c.raised_at.slice(0, 10)).slice(0, 1);
  if (!ships.length && c.order_id) ships = shipmentsBy(req, 's.id IN (SELECT shipment_id FROM order_shipments WHERE order_id = ?)', [c.order_id]);
  const linkCond = []; const lp = [];
  if (batchId) { linkCond.push('c.batch_id = ?'); lp.push(batchId); }
  if (c.product_id) { linkCond.push('c.product_id = ?'); lp.push(c.product_id); }
  const linked = linkCond.length ? complaintsBy(req, `c.id <> ? AND c.status NOT IN ('draft','withdrawn') AND (${linkCond.join(' OR ')})`, [c.id, ...lp]) : [];
  return [
    p && sec(req, 'catalogue') ? group('product', 'Product', [p], productItem) : null,
    group('batch', 'Batch', batches, batchItem),
    group('order', 'Order', orders, orderItem),
    group('shipment', 'Shipment', ships, shipItem),
    group('complaints', 'Linked complaints', linked, complaintItem, p ? `/complaints?sku=${e(p.sku)}&view=all` : undefined),
    group('enquiries', 'Enquiries', enquiriesBy(req, 'complaint', c.ref), enquiryItem),
  ];
}

function forDocument(req, id) {
  const v = docVisibility(req);
  const d = get(`SELECT d.* FROM documents d WHERE d.id = ? AND ${v.sql}`, Number(id) || -1, ...v.params);
  if (!d) throw notFound();
  const regSlug = TYPE_REG[d.type_id];
  const regs = sec(req, 'compliance') ? all('SELECT DISTINCT r.id, r.code, r.short_name, r.name, r.status FROM regulations r ORDER BY r.sort, r.id')
    .filter(r => slug(r.code) === regSlug || get('SELECT 1 x FROM product_regulations WHERE regulation_id = ? AND document_id = ?', r.id, d.id)) : [];
  const sites = sec(req, 'manufacturing') ? all('SELECT DISTINCT s.id, s.code, s.display_name, s.name FROM site_certifications sc JOIN sites s ON s.id = sc.site_id WHERE sc.document_id = ?', d.id) : [];
  return [
    group('products', 'Products', productsBy(req, 'p.id IN (SELECT product_id FROM document_products WHERE document_id = ?)', [d.id]), productItem),
    group('regulations', 'Regulations', regs, r => ({ to: `/compliance/regulations/${e(r.code)}`, title: r.short_name || r.code, sub: r.name, status: r.status })),
    group('sites', 'Sites', sites, s => ({ to: `/manufacturing/sites/${e(s.id)}`, title: s.display_name || s.name, sub: s.code })),
    group('batches', 'Batches', batchesBy(req, 'b.coa_document_id = ?', [d.id]), batchItem),
    group('npd', 'NPD projects', npdBy(req, `(n.id IN (SELECT project_id FROM npd_trials WHERE document_id = ?) OR n.id IN (SELECT g.project_id FROM npd_gate_items i JOIN npd_gates g ON g.id = i.gate_id WHERE i.evidence_document_id = ?))`, [d.id, d.id]), npdItem),
  ];
}

function forRegulation(req, code) {
  const r = regulationByCode(code);
  if (!r) throw notFound();
  const map = mapFor(r.code);
  const ms = inl('pm.market_code', markets(req));
  const products = sec(req, 'catalogue') ? all(`SELECT p.id, p.sku, p.name, pr.status FROM product_regulations pr JOIN products p ON p.id = pr.product_id
    WHERE pr.regulation_id = ? AND pr.status <> 'not_applicable' AND p.status <> 'discontinued'
      AND EXISTS (SELECT 1 FROM product_markets pm WHERE pm.product_id = p.id AND ${ms.sql}) ORDER BY p.sku`, r.id, ...ms.params) : [];
  const docCond = [`d.id IN (SELECT document_id FROM product_regulations WHERE regulation_id = ? AND document_id IS NOT NULL)`]; const dp = [r.id];
  if (map.types.length) { docCond.push(`d.type_id IN (${map.types.map(() => '?').join(',')})`); dp.push(...map.types); }
  const updates = sec(req, 'compliance') ? all('SELECT u.id, u.title, u.status, u.published, u.effective FROM reg_updates u WHERE u.regulation_id = ? ORDER BY COALESCE(u.published, u.created_at) DESC', r.id)
    .filter(u => isZeus(req) || u.status !== 'draft') : [];
  return [
    group('products', 'Products in scope', products, p => ({ to: `/catalogue/products/${e(p.sku)}?tab=compliance`, title: p.sku, sub: p.name, status: p.status }), `/compliance/matrix?regulation=${e(r.code)}`),
    group('documents', 'Documents', docsBy(req, `(${docCond.join(' OR ')})`, dp), docItem, `/documents/browse?regulation=${e(r.code)}`),
    group('updates', 'Updates', updates, u => ({ to: `/compliance/updates?id=${e(u.id)}`, title: u.title, sub: u.effective ? `Effective ${fd(u.effective)}` : fd(u.published), status: u.status }), `/compliance/updates?regulation=${e(r.code)}`),
    group('enquiries', 'Enquiries', enquiriesBy(req, 'regulation', r.code), enquiryItem),
  ];
}

function forNpd(req, ref) {
  const n = get('SELECT * FROM npd_projects WHERE ref = ?', String(ref));
  if (!n || !npdVisible(req, n)) throw notFound();
  const sm = inl('s.market_code', markets(req));
  const own = !isZeus(req) && req.user.role !== 'ck_category';
  const samples = sec(req, 'catalogue') ? all(`SELECT s.id, s.ref, s.status, s.purpose, s.created_at FROM sample_requests s WHERE s.npd_project_id = ? AND ${sm.sql} ${own ? 'AND s.user_id = ?' : ''} ORDER BY s.created_at DESC`,
    n.id, ...sm.params, ...(own ? [req.user.id] : [])) : [];
  const initiatives = sec(req, 'sustainability') ? all('SELECT id, title, status, area FROM initiatives WHERE npd_project_id = ?', n.id) : [];
  const savings = sec(req, 'commercial') && seesCommercial(req) ? all('SELECT id, title, status, kind FROM savings WHERE npd_project_id = ?', n.id) : [];
  return [
    group('products', 'Products', productsBy(req, '(p.id = ? OR p.id IN (SELECT product_id FROM npd_project_products WHERE project_id = ?))', [n.product_id || -1, n.id]), productItem),
    group('samples', 'Sample requests', samples, s => ({ to: `/catalogue/samples?id=${e(s.ref)}`, title: s.ref, sub: s.purpose, status: s.status })),
    group('initiative', 'Initiative', initiatives, i => ({ to: `/sustainability/initiatives?id=${e(i.id)}`, title: i.title, sub: i.area, status: i.status })),
    group('saving', 'Saving', savings, s => ({ to: `/commercial/savings?id=${e(s.id)}`, title: s.title, sub: s.kind, status: s.status })),
    group('documents', 'Documents', docsBy(req, `d.id IN (SELECT t.document_id FROM npd_trials t WHERE t.project_id = ? AND t.document_id IS NOT NULL UNION SELECT i.evidence_document_id FROM npd_gate_items i JOIN npd_gates g ON g.id = i.gate_id WHERE g.project_id = ? AND i.evidence_document_id IS NOT NULL)`, [n.id, n.id]), docItem),
  ];
}

const ENTITIES = {
  order: { section: 'supply_chain', fn: forOrder },
  shipment: { section: 'supply_chain', fn: forShipment },
  batch: { section: 'manufacturing', fn: forBatch },
  site: { section: 'manufacturing', fn: forSite },
  product: { section: 'catalogue', fn: forProduct },
  complaint: { section: 'complaints', fn: forComplaint },
  document: { section: 'documents', fn: forDocument },
  regulation: { section: 'compliance', fn: forRegulation },
  npd: { section: 'innovation', fn: forNpd },
};
export const RELATED_ENTITIES = ENTITIES;

export function related(req, entity, id) {
  const def = ENTITIES[entity];
  if (!def) throw notFound('Unknown record type.');
  return { entity, id: String(id), groups: def.fn(req, id).filter(Boolean) };
}
