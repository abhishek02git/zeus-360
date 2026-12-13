// THE single source of KPI formulas (plan §2 "computed mode", spec Appendix B / DATA-020).
// Every KPI is computed from operational rows (orders, order lines, complaints, documents, stock, shipments …)
// for a filter set { markets, category, wholesaler, range } and returned in the Kpi shape of spec §6.5.1.
// The seed materialises the same numbers into metrics_monthly (seed/generate/95-metrics.js) via monthlyMetrics().
import { all, get } from '../db.js';
import { dateRange, addMonths, today, addDays, money } from '../lib/http.js';
import { marketFilter, seesCommercial } from '../lib/scope.js';
import { complianceCoverage } from '../lib/compliance.js';
import { PRIOR_WEIGHT, PRIOR_RECYCLED, EF } from '../../seed/world.js';
import { stockLines } from './supply/stock.js';

// Unit weights and recycled shares changed on 1 Jan 2026 (lightweighting, rPET adoption). Deliveries before that
// date use the prior specification so that y/y tonnage and CO2e reflect what was actually supplied (plan §4).
const SPEC_CHANGE_MONTH = '2026-01';
const FIBRE_GROUPS = ['paper_board', 'wood'];
const DELIVERED = "o.status IN ('delivered','closed') AND o.delivered_date IS NOT NULL";
const OPEN_ORDER = ['submitted', 'confirmed', 'in_production', 'dispatched', 'on_hold'];
const IN_TRANSIT = ['departed', 'in_transit', 'at_port', 'customs'];
const COMPLAINT_EXCLUDED = ['draft', 'withdrawn', 'not_justified'];
const COMPLAINT_CLOSED = ['closed', 'withdrawn', 'not_justified', 'draft'];

// ───────── filters ─────────
/** Build the KPI filter set from a request (global filters + market scope). overrides replace query keys. */
export function filtersFromReq(req, overrides = {}) {
  const query = { ...req.query, ...overrides };
  const shim = { user: req.user, scope: req.scope, query };
  const mf = marketFilter(shim);
  req.scope = shim.scope;
  return {
    markets: mf.markets, allMarkets: mf.all && !query.market, singleMarket: mf.single,
    category: query.category || null, wholesaler: query.wholesaler ? Number(query.wholesaler) : null,
    range: dateRange(query), commercial: req.user ? seesCommercial(req) : true,
  };
}

/** Filter set for the seed/materialiser: markets explicit, whole months. */
export function filtersFor({ markets, category = null, wholesaler = null, from, to }) {
  return { markets, category, wholesaler, range: dateRange({ from, to }), commercial: true, allMarkets: false };
}

const inList = (col, vals) => vals.length ? { sql: `${col} IN (${vals.map(() => '?').join(',')})`, params: vals } : { sql: '1 = 0', params: [] };

/** WHERE parts for orders (alias o) under the filter set. category → orders with at least one line in the category. */
export function orderWhere(f, { lineAlias = null } = {}) {
  const parts = []; const params = [];
  const m = inList('o.market_code', f.markets); parts.push(m.sql); params.push(...m.params);
  if (f.wholesaler) { parts.push('o.wholesaler_id = ?'); params.push(f.wholesaler); }
  if (f.category) {
    if (lineAlias) { parts.push(`${lineAlias}.product_id IN (SELECT id FROM products WHERE category_id = ?)`); }
    else parts.push('EXISTS (SELECT 1 FROM order_lines lx JOIN products px ON px.id = lx.product_id WHERE lx.order_id = o.id AND px.category_id = ?)');
    params.push(f.category);
  }
  return { sql: parts.join(' AND '), params };
}

// ───────── product attributes (weights, emission factors) ─────────
let productCache = null; let productCacheAt = 0;
function products() {
  if (productCache && Date.now() - productCacheAt < 60_000) return productCache;
  const rows = all('SELECT id, sku, name, category_id, zone_id, material, material_group, weight_g, case_qty, price_minor, recycled_pct, recyclable, fibre_cert, co2e_kg_per_1000 FROM products');
  productCache = new Map(rows.map(p => [p.id, p])); productCacheAt = Date.now();
  return productCache;
}
export function resetProductCache() { productCache = null; }

function efFor(p, recycledPct) {
  const mg = p.material_group;
  if (mg === 'paper_board') return EF.paper_board;
  if (mg === 'compostable') return EF.compostable;
  if (mg === 'wood') return EF.wood;
  if (mg === 'other') return EF.other;
  if (/PP/.test(p.material) && !/PET/.test(p.material)) return EF.plastic_pp;
  if (/PS/.test(p.material)) return EF.plastic_virgin_ps;
  const r = (recycledPct || 0) / 100;
  return r * EF.plastic_rpet + (1 - r) * EF.plastic_virgin_pet;
}

/** Specification in force for a delivery month: { weightG, recycledPct, co2eKgPerUnit }. */
export function specAt(p, month) {
  if (month >= SPEC_CHANGE_MONTH) return { weightG: p.weight_g || 0, recycledPct: p.recycled_pct || 0, co2eKgPerUnit: (p.co2e_kg_per_1000 || 0) / 1000 };
  const weightG = PRIOR_WEIGHT[p.sku] ?? p.weight_g ?? 0;
  const recycledPct = p.material_group === 'plastic' ? (PRIOR_RECYCLED[p.sku] ?? p.recycled_pct ?? 0) : (p.recycled_pct || 0);
  return { weightG, recycledPct, co2eKgPerUnit: (weightG / 1000) * (efFor(p, recycledPct) + EF.freight) };
}

// ───────── raw aggregates ─────────
/** Delivered order lines in [dayFrom, dayTo], grouped by delivery month and product. */
export function lineRows(f, dayFrom, dayTo) {
  const w = orderWhere(f, { lineAlias: 'l' });
  return all(`SELECT substr(o.delivered_date, 1, 7) AS month, l.product_id,
      SUM(l.cases) AS ordered, SUM(MIN(COALESCE(l.cases_delivered, 0), l.cases)) AS filled, SUM(COALESCE(l.cases_delivered, 0)) AS delivered,
      SUM(COALESCE(l.cases_delivered, 0) * COALESCE(l.price_minor, p.price_minor, 0)) AS spend_minor
    FROM orders o JOIN order_lines l ON l.order_id = o.id JOIN products p ON p.id = l.product_id
    WHERE ${DELIVERED} AND o.delivered_date BETWEEN ? AND ? AND ${w.sql}
    GROUP BY month, l.product_id`, dayFrom, dayTo, ...w.params);
}

const ZERO = () => ({ ordered: 0, filled: 0, delivered: 0, units: 0, spendMinor: 0, weightKg: 0, co2eKg: 0, plasticKg: 0, recycledPlasticKg: 0,
  recyclableKg: 0, fibreKg: 0, certFibreKg: 0, currentSpecWeightKg: 0 });

/** Sum line rows (optionally only those passing keep(row, product)) into volume/sustainability totals. */
export function summarise(rows, keep = null) {
  const P = products(); const t = ZERO();
  for (const r of rows) {
    const p = P.get(r.product_id); if (!p) continue;
    if (keep && !keep(r, p)) continue;
    const spec = specAt(p, r.month);
    const units = r.delivered * (p.case_qty || 0);
    const kg = units * spec.weightG / 1000;
    t.ordered += r.ordered; t.filled += r.filled; t.delivered += r.delivered; t.units += units; t.spendMinor += r.spend_minor;
    t.weightKg += kg; t.co2eKg += units * spec.co2eKgPerUnit;
    t.currentSpecWeightKg += units * (p.weight_g || 0) / 1000;
    if (p.material_group === 'plastic') { t.plasticKg += kg; t.recycledPlasticKg += kg * spec.recycledPct / 100; }
    if (p.recyclable) t.recyclableKg += kg;
    if (FIBRE_GROUPS.includes(p.material_group)) { t.fibreKg += kg; if (p.fibre_cert === 'FSC' || p.fibre_cert === 'PEFC') t.certFibreKg += kg; }
  }
  return t;
}

/** Delivered orders in [dayFrom, dayTo] grouped by delivery month: count, on-time-in-full, lead time. */
export function orderRows(f, dayFrom, dayTo) {
  const w = orderWhere(f);
  return all(`SELECT substr(o.delivered_date, 1, 7) AS month, COUNT(*) AS n,
      SUM(CASE WHEN o.on_time = 1 AND o.in_full = 1 THEN 1 ELSE 0 END) AS otif,
      SUM(CASE WHEN o.on_time = 1 THEN 1 ELSE 0 END) AS on_time, SUM(CASE WHEN o.in_full = 1 THEN 1 ELSE 0 END) AS in_full,
      SUM(julianday(o.delivered_date) - julianday(o.order_date)) AS lead_days
    FROM orders o WHERE ${DELIVERED} AND o.delivered_date BETWEEN ? AND ? AND ${w.sql} GROUP BY month`, dayFrom, dayTo, ...w.params);
}

/** Complaints raised in [dayFrom, dayTo] that count against quality, with quantity converted to cases. */
export function complaintRows(f, dayFrom, dayTo) {
  const parts = ['c.internal = 0', `c.status NOT IN (${COMPLAINT_EXCLUDED.map(() => '?').join(',')})`, 'substr(c.raised_at, 1, 10) BETWEEN ? AND ?'];
  const params = [...COMPLAINT_EXCLUDED, dayFrom, dayTo];
  const m = inList('c.market_code', f.markets); parts.push(m.sql); params.push(...m.params);
  if (f.category) { parts.push('p.category_id = ?'); params.push(f.category); }
  if (f.wholesaler) {
    parts.push(`(o.wholesaler_id = ? OR (c.order_id IS NULL AND c.market_code IN (SELECT market_code FROM wholesaler_markets WHERE wholesaler_id = ?)))`);
    params.push(f.wholesaler, f.wholesaler);
  }
  return all(`SELECT c.id, c.ref, substr(c.raised_at, 1, 7) AS month, c.qty, c.qty_unit, p.case_qty, c.status
    FROM complaints c LEFT JOIN products p ON p.id = c.product_id LEFT JOIN orders o ON o.id = c.order_id
    WHERE ${parts.join(' AND ')}`, ...params)
    .map(r => ({ ...r, cases: complaintCases(r) }));
}
export function complaintCases(r) {
  const q = Number(r.qty) || 0; const unit = String(r.qty_unit || 'cases').toLowerCase();
  if (unit.startsWith('case')) return q;
  if (unit.startsWith('pallet')) return q * 40;
  if (unit.startsWith('sleeve')) return r.case_qty ? (q * 50) / r.case_qty : 0;
  return r.case_qty ? q / r.case_qty : 0;  // units, pieces, items
}

// ───────── formatting helpers ─────────
const nf = (dp) => new Intl.NumberFormat('en-GB', { minimumFractionDigits: dp, maximumFractionDigits: dp });
const MINUS = '−';
export const fmtNum = (v, dp = 0) => v == null ? null : `${v < 0 ? MINUS : ''}${nf(dp).format(Math.abs(v))}`;
export const fmtPct = (v, dp = 1) => v == null ? null : `${fmtNum(v, dp)}%`;
export const fmtSigned = (v, dp = 1, unit = '') => v == null ? null : `${v > 0 ? '+' : v < 0 ? MINUS : '±'}${nf(dp).format(Math.abs(v))}${unit}`;
export function fmtCompact(v, { prefix = '', dp = 1 } = {}) {
  if (v == null) return null;
  const a = Math.abs(v); const s = v < 0 ? MINUS : '';
  if (a >= 1e6) return `${s}${prefix}${nf(dp).format(a / 1e6)}M`;
  if (a >= 1e4) return `${s}${prefix}${nf(0).format(a / 1e3)}k`;
  return `${s}${prefix}${nf(0).format(a)}`;
}
const ratio = (a, b) => (b ? (a / b) * 100 : null);
const change = (cur, prev) => (prev ? ((cur - prev) / prev) * 100 : null);

// ───────── definitions ─────────
/** Metric catalogue. kpi_definitions supplies name/target/direction where a row exists; extras are defined here. */
const EXTRA = {
  co2e_change: { name: 'Packaging CO2e', unit: '%', good: 'down', target: -10, op: '<=', pillar: 'sustainability', definition: 'Change in packaging CO2e vs the prior-year period.' },
  weight_change: { name: 'Packaging Weight', unit: '%', good: 'down', target: -10, op: '<=', pillar: 'sustainability', definition: 'Change in packaging tonnage vs the prior-year period.' },
  material_reduction_t: { name: 'Material Reduction', unit: 't', good: 'up', pillar: 'sustainability', definition: 'Prior-year tonnage − tonnage in the period.' },
  co2e_reduction_t: { name: 'Estimated CO2e Reduction', unit: 'tCO2e', good: 'up', pillar: 'sustainability', definition: 'Prior-year CO2e − CO2e in the period.' },
  open_orders: { name: 'Open Orders', unit: 'count', good: 'down', pillar: 'supply_chain', definition: 'Orders Submitted, Confirmed, In production, Dispatched or On hold.' },
  awaiting_confirmation: { name: 'Awaiting Confirmation', unit: 'count', good: 'down', pillar: 'supply_chain', definition: 'Reorder requests Submitted and not yet confirmed.' },
  shipments_in_transit: { name: 'Shipments In Transit', unit: 'count', good: 'down', pillar: 'supply_chain', definition: 'Shipments Departed, In transit, At port or Customs.' },
  lead_time_days: { name: 'Average Lead Time', unit: 'days', good: 'down', pillar: 'supply_chain', definition: 'Mean of delivered date − order date for orders delivered in the last 90 days.' },
  low_stock_lines: { name: 'Low-Stock Lines', unit: 'count', good: 'down', target: 0, op: '<=', pillar: 'supply_chain', definition: 'Product-market lines below the low-cover threshold.' },
  complaints_open: { name: 'Open Complaints', unit: 'count', good: 'down', pillar: 'quality', definition: 'Complaints not Closed, Withdrawn or Not justified, excluding internal findings.' },
  savings_delivered: { name: 'Savings Delivered', unit: 'EUR', good: 'up', target: 500000, op: '>=', amber: 50000, pillar: 'commercial', commercial: true, definition: 'Savings with status Delivered (delivered to date).' },
  orders_delivered: { name: 'Orders Delivered', unit: 'count', good: 'up', pillar: 'supply_chain', definition: 'Orders delivered in the period.' },
};

let defCache = null;
function definitions() {
  if (defCache) return defCache;
  const rows = all('SELECT * FROM kpi_definitions');
  defCache = Object.fromEntries(rows.map(d => [d.metric, { name: d.name, unit: d.unit, good: d.good_direction, target: d.target, op: d.target_op,
    amber: d.amber_margin, pillar: d.pillar, commercial: !!d.commercial, definition: d.definition, aggregation: d.aggregation }]));
  for (const [k, v] of Object.entries(EXTRA)) if (!defCache[k]) defCache[k] = v;
  setTimeout(() => { defCache = null; }, 60_000);
  return defCache;
}
export const KPI_METRICS = () => Object.keys(definitions());
export const metricDef = m => definitions()[m];

function rag(def, v) {
  if (v == null || def.target == null || !def.op) return null;
  const amber = def.amber ?? 0;
  if (def.op === '>=' || def.op === '=') return v >= def.target ? 'green' : v >= def.target - amber ? 'amber' : 'red';
  if (def.op === '<=') {
    if (def.unit === '%' && def.target < 0) return v <= def.target ? 'green' : v < 0 ? 'amber' : 'red';  // reduction goals
    return v <= def.target ? 'green' : v <= def.target + Math.max(amber, 1) ? 'amber' : 'red';
  }
  return null;
}

function formatValue(def, v) {
  if (v == null) return null;
  switch (def.unit) {
    case '%': return def.target != null && def.target < 0 ? fmtSigned(v, 1, '%') : fmtPct(v, 1);
    case 'EUR': return fmtCompact(v, { prefix: '€' });
    case 't': return `${fmtNum(v, 0)} t`;
    case 'tCO2e': return `${fmtNum(v, 0)} tCO₂e`;
    case 'units': return fmtCompact(v);
    case 'days': return `${fmtNum(v, 1)} days`;
    default: return fmtNum(v, 0);
  }
}
function formatTarget(def) {
  if (def.target == null) return null;
  const op = def.op === '>=' ? '≥ ' : def.op === '<=' ? '≤ ' : '';
  if (def.unit === '%') return def.target < 0 ? `${fmtSigned(def.target, 0, '%')} by 2028` : `${op}${fmtPct(def.target, 1)}`;
  if (def.unit === 'EUR') return `${fmtCompact(def.target, { prefix: '€' })} per year`;
  return `${op}${fmtNum(def.target)}`;
}

// ───────── the calculator ─────────
/**
 * A lazily evaluated KPI context for one filter set. All metrics share the same aggregates.
 *   const k = kpiContext(f); k.kpi('otif'); k.kpis(['availability','otif']); k.series('otif');
 */
export function kpiContext(f) {
  const r = f.range; const memo = {};
  const once = (key, fn) => (key in memo ? memo[key] : (memo[key] = fn()));
  const sparkFrom = `${addMonths(r.to, -11)}-01`;

  const lines = () => once('lines', () => summarise(lineRows(f, r.dayFrom, r.dayTo)));
  // Prior-year volumes are annualised when the comparison window starts before delivery history (seed starts 1 Jan 2025),
  // so a rolling 12-month window is compared with a full year, not 50 weeks. Ratios are unaffected.
  const priorFactor = () => once('priorFactor', () => coverageFactor(r.prevDayFrom, r.prevDayTo));
  const linesPrior = () => once('linesPrior', () => scaleVolumes(summarise(lineRows(f, r.prevDayFrom, r.prevDayTo)), priorFactor()));
  const linesSpark = () => once('linesSpark', () => byMonth(lineRows(f, sparkFrom, r.dayTo), rows => summarise(rows)));
  const linesSparkPrior = () => once('linesSparkPrior', () => byMonth(lineRows(f, shiftYear(sparkFrom), shiftYear(r.dayTo)), rows => summarise(rows)));
  const orders = () => once('orders', () => sumOrders(orderRows(f, r.dayFrom, r.dayTo)));
  const ordersPrior = () => once('ordersPrior', () => sumOrders(orderRows(f, r.prevDayFrom, r.prevDayTo)));
  const ordersSpark = () => once('ordersSpark', () => byMonth(orderRows(f, sparkFrom, r.dayTo), sumOrders));
  const ordersSparkPrior = () => once('ordersSparkPrior', () => byMonth(orderRows(f, shiftYear(sparkFrom), shiftYear(r.dayTo)), sumOrders));
  const compl = () => once('compl', () => sumCases(complaintRows(f, r.dayFrom, r.dayTo)));
  const complPrior = () => once('complPrior', () => sumCases(complaintRows(f, r.prevDayFrom, r.prevDayTo)) * priorFactor());
  const complSpark = () => once('complSpark', () => byMonth(complaintRows(f, sparkFrom, r.dayTo), sumCases));
  const complSparkPrior = () => once('complSparkPrior', () => byMonth(complaintRows(f, shiftYear(sparkFrom), shiftYear(r.dayTo)), sumCases));

  // value functions: (lines, orders, complaints) → number
  const V = {
    availability: (L) => ratio(L.filled, L.ordered),
    otif: (_L, O) => ratio(O.otif, O.n),
    quality: (L, _O, C) => (L.delivered ? 100 - ratio(C, L.delivered) : null),
    spend: (L) => L.spendMinor / 100,
    units: (L) => L.units,
    weight: (L) => L.weightKg / 1000,
    co2e: (L) => L.co2eKg / 1000,
    recycled: (L) => ratio(L.recycledPlasticKg, L.plasticKg),
    recyclability: (L) => ratio(L.recyclableKg, L.weightKg),
    certified_fibre: (L) => ratio(L.certFibreKg, L.fibreKg),
    orders_delivered: (_L, O) => O.n,
  };
  const valueAt = (m, which) => {
    const fn = V[m]; if (!fn) return null;
    if (which === 'prior') return fn(linesPrior(), ordersPrior(), complPrior());
    return fn(lines(), orders(), compl());
  };

  function kpi(metric) {
    const def = definitions()[metric];
    if (!def) return null;
    if (def.commercial && !f.commercial) return null;
    let value = null, prior = null, delta = null, deltaUnit = null, subLabel = null, spark = [], extra = {};
    if (V[metric]) {
      value = valueAt(metric); prior = valueAt(metric, 'prior');
      if (def.unit === '%') { delta = value != null && prior != null ? value - prior : null; deltaUnit = 'pp'; }
      else { delta = value != null ? change(value, prior) : null; deltaUnit = '%'; }
      spark = series(metric).map(p => p.value);
      if (metric === 'spend') subLabel = 'vs. prior year';
      if (metric === 'otif') extra = { delivered: orders().n, onTimeInFull: orders().otif };
      if (metric === 'availability') extra = { casesOrdered: lines().ordered, casesFilled: lines().filled };
      if (metric === 'quality') extra = { casesDelivered: lines().delivered, complaintCases: round(compl(), 1) };
    } else if (metric === 'compliance') {
      const ids = f.category ? all('SELECT id FROM products WHERE category_id = ?', f.category).map(p => p.id) : null;
      const c = complianceCoverage({ productIds: ids });
      value = c.pct; subLabel = c.ok === c.required ? 'All required documents' : `${fmtNum(c.ok)} of ${fmtNum(c.required)} required documents`;
      extra = { required: c.required, inPlace: c.ok };
    } else if (metric === 'co2e_change' || metric === 'weight_change') {
      const base = metric === 'co2e_change' ? 'co2e' : 'weight';
      value = change(valueAt(base), valueAt(base, 'prior')); subLabel = 'vs. prior year';
      spark = series(base).map(p => p.value);
      extra = { current: valueAt(base), prior: valueAt(base, 'prior') };
    } else if (metric === 'material_reduction_t') { value = valueAt('weight', 'prior') - valueAt('weight'); subLabel = 'vs. prior year'; }
    else if (metric === 'co2e_reduction_t') { value = valueAt('co2e', 'prior') - valueAt('co2e'); subLabel = 'vs. prior year'; }
    else if (metric === 'open_orders') { const o = openOrders(f); value = o.open; subLabel = `${fmtNum(o.submitted)} awaiting confirmation`; extra = o; }
    else if (metric === 'awaiting_confirmation') value = openOrders(f).submitted;
    else if (metric === 'shipments_in_transit') { const s = inTransit(f); value = s.n; subLabel = `${fmtNum(s.delayed)} delayed`; extra = s; }
    else if (metric === 'lead_time_days') {
      const t = today(); const o = sumOrders(orderRows(f, addDays(t, -90), t));
      value = o.n ? o.leadDays / o.n : null; subLabel = 'order to delivery, last 90 days';
    } else if (metric === 'low_stock_lines') {
      const ls = stockLines(f); value = ls.filter(l => l.status === 'low').length;
      subLabel = `below ${ls.lowDays ?? 10} days cover`;
    } else if (metric === 'complaints_open') {
      const c = openComplaints(f); value = c.open; subLabel = `${fmtNum(c.overdue)} overdue`; extra = c;
    } else if (metric === 'savings_delivered') {
      const s = savings(f); value = s.delivered; subLabel = `target ${formatTarget(def)}`;
    }
    const deltaGood = delta == null || Math.abs(delta) < 0.05 ? null : (def.good === 'up' ? delta > 0 : delta < 0);
    return {
      metric, name: def.name, unit: def.unit, pillar: def.pillar, value: value == null ? null : round(value, 4), formatted: formatValue(def, value),
      prior: prior == null ? null : round(prior, 4), delta: delta == null ? null : round(delta, 3),
      deltaFormatted: delta == null ? null : deltaUnit === 'pp' ? fmtSigned(delta, 1, 'pp') : fmtSigned(delta, 1, '%'),
      deltaGood, target: def.target ?? null, targetFormatted: formatTarget(def), rag: rag(def, value), subLabel,
      spark: spark.map(v => (v == null ? null : round(v, 3))), definition: def.definition, commercial: !!def.commercial, ...extra,
    };
  }

  /** 12 monthly points ending at the range end: [{ month, value, prior, target }] */
  function series(metric) {
    const def = definitions()[metric]; const fn = V[metric];
    if (!def || !fn) return [];
    const L = linesSpark(), O = ordersSpark(), C = complSpark();
    const LP = linesSparkPrior(), OP = ordersSparkPrior(), CP = complSparkPrior();
    const out = [];
    for (let i = 11; i >= 0; i--) {
      const m = addMonths(r.to, -i); const pm = addMonths(m, -12);
      const val = fn(L[m] || summarise([]), O[m] || sumOrders([]), C[m] || 0);
      const pri = fn(LP[pm] || summarise([]), OP[pm] || sumOrders([]), CP[pm] || 0);
      out.push({ month: m, value: val == null ? null : round(val, 4), prior: pri == null ? null : round(pri, 4), target: def.target ?? null });
    }
    return out;
  }

  return { filters: f, kpi, kpis: ms => ms.map(kpi).filter(Boolean), series, lines, linesPrior, orders, compl };
}

let historyStart = null; let historyAt = 0;
/** First delivery date in the data (cached 60 s). */
export function deliveryHistoryStart() {
  if (historyStart && Date.now() - historyAt < 60_000) return historyStart;
  historyStart = get("SELECT MIN(delivered_date) AS d FROM orders WHERE delivered_date IS NOT NULL")?.d || '0000-01-01'; historyAt = Date.now();
  return historyStart;
}
const dayDiff = (a, b) => Math.round((new Date(b + 'T00:00:00Z') - new Date(a + 'T00:00:00Z')) / 86400000) + 1;
function coverageFactor(from, to) {
  const start = deliveryHistoryStart();
  if (start <= from || start > to) return 1;
  return dayDiff(from, to) / dayDiff(start, to);
}
function scaleVolumes(t, k) {
  if (k === 1) return t;
  const o = { ...t };
  for (const key of ['ordered', 'filled', 'delivered', 'units', 'spendMinor', 'weightKg', 'co2eKg', 'plasticKg', 'recycledPlasticKg', 'recyclableKg', 'fibreKg', 'certFibreKg', 'currentSpecWeightKg']) o[key] = t[key] * k;
  o.annualised = k;
  return o;
}

// ───────── small aggregates used by several screens ─────────
function sumOrders(rows) {
  const t = { n: 0, otif: 0, onTime: 0, inFull: 0, leadDays: 0 };
  for (const r of rows) { t.n += r.n; t.otif += r.otif; t.onTime += r.on_time; t.inFull += r.in_full; t.leadDays += r.lead_days || 0; }
  return t;
}
const sumCases = rows => rows.reduce((a, r) => a + r.cases, 0);
function byMonth(rows, reducer) {
  const g = {};
  for (const r of rows) (g[r.month] ||= []).push(r);
  return Object.fromEntries(Object.entries(g).map(([m, rs]) => [m, reducer(rs)]));
}
const shiftYear = d => `${+d.slice(0, 4) - 1}${d.slice(4)}`;
const round = (v, dp) => Math.round(v * 10 ** dp) / 10 ** dp;

export function openOrders(f) {
  const w = orderWhere(f);
  const r = get(`SELECT SUM(CASE WHEN o.status IN (${OPEN_ORDER.map(() => '?').join(',')}) THEN 1 ELSE 0 END) AS open,
      SUM(CASE WHEN o.status = 'submitted' THEN 1 ELSE 0 END) AS submitted, SUM(CASE WHEN o.status = 'on_hold' THEN 1 ELSE 0 END) AS on_hold
    FROM orders o WHERE ${w.sql}`, ...OPEN_ORDER, ...w.params);
  return { open: r?.open || 0, submitted: r?.submitted || 0, onHold: r?.on_hold || 0 };
}

/** Shipment market filter: destination market, or factory→DC shipments into a DC serving the markets in scope. */
export function shipmentWhere(f, alias = 's') {
  const parts = []; const params = [];
  const dcs = warehousesFor(f.markets).map(w => w.id);
  const m = inList(`${alias}.market_code`, f.markets);
  const d = dcs.length ? `(${alias}.dest_type = 'warehouse' AND ${alias}.dest_id IN (${dcs.map(() => '?').join(',')}) AND ${alias}.market_code IS NULL)` : '1 = 0';
  parts.push(`(${m.sql} OR ${d})`); params.push(...m.params, ...dcs);
  if (f.wholesaler) { parts.push(`(${alias}.dest_type = 'wholesaler' AND ${alias}.dest_id = ?)`); params.push(f.wholesaler); }
  if (f.category) { parts.push(`EXISTS (SELECT 1 FROM shipment_items si JOIN products p ON p.id = si.product_id WHERE si.shipment_id = ${alias}.id AND p.category_id = ?)`); params.push(f.category); }
  return { sql: parts.join(' AND '), params };
}

/** Zeus warehouses serving any of the markets (via world drivers: the DC on each market's stock rows, else by country). */
export function warehousesFor(markets) {
  if (!markets.length) return [];
  const fromStock = all(`SELECT DISTINCT s.id, s.code, s.display_name, s.name, s.country, s.city FROM stock st JOIN sites s ON s.id = st.location_id
    WHERE st.location_type = 'warehouse' AND ${inList('st.market_code', markets).sql}`, ...markets);
  if (fromStock.length) return fromStock;
  return all("SELECT id, code, display_name, name, country, city FROM sites WHERE kind = 'warehouse'");
}

export function inTransit(f) {
  const w = shipmentWhere(f);
  const r = get(`SELECT COUNT(*) AS n, SUM(CASE WHEN s.delayed = 1 THEN 1 ELSE 0 END) AS delayed, SUM(COALESCE(s.cases, 0)) AS cases
    FROM shipments s WHERE s.status IN (${IN_TRANSIT.map(() => '?').join(',')}) AND ${w.sql}`, ...IN_TRANSIT, ...w.params);
  return { n: r?.n || 0, delayed: r?.delayed || 0, cases: r?.cases || 0 };
}

export function openComplaints(f) {
  const parts = ['c.internal = 0', `c.status NOT IN (${COMPLAINT_CLOSED.map(() => '?').join(',')})`];
  const params = [...COMPLAINT_CLOSED];
  const m = inList('c.market_code', f.markets); parts.push(m.sql); params.push(...m.params);
  if (f.category) { parts.push('p.category_id = ?'); params.push(f.category); }
  const t = today();
  const r = get(`SELECT COUNT(*) AS n, SUM(CASE WHEN c.breached = 1 OR (c.due_close IS NOT NULL AND c.due_close < ?) THEN 1 ELSE 0 END) AS overdue
    FROM complaints c LEFT JOIN products p ON p.id = c.product_id WHERE ${parts.join(' AND ')}`, t, ...params);
  return { open: r?.n || 0, overdue: r?.overdue || 0 };
}

export function savings(_f) {
  const r = get("SELECT SUM(COALESCE(delivered_minor, 0)) AS d, SUM(COALESCE(annual_minor, 0)) AS a FROM savings WHERE status = 'delivered'");
  const all_ = get("SELECT SUM(COALESCE(delivered_minor, 0)) AS d FROM savings WHERE status NOT IN ('idea','stopped')");
  return { delivered: (r?.d || 0) / 100, annualised: (r?.a || 0) / 100, deliveredToDate: (all_?.d || 0) / 100 };
}

// ───────── materialisation (seed → metrics_monthly) ─────────
/**
 * Monthly values per metric for a market list and optional product dimension (keep(row, product)).
 * Returns [{ month, metric, value, weight }] where weight is the denominator for ratio metrics.
 */
export function monthlyMetrics({ markets, fromMonth, toMonth, keep = null, includeOrders = true, includeQuality = true }) {
  const f = { markets, category: null, wholesaler: null };
  const dayTo = toMonth === today().slice(0, 7) ? today() : `${toMonth}-31`;
  const L = byMonth(lineRows(f, `${fromMonth}-01`, dayTo), rows => summarise(rows, keep));
  const O = includeOrders ? byMonth(orderRows(f, `${fromMonth}-01`, dayTo), sumOrders) : {};
  const C = includeQuality ? byMonth(complaintRows(f, `${fromMonth}-01`, dayTo), sumCases) : {};
  const out = [];
  for (let m = fromMonth; m <= toMonth; m = addMonths(m, 1)) {
    const l = L[m]; if (!l) continue;
    const push = (metric, value, weight = null) => { if (value != null && Number.isFinite(value)) out.push({ month: m, metric, value: round(value, 4), weight }); };
    push('availability', ratio(l.filled, l.ordered), l.ordered);
    if (includeOrders && O[m]) push('otif', ratio(O[m].otif, O[m].n), O[m].n);
    if (includeQuality) push('quality', l.delivered ? 100 - ratio(C[m] || 0, l.delivered) : null, l.delivered);
    push('spend', l.spendMinor / 100); push('units', l.units); push('weight', l.weightKg / 1000); push('co2e', l.co2eKg / 1000);
    push('recycled', ratio(l.recycledPlasticKg, l.plasticKg), l.plasticKg / 1000);
    push('recyclability', ratio(l.recyclableKg, l.weightKg), l.weightKg / 1000);
    push('certified_fibre', ratio(l.certFibreKg, l.fibreKg), l.fibreKg / 1000);
  }
  return out;
}

export { money };
