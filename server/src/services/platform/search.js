// Global search (spec 2.4, 4.16): FTS5 over search_index joined back to the source tables so that every result
// respects permissions, market scope and visibility (NAV-045). Exact SKU / reference first (NAV-044); LIKE fallback.
import { all, get } from '../../db.js';
import { today, addDays } from '../../lib/http.js';
import { userMarkets, seesCommercial } from '../../lib/scope.js';
import { hasFts } from '../../lib/search.js';
import { isZeus, categoryLabel, ENQUIRY_STATUS } from './common.js';
import { enquiryVisibility } from './enquiries.js';

export const GROUPS = [
  { type: 'product', label: 'Products' },
  { type: 'document', label: 'Documents' },
  { type: 'order', label: 'Orders' },
  { type: 'regulation', label: 'Regulations' },
  { type: 'complaint', label: 'Complaints' },
  { type: 'enquiry', label: 'Enquiries' },
  { type: 'report', label: 'Reports' },
];

const inList = (col, arr) => arr.length ? { sql: `${col} IN (${arr.map(() => '?').join(',')})`, params: arr } : { sql: '1 = 0', params: [] };

/**
 * Per type: from (join to source), filter(req) → {sql, params}, exact (SQL expr ranking exact matches), select, map(row).
 * Every row returned is one the user could open.
 */
const TYPES = {
  product: {
    from: 'JOIN products p ON p.id = si.entity_id LEFT JOIN zones z ON z.id = p.zone_id',
    filter: () => ({ sql: '1 = 1', params: [] }),
    exact: 'UPPER(p.sku) = UPPER(?)',
    select: 'p.id, p.sku, p.name, p.category_id, p.status, z.name AS zone_name, p.material',
    map: r => ({ id: r.id, title: r.name, subtitle: [r.sku, r.zone_name, r.material].filter(Boolean).join(' · '), link: `/catalogue/products/${encodeURIComponent(r.sku)}`,
      sku: r.sku, name: r.name, categoryId: r.category_id, status: r.status === 'approved' ? null : r.status }),
  },
  document: {
    from: `JOIN documents d ON d.id = si.entity_id LEFT JOIN doc_types t ON t.id = d.type_id LEFT JOIN doc_categories dc ON dc.id = d.category_id
      LEFT JOIN document_versions v ON v.id = d.current_version_id`,
    filter: req => {
      const u = req.user; const parts = ["d.status <> 'archived'"]; const params = [];
      if (!isZeus(u)) { parts.push("(d.status = 'approved' OR d.created_by = ?)"); params.push(u.id); parts.push("d.visibility <> 'zeus_internal'"); }
      if (!seesCommercial(req)) parts.push("d.visibility <> 'commercial' AND COALESCE(dc.commercial, 0) = 0");
      parts.push("NOT EXISTS (SELECT 1 FROM category_access ca WHERE ca.category_id = d.category_id AND ca.role = ? AND ca.level = 'none')"); params.push(u.role);
      if (!u.all_markets) {
        const scope = req.scope || (req.scope = userMarkets(u));
        parts.push(`(d.markets IS NULL OR d.markets = '' OR NOT json_valid(d.markets) OR json_array_length(d.markets) = 0
          OR EXISTS (SELECT 1 FROM json_each(d.markets) j WHERE j.value IN (${scope.map(() => '?').join(',') || 'NULL'})))`);
        params.push(...scope);
      }
      return { sql: parts.join(' AND '), params };
    },
    exact: 'UPPER(d.name) = UPPER(?)',
    select: `d.id, d.name, d.status, t.name AS type_name, v.mime, v.expiry_date, v.version,
      (SELECT GROUP_CONCAT(p.sku, ', ') FROM document_products dp JOIN products p ON p.id = dp.product_id WHERE dp.document_id = d.id) AS skus`,
    map: r => ({ id: r.id, title: r.name, subtitle: [shortSkus(r.skus), r.type_name, r.version && `v${r.version}`].filter(Boolean).join(' · '),
      link: `/documents/${r.id}`, mime: r.mime, status: docStatus(r) }),
  },
  order: {
    from: 'JOIN orders o ON o.id = si.entity_id LEFT JOIN markets m ON m.code = o.market_code LEFT JOIN wholesalers w ON w.id = o.wholesaler_id',
    filter: req => scopeFilter(req, 'o.market_code'),
    exact: 'UPPER(o.ref) = UPPER(?) OR UPPER(COALESCE(o.po_number, \'\')) = UPPER(?)',
    select: 'o.id, o.ref, o.po_number, o.status, o.requested_date, m.name AS market_name, w.name AS wholesaler',
    map: r => ({ id: r.id, title: r.ref, subtitle: [r.market_name, r.wholesaler, r.requested_date && `requested ${fmtDate(r.requested_date)}`].filter(Boolean).join(' · '),
      link: `/supply-chain/orders/${encodeURIComponent(r.ref)}`, status: r.status }),
  },
  regulation: {
    from: 'JOIN regulations r ON r.id = si.entity_id',
    filter: () => ({ sql: '1 = 1', params: [] }),
    exact: 'UPPER(r.code) = UPPER(?) OR UPPER(r.short_name) = UPPER(?)',
    select: 'r.id, r.code, r.short_name, r.name, r.reference, r.status, r.status_label',
    map: r => ({ id: r.id, title: `${r.short_name} – ${r.name}`, subtitle: [r.reference].filter(Boolean).join(' · '),
      link: `/compliance/regulations/${encodeURIComponent(r.code)}`, status: r.status }),
  },
  complaint: {
    from: 'JOIN complaints c ON c.id = si.entity_id LEFT JOIN products p ON p.id = c.product_id',
    filter: req => {
      const s = scopeFilter(req, 'c.market_code');
      if (isZeus(req.user)) return s;
      return { sql: `${s.sql} AND COALESCE(c.internal, 0) = 0 AND (c.status <> 'draft' OR c.raised_by = ?)`, params: [...s.params, req.user.id] };
    },
    exact: 'UPPER(c.ref) = UPPER(?) OR UPPER(COALESCE(c.batch_code, \'\')) = UPPER(?)',
    select: 'c.id, c.ref, c.status, c.severity, p.sku, p.name AS product_name, c.product_text, c.raised_at',
    map: r => ({ id: r.id, title: r.ref, subtitle: [r.sku, r.product_name || r.product_text, r.severity && `${r.severity} severity`].filter(Boolean).join(' · '),
      link: `/complaints/${encodeURIComponent(r.ref)}`, status: r.status }),
  },
  enquiry: {
    from: 'JOIN enquiries e ON e.id = si.entity_id',
    filter: req => enquiryVisibility(req, 'e'),
    exact: 'UPPER(e.ref) = UPPER(?)',
    select: 'e.id, e.ref, e.subject, e.status, e.category',
    map: r => ({ id: r.id, title: r.subject, subtitle: [r.ref, categoryLabel(r.category)].join(' · '), link: `/enquiries/${encodeURIComponent(r.ref)}`,
      status: r.status, statusLabel: ENQUIRY_STATUS[r.status] }),
  },
  report: {
    from: 'JOIN reports r ON r.id = si.entity_id',
    filter: req => {
      const parts = []; const params = [];
      if (!isZeus(req.user)) parts.push("r.status = 'published'");
      if (!seesCommercial(req)) parts.push("COALESCE(r.rtype, '') NOT IN ('commercial', 'spend', 'pricing')");
      return { sql: parts.join(' AND ') || '1 = 1', params };
    },
    exact: 'UPPER(r.title) = UPPER(?)',
    select: 'r.id, r.title, r.period_label, r.status, r.rtype',
    map: r => ({ id: r.id, title: r.title, subtitle: [r.period_label, r.rtype && String(r.rtype).replace(/_/g, ' ').toUpperCase()].filter(Boolean).join(' · '),
      link: `/reports/${r.id}`, status: r.status }),
  },
};

function scopeFilter(req, col) {
  const scope = req.scope || (req.scope = userMarkets(req.user));
  return inList(col, scope);
}
const shortSkus = s => { if (!s) return ''; const a = s.split(', '); return a.length > 2 ? `${a.slice(0, 2).join(', ')} +${a.length - 2}` : s; };
const fmtDate = d => { const M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']; const [y, m, dd] = String(d).slice(0, 10).split('-'); return `${+dd} ${M[+m - 1]} ${y}`; };
function docStatus(r) {
  if (r.status !== 'approved') return r.status;
  if (!r.expiry_date) return 'current';
  const t = today();
  if (r.expiry_date < t) return 'expired';
  if (r.expiry_date <= addDays(t, 90)) return 'expiring';
  return 'current';
}

/** Tokens of the query: unicode word characters only (keeps FTS syntax out of user input). */
export function tokens(q) {
  return (String(q || '').toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).slice(0, 8);
}
const ftsQuery = toks => toks.map(t => `"${t}"*`).join(' ');

function exactParams(type, q) { return TYPES[type].exact.split('?').length - 1 === 2 ? [q, q] : [q]; }

/** One type: { total, items } for a page. mode = 'fts' | 'like'. */
function searchType(req, type, q, toks, { limit, offset }, mode) {
  const T = TYPES[type];
  const f = T.filter(req);
  let match, mparams;
  if (mode === 'fts') { match = 'si.search_index MATCH ?'; mparams = [ftsQuery(toks)]; }
  else {
    // every token must appear somewhere in title or body
    match = toks.map(() => "(si.title || ' ' || si.body) LIKE ?").join(' AND ');
    mparams = toks.map(t => `%${t}%`);
  }
  const where = `si.type = ? AND ${match} AND (${f.sql})`;
  const params = [type, ...mparams, ...f.params];
  const total = get(`SELECT COUNT(*) AS n FROM search_index si ${T.from} WHERE ${where}`, ...params).n;
  if (!total || !limit) return { total, items: [] };
  const rank = mode === 'fts' ? 'bm25(search_index, 0, 0, 10.0, 1.0, 0, 0)' : 'length(si.title)';
  const rows = all(`SELECT ${T.select} FROM search_index si ${T.from} WHERE ${where}
    ORDER BY CASE WHEN ${T.exact} THEN 0 ELSE 1 END, ${rank} LIMIT ? OFFSET ?`, ...params, ...exactParams(type, q), limit, offset);
  return { total, items: rows.map(T.map) };
}

/**
 * search(req, { q, type, limit, page, pageSize })
 * Without type: every group with up to `limit` items (header panel, "All" tab).
 * With type: that group paged (pageSize), plus totals of the other groups for the tab counts.
 */
export function search(req, { q, type, limit = 5, page = 1, pageSize = 25, types } = {}) {
  const query = String(q || '').trim();
  const toks = tokens(query);
  const wanted = types || GROUPS.map(g => g.type);
  if (toks.length === 0 || (query.length < 2 && toks.join('').length < 2)) return { q: query, total: 0, groups: [], counts: {} };

  const run = mode => {
    const groups = []; const counts = {};
    for (const g of GROUPS.filter(g => wanted.includes(g.type))) {
      const paged = type === g.type;
      const pg = paged ? { limit: pageSize, offset: (page - 1) * pageSize } : { limit: type ? 0 : limit, offset: 0 };
      const r = searchType(req, g.type, query, toks, pg, mode);
      counts[g.type] = r.total;
      if (r.total && (!type || paged)) groups.push({ type: g.type, label: g.label, total: r.total, items: r.items, ...(paged ? { page, pageSize } : {}) });
    }
    return { groups, counts };
  };

  let mode = hasFts() ? 'fts' : 'like';
  let res;
  try { res = run(mode); } catch (e) { if (mode === 'fts') { mode = 'like'; res = run(mode); } else throw e; }
  // LIKE fallback catches infix matches the prefix index misses (e.g. "1220" inside a GTIN or a code).
  if (mode === 'fts' && Object.values(res.counts).every(n => n === 0)) { mode = 'like'; res = run(mode); }
  const total = Object.values(res.counts).reduce((a, b) => a + b, 0);
  return { q: query, total, mode, groups: res.groups, counts: res.counts };
}

/** ENQ-001 suggested answers: up to 3 products, 3 documents, 2 regulations and 2 reports. */
export function suggest(req, q) {
  const caps = { product: 3, document: 3, regulation: 2, report: 2 };
  const r = search(req, { q, limit: 3, types: Object.keys(caps) });
  const out = { products: [], documents: [], regulations: [], reports: [] };
  for (const g of r.groups) out[`${g.type}s`] = g.items.slice(0, caps[g.type]);
  return out;
}

