// Commercial shared helpers: spend from delivered order lines (Appendix B annual_spend), settings, users.
import { all, get } from '../../db.js';
import { today, addDays, addMonths, money } from '../../lib/http.js';
import { productMap } from '../sustainability/footprint.js';
import { filtersFromReq, lineRows } from '../kpi.js';

export const CONFIDENTIAL = 'Commercial – confidential';

/** Agreement kinds and status labels (COM-020). */
export const AGREEMENT_KINDS = { supply: 'Supply agreement', price: 'Price agreement', rebate: 'Rebate', service_level: 'Service level', nda: 'Non-disclosure' };
export const SAVING_KINDS = { specification: 'Specification change', material: 'Material change', logistics: 'Logistics', volume_rebate: 'Volume / rebate', range: 'Range rationalisation' };

export const kindLabel = (map, k) => map[k] || (k ? String(k).replace(/_/g, ' ').replace(/^\w/, c => c.toUpperCase()) : null);

export const userName = id => {
  if (!id) return null;
  const u = get('SELECT first_name, last_name, org FROM users WHERE id = ?', id);
  return u ? `${u.first_name} ${u.last_name}` : null;
};

export function setting(key) { return get('SELECT value FROM settings WHERE key = ?', key)?.value ?? null; }

/**
 * Spend lines for the current and prior period of the global range, from the shared KPI calculator (services/kpi.js,
 * value = delivered cases × line price) so totals equal the Home / Executive "Annual Spend" tile.
 * Filters: market (scope), category, wholesaler, zone. Returns { f, range, cur, prev, products }.
 */
export function spendLines(req) {
  const f = filtersFromReq(req);
  const products = productMap();
  const zone = req.query.zone || null;
  const pull = (from, to) => f.markets.flatMap(m => lineRows({ ...f, markets: [m] }, from, to).map(r => {
    const p = products.get(r.product_id);
    return { productId: r.product_id, market: m, month: r.month, cases: r.delivered, units: r.delivered * (p?.case_qty || 0), valueMinor: r.spend_minor };
  })).filter(l => !zone || (zone === 'unassigned' ? !products.get(l.productId)?.zone_id : products.get(l.productId)?.zone_id === zone));
  return { f, range: f.range, cur: pull(f.range.dayFrom, f.range.dayTo), prev: pull(f.range.prevDayFrom, f.range.prevDayTo), products };
}

export const sum = (rows, k) => rows.reduce((a, r) => a + (r[k] || 0), 0);

/** Group lines by a key function; returns Map key → { valueMinor, cases, units }. */
export function groupBy(lines, keyFn) {
  const m = new Map();
  for (const l of lines) {
    const k = keyFn(l);
    const g = m.get(k) || { valueMinor: 0, cases: 0, units: 0 };
    g.valueMinor += l.valueMinor || 0; g.cases += l.cases || 0; g.units += l.units || 0;
    m.set(k, g);
  }
  return m;
}

/**
 * Volume-weighted price change: Σ cur cases × cur avg price ÷ Σ cur cases × prior avg price − 1 (per case),
 * over products sold in both periods.
 */
export function priceChange(cur, prev) {
  const c = groupBy(cur, l => l.productId), p = groupBy(prev, l => l.productId);
  let now = 0, then = 0;
  for (const [id, g] of c) {
    const q = p.get(id); if (!q || !q.cases || !g.cases) continue;
    now += g.valueMinor; then += g.cases * (q.valueMinor / q.cases);
  }
  return then ? (now / then - 1) * 100 : null;
}

/** Months between two YYYY-MM inclusive. */
export function monthList(from, to) {
  const out = []; for (let m = from; m <= to; m = addMonths(m, 1)) out.push(m); return out;
}

/** The agreement that governs notice periods: the active price agreement, else the active supply agreement. */
export function governingAgreement() {
  const t = today();
  return get(`SELECT * FROM agreements WHERE status IN ('active','expiring') AND (start_date IS NULL OR start_date <= ?) AND (end_date IS NULL OR end_date >= ?)
    ORDER BY CASE kind WHEN 'price' THEN 0 WHEN 'supply' THEN 1 ELSE 2 END, end_date LIMIT 1`, t, t);
}

/** Display status for an agreement: active → expiring within 180 days; past end → expired. */
export function agreementStatus(a, t = today()) {
  if (['draft', 'terminated'].includes(a.status)) return a.status;
  if (a.end_date && a.end_date < t) return 'expired';
  if (a.end_date && a.end_date <= addDays(t, 180)) return 'expiring';
  return a.status === 'expiring' ? 'active' : a.status;
}

export { money, all, get };
