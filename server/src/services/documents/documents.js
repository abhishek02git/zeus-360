// Document Centre service (spec 4.14, 5.4, 6.5.12): register queries, overview, key documents, detail, alerts.
import { all, get } from '../../db.js';
import { today, addDays, daysBetween, json, camel } from '../../lib/http.js';
import { can } from '../../auth/permissions.js';
import { userMarkets } from '../../lib/scope.js';
import { DOC_TYPES } from '../../../seed/world.js';
import { visibilitySql, visibleCategories, canApproveType, canUploadTo, isZeus, thresholds, fourEyes } from './access.js';
import { regulationByCode, mapFor } from '../compliance/common.js';

export const TYPE_SHORT = Object.fromEntries(DOC_TYPES.map(t => [t[0], t[7] || t[1]]));
export const STATUS_GROUPS = ['Specification', 'Compliance', 'Testing', 'Certificates'];

/** Key-document type order (deck slide 5 row order). */
export const KEY_TYPE_ORDER = ['spec', 'tds', 'doc', 'migration', 'pfas-bpa', 'reach', 'ppwr-assess', 'recyclability', 'eudr-statement', 'epr-data',
  'fsc-cert', 'pefc-cert', 'brc-cert', 'iso-cert', 'weight-breakdown', 'carbon', 'perf-test', 'qc-record', 'artwork', 'drawing', 'audit-report', 'coa'];

const safeDate = d => (/^\d{4}-\d{2}-\d{2}$/.test(d) ? d : '1970-01-01');

/** SQL CASE for the displayed status (DOC-040) of a document joined as d with current version v. */
export function displaySql() {
  const t = safeDate(today()); const th = thresholds();
  const a = safeDate(addDays(t, th.action)); const e = safeDate(addDays(t, th.expiring));
  return `CASE WHEN d.status = 'approved' THEN (CASE
      WHEN v.expiry_date IS NOT NULL AND v.expiry_date < '${t}' THEN 'action_required'
      WHEN v.expiry_date IS NOT NULL AND v.expiry_date <= '${a}' AND NOT EXISTS (SELECT 1 FROM document_versions nv WHERE nv.document_id = d.id AND nv.id <> v.id AND nv.status = 'pending') THEN 'action_required'
      WHEN v.expiry_date IS NOT NULL AND v.expiry_date <= '${e}' THEN 'expiring'
      ELSE 'current' END) ELSE d.status END`;
}

/** Base select of visible documents with their current version and displayed status, as a CTE named dv. */
export function baseCte(req, opts = {}) {
  const vis = visibilitySql(req, opts);
  const sql = `WITH dv AS (
    SELECT d.*, v.version, v.issue_date, v.expiry_date, v.mime, v.size, v.file_name, v.sha256, v.approved_at AS version_approved_at,
      v.uploaded_at, v.uploaded_by, ${displaySql()} AS display_status,
      c.name AS category_name, c.status_group, t.name AS type_name, t.priority AS type_priority, t.approver AS type_approver,
      (SELECT GROUP_CONCAT(p.sku, ',') FROM document_products dp JOIN products p ON p.id = dp.product_id WHERE dp.document_id = d.id) AS skus,
      u.first_name || ' ' || u.last_name AS uploader_name, u.org AS uploader_org
    FROM documents d
    LEFT JOIN document_versions v ON v.id = d.current_version_id
    JOIN doc_categories c ON c.id = d.category_id
    JOIN doc_types t ON t.id = d.type_id
    LEFT JOIN users u ON u.id = d.created_by
    WHERE ${vis.sql})`;
  return { sql, params: vis.params };
}

const fileType = mime => /pdf/.test(mime || '') ? 'pdf' : /sheet|csv/.test(mime || '') ? 'xlsx' : /word/.test(mime || '') ? 'docx' : /image/.test(mime || '') ? 'image' : 'file';

export function summary(r) {
  const t = today();
  return {
    id: r.id, name: r.name, categoryId: r.category_id, categoryName: r.category_name, typeId: r.type_id, typeName: r.type_name,
    typeShort: TYPE_SHORT[r.type_id] || r.type_name, skus: r.skus ? r.skus.split(',').sort() : [], familyId: r.family_id,
    version: r.version, issueDate: r.issue_date, expiryDate: r.expiry_date,
    daysRemaining: r.expiry_date ? daysBetween(t, r.expiry_date) : null,
    displayStatus: r.display_status, status: r.status, fileType: fileType(r.mime), mime: r.mime, size: r.size, fileName: r.file_name,
    visibility: r.visibility, ownerOrg: r.owner_org, uploadedBy: r.uploader_name, uploadedAt: r.uploaded_at, statusGroup: r.status_group,
  };
}

/** Status filter values → SQL on dv. */
function statusWhere(statuses) {
  const map = {
    current: "dv.display_status = 'current'", expiring: "dv.display_status = 'expiring'",
    action_required: "(dv.display_status IN ('action_required','rejected'))",
    approved_current: "(dv.status = 'approved' AND (dv.expiry_date IS NULL OR dv.expiry_date >= ?))",
    pending: "dv.status = 'pending'", rejected: "dv.status = 'rejected'", draft: "dv.status = 'draft'", archived: "dv.status = 'archived'",
    latest_revisions: '__latest__',
    superseded: 'EXISTS (SELECT 1 FROM document_versions sv WHERE sv.document_id = dv.id AND sv.status = \'superseded\')',
  };
  const parts = []; const params = [];
  for (const s of statuses) {
    if (!map[s]) continue;
    if (s === 'approved_current') { parts.push(map[s]); params.push(today()); }
    else if (s === 'latest_revisions') { const lr = latestRevisionsSql(); parts.push(lr.sql); params.push(...lr.params); }
    else parts.push(map[s]);
  }
  return parts.length ? { sql: `(${parts.join(' OR ')})`, params } : null;
}

function latestRevisionsSql() {
  return { sql: `(dv.status = 'approved' AND dv.version_approved_at >= ? AND EXISTS (SELECT 1 FROM document_versions ov WHERE ov.document_id = dv.id AND ov.id <> dv.current_version_id AND ov.status IN ('approved','superseded')))`,
    params: [addDays(today(), -90)] };
}

export const SORTS = {
  name: 'dv.name', issueDate: 'dv.issue_date', expiryDate: "COALESCE(dv.expiry_date, '9999')", category: 'dv.category_name', type: 'dv.type_name',
  version: 'dv.version', status: 'dv.display_status', sku: 'dv.skus', uploadedBy: 'dv.uploader_name',
};

/** Filtered register (browse). Returns { where, params } on top of baseCte. */
export function browseFilter(req, q) {
  const where = ['1 = 1']; const params = [];
  const csv = v => (v ? String(v).split(',').map(s => s.trim()).filter(Boolean) : []);
  const statuses = csv(q.status);
  if (!statuses.includes('archived')) where.push("dv.status <> 'archived'");
  if (q.category) { const c = csv(q.category); where.push(`dv.category_id IN (${c.map(() => '?').join(',')})`); params.push(...c); }
  if (q.group) { where.push('dv.status_group = ?'); params.push(q.group); }
  if (q.type) { const t = csv(q.type); where.push(`dv.type_id IN (${t.map(() => '?').join(',')})`); params.push(...t); }
  if (q.family) {
    where.push(`(dv.family_id = ? OR EXISTS (SELECT 1 FROM document_products fp JOIN products fpp ON fpp.id = fp.product_id WHERE fp.document_id = dv.id AND fpp.family_id = ?))`);
    params.push(q.family, q.family);
  }
  if (q.sku) { where.push('EXISTS (SELECT 1 FROM document_products sp JOIN products spp ON spp.id = sp.product_id WHERE sp.document_id = dv.id AND spp.sku = ?)'); params.push(q.sku); }
  if (q.org) { where.push('dv.owner_org = ?'); params.push(q.org); }
  if (q.regulation) {
    // Evidence for a regulation: documents of its evidence types or linked as evidence on a product record.
    const reg = regulationByCode(q.regulation); const types = reg ? mapFor(reg.code).types : [];
    where.push(`(${types.length ? `dv.type_id IN (${types.map(() => '?').join(',')}) OR ` : ''}dv.id IN (SELECT document_id FROM product_regulations WHERE regulation_id = ? AND document_id IS NOT NULL))`);
    params.push(...types, reg ? reg.id : -1);
  }
  if (q.issuedFrom) { where.push('dv.issue_date >= ?'); params.push(q.issuedFrom); }
  if (q.issuedTo) { where.push('dv.issue_date <= ?'); params.push(q.issuedTo); }
  if (q.expiresFrom) { where.push('dv.expiry_date >= ?'); params.push(q.expiresFrom); }
  if (q.expiresTo) { where.push('dv.expiry_date <= ?'); params.push(q.expiresTo); }
  if (q.q) {
    const like = `%${String(q.q).trim()}%`;
    where.push(`(dv.name LIKE ? OR dv.skus LIKE ? OR dv.tags LIKE ? OR dv.reference_no LIKE ? OR dv.type_name LIKE ?)`);
    params.push(like, like, like, like, like);
  }
  if (statuses.length) { const s = statusWhere(statuses); if (s) { where.push(s.sql); params.push(...s.params); } }
  return { where: where.join(' AND '), params };
}

export function browse(req, q, { limit, offset, order }) {
  const cte = baseCte(req, { includeArchived: String(q.status || '').includes('archived'), market: q.market });
  const f = browseFilter(req, q);
  const total = get(`${cte.sql} SELECT COUNT(*) AS n FROM dv WHERE ${f.where}`, ...cte.params, ...f.params).n;
  const rows = all(`${cte.sql} SELECT * FROM dv WHERE ${f.where} ORDER BY ${order}, dv.id DESC ${limit != null ? 'LIMIT ? OFFSET ?' : ''}`,
    ...cte.params, ...f.params, ...(limit != null ? [limit, offset] : []));
  return { total, items: rows.map(summary) };
}

/** Facet counts for the browse filter panel (categories with counts). */
export function facets(req, q) {
  const cte = baseCte(req, { market: q.market });
  const cats = all(`${cte.sql} SELECT c.id, c.name, c.icon, c.sort, (SELECT COUNT(*) FROM dv WHERE dv.category_id = c.id AND dv.status <> 'archived') AS count
    FROM doc_categories c ORDER BY c.sort`, ...cte.params);
  const visible = visibleCategories(req.user);
  return { categories: cats.filter(c => visible.includes(c.id)).map(camel) };
}

// ───────── Overview (DOC-001..006) ─────────
export function overview(req, q) {
  const cte = baseCte(req, { market: q.market });
  const t = today();
  const lr = latestRevisionsSql();
  const k = get(`${cte.sql} SELECT
      COUNT(*) AS all_docs,
      SUM(CASE WHEN dv.status = 'approved' AND (dv.expiry_date IS NULL OR dv.expiry_date >= ?) THEN 1 ELSE 0 END) AS current,
      SUM(CASE WHEN dv.display_status = 'expiring' THEN 1 ELSE 0 END) AS expiring,
      SUM(CASE WHEN dv.display_status IN ('action_required','rejected') THEN 1 ELSE 0 END) AS action,
      SUM(CASE WHEN ${lr.sql} THEN 1 ELSE 0 END) AS revisions,
      SUM(CASE WHEN dv.status = 'pending' THEN 1 ELSE 0 END) AS pending
    FROM dv WHERE dv.status <> 'archived'`, ...cte.params, t, ...lr.params);
  const visible = visibleCategories(req.user);
  const categories = all(`${cte.sql} SELECT c.id, c.name, c.icon, c.status_group, (SELECT COUNT(*) FROM dv WHERE dv.category_id = c.id AND dv.status <> 'archived') AS count
    FROM doc_categories c ORDER BY c.sort`, ...cte.params).filter(c => visible.includes(c.id))
    .map(c => ({ id: c.id, name: c.name, icon: c.icon, statusGroup: c.status_group, count: c.count }));
  const families = all('SELECT f.id, f.name, f.icon, (SELECT COUNT(*) FROM products p WHERE p.family_id = f.id AND p.status <> \'discontinued\') AS products FROM families f WHERE f.quick_access > 0 ORDER BY f.quick_access')
    .map(camel);
  const groups = all(`${cte.sql} SELECT dv.status_group AS grp,
      SUM(CASE WHEN dv.display_status = 'current' THEN 1 ELSE 0 END) AS current,
      SUM(CASE WHEN dv.display_status = 'expiring' THEN 1 ELSE 0 END) AS expiring,
      SUM(CASE WHEN dv.display_status IN ('action_required','rejected') THEN 1 ELSE 0 END) AS action
    FROM dv WHERE dv.status <> 'archived' AND dv.status_group IS NOT NULL GROUP BY dv.status_group`, ...cte.params);
  const statusByGroup = STATUS_GROUPS.map(g => {
    const r = groups.find(x => x.grp === g) || { current: 0, expiring: 0, action: 0 };
    const tot = r.current + r.expiring + r.action;
    return { group: g, current: r.current, expiring: r.expiring, action: r.action, total: tot, pctCurrent: tot ? Math.round((r.current / tot) * 1000) / 10 : null };
  });
  return {
    kpis: { all: k.all_docs || 0, current: k.current || 0, expiring: k.expiring || 0, actionRequired: k.action || 0, latestRevisions: k.revisions || 0, pending: k.pending || 0 },
    categories, families, statusByGroup, alertCount: alertCount(req), regUpdates: regUpdates(req, 3),
    can: { upload: can(req.user, 'documents.upload'), manageAccess: can(req.user, 'documents.manage_access'), alerts: can(req.user, 'documents.alerts') },
  };
}

export function regUpdates(req, limit = 3) {
  const t = today();
  const scope = req.scope || (req.scope = userMarkets(req.user));
  return all(`SELECT u.id, u.title, u.period_label, u.published, u.impact, u.markets, r.code, r.short_name
      FROM reg_updates u JOIN regulations r ON r.id = u.regulation_id WHERE u.status = 'published' ORDER BY u.published DESC, u.id DESC`)
    .filter(u => { const m = json(u.markets, null); return !m || !m.length || m.some(x => scope.includes(x)); })
    .slice(0, limit)
    .map(u => ({ id: u.id, title: u.title, regulation: u.short_name, regulationCode: u.code, periodLabel: u.period_label, published: u.published,
      impact: u.impact, isNew: !!u.published && daysBetween(u.published, t) <= 30 }));
}

// ───────── Key documents (DOC-004) ─────────
export function keyDocuments(req, q) {
  const family = q.family || get('SELECT id FROM families WHERE quick_access > 0 ORDER BY quick_access LIMIT 1')?.id;
  const fam = get('SELECT id, name FROM families WHERE id = ?', family);
  const cte = baseCte(req, { market: q.market });
  const products = all(`${cte.sql} SELECT p.sku, p.name, (SELECT COUNT(*) FROM document_products dp JOIN dv ON dv.id = dp.document_id WHERE dp.product_id = p.id AND dv.status <> 'archived') AS docs
      FROM products p WHERE p.family_id = ? AND p.status <> 'discontinued' ORDER BY p.sku`, ...cte.params, family);
  let sku = q.sku && products.some(p => p.sku === q.sku) ? q.sku : null;
  if (!sku && products.length) sku = [...products].sort((a, b) => b.docs - a.docs || a.sku.localeCompare(b.sku))[0].sku;
  if (!sku) return { family, familyName: fam?.name, products: [], sku: null, total: 0, items: [] };
  const rows = all(`${cte.sql} SELECT dv.* FROM dv JOIN document_products dp ON dp.document_id = dv.id JOIN products p ON p.id = dp.product_id
      WHERE p.sku = ? AND dv.status <> 'archived' ORDER BY dv.issue_date DESC`, ...cte.params, sku);
  // Prefer the user's (or filter's) market for market-specific documents, e.g. EPR data per country.
  const scope = q.market ? [q.market] : (req.scope || userMarkets(req.user));
  const mRank = r => { const m = json(r.markets, null); if (!m || !m.length) return 0; const i = Math.min(...m.map(x => { const j = scope.indexOf(x); return j < 0 ? 99 : j; })); return 1 + i; };
  const statusRank = r => (r.status === 'approved' ? 0 : r.status === 'pending' ? 1 : 2);
  const prio = r => { const i = KEY_TYPE_ORDER.indexOf(r.type_id); return i < 0 ? 100 + (r.type_priority || 0) : i; };
  const sorted = [...rows].sort((a, b) => prio(a) - prio(b) || statusRank(a) - statusRank(b) || mRank(a) - mRank(b) || String(b.issue_date).localeCompare(String(a.issue_date)));
  const picked = []; const seen = new Set();
  for (const r of sorted) if (!seen.has(r.type_id) && picked.length < 10) { picked.push(r); seen.add(r.type_id); }
  for (const r of sorted) if (picked.length < 10 && !picked.includes(r)) picked.push(r);
  picked.sort((a, b) => prio(a) - prio(b));
  return { family, familyName: fam?.name, products: products.map(p => ({ sku: p.sku, name: p.name })), sku, total: rows.length, items: picked.map(summary) };
}

// ───────── Alerts (DOC-042) ─────────
export function alertCount(req) {
  const a = alerts(req, { countOnly: true });
  return a.needsAction + a.pendingApproval;
}

export function alerts(req, { countOnly = false } = {}) {
  const u = req.user; const zeus = isZeus(u); const t = today();
  const cte = baseCte(req);
  const needs = all(`${cte.sql} SELECT * FROM dv WHERE (dv.display_status = 'action_required' OR (dv.status = 'rejected' AND (? OR dv.created_by = ?)))
      ORDER BY COALESCE(dv.expiry_date, '0000'), dv.name`, ...cte.params, zeus ? 1 : 0, u.id);
  const soon = all(`${cte.sql} SELECT * FROM dv WHERE dv.display_status = 'expiring' ORDER BY dv.expiry_date, dv.name`, ...cte.params);
  // Pending versions (new documents and new versions of approved documents).
  const pend = all(`${cte.sql} SELECT dv.*, pv.id AS pending_version_id, pv.version AS pending_version, pv.uploaded_by AS pending_uploader, pv.uploaded_at AS pending_uploaded_at,
        pu.first_name || ' ' || pu.last_name AS pending_uploader_name
      FROM dv JOIN document_versions pv ON pv.document_id = dv.id AND pv.status = 'pending' LEFT JOIN users pu ON pu.id = pv.uploaded_by
      ORDER BY pv.uploaded_at`, ...cte.params);
  const types = Object.fromEntries(all('SELECT * FROM doc_types').map(x => [x.id, x]));
  const pendingRows = pend.map(r => {
    const approver = canApproveType(u, types[r.type_id]) && (!fourEyes() || r.pending_uploader !== u.id || u.role === 'zeus_admin');
    return { r, awaitingMe: approver, mine: r.pending_uploader === u.id };
  }).filter(x => x.awaitingMe || x.mine);
  const missing = missingRequired(req);
  if (countOnly) return { needsAction: needs.length, pendingApproval: pendingRows.filter(x => x.awaitingMe).length };
  const row = (r, reason, action) => ({ ...summary(r), reason, action, owner: r.uploader_name });
  return {
    needsAction: [
      ...needs.map(r => row(r, r.status === 'rejected' ? 'Rejected' : r.expiry_date < t ? 'Expired' : `Expires in ${daysBetween(t, r.expiry_date)} days`,
        r.status === 'rejected' ? 'upload' : 'upload')),
      ...missing.map(m => ({ id: null, kind: 'missing', name: `${m.typeName} – missing`, skus: [m.sku], productName: m.productName, typeId: m.typeId, typeName: m.typeName,
        typeShort: TYPE_SHORT[m.typeId], categoryId: m.categoryId, reason: 'Required document missing', displayStatus: 'action_required', action: 'upload' })),
    ],
    expiringSoon: soon.map(r => row(r, `Expires in ${daysBetween(t, r.expiry_date)} days`, 'open')),
    pendingApproval: pendingRows.map(({ r, awaitingMe, mine }) => ({ ...summary(r), pendingVersionId: r.pending_version_id, pendingVersion: r.pending_version,
      uploadedBy: r.pending_uploader_name, uploadedAt: r.pending_uploaded_at, awaitingMe, mine, reason: awaitingMe ? 'Awaiting your approval' : 'Your upload, awaiting approval', action: awaitingMe ? 'review' : 'open' })),
    subscriptions: subscriptions(u.id),
    counts: { needsAction: needs.length + missing.length, expiringSoon: soon.length, pendingApproval: pendingRows.length },
  };
}

/** Required documents missing per product (DOC-044, WF-413): no approved, unexpired document of the type linked. */
export function missingRequired(req) {
  const visible = visibleCategories(req.user);
  const t = today();
  const rows = all(`SELECT p.id, p.sku, p.name, p.material_group, r.type_id, r.applies_if, t.name AS type_name, t.category_id
      FROM products p JOIN document_requirements r ON r.category_id = p.category_id JOIN doc_types t ON t.id = r.type_id
      WHERE p.status <> 'discontinued' AND NOT EXISTS (
        SELECT 1 FROM document_products dp JOIN documents d ON d.id = dp.document_id JOIN document_versions v ON v.id = d.current_version_id
        WHERE dp.product_id = p.id AND d.type_id = r.type_id AND d.status = 'approved' AND (v.expiry_date IS NULL OR v.expiry_date >= ?))
      ORDER BY p.sku, t.priority`, t);
  // Only meaningful once the register exists: with no documents at all every product would show as missing.
  if (!get('SELECT 1 AS x FROM documents LIMIT 1')) return [];
  return rows.filter(r => visible.includes(r.category_id))
    .filter(r => !(r.applies_if === 'plastic' && r.material_group !== 'plastic'))
    .filter(r => !(r.applies_if === 'fibre' && !['paper_board', 'wood', 'compostable'].includes(r.material_group)))
    .map(r => ({ productId: r.id, sku: r.sku, productName: r.name, typeId: r.type_id, typeName: r.type_name, categoryId: r.category_id }));
}

export function subscriptions(userId) {
  return all('SELECT * FROM document_subscriptions WHERE user_id = ? ORDER BY target, target_id', userId).map(s => {
    let label = s.target_id;
    if (s.target === 'document') label = get('SELECT name FROM documents WHERE id = ?', s.target_id)?.name || label;
    if (s.target === 'category') label = get('SELECT name FROM doc_categories WHERE id = ?', s.target_id)?.name || label;
    if (s.target === 'family') label = get('SELECT name FROM families WHERE id = ?', s.target_id)?.name || label;
    if (s.target === 'product') { const p = get('SELECT sku, name FROM products WHERE sku = ? OR id = ?', s.target_id, s.target_id); if (p) label = `${p.sku} – ${p.name}`; }
    return { id: s.id, target: s.target, targetId: s.target_id, label };
  });
}

// ───────── Detail (DOC-020..025) ─────────
export function detail(req, d) {
  const u = req.user; const zeus = isZeus(u); const t = today();
  const type = get('SELECT * FROM doc_types WHERE id = ?', d.type_id);
  const cat = get('SELECT * FROM doc_categories WHERE id = ?', d.category_id);
  const cur = d.current_version_id ? get('SELECT * FROM document_versions WHERE id = ?', d.current_version_id) : null;
  const row = get(`SELECT d.*, v.version, v.issue_date, v.expiry_date, v.mime, v.size, v.file_name, v.sha256, v.approved_at AS version_approved_at, v.uploaded_at, v.uploaded_by,
      ${displaySql()} AS display_status, c.name AS category_name, c.status_group, t.name AS type_name, t.priority AS type_priority,
      (SELECT GROUP_CONCAT(p.sku, ',') FROM document_products dp JOIN products p ON p.id = dp.product_id WHERE dp.document_id = d.id) AS skus,
      u.first_name || ' ' || u.last_name AS uploader_name
    FROM documents d LEFT JOIN document_versions v ON v.id = d.current_version_id JOIN doc_categories c ON c.id = d.category_id
    JOIN doc_types t ON t.id = d.type_id LEFT JOIN users u ON u.id = d.created_by WHERE d.id = ?`, d.id);
  const versions = all(`SELECT v.*, uu.first_name || ' ' || uu.last_name AS uploaded_by_name, au.first_name || ' ' || au.last_name AS approved_by_name
      FROM document_versions v LEFT JOIN users uu ON uu.id = v.uploaded_by LEFT JOIN users au ON au.id = v.approved_by
      WHERE v.document_id = ? ORDER BY v.uploaded_at DESC, v.id DESC`, d.id)
    .filter(v => zeus || ['approved', 'superseded'].includes(v.status) || v.uploaded_by === u.id)
    .map(v => ({ id: v.id, version: v.version, issueDate: v.issue_date, expiryDate: v.expiry_date, status: v.id === d.current_version_id && d.status === 'approved' ? 'current' : v.status,
      lifecycle: v.status, changeNote: v.change_note, rejectReason: v.reject_reason, fileName: v.file_name, mime: v.mime, size: v.size, sha256: v.sha256?.slice(0, 12),
      uploadedBy: v.uploaded_by_name, uploadedById: v.uploaded_by, uploadedAt: v.uploaded_at, approvedBy: v.approved_by_name, approvedAt: v.approved_at }));
  const products = all('SELECT p.sku, p.name, p.family_id FROM document_products dp JOIN products p ON p.id = dp.product_id WHERE dp.document_id = ? ORDER BY p.sku', d.id).map(camel);
  const pendingVersion = versions.find(v => v.lifecycle === 'pending');
  const approvedVersion = versions.find(v => v.lifecycle === 'approved');
  const approvedRow = approvedVersion ? get('SELECT approved_by, approved_at FROM document_versions WHERE id = ?', approvedVersion.id) : null;
  const sub = get("SELECT 1 AS x FROM document_subscriptions WHERE user_id = ? AND target = 'document' AND target_id = ?", u.id, String(d.id));
  const downloads = zeus ? all(`SELECT dl.created_at AS at, u.first_name || ' ' || u.last_name AS user, u.org, v.version FROM document_downloads dl
      JOIN users u ON u.id = dl.user_id JOIN document_versions v ON v.id = dl.version_id WHERE v.document_id = ? ORDER BY dl.created_at DESC LIMIT 50`, d.id) : undefined;
  const events = all(`SELECT e.created_at AS at, e.kind, e.from_status AS "from", e.to_status AS "to", e.comment,
      CASE WHEN u.id IS NULL THEN 'System' ELSE u.first_name || ' ' || u.last_name END AS user, u.org AS org
    FROM events e LEFT JOIN users u ON u.id = e.user_id WHERE e.entity = 'document' AND e.entity_id = ? ORDER BY e.created_at, e.id`, d.id);
  const fam = d.family_id ? get('SELECT name FROM families WHERE id = ?', d.family_id)?.name : (products[0] ? get('SELECT name FROM families WHERE id = ?', products[0].familyId)?.name : null);
  const markets = json(d.markets, null);
  const approver = approvedRow?.approved_by ? get('SELECT first_name || \' \' || last_name AS n FROM users WHERE id = ?', approvedRow.approved_by)?.n : null;
  return {
    ...summary(row),
    category: { id: cat.id, name: cat.name, commercial: !!cat.commercial }, type: { id: type.id, name: type.name, expires: !!type.expires, productLevel: !!type.product_level, approver: type.approver },
    familyName: fam, allProducts: !!d.all_products, markets: markets && markets.length ? markets : null, regulations: json(d.regulations, []) || [],
    issuingBody: d.issuing_body, referenceNo: d.reference_no, language: d.language, tags: json(d.tags, null) || (d.tags ? String(d.tags).split(',') : []),
    noExpiry: !!d.no_expiry, archiveReason: d.archive_reason, createdAt: d.created_at, approvedBy: approver, approvedAt: approvedRow?.approved_at,
    checksum: cur?.sha256?.slice(0, 12), currentVersionId: d.current_version_id, pendingVersion: pendingVersion || null,
    daysRemaining: row.expiry_date ? daysBetween(t, row.expiry_date) : null,
    versions, products, usedIn: usedIn(req, d.id), events, downloads, subscribed: !!sub,
    allowedTransitions: allowedTransitions(req, d, type, pendingVersion),
    can: {
      upload: can(u, 'documents.upload') && canUploadTo(u, d.category_id) && d.status !== 'archived',
      edit: canApproveType(u, type), archive: can(u, 'documents.archive') && d.status !== 'archived',
      manageAccess: can(u, 'documents.manage_access'), subscribe: can(u, 'documents.alerts'), seesDownloads: zeus,
    },
  };
}

export function allowedTransitions(req, d, type, pendingVersion) {
  const u = req.user; const out = [];
  if (pendingVersion && canApproveType(u, type)) {
    const own = pendingVersion.uploadedById === u.id && u.role !== 'zeus_admin' && fourEyes();
    out.push({ to: 'approved', label: 'Approve', versionId: pendingVersion.id, disabled: own, reason: own ? 'Four-eyes rule: someone else must approve your upload.' : null });
    out.push({ to: 'rejected', label: 'Reject', versionId: pendingVersion.id, requires: ['comment'] });
  }
  if (d.status === 'approved' && can(u, 'documents.archive')) out.push({ to: 'archived', label: 'Archive', requires: ['comment'] });
  if (d.status === 'archived' && u.role === 'zeus_admin') out.push({ to: 'approved', label: 'Restore', requires: ['comment'], restore: true });
  return out;
}

/** Where the document is used as evidence (DOC-024). Tolerates tables that are still empty. */
export function usedIn(req, id) {
  const out = [];
  const add = (kind, label, link) => out.push({ kind, label, link });
  const checkLabels = { food_contact_doc: 'Food-Contact DoC', ppwr: 'PPWR Information', eudr: 'EUDR Applicability', epr: 'EPR Data', pfas_bpa: 'PFAS / BPA Statement', factory_qc: 'Factory QC Records', independent_tests: 'Independent Tests' };
  for (const r of all('SELECT p.sku, pc.check_type FROM product_checks pc JOIN products p ON p.id = pc.product_id WHERE pc.document_id = ? ORDER BY p.sku', id))
    add('product_check', `${r.sku} · ${checkLabels[r.check_type] || r.check_type} check`, `/catalogue/products/${r.sku}`);
  for (const r of all('SELECT p.sku, g.short_name, g.code FROM product_regulations pr JOIN products p ON p.id = pr.product_id JOIN regulations g ON g.id = pr.regulation_id WHERE pr.document_id = ?', id))
    add('regulation', `${r.sku} · ${r.short_name}`, `/compliance/regulations/${r.code}`);
  for (const r of all('SELECT t.id, p.sku, tt.name FROM tests t JOIN products p ON p.id = t.product_id JOIN test_types tt ON tt.id = t.test_type_id WHERE t.document_id = ?', id))
    add('test', `${r.sku} · ${r.name} test`, `/testing/results?sku=${r.sku}`);
  for (const r of all('SELECT a.id, a.audit_type, s.display_name FROM audits a JOIN sites s ON s.id = a.site_id WHERE a.document_id = ?', id))
    add('audit', `${r.display_name} · ${r.audit_type} audit`, `/manufacturing/audits`);
  for (const r of all('SELECT c.scheme, s.display_name, s.id AS sid FROM site_certifications c JOIN sites s ON s.id = c.site_id WHERE c.document_id = ?', id))
    add('certificate', `${r.display_name} · ${r.scheme}`, `/manufacturing/sites/${r.sid}`);
  for (const r of all('SELECT batch FROM batches WHERE coa_document_id = ? LIMIT 20', id))
    add('batch', `Batch ${r.batch} · CoA`, `/manufacturing/batches/${r.batch}`);
  for (const r of all('SELECT id, title FROM reports WHERE uploaded_document_id = ?', id)) add('report', r.title, `/reports/${r.id}`);
  for (const r of all('SELECT name FROM credentials WHERE document_id = ?', id)) add('credential', `Sustainability credential · ${r.name}`, '/sustainability');
  return out;
}
