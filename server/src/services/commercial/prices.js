// Price list (COM-010..014) and per-product price history (COM-012).
import { all, get } from '../../db.js';
import { today, addDays, addMonths, money, paging, notFound } from '../../lib/http.js';
import { productWhere, PRODUCT_SELECT, shortMaterial } from '../catalogue/common.js';
import { deliveredLines } from '../sustainability/footprint.js';
import { groupBy, monthList } from './common.js';

const SORTS = {
  sku: 'p.sku', name: 'p.name COLLATE NOCASE', zone: 'COALESCE(z.sort, 99), p.sku', price: 'p.price_minor', per1000: '(p.price_minor * 1.0 / p.case_qty)',
  lastChangePct: 'lc.change_pct', lastChangeDate: 'lc.effective', validTo: 'p.price_valid_to',
};

/** Latest price change per product (row of price_history with a change). */
const LAST_CHANGE = `LEFT JOIN (SELECT h.product_id, h.effective, h.change_pct, h.reason FROM price_history h
    WHERE h.id = (SELECT h2.id FROM price_history h2 WHERE h2.product_id = h.product_id AND h2.effective <= ? AND h2.change_pct IS NOT NULL
      ORDER BY h2.effective DESC, h2.id DESC LIMIT 1)) lc ON lc.product_id = p.id`;

function where(req) {
  const w = productWhere(req, req.query);
  const sql = [w.sql, "p.status <> 'discontinued'"]; const params = [...w.params];
  if (req.query.changed === '90d') { sql.push('lc.effective >= ?'); params.push(addDays(today(), -90)); }
  if (req.query.toConfirm === '1') sql.push('p.price_minor IS NULL');
  if (req.query.currency) { sql.push('p.currency = ?'); params.push(req.query.currency); }
  return { sql: sql.join(' AND '), params };
}

export function priceRow(p) {
  const per1000 = p.price_minor != null && p.case_qty ? Math.round((p.price_minor / p.case_qty) * 1000) : null;
  return {
    id: p.id, sku: p.sku, name: p.name, size: p.size, material: shortMaterial(p.material), materialGroup: p.material_group, art: p.art,
    zoneId: p.zone_id, zoneName: p.zone_name, categoryId: p.category_id, caseQty: p.case_qty, palletCases: p.pallet_cases, cbm: p.cbm,
    price: money(p.price_minor, p.currency || 'EUR'), per1000: money(per1000, p.currency || 'EUR'), currency: p.currency,
    validFrom: p.price_valid_from, validTo: p.price_valid_to, priceBasis: p.price_basis,
    lastChangePct: p.lc_pct ?? null, lastChangeDate: p.lc_effective ?? null, lastChangeReason: p.lc_reason ?? null,
  };
}

export function listPrices(req, { all: everything = false } = {}) {
  const w = where(req); const pg = paging(req.query, { defaultSize: 50, max: 200 });
  const order = SORTS[String(req.query.sort || '').split(':')[0]] ? `${SORTS[req.query.sort.split(':')[0]]} ${req.query.sort.endsWith(':desc') ? 'DESC' : 'ASC'}` : 'COALESCE(z.sort, 99), p.sku';
  const base = `${PRODUCT_SELECT.replace('SELECT p.*', 'SELECT p.*, lc.change_pct AS lc_pct, lc.effective AS lc_effective, lc.reason AS lc_reason')} ${LAST_CHANGE} WHERE ${w.sql}`;
  const t = today();
  const total = get(`SELECT COUNT(*) AS n FROM (${base})`, t, ...w.params).n;
  const rows = all(`${base} ORDER BY ${order} ${everything ? '' : 'LIMIT ? OFFSET ?'}`, t, ...w.params, ...(everything ? [] : [pg.limit, pg.offset]));
  const currencies = all("SELECT DISTINCT currency FROM products WHERE currency IS NOT NULL").map(r => r.currency);
  return { items: rows.map(priceRow), total, pg, currencies };
}

export const EXPORT_COLUMNS = [
  { key: 'sku', label: 'SKU' }, { key: 'name', label: 'Description' }, { key: 'size', label: 'Size' }, { key: 'material', label: 'Material' },
  { key: 'caseQty', label: 'Case Qty' }, { key: 'palletCases', label: 'Pallet (cases)' }, { key: 'cbm', label: 'CBM' },
  { key: 'price', label: 'Price per case' }, { key: 'per1000', label: 'Price per 1,000 units' }, { key: 'currency', label: 'Currency' },
  { key: 'validFrom', label: 'Valid from' }, { key: 'validTo', label: 'Valid to' }, { key: 'lastChangePct', label: 'Last change %' }, { key: 'lastChangeDate', label: 'Last change date' },
];

export function priceHistory(req, sku) {
  const p = get(`${PRODUCT_SELECT.replace('SELECT p.*', 'SELECT p.*, lc.change_pct AS lc_pct, lc.effective AS lc_effective, lc.reason AS lc_reason')} ${LAST_CHANGE} WHERE p.sku = ?`, today(), sku);
  if (!p) throw notFound('Product not found.');
  const history = all(`SELECT h.effective, h.price_minor, h.currency, h.change_pct, h.reason, n.ref AS notice_ref, h.market_code
    FROM price_history h LEFT JOIN price_notices n ON n.id = h.notice_id WHERE h.product_id = ? ORDER BY h.effective, h.id`, p.id)
    .map(h => ({ effective: h.effective, price: money(h.price_minor, h.currency), changePct: h.change_pct, reason: h.reason, noticeRef: h.notice_ref, market: h.market_code }));
  const t = today(); const toM = t.slice(0, 7); const fromM = addMonths(toM, -11);
  const lines = deliveredLines(req, `${fromM}-01`, t, { productId: p.id });
  const byM = groupBy(lines, l => l.month);
  const months = monthList(fromM, toM).map(m => { const g = byM.get(m) || { valueMinor: 0, cases: 0, units: 0 }; return { month: m, cases: g.cases, units: g.units, spend: money(g.valueMinor) }; });
  const tot = lines.reduce((a, l) => ({ cases: a.cases + l.cases, units: a.units + l.units, v: a.v + l.valueMinor }), { cases: 0, units: 0, v: 0 });
  const pending = all(`SELECT n.ref, n.status, n.effective, l.new_minor, l.currency FROM price_notice_lines l JOIN price_notices n ON n.id = l.notice_id
    WHERE l.product_id = ? AND n.status IN ('issued','acknowledged','queried') ORDER BY n.effective`, p.id)
    .map(r => ({ ref: r.ref, status: r.status, effective: r.effective, newPrice: money(r.new_minor, r.currency) }));
  return { product: priceRow(p), history, months, last12: { cases: tot.cases, units: tot.units, spend: money(tot.v) }, pendingNotices: pending };
}
