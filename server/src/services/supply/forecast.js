// Usage & forecast (HOME-010, SUP-050..053). Usage = packaging units consumed by Circle K stores, as reported per month
// in usage_monthly (units_actual); prior year = units_actual of the same month a year earlier; forecast = Zeus demand
// planning (units_forecast). The current month is month-to-date (flagged `partial`). Cases = units ÷ case quantity.
import { all, get } from '../../db.js';
import { addMonths, today } from '../../lib/http.js';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const inList = (col, vals) => vals.length ? { sql: `${col} IN (${vals.map(() => '?').join(',')})`, params: vals } : { sql: '1 = 0', params: [] };

/** Monthly sums of usage_monthly for the filter set: { month: { actual, forecast } } in units or cases. */
function usageByMonth(f, fromMonth, toMonth, { productIds, unit }) {
  const hasProductRows = !!get('SELECT 1 AS x FROM usage_monthly WHERE product_id <> 0 LIMIT 1');
  const hasWholesalerRows = !!get('SELECT 1 AS x FROM usage_monthly WHERE wholesaler_id <> 0 LIMIT 1');
  const parts = ['u.month BETWEEN ? AND ?']; const params = [fromMonth, toMonth];
  const notes = [];
  const m = inList('u.market_code', f.markets); parts.push(m.sql); params.push(...m.params);
  if (f.wholesaler && hasWholesalerRows) { parts.push('u.wholesaler_id = ?'); params.push(f.wholesaler); }
  else { parts.push('u.wholesaler_id = 0'); if (f.wholesaler) notes.push('wholesaler'); }
  const byProduct = hasProductRows && (productIds || unit === 'cases');
  if (byProduct) {
    parts.push('u.product_id <> 0');
    if (productIds) { const p = inList('u.product_id', productIds); parts.push(p.sql); params.push(...p.params); }
  } else { parts.push('u.product_id = 0'); if (productIds) notes.push('category'); }
  const div = unit === 'cases' && byProduct ? 'COALESCE(NULLIF(p.case_qty, 0), 1000)' : '1.0';
  const rows = all(`SELECT u.month, SUM(u.units_actual / ${div}) AS actual, SUM(u.units_forecast / ${div}) AS forecast, COUNT(u.units_actual) AS n_actual
    FROM usage_monthly u LEFT JOIN products p ON p.id = u.product_id WHERE ${parts.join(' AND ')} GROUP BY u.month`, ...params);
  return { byMonth: Object.fromEntries(rows.map(r => [r.month, { actual: r.n_actual ? r.actual : null, forecast: r.forecast }])), notes };
}

/**
 * points: [{ month, label, actual, forecast, prior, variance, variancePct, priorPct, future, partial }] for the range months
 * (or the last `months`), plus up to `ahead` future months with forecast only.
 */
export function usageSeries(f, { sku = null, unit = 'units', ahead = 0, months = null } = {}) {
  const r = f.range;
  const toMonth = r.to; const fromMonth = months ? addMonths(toMonth, -(months - 1)) : r.from;
  const productIds = sku ? all('SELECT id FROM products WHERE sku = ?', sku).map(p => p.id)
    : f.category ? all('SELECT id FROM products WHERE category_id = ?', f.category).map(p => p.id) : null;
  const endMonth = addMonths(toMonth, ahead);
  const u = usageByMonth(f, addMonths(fromMonth, -12), endMonth, { productIds, unit });
  const thisMonth = today().slice(0, 7);
  const points = [];
  for (let m = fromMonth; m <= endMonth; m = addMonths(m, 1)) {
    const cur = u.byMonth[m] || {}; const pri = u.byMonth[addMonths(m, -12)] || {};
    const future = m > thisMonth; const partial = m === thisMonth;
    const actual = future ? null : (cur.actual ?? null);
    const forecast = cur.forecast ?? null;
    const prior = future ? null : (pri.actual ?? null);
    const variance = actual != null && forecast != null && !partial ? actual - forecast : null;
    points.push({ month: m, label: MONTHS[+m.slice(5, 7) - 1], actual: round(actual), forecast: round(forecast), prior: round(prior), variance: round(variance),
      variancePct: variance != null && forecast ? Math.round((variance / forecast) * 1000) / 10 : null,
      priorPct: actual != null && prior && !partial ? Math.round(((actual - prior) / prior) * 1000) / 10 : null, future, partial });
  }
  return { unit, points, notFilteredBy: u.notes, partialMonth: points.some(p => p.partial) ? thisMonth : null };
}

const round = v => (v == null ? null : Math.round(v));

/** SUP-051 KPI row for the forecast tab. */
export function forecastKpis(series) {
  const past = series.points.filter(p => !p.future);
  const full = past.filter(p => !p.partial);
  const usage = past.reduce((a, p) => a + (p.actual || 0), 0);
  // like-for-like comparisons use complete months only (the current month is month-to-date)
  const usageFull = full.reduce((a, p) => a + (p.actual || 0), 0);
  const prior = full.reduce((a, p) => a + (p.prior || 0), 0);
  const both = full.filter(p => p.actual && p.forecast);
  const mape = both.length ? both.reduce((a, p) => a + Math.abs(p.actual - p.forecast) / p.actual, 0) / both.length : null;
  const peak = full.reduce((b, p) => (!b || p.actual > b.actual ? p : b), null);
  return {
    usage, usageCompleteMonths: usageFull, prior, vsPriorPct: prior ? ((usageFull - prior) / prior) * 100 : null, completeMonths: full.length,
    accuracyPct: mape == null ? null : 100 - mape * 100, peakMonth: peak?.month || null, peakValue: peak?.actual ?? null,
  };
}
