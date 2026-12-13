// Shared helpers for the Quality pillar (Manufacturing & QC, Testing & Performance, Complaints & CAPA).
import { all, get, nowIso } from '../../db.js';
import { today, addDays, daysBetween, forbidden } from '../../lib/http.js';
import { marketFilter } from '../../lib/scope.js';
import { isZeus } from '../../auth/permissions.js';

export const isZeusReq = req => isZeus(req.user);

/**
 * The portal clock. The seed pins "today" to `portal.as_at` (2026-12-15); while the real date is earlier we use the
 * as-at date with the real time of day so new workflow events sort after the seeded history and SLAs compare sanely.
 */
export function clockNow() {
  const t = today(); const real = nowIso();
  return real.slice(0, 10) < t ? `${t}${real.slice(10)}` : real;
}

export const inList = (col, values) => values.length
  ? { sql: `${col} IN (${values.map(() => '?').join(',')})`, params: values }
  : { sql: '1 = 0', params: [] };

/** Simple WHERE builder: w.add(sql, ...params); w.sql → 'WHERE …' */
export function where() {
  const parts = []; const params = [];
  return {
    add(sql, ...p) { if (sql) { parts.push(sql); params.push(...p); } return this; },
    get sql() { return parts.length ? `WHERE ${parts.join(' AND ')}` : ''; },
    get and() { return parts.length ? `AND ${parts.join(' AND ')}` : ''; },
    params,
  };
}

// ───────── KPI object (spec 6.5.1 Kpi) ─────────
const fmtNum = (v, dp = 0) => v == null ? null : new Intl.NumberFormat('en-GB', { minimumFractionDigits: dp, maximumFractionDigits: dp }).format(v);
export function kpi({ metric, name, value, unit = '', dp = 0, prior = null, goodDirection = 'up', target = null, targetOp = '>=', subLabel = null, deltaUnit = null, formatted = null }) {
  const f = v => v == null ? null : unit === '%' ? `${fmtNum(v, dp)}%` : unit ? `${fmtNum(v, dp)} ${unit}` : fmtNum(v, dp);
  const delta = value != null && prior != null ? value - prior : null;
  const du = deltaUnit ?? (unit === '%' ? 'pp' : unit ? ` ${unit}` : '');
  const deltaFormatted = delta == null ? null : `${delta > 0 ? '+' : delta < 0 ? '−' : ''}${fmtNum(Math.abs(delta), dp)}${du}`;
  const deltaGood = delta == null || delta === 0 ? null : (goodDirection === 'up' ? delta > 0 : delta < 0);
  let rag = null;
  if (target != null && value != null) rag = (targetOp === '>=' ? value >= target : value <= target) ? 'green' : 'red';
  return { metric, name, value, unit, formatted: formatted ?? f(value), delta, deltaFormatted, deltaGood, target,
    targetFormatted: target == null ? null : `${targetOp === '>=' ? '≥' : '≤'} ${f(target)}`, rag, subLabel };
}

// ───────── Certificates ─────────
export function certStatus(expires) {
  if (!expires) return 'current';
  const t = today();
  if (expires < t) return 'expired';
  if (expires <= addDays(t, 90)) return 'expiring';
  return 'current';
}
export function certOut(c) {
  return { id: c.id, siteId: c.site_id, scheme: c.scheme, grade: c.grade, certNumber: c.cert_number, body: c.body, issued: c.issued,
    expires: c.expires, status: certStatus(c.expires), daysToExpiry: c.expires ? daysBetween(today(), c.expires) : null,
    documentId: c.document_id, label: c.grade ? `${shortScheme(c.scheme)} – Grade ${c.grade}` : shortScheme(c.scheme) };
}
const shortScheme = s => String(s).replace(' Materials', '').replace(':2015', '');

// ───────── Sites (MFG-013: Zeus-internal fields hidden from Circle K) ─────────
export function showSiteDetails(req) {
  if (isZeusReq(req)) return true;
  return get("SELECT value FROM settings WHERE key = 'manufacturing.show_site_names'")?.value === 'true';
}
export function siteOut(req, s) {
  const full = showSiteDetails(req);
  const o = { id: s.id, code: s.code, displayName: s.display_name, name: s.name, kind: s.kind, country: s.country, status: s.status,
    description: s.description, families: safeJson(s.families, []), approvedYear: s.approved_year };
  if (full) { o.city = s.city; o.address = s.address; }
  if (isZeusReq(req)) { o.capacity = s.capacity; o.updatedAt = s.updated_at; }
  return o;
}
export const safeJson = (v, fb) => { try { return v == null ? fb : JSON.parse(v); } catch { return fb; } };

// ───────── Batch visibility (market scope + MFG-035) ─────────
/**
 * SQL condition on alias `b` (batches) for what the user may see:
 *  - market scope: if the user is scoped or a market filter is set, only batches shipped into those markets;
 *  - Circle K never sees a rejected batch unless some quantity was shipped (MFG-035).
 */
export function batchScope(req, alias = 'b') {
  const mf = marketFilter(req);
  const parts = []; const params = [];
  if (!mf.all || req.query.market) {
    if (!mf.markets.length) parts.push('1 = 0');
    else {
      parts.push(`EXISTS (SELECT 1 FROM shipment_items si JOIN shipments s ON s.id = si.shipment_id
        WHERE si.batch_id = ${alias}.id AND s.market_code IN (${mf.markets.map(() => '?').join(',')}))`);
      params.push(...mf.markets);
    }
  }
  if (!isZeusReq(req)) parts.push(`(${alias}.result <> 'rejected' OR EXISTS (SELECT 1 FROM shipment_items si2 WHERE si2.batch_id = ${alias}.id))`);
  return { sql: parts.join(' AND ') || '1 = 1', params };
}

export const DEFECT_TYPES = [
  ['print', 'Print / registration'], ['dimensional', 'Dimensional'], ['seam', 'Seam / seal'], ['contamination', 'Contamination / foreign matter'],
  ['count', 'Count / packing'], ['damage', 'Damage'], ['other', 'Other'],
];
/** Batches may store the id ('print') or the label ('Print / registration'); normalise to the id. */
export const defectKey = t => t == null ? null : (DEFECT_TYPES.find(d => d[0] === t || d[1].toLowerCase() === String(t).toLowerCase())?.[0] || 'other');
export const defectLabel = t => DEFECT_TYPES.find(d => d[0] === t)?.[1] || (t ? String(t).replace(/_/g, ' ').replace(/^\w/, c => c.toUpperCase()) : null);

export const AUDIT_TYPES = ['BRCGS', 'ISO 9001', 'ISO 14001', 'FSC', 'PEFC', 'Social / SMETA', 'Zeus supplier audit', 'Circle K audit'];

/** Months between two YYYY-MM inclusive, as an array. */
export function monthList(from, to) {
  const out = []; let [y, m] = from.split('-').map(Number); const [ty, tm] = to.split('-').map(Number);
  while (y < ty || (y === ty && m <= tm)) { out.push(`${y}-${String(m).padStart(2, '0')}`); m++; if (m > 12) { m = 1; y++; } }
  return out;
}
export const MONTH_LABEL = ym => ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+ym.slice(5, 7) - 1];

export const userName = id => {
  if (!id) return null;
  const u = get('SELECT id, first_name, last_name, org, role, job_title FROM users WHERE id = ?', id);
  return u ? { id: u.id, name: `${u.first_name} ${u.last_name}`, firstName: u.first_name, lastName: u.last_name, org: u.org, role: u.role, jobTitle: u.job_title } : null;
};

export const productBrief = id => {
  if (!id) return null;
  const p = get('SELECT id, sku, name, category_id, family_id, material, art, fits_product_id FROM products WHERE id = ?', id);
  return p ? { id: p.id, sku: p.sku, name: p.name, categoryId: p.category_id, familyId: p.family_id, material: p.material, art: p.art } : null;
};

export const marketName = code => code ? (get('SELECT name FROM markets WHERE code = ?', code)?.name || code) : null;
export const allMarkets = () => all('SELECT code, name FROM markets ORDER BY sort');

/** Section export right (spec 1.6 "X") — identical for Manufacturing, Testing and Complaints. */
const EXPORT_ROLES = ['ck_category', 'ck_compliance', 'zeus_am', 'zeus_qa', 'zeus_admin'];
export function assertExport(req) {
  if (!EXPORT_ROLES.includes(req.user.role)) throw forbidden('You do not have permission to export this list.');
}
export const canExportReq = req => EXPORT_ROLES.includes(req.user.role);
