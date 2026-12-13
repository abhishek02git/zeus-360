// Full-text search index (spec NAV-044, NAV-048): one FTS5 table `search_index` (migration 002) holding
// products, documents, orders, regulations, complaints, enquiries and reports.
// reindexAll() rebuilds it (seed step 99); indexOne(type, id) keeps one record current after a write.
// Permission and market filtering happen at query time (services/platform/search.js) by joining back to the
// source tables, so the index itself only carries the searchable text.
import { all, get, run, tx } from '../db.js';

export const SEARCH_TYPES = ['product', 'document', 'order', 'regulation', 'complaint', 'enquiry', 'report'];

const join = (...parts) => parts.filter(v => v != null && v !== '').join(' ');

/** One SQL per type returning the source rows to index; `where` narrows to one id. */
const SOURCES = {
  product: where => all(`SELECT p.id, p.sku, p.name, p.tile_label, p.description, p.material, p.material_long, p.application,
      p.gtin, p.case_gtin, p.category_label, p.size, c.name AS category_name, z.name AS zone_name
    FROM products p LEFT JOIN product_categories c ON c.id = p.category_id LEFT JOIN zones z ON z.id = p.zone_id ${where}`)
    .map(r => ({ id: r.id, title: join(r.sku, r.name), market: null, commercial: 0,
      body: join(r.tile_label, r.description, r.material, r.material_long, r.application, r.gtin, r.case_gtin, r.category_label, r.category_name, r.zone_name, r.size) })),

  document: where => all(`SELECT d.id, d.name, d.reference_no, d.tags, d.issuing_body, d.visibility, d.markets,
      t.name AS type_name, c.name AS category_name, c.commercial AS cat_commercial,
      (SELECT GROUP_CONCAT(p.sku, ' ') FROM document_products dp JOIN products p ON p.id = dp.product_id WHERE dp.document_id = d.id) AS skus
    FROM documents d LEFT JOIN doc_types t ON t.id = d.type_id LEFT JOIN doc_categories c ON c.id = d.category_id ${where}`)
    .map(r => ({ id: r.id, title: r.name, market: null, commercial: r.visibility === 'commercial' || r.cat_commercial ? 1 : 0,
      body: join(r.skus, r.type_name, r.category_name, r.reference_no, r.issuing_body, tagText(r.tags)) })),

  order: where => all(`SELECT o.id, o.ref, o.po_number, o.market_code, w.name AS wholesaler, m.name AS market_name
    FROM orders o LEFT JOIN wholesalers w ON w.id = o.wholesaler_id LEFT JOIN markets m ON m.code = o.market_code ${where}`)
    .map(r => ({ id: r.id, title: r.ref, market: r.market_code, commercial: 0, body: join(r.po_number, r.wholesaler, r.market_name) })),

  regulation: where => all(`SELECT r.id, r.code, r.short_name, r.name, r.reference, r.scope, r.what_requires FROM regulations r ${where}`)
    .map(r => ({ id: r.id, title: join(r.code, r.short_name, '–', r.name), market: null, commercial: 0,
      body: join(r.reference, r.scope, r.what_requires) })),

  complaint: where => all(`SELECT c.id, c.ref, c.description, c.batch_code, c.product_text, c.market_code, p.sku, p.name AS product_name, b.batch
    FROM complaints c LEFT JOIN products p ON p.id = c.product_id LEFT JOIN batches b ON b.id = c.batch_id ${where}`)
    .map(r => ({ id: r.id, title: join(r.ref, r.sku, r.product_name || r.product_text), market: r.market_code, commercial: 0,
      body: join(r.description, r.batch_code, r.batch) })),

  enquiry: where => all(`SELECT e.id, e.ref, e.subject, e.category, e.market_code FROM enquiries e ${where}`)
    .map(r => ({ id: r.id, title: join(r.ref, r.subject), market: r.market_code, commercial: r.category === 'pricing_commercial' ? 1 : 0,
      body: String(r.category || '').replace(/_/g, ' ') })),

  report: where => all(`SELECT r.id, r.title, r.rtype, r.period_label FROM reports r ${where}`)
    .map(r => ({ id: r.id, title: r.title, market: null, commercial: 0, body: join(r.period_label, String(r.rtype || '').replace(/_/g, ' ')) })),
};

const ALIAS = { product: 'p', document: 'd', order: 'o', regulation: 'r', complaint: 'c', enquiry: 'e', report: 'r' };

function tagText(tags) {
  if (!tags) return '';
  try { const t = JSON.parse(tags); return Array.isArray(t) ? t.join(' ') : String(tags); } catch { return String(tags); }
}

function insertRows(type, rows) {
  for (const r of rows) {
    run('INSERT INTO search_index (type, entity_id, title, body, market_code, commercial) VALUES (?,?,?,?,?,?)',
      type, r.id, r.title || '', r.body || '', r.market, r.commercial);
  }
}

/** Rebuild the whole index. Tolerates empty tables (and missing ones, if a module is not built yet). */
export function reindexAll() {
  const counts = {};
  tx(() => {
    run('DELETE FROM search_index');
    for (const type of SEARCH_TYPES) {
      let rows = [];
      try { rows = SOURCES[type](''); } catch (e) { if (!/no such table/i.test(e.message)) throw e; }
      insertRows(type, rows);
      counts[type] = rows.length;
    }
  });
  return counts;
}

/** Refresh one record (call after create/update; removes the entry when the row no longer exists). */
export function indexOne(type, id) {
  if (!SOURCES[type] || id == null) return;
  tx(() => {
    run('DELETE FROM search_index WHERE type = ? AND entity_id = ?', type, Number(id));
    insertRows(type, SOURCES[type](`WHERE ${ALIAS[type]}.id = ${Number(id)}`));
  });
}

export function removeOne(type, id) { run('DELETE FROM search_index WHERE type = ? AND entity_id = ?', type, Number(id)); }

/** True when the runtime SQLite has FTS5 (NAV-048); the table exists only then. */
export function hasFts() {
  try { return !!get("SELECT 1 AS x FROM sqlite_master WHERE name = 'search_index'"); } catch { return false; }
}
