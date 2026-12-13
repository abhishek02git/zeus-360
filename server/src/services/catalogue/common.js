// Catalogue shared queries: product filters, summaries, document visibility, checks (spec 4.5, 6.5.4).
import { all, get } from '../../db.js';
import { json, today, addDays } from '../../lib/http.js';
import { userMarkets, seesCommercial } from '../../lib/scope.js';
import { computeChecks, CHECK_DOC, CHECK_LABELS } from '../../lib/compliance.js';

export const CHECK_ORDER = ['food_contact_doc', 'ppwr', 'eudr', 'epr', 'pfas_bpa', 'factory_qc', 'independent_tests', 'zeus_trace'];
export { CHECK_LABELS, CHECK_DOC };

export const MATERIAL_GROUPS = {
  paper_board: 'Paper & Board', plastic: 'Plastic (PP/PET/rPET)', compostable: 'Compostable (D2E)', wood: 'Wood', other: 'Other (Foil, etc.)',
};
export const STATUS_LABELS = { approved: 'Approved', review_required: 'Review required', in_development: 'In development', discontinued: 'Discontinued' };

/** "PS (Polystyrene)" → "PS"; keeps short qualifiers such as "Paper (DW)" or "PET (≥50% recycled)". */
export function shortMaterial(m) {
  if (!m) return null;
  const x = /^(.+?)\s*\(([A-Za-z ]+)\)$/.exec(m);
  return x && x[2].length > 4 ? x[1] : m;
}

/** The user's market scope (codes). */
export const scopeOf = req => req.scope || (req.scope = userMarkets(req.user));

/** Requested market if in scope (else none), or the whole scope — same rule as lib/scope marketFilter. */
export function effectiveMarkets(req, market) {
  const scope = scopeOf(req);
  if (market && market !== 'ALL') return scope.includes(market) ? [market] : [];
  return scope;
}

/**
 * WHERE clause for the product list (CAT-010..013, CAT-020): q, zone ('unassigned' for reference range), category,
 * family, material (group id or 'to_confirm'), status, market (product_markets within scope), favourites=1.
 * `opts.zonesOnly` excludes reference-range products (zones page).
 */
export function productWhere(req, query = req.query, opts = {}) {
  const w = []; const p = [];
  // Market scope: a product is visible when it is listed in at least one market of the effective filter.
  const markets = effectiveMarkets(req, query.market);
  if (!markets.length) w.push('1 = 0');
  else { w.push(`EXISTS (SELECT 1 FROM product_markets pm WHERE pm.product_id = p.id AND pm.market_code IN (${markets.map(() => '?').join(',')}))`); p.push(...markets); }
  if (opts.zonesOnly) w.push("p.range_status = 'core' AND p.zone_id IS NOT NULL");
  if (query.zone) { if (query.zone === 'unassigned') w.push('p.zone_id IS NULL'); else { w.push('p.zone_id = ?'); p.push(query.zone); } }
  if (query.category) { w.push('p.category_id = ?'); p.push(query.category); }
  if (query.family) { w.push('p.family_id = ?'); p.push(query.family); }
  if (query.material) { if (query.material === 'to_confirm') w.push('p.material_group IS NULL'); else { w.push('p.material_group = ?'); p.push(query.material); } }
  if (query.status) { w.push('p.status = ?'); p.push(query.status); }
  if (query.sku) { w.push('p.sku IN (' + String(query.sku).split(',').map(() => '?').join(',') + ')'); p.push(...String(query.sku).split(',')); }
  if (query.q) {
    const like = `%${String(query.q).trim().toLowerCase()}%`;
    w.push(`(LOWER(p.sku) LIKE ? OR LOWER(p.name) LIKE ? OR LOWER(COALESCE(p.tile_label,'')) LIKE ? OR LOWER(COALESCE(p.description,'')) LIKE ?
      OR LOWER(COALESCE(p.application,'')) LIKE ? OR LOWER(COALESCE(p.material,'')) LIKE ? OR LOWER(COALESCE(p.category_label,'')) LIKE ?)`);
    p.push(like, like, like, like, like, like, like);
  }
  if (query.favourites === '1' || query.favourites === true) { w.push('EXISTS (SELECT 1 FROM favourites f WHERE f.product_id = p.id AND f.user_id = ?)'); p.push(req.user.id); }
  return { sql: w.length ? w.join(' AND ') : '1 = 1', params: p };
}

/** Base SELECT with zone, category and family names. */
export const PRODUCT_SELECT = `SELECT p.*, z.name AS zone_name, z.sort AS zone_sort, c.name AS category_name, c.shape_class, f.name AS family_name
  FROM products p LEFT JOIN zones z ON z.id = p.zone_id LEFT JOIN product_categories c ON c.id = p.category_id LEFT JOIN families f ON f.id = p.family_id`;

export const PRODUCT_SORTS = {
  name: 'p.name COLLATE NOCASE', sku: 'p.sku', zone: "COALESCE(z.sort, 99), p.name COLLATE NOCASE", updated: 'p.updated_at DESC, p.name COLLATE NOCASE',
};

export function favouriteSet(userId) {
  return new Set(all('SELECT product_id FROM favourites WHERE user_id = ?', userId).map(r => r.product_id));
}

/** ProductSummary (6.5.4). */
export function summary(p, favs) {
  return {
    id: p.id, sku: p.sku, name: p.name, tileLabel: p.tile_label || p.name, description: p.description,
    zoneId: p.zone_id, zoneName: p.zone_name || null, categoryId: p.category_id, categoryName: p.category_name || null,
    familyId: p.family_id, application: p.application, categoryLabel: p.category_label,
    material: p.material, materialShort: shortMaterial(p.material), materialGroup: p.material_group,
    materialGroupName: MATERIAL_GROUPS[p.material_group] || null,
    status: p.status, statusLabel: STATUS_LABELS[p.status], rangeStatus: p.range_status, art: p.art,
    favourite: favs ? favs.has(p.id) : false, skuProvisional: !!p.sku_provisional, updatedAt: p.updated_at,
  };
}

/** Document visibility for the user (DOC rules): archived hidden; Circle K sees approved only; commercial and Zeus-internal gated;
 * category_access 'none' for the role; document markets must overlap the user's scope. */
export function docVisibility(req, a = 'd') {
  const w = [`${a}.status <> 'archived'`]; const p = [];
  const zeus = req.user.org === 'zeus';
  if (!zeus) w.push(`${a}.status = 'approved'`, `${a}.visibility <> 'zeus_internal'`);
  if (!seesCommercial(req)) w.push(`${a}.visibility <> 'commercial'`, `NOT EXISTS (SELECT 1 FROM doc_categories dc WHERE dc.id = ${a}.category_id AND dc.commercial = 1)`);
  w.push(`NOT EXISTS (SELECT 1 FROM category_access ca WHERE ca.category_id = ${a}.category_id AND ca.role = ? AND ca.level = 'none')`); p.push(req.user.role);
  const scope = scopeOf(req);
  w.push(`(${a}.markets IS NULL OR ${a}.markets IN ('', '[]') OR EXISTS (SELECT 1 FROM json_each(${a}.markets) j WHERE j.value IN (${scope.map(() => '?').join(',') || "''"})))`);
  p.push(...scope);
  return { sql: w.join(' AND '), params: p };
}

/** Documents linked to a product (directly or as all-products documents), visible to the user. */
export function productDocuments(req, productId, { type } = {}) {
  const v = docVisibility(req);
  const rows = all(`SELECT d.id, d.name, d.category_id, dc.name AS category_name, d.type_id, dt.name AS type_name, d.status, d.visibility,
        v.version, v.issue_date, v.expiry_date, v.status AS version_status, v.mime, v.file_name, v.size, v.approved_at,
        au.first_name || ' ' || au.last_name AS approved_by
      FROM documents d
      JOIN document_products dp ON dp.document_id = d.id AND dp.product_id = ?
      LEFT JOIN document_versions v ON v.id = d.current_version_id
      LEFT JOIN doc_categories dc ON dc.id = d.category_id
      LEFT JOIN doc_types dt ON dt.id = d.type_id
      LEFT JOIN users au ON au.id = v.approved_by
      WHERE ${v.sql} ${type ? 'AND d.type_id = ?' : ''}
      ORDER BY dc.sort, dt.priority, d.name`, productId, ...v.params, ...(type ? [type] : []));
  return rows.map(docSummary);
}

export function docSummary(r) {
  return {
    id: r.id, name: r.name, categoryId: r.category_id, categoryName: r.category_name, typeId: r.type_id, typeName: r.type_name,
    version: r.version, issueDate: r.issue_date, expiryDate: r.expiry_date, status: docStatus(r), documentStatus: r.status,
    visibility: r.visibility, mime: r.mime, fileName: r.file_name, size: r.size, approvedAt: r.approved_at, approvedBy: r.approved_by,
  };
}
/** Display status: approved documents show current / expiring / expired from their expiry date. */
function docStatus(r) {
  if (r.status !== 'approved') return r.status;
  if (!r.expiry_date) return 'current';
  const t = today();
  if (r.expiry_date < t) return 'expired';
  return r.expiry_date <= addDays(t, 90) ? 'expiring' : 'current';
}

/**
 * Product checks (CAT-025) with labels and linked document ids. Read from product_checks; when a product has no stored
 * checks yet (before the document seed runs) they are computed on the fly from the evidence (plan OQ-05) without writing.
 */
export function productChecks(req, product) {
  const stored = all('SELECT * FROM product_checks WHERE product_id = ?', product.id);
  let map;
  if (stored.length) map = Object.fromEntries(stored.map(c => [c.check_type, { status: c.status, document_id: c.document_id, note: c.note, reviewed_at: c.reviewed_at }]));
  else map = computeChecks(product);
  const v = docVisibility(req);
  return CHECK_ORDER.map(type => {
    const c = map[type] || { status: 'review_required' };
    const docType = CHECK_DOC[type];
    const documentIds = docType ? all(`SELECT d.id FROM documents d JOIN document_products dp ON dp.document_id = d.id AND dp.product_id = ?
        WHERE d.type_id = ? AND d.status = 'approved' AND ${v.sql} ORDER BY d.id`, product.id, docType, ...v.params).map(r => r.id) : [];
    const documentId = c.document_id && documentIds.includes(c.document_id) ? c.document_id : (documentIds[0] ?? null);
    return { type, label: CHECK_LABELS[type], status: c.status, documentType: docType, documentId, documentIds, note: c.note ?? null, reviewedAt: c.reviewed_at ?? null };
  });
}

export function productBySku(sku) {
  return get(`${PRODUCT_SELECT} WHERE p.sku = ?`, sku);
}

/** Is the product visible to the user (listed in one of the user's markets)? */
export function productVisible(req, p) {
  if (!p) return false;
  const scope = scopeOf(req);
  if (!scope.length) return false;
  return !!get(`SELECT 1 AS x FROM product_markets WHERE product_id = ? AND market_code IN (${scope.map(() => '?').join(',')})`, p.id, ...scope);
}

export const provisional = p => json(p.provisional_fields, []);
