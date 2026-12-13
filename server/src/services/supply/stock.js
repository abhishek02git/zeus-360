// Stock and cover (spec 4.4.4, SUP-030..037). One product-market "line" = all locations (Zeus DC + wholesaler) for
// that product in that market. Days of cover = floor(cases ÷ (weekly usage ÷ 7)).
import { all, get, run, tx, nowIso } from '../../db.js';
import { today, daysBetween } from '../../lib/http.js';
import { raiseAlert, resolveAlert } from '../../lib/activity.js';

export function coverSettings() {
  const s = Object.fromEntries(all("SELECT key, value FROM settings WHERE key IN ('stock.low_days','stock.watch_days')").map(r => [r.key, Number(r.value)]));
  return { lowDays: s['stock.low_days'] || 10, watchDays: s['stock.watch_days'] || 21 };
}

export function coverStatus(days, { lowDays, watchDays } = coverSettings()) {
  if (days == null) return 'no_usage';
  if (days < lowDays) return 'low';
  if (days < watchDays) return 'watch';
  return 'healthy';
}
export const STATUS_LABEL = { low: 'Low', watch: 'Watch', healthy: 'Healthy', no_usage: 'No usage data' };
const SEVERITY = { low: 3, watch: 2, healthy: 1, no_usage: 0 };
export const worstStatus = list => list.reduce((w, s) => (SEVERITY[s] > SEVERITY[w] ? s : w), 'no_usage');

export function daysCover(cases, weeklyUsage) {
  if (!weeklyUsage || weeklyUsage <= 0) return null;
  return Math.floor(cases / (weeklyUsage / 7));
}

const inList = (col, vals) => vals.length ? { sql: `${col} IN (${vals.map(() => '?').join(',')})`, params: vals } : { sql: '1 = 0', params: [] };

/** Raw stock rows (per location) under the filter set. */
export function stockRows(f, { zone = null, sku = null, q = null } = {}) {
  const parts = []; const params = [];
  const m = inList('st.market_code', f.markets); parts.push(m.sql); params.push(...m.params);
  if (f.category) { parts.push('p.category_id = ?'); params.push(f.category); }
  if (zone) { parts.push('p.zone_id = ?'); params.push(zone); }
  if (sku) { parts.push('p.sku = ?'); params.push(sku); }
  if (q) { parts.push('(p.sku LIKE ? OR p.name LIKE ?)'); params.push(`%${q}%`, `%${q}%`); }
  if (f.wholesaler) {
    parts.push(`st.market_code IN (SELECT market_code FROM wholesaler_markets WHERE wholesaler_id = ?) AND (st.location_type = 'warehouse' OR st.location_id = ?)`);
    params.push(f.wholesaler, f.wholesaler);
  }
  return all(`SELECT st.product_id, st.market_code, st.location_type, st.location_id, st.cases, st.weekly_usage, st.updated_at,
      p.sku, p.name, p.zone_id, p.category_id, p.case_qty, p.pallet_cases, p.art, p.status AS product_status,
      CASE st.location_type WHEN 'warehouse' THEN (SELECT display_name FROM sites WHERE id = st.location_id)
        ELSE (SELECT name FROM wholesalers WHERE id = st.location_id) END AS location
    FROM stock st JOIN products p ON p.id = st.product_id WHERE ${parts.join(' AND ')}
    ORDER BY p.sku, st.market_code, st.location_type DESC`, ...params);
}

/** Usage of a product-market line: the larger of the wholesaler-side and the DC-side weekly usage (same demand, seen twice). */
function lineUsage(rows) {
  const wh = rows.filter(r => r.location_type === 'wholesaler').reduce((a, r) => a + (r.weekly_usage || 0), 0);
  const dc = rows.filter(r => r.location_type === 'warehouse').reduce((a, r) => a + (r.weekly_usage || 0), 0);
  return Math.max(wh, dc);
}

/** Product-market lines with cover and status. Array carries lowDays/watchDays. */
export function stockLines(f, opts = {}) {
  const cfg = coverSettings();
  const groups = new Map();
  for (const r of stockRows(f, opts)) {
    const k = `${r.product_id}|${r.market_code}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(r);
  }
  const out = [];
  for (const rows of groups.values()) {
    const r0 = rows[0];
    const cases = rows.reduce((a, r) => a + r.cases, 0);
    const usage = lineUsage(rows);
    const days = daysCover(cases, usage);
    out.push({
      productId: r0.product_id, sku: r0.sku, name: r0.name, zoneId: r0.zone_id, categoryId: r0.category_id, art: r0.art, market: r0.market_code,
      cases, warehouseCases: rows.filter(r => r.location_type === 'warehouse').reduce((a, r) => a + r.cases, 0),
      wholesalerCases: rows.filter(r => r.location_type === 'wholesaler').reduce((a, r) => a + r.cases, 0),
      weeklyUsage: usage, daysCover: days, status: coverStatus(days, cfg), updatedAt: rows.map(r => r.updated_at).sort().at(-1),
      locations: rows.map(r => ({ type: r.location_type, id: r.location_id, name: r.location, cases: r.cases, weeklyUsage: r.weekly_usage,
        daysCover: daysCover(r.cases, r.weekly_usage), updatedAt: r.updated_at })),
    });
  }
  out.lowDays = cfg.lowDays; out.watchDays = cfg.watchDays;
  return out;
}

/** Stock by market (SUP-033 / HOME-004). */
export function stockByMarket(f, opts = {}) {
  const lines = stockLines(f, opts);
  const markets = all(`SELECT code, name, sites, sort FROM markets WHERE active = 1 AND ${inList('code', f.markets).sql} ORDER BY sort`, ...f.markets);
  return markets.map(m => {
    const ls = lines.filter(l => l.market === m.code);
    const cases = ls.reduce((a, l) => a + l.cases, 0);
    const usage = ls.reduce((a, l) => a + l.weeklyUsage, 0);
    const days = daysCover(cases, usage);
    return {
      market: m.code, name: m.name, sites: m.sites, cases, warehouseCases: ls.reduce((a, l) => a + l.warehouseCases, 0),
      wholesalerCases: ls.reduce((a, l) => a + l.wholesalerCases, 0), weeklyUsage: usage, daysCover: days, status: coverStatus(days),
      linesLow: ls.filter(l => l.status === 'low').length, linesWatch: ls.filter(l => l.status === 'watch').length, lines: ls.length,
      updatedAt: ls.map(l => l.updatedAt).sort().at(-1) || null,
    };
  });
}

/** Stock by product (SUP-032): one row per product, cases per market. */
export function stockByProduct(f, opts = {}) {
  const lines = stockLines(f, opts);
  const byP = new Map();
  for (const l of lines) {
    if (!byP.has(l.productId)) byP.set(l.productId, { productId: l.productId, sku: l.sku, name: l.name, zoneId: l.zoneId, categoryId: l.categoryId, art: l.art, markets: {}, lines: [] });
    const p = byP.get(l.productId);
    p.markets[l.market] = { cases: l.cases, daysCover: l.daysCover, status: l.status, weeklyUsage: l.weeklyUsage };
    p.lines.push(l);
  }
  return [...byP.values()].map(p => {
    const cases = p.lines.reduce((a, l) => a + l.cases, 0);
    const usage = p.lines.reduce((a, l) => a + l.weeklyUsage, 0);
    const days = daysCover(cases, usage);
    return { ...p, cases, weeklyUsage: usage, daysCover: days, status: worstStatus(p.lines.map(l => l.status)), totalStatus: coverStatus(days),
      updatedAt: p.lines.map(l => l.updatedAt).sort().at(-1) };
  });
}

export function stockFreshness() {
  const r = get('SELECT MAX(updated_at) AS at FROM stock');
  if (!r?.at) return { asAt: null, stale: false };
  const age = daysBetween(r.at.slice(0, 10), today());
  return { asAt: r.at, stale: age > 2 };
}

/** SUP-037: raise/resolve low-stock alerts for every product-market line (all markets). */
export function syncLowStockAlerts() {
  const markets = all('SELECT code FROM markets WHERE active = 1').map(m => m.code);
  const lines = stockLines({ markets, category: null, wholesaler: null });
  for (const l of lines) {
    const key = `low_stock:${l.sku}:${l.market}`;
    if (l.status === 'low') {
      const shortName = l.name;
      raiseAlert({ sourceKey: key, level: 'danger', pillar: 'supply_chain', title: `Projected low stock – ${shortName} (${l.market})`,
        detail: `${l.daysCover} days cover – Replenishment recommended`, link: `/supply-chain/stock?market=${l.market}&sku=${l.sku}`, market: l.market, ownerSide: 'zeus' });
    } else resolveAlert(key);
  }
}

/** PATCH /stock (stock.edit): [{ sku, market, locationType, locationId, cases, weeklyUsage }] */
export function patchStock(items) {
  let updated = 0;
  tx(() => {
    for (const it of items) {
      const p = get('SELECT id FROM products WHERE sku = ?', it.sku);
      if (!p) continue;
      const r = run(`UPDATE stock SET cases = COALESCE(?, cases), weekly_usage = COALESCE(?, weekly_usage), updated_at = ?, source = 'manual'
        WHERE product_id = ? AND market_code = ? AND location_type = ? AND location_id = ?`,
        it.cases ?? null, it.weeklyUsage ?? null, nowIso(), p.id, it.market, it.locationType, it.locationId);
      updated += Number(r.changes);
    }
  });
  syncLowStockAlerts();
  return updated;
}
