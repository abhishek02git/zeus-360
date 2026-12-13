// Shared compliance logic: regulation ↔ check/document mapping, product–regulation records, document display status.
import { all, get } from '../../db.js';
import { today, addDays, daysBetween, json } from '../../lib/http.js';
import { marketSql, seesCommercial } from '../../lib/scope.js';
import { isZeus } from '../../auth/permissions.js';

/** URL-safe key of a regulation code: 'PFAS / BPA' → 'pfasbpa', 'food-contact' → 'foodcontact'. */
export const slug = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

/** Regulation (by slug) → product check type, evidence doc types, document categories (REG-023). */
export const REG_MAP = {
  ppwr: { check: 'ppwr', types: ['ppwr-assess', 'recyclability'], categories: ['ppwr'] },
  eudr: { check: 'eudr', types: ['eudr-statement'], categories: ['eudr'] },
  epr: { check: 'epr', types: ['epr-data'], categories: ['epr'] },
  foodcontact: { check: 'food_contact_doc', types: ['doc', 'migration'], categories: ['food-contact'] },
  pfasbpa: { check: 'pfas_bpa', types: ['pfas-bpa'], categories: ['regulatory'] },
};
export const mapFor = code => REG_MAP[slug(code)] || { check: null, types: [], categories: [] };
/** doc type → regulation slug */
export const TYPE_REG = Object.fromEntries(Object.entries(REG_MAP).flatMap(([k, v]) => v.types.map(t => [t, k])));

export const PR_STATUSES = ['compliant', 'not_applicable', 'review_required', 'action_required'];
export const COMPLIANT_REG_STATUSES = ['compliant', 'compliant_where_applicable', 'registered', 'registered_reporting'];

/** Tone of a regulation status (REG-015). */
export function regTone(status) {
  const s = slug(status);
  if (['compliant', 'compliantwhereapplicable', 'registered', 'registeredreporting'].includes(s)) return 'success';
  if (s === 'reviewrequired') return 'warning';
  if (s === 'actionrequired') return 'danger';
  return 'neutral';
}

export function regulations() {
  return all('SELECT * FROM regulations ORDER BY sort, id');
}
export function regulationByCode(code) {
  return regulations().find(r => slug(r.code) === slug(code)) || null;
}

/** Products visible under the market filter, optional catalogue filters. */
export function scopedProducts(req, { category, zone, material, productIds } = {}) {
  const ms = marketSql(req, 'pm.market_code');
  const where = ["p.status <> 'discontinued'", `EXISTS (SELECT 1 FROM product_markets pm WHERE pm.product_id = p.id AND ${ms.sql})`];
  const params = [...ms.params];
  if (category) { where.push('p.category_id = ?'); params.push(category); }
  if (zone) { if (zone === 'reference') where.push('p.zone_id IS NULL'); else { where.push('p.zone_id = ?'); params.push(zone); } }
  if (material) { where.push('p.material_group = ?'); params.push(material); }
  let rows = all(`SELECT p.id, p.sku, p.name, p.tile_label, p.zone_id, p.category_id, p.material, p.material_group, p.recyclable, p.recycled_pct,
      p.fibre_cert, p.status, p.range_status, p.art, z.name AS zone_name, z.sort AS zone_sort
    FROM products p LEFT JOIN zones z ON z.id = p.zone_id WHERE ${where.join(' AND ')} ORDER BY COALESCE(z.sort, 99), p.sku`, ...params);
  if (productIds) rows = rows.filter(r => productIds.includes(r.id));
  return rows;
}

const CHECK_TO_PR = { current: 'compliant', expiring: 'compliant', review_required: 'review_required', action_required: 'action_required', not_applicable: 'not_applicable' };

/**
 * Product–regulation records: { [productId]: { [regSlug]: record } }.
 * Uses product_regulations; where a pair has no record, falls back to the product check (REG-023 link).
 * Adds evidence state from product_checks: `evidence` = current | expiring | review_required | action_required | not_applicable.
 */
export function records(productIds) {
  const regs = regulations();
  const out = {};
  if (!productIds.length) return out;
  const inList = `(${productIds.map(() => '?').join(',')})`;
  const pr = all(`SELECT pr.*, u.first_name || ' ' || u.last_name AS reviewer FROM product_regulations pr LEFT JOIN users u ON u.id = pr.reviewed_by
    WHERE pr.product_id IN ${inList}`, ...productIds);
  const checks = all(`SELECT pc.product_id, pc.check_type, pc.status, pc.document_id, v.expiry_date, d.name AS doc_name
      FROM product_checks pc LEFT JOIN documents d ON d.id = pc.document_id LEFT JOIN document_versions v ON v.id = d.current_version_id
      WHERE pc.product_id IN ${inList}`, ...productIds);
  const ck = {};
  for (const c of checks) (ck[c.product_id] ||= {})[c.check_type] = c;
  const docNames = {};
  const docIds = [...new Set(pr.map(r => r.document_id).filter(Boolean))];
  if (docIds.length) for (const d of all(`SELECT d.id, d.name, v.expiry_date FROM documents d LEFT JOIN document_versions v ON v.id = d.current_version_id
    WHERE d.id IN (${docIds.map(() => '?').join(',')})`, ...docIds)) docNames[d.id] = d;
  const byPair = {};
  for (const r of pr) byPair[`${r.product_id}:${r.regulation_id}`] = r;
  for (const pid of productIds) {
    out[pid] = {};
    for (const reg of regs) {
      const key = slug(reg.code); const m = mapFor(reg.code);
      const check = m.check ? ck[pid]?.[m.check] : null;
      const rec = byPair[`${pid}:${reg.id}`];
      if (!rec && !check) continue;
      const docId = rec?.document_id ?? check?.document_id ?? null;
      const doc = docId ? (docNames[docId] || (check?.document_id === docId ? { name: check.doc_name, expiry_date: check.expiry_date } : null)) : null;
      out[pid][key] = {
        regulationId: reg.id, code: reg.code,
        status: rec ? rec.status : CHECK_TO_PR[check.status] || 'review_required',
        source: rec ? 'record' : 'check',
        basis: rec?.basis ?? null, documentId: docId, documentName: doc?.name ?? null, expiry: doc?.expiry_date ?? check?.expiry_date ?? null,
        evidence: check?.status ?? null,
        reviewedBy: rec?.reviewer ?? null, reviewedAt: rec?.reviewed_at ?? null, nextReview: rec?.next_review ?? null,
        reviewDue: !!(rec?.next_review && rec.next_review < today()),
      };
    }
  }
  return out;
}

/** Bucket of a record for status bars: success / warning / danger / neutral (REG-003). */
export function bucket(rec) {
  if (!rec) return null;
  if (rec.status === 'not_applicable') return 'neutral';
  if (rec.status === 'action_required') return 'danger';
  if (rec.status === 'review_required') return 'warning';
  if (rec.evidence === 'expiring') return 'warning';
  if (rec.evidence === 'action_required') return 'danger';
  return 'success';
}

/** Displayed status of an approved document (DOC-040). */
export function docDisplay(status, expiry) {
  if (status === 'pending') return 'pending';
  if (status === 'rejected') return 'action_required';
  if (status === 'archived') return 'archived';
  if (status === 'draft') return 'draft';
  if (!expiry) return 'current';
  const d = daysBetween(today(), expiry);
  if (d < 0) return 'expired';
  if (d <= 30) return 'action_required';
  if (d <= 90) return 'expiring';
  return 'current';
}

/** SQL fragment restricting documents to what the user may see (visibility). */
export function docVisibilitySql(req, alias = 'd') {
  const vis = ["'all'"];
  if (seesCommercial(req)) vis.push("'commercial'");
  if (isZeus(req.user)) vis.push("'zeus_internal'");
  const archived = isZeus(req.user) ? '' : ` AND ${alias}.status <> 'archived'`;
  return `${alias}.visibility IN (${vis.join(',')})${archived}`;
}

/** Documents linked to a regulation: by its `regulations` field or by evidence type / category. */
export function regulationDocuments(req, reg, { limit = 5, productId = null } = {}) {
  const m = mapFor(reg.code);
  const conds = [];
  const params = [];
  if (m.types.length) { conds.push(`d.type_id IN (${m.types.map(() => '?').join(',')})`); params.push(...m.types); }
  if (m.categories.length) { conds.push(`d.category_id IN (${m.categories.map(() => '?').join(',')})`); params.push(...m.categories); }
  conds.push('d.regulations LIKE ?'); params.push(`%${reg.code}%`);
  let sql = `SELECT d.id, d.name, d.type_id, d.category_id, d.status, d.owner_org, v.version, v.issue_date, v.expiry_date, v.mime, v.approved_at
    FROM documents d LEFT JOIN document_versions v ON v.id = d.current_version_id
    WHERE (${conds.join(' OR ')}) AND ${docVisibilitySql(req)}`;
  if (productId) { sql += ' AND EXISTS (SELECT 1 FROM document_products dp WHERE dp.document_id = d.id AND dp.product_id = ?)'; params.push(productId); }
  const total = get(`SELECT COUNT(*) AS n FROM (${sql})`, ...params).n;
  const items = all(`${sql} ORDER BY COALESCE(v.approved_at, v.issue_date) DESC, d.id DESC LIMIT ?`, ...params, limit)
    .map(d => ({ id: d.id, name: d.name, typeId: d.type_id, categoryId: d.category_id, version: d.version, issueDate: d.issue_date,
      expiryDate: d.expiry_date, mime: d.mime, displayStatus: docDisplay(d.status, d.expiry_date) }));
  return { total, items };
}

/** Markets of a reg update (JSON array or CSV), [] = all markets. */
export function updateMarkets(u) {
  const v = json(u.markets, null);
  if (Array.isArray(v)) return v;
  return u.markets ? String(u.markets).split(',').map(s => s.trim()).filter(Boolean) : [];
}

export const userName = id => {
  if (!id) return null;
  const u = get('SELECT first_name, last_name FROM users WHERE id = ?', id);
  return u ? `${u.first_name} ${u.last_name}` : null;
};

export const daysLeft = d => (d ? daysBetween(today(), d) : null);
export const in90 = () => addDays(today(), 90);
