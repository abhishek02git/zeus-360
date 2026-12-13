// Home dashboard widgets (spec 4.2 HOME-001..023) and the shared pipeline / alerts used by Supply Chain and Executive.
import { all, get } from '../../db.js';
import { today, addDays, money, json } from '../../lib/http.js';
import { seesCommercial } from '../../lib/scope.js';
import { can, isZeus } from '../../auth/permissions.js';
import { kpiContext, inTransit, warehousesFor, fmtNum, fmtSigned, fmtPct } from '../kpi.js';
import { stockLines, stockByMarket } from './stock.js';
import { usageSeries } from './forecast.js';

const inList = (col, vals) => vals.length ? { sql: `${col} IN (${vals.map(() => '?').join(',')})`, params: vals } : { sql: '1 = 0', params: [] };
const setting = (key, fallback) => get('SELECT value FROM settings WHERE key = ?', key)?.value ?? fallback;

// ───────── alerts (WF-1204) ─────────
const LEVEL_RANK = { danger: 0, warning: 1, info: 2 };
// Operational risks first: a stock-out matters more today than a paperwork expiry of the same level.
const PILLAR_RANK = { supply_chain: 0, quality: 1, compliance: 2, sustainability: 3, commercial: 4 };
export function visibleAlerts(req, f, { limit = null, pillar = null } = {}) {
  const parts = ['a.resolved_at IS NULL']; const params = [];
  const m = inList('a.market_code', f.markets);
  parts.push(`(a.market_code IS NULL OR ${m.sql})`); params.push(...m.params);
  if (!seesCommercial(req)) parts.push("a.commercial = 0 AND a.pillar <> 'commercial'");
  if (pillar) { parts.push('a.pillar = ?'); params.push(pillar); }
  const rows = all(`SELECT a.* FROM alerts a WHERE ${parts.join(' AND ')}`, ...params)
    .sort((x, y) => (LEVEL_RANK[x.level] - LEVEL_RANK[y.level]) || ((PILLAR_RANK[x.pillar] ?? 9) - (PILLAR_RANK[y.pillar] ?? 9)) || String(y.created_at).localeCompare(String(x.created_at)));
  const t = today();
  const items = rows.map(a => ({ id: a.id, level: a.level, pillar: a.pillar, title: a.title, detail: a.detail, link: a.link, market: a.market_code,
    sourceKey: a.source_key, ownerSide: a.owner_side || (a.pillar === 'supply_chain' || a.pillar === 'quality' ? 'zeus' : 'zeus'), createdAt: a.created_at,
    ageDays: Math.max(0, Math.round((new Date(t) - new Date(String(a.created_at).slice(0, 10))) / 86400000)), manual: !!a.manual }));
  return { total: items.length, items: limit ? items.slice(0, limit) : items };
}

// ───────── pipeline (HOME-003 / SUP-002) ─────────
const NODE_OF = key => {
  const k = String(key || '');
  if (/^shipment/.test(k)) return 'in_transit';
  if (/^(low[-_]stock|stock)/.test(k)) return 'warehouses';
  if (/^(batch|audit|cert|site|test)/.test(k)) return 'manufacturing';
  if (/^(order|wholesaler)/.test(k)) return 'wholesalers';
  return null;
};
export function pipeline(req, f, alerts = visibleAlerts(req, f)) {
  const lines = stockLines(f);
  const sites = all("SELECT id, code FROM sites WHERE kind = 'manufacturing' AND status <> 'suspended'");
  const t = today();
  const recentBatches = get(`SELECT COUNT(*) AS n FROM batches WHERE produced BETWEEN ? AND ?${f.category ? ' AND product_id IN (SELECT id FROM products WHERE category_id = ?)' : ''}`,
    addDays(t, -14), t, ...(f.category ? [f.category] : [])).n;
  const tr = inTransit(f);
  const dcs = warehousesFor(f.markets);
  const wh = f.wholesaler ? all('SELECT id FROM wholesalers WHERE id = ?', f.wholesaler)
    : all(`SELECT DISTINCT w.id FROM wholesalers w JOIN wholesaler_markets wm ON wm.wholesaler_id = w.id WHERE w.active = 1 AND ${inList('wm.market_code', f.markets).sql}`, ...f.markets);
  const storeSites = f.markets.length ? get(`SELECT SUM(sites) AS n FROM markets WHERE ${inList('code', f.markets).sql}`, ...f.markets).n || 0 : 0;
  const dcCases = lines.reduce((a, l) => a + l.warehouseCases, 0); const whCases = lines.reduce((a, l) => a + l.wholesalerCases, 0);
  const worst = node => {
    const hit = alerts.items.filter(a => NODE_OF(a.sourceKey) === node);
    const level = hit.find(a => a.level === 'danger') ? 'danger' : hit.find(a => a.level === 'warning') ? 'warning' : null;
    return { status: level || 'ok', alertTitle: hit.find(a => a.level === level)?.title || null };
  };
  const plural = (n, one, many) => `${fmtNum(n)} ${n === 1 ? one : many}`;
  return [
    { node: 'manufacturing', label: 'Manufacturing', count: sites.length, countLabel: plural(sites.length, 'site', 'sites'), detail: `${plural(recentBatches, 'batch', 'batches')} in last 14 days`, url: '/manufacturing/batches?result=on_hold', ...worst('manufacturing') },
    { node: 'in_transit', label: 'In Transit', count: tr.n, countLabel: plural(tr.n, 'shipment', 'shipments'), detail: `${fmtNum(tr.cases)} cases${tr.delayed ? ` · ${tr.delayed} delayed` : ''}`, ...((w) => ({ url: `/supply-chain/shipments?status=in_transit${w.status !== 'ok' ? '&delayed=1' : ''}`, ...w }))(worst('in_transit')) },
    { node: 'warehouses', label: 'Zeus Warehouses', count: dcs.length, countLabel: plural(dcs.length, 'location', 'locations'), detail: `${fmtNum(dcCases)} cases`, url: '/supply-chain/stock?view=market', ...worst('warehouses') },
    { node: 'wholesalers', label: 'Wholesalers', count: wh.length, countLabel: plural(wh.length, 'partner', 'partners'), detail: `${fmtNum(whCases)} cases`, url: '/supply-chain/stock?view=market', ...worst('wholesalers') },
    { node: 'sites', label: 'Circle K Sites', count: storeSites, countLabel: plural(storeSites, 'site', 'sites'), detail: `${fmtNum(storeSites)} stores served`, url: '/supply-chain/stock?view=market', status: 'ok', alertTitle: null },
  ];
}

// ───────── product performance (HOME-006) ─────────
const PERF_LABEL = { 'heat-retention': 'Heat retention', 'external-temp': 'External temp', 'lid-retention': 'Lid retention force', leakage: 'Leakage (static & dynamic)', compression: 'Cup strength (compression)' };
const SHOW_VALUE = ['heat-retention', 'external-temp', 'lid-retention'];
export function productPerformance() {
  const sku = setting('home.featured_sku', 'CK-CUP-12');
  const family = setting('home.featured_family', 'coffee-cups-lids');
  const p = get('SELECT id, sku, name, tile_label, category_id, family_id, art, size, material FROM products WHERE sku = ?', sku);
  if (!p) return { family, product: null, results: [], reportDocumentId: null };
  const ids = [p.id, ...all('SELECT id FROM products WHERE fits_product_id = ?', p.id).map(r => r.id)];
  const tests = all(`SELECT t.*, tt.name AS type_name, tt.unit AS type_unit, tt.method AS type_method, tt.sort AS type_sort, pr.sku FROM tests t JOIN test_types tt ON tt.id = t.test_type_id
      JOIN products pr ON pr.id = t.product_id
    WHERE t.product_id IN (${ids.map(() => '?').join(',')}) AND tt.performance = 1 AND t.visible_to_customer = 1
    ORDER BY t.test_date DESC, t.independent DESC, t.id DESC`, ...ids);
  const byType = new Map();
  for (const t of tests) {
    const cur = byType.get(t.test_type_id);
    // latest per type, preferring the featured product itself over its lid, then independent tests
    if (!cur || (cur.product_id !== p.id && t.product_id === p.id && t.test_date >= cur.test_date)) byType.set(t.test_type_id, t);
  }
  const results = [...byType.values()].sort((a, b) => a.type_sort - b.type_sort).slice(0, 5).map(t => {
    const name = PERF_LABEL[t.test_type_id] || t.type_name;
    const unit = t.unit || t.type_unit;
    const cond = /at (\d+\s*min)/.exec(`${t.method || ''} ${t.type_method || ''}`)?.[1] || /(\d+\s*min)/.exec(`${t.method || ''} ${t.type_method || ''}`)?.[1];
    const showValue = SHOW_VALUE.includes(t.test_type_id) && t.value != null;
    const valueText = showValue ? `${fmtNum(t.value, Number.isInteger(t.value) ? 0 : 1)}${unit === '°C' ? '°C' : ` ${unit}`}${cond ? ` at ${cond}` : ''}` : t.outcome === 'pass' ? 'Pass' : t.outcome === 'fail' ? 'Fail' : (t.result_text || 'Info');
    return { testId: t.id, type: t.test_type_id, label: `${name}: ${valueText}`, name, value: valueText, outcome: t.outcome, spec: t.spec_text, date: t.test_date,
      lab: t.lab, independent: !!t.independent, sku: t.sku, documentId: t.document_id };
  });
  const reportDocumentId = results.find(r => r.documentId && r.independent)?.documentId || results.find(r => r.documentId)?.documentId || null;
  return { family, product: { sku: p.sku, name: p.name, tileLabel: p.tile_label, categoryId: p.category_id, art: p.art, size: p.size, material: p.material },
    results, reportDocumentId, testedOn: results[0]?.date || null };
}

// ───────── sustainability progress (HOME-007) ─────────
export function sustainabilityProgress(ctx) {
  const co2 = ctx.kpi('co2e_change'); const mat = ctx.kpi('material_reduction_t'); const rec = ctx.kpi('recycled');
  const fib = ctx.kpi('certified_fibre'); const rcy = ctx.kpi('recyclability'); const wch = ctx.kpi('weight_change');
  const target = co2.target ?? -10;
  return {
    ring: { value: co2.value, formatted: co2.formatted, target, targetFormatted: `${fmtSigned(target, 0, '%')} by 2028`, fill: co2.value != null && target ? Math.max(0, Math.min(1, co2.value / target)) : 0, label: 'Packaging CO₂e' },
    rows: [
      { key: 'material', icon: 'recycle', value: mat.value == null ? null : `${fmtSigned(-mat.value, 0)} tonnes`, label: 'Material reduction', raw: mat.value, sub: wch.formatted ? `${wch.formatted} weight` : null },
      { key: 'recycled', icon: 'recycle', value: rec.delta == null ? null : fmtSigned(rec.delta, 0, ' pp'), label: 'Recycled content', raw: rec.delta, sub: rec.formatted ? `${rec.formatted} of plastics` : null },
      { key: 'fibre', icon: 'trees', value: fib.formatted ? fmtPct(fib.value, 0) : null, label: 'FSC/PEFC certified fibre', raw: fib.value },
      { key: 'recyclability', icon: 'leaf', value: rcy.formatted ? fmtPct(rcy.value, 0) : null, label: 'Recyclability (by weight)', raw: rcy.value },
    ],
    caption: 'vs. prior year',
  };
}

// ───────── regulatory list (HOME-008) ─────────
export function regulatory() {
  return all('SELECT id, code, short_name, name, status, status_label, reference, markets FROM regulations ORDER BY sort, id')
    .map(r => ({ code: r.code, label: r.short_name, name: r.name, status: r.status, statusLabel: r.status_label || r.status, reference: r.reference, url: `/compliance/regulations/${r.code}` }));
}

// ───────── quick view (HOME-009) ─────────
export function quickView(req) {
  const commercial = seesCommercial(req);
  return all(`SELECT sku, name, tile_label, category_id, zone_id, family_id, material, size, case_qty, pallet_cases, cbm, price_minor, currency, art, status
    FROM products WHERE featured = 1 ORDER BY featured_sort, sku LIMIT 4`).map(p => {
    const x = { sku: p.sku, name: p.name, tileLabel: p.tile_label, categoryId: p.category_id, zoneId: p.zone_id, material: p.material, size: p.size,
      caseQty: p.case_qty, palletCases: p.pallet_cases, cbm: p.cbm, art: p.art, status: p.status };
    if (commercial) x.price = money(p.price_minor, p.currency || 'EUR');
    return x;
  });
}

// ───────── key documents (HOME-011) ─────────
export function keyDocuments(req) {
  const commercial = seesCommercial(req);
  return all("SELECT * FROM pinned_items WHERE place = 'home_docs' ORDER BY sort, id").map(p => {
    let doc = null;
    if (p.document_id) doc = get(`SELECT d.id, d.name, d.visibility, d.status, v.mime, v.file_name FROM documents d LEFT JOIN document_versions v ON v.id = d.current_version_id WHERE d.id = ?`, p.document_id);
    if (doc && doc.visibility === 'commercial' && !commercial) return null;
    if (doc && doc.visibility === 'zeus_internal' && req.user.org !== 'zeus') return null;
    const query = p.query ? (p.query.startsWith('{') ? new URLSearchParams(json(p.query, {})).toString() : p.query.replace(/^\?/, '')) : null;
    return { id: p.id, label: p.label, kind: p.kind, documentId: p.document_id, query, mime: doc?.mime || (p.kind === 'collection' ? 'application/zip' : 'application/pdf'),
      url: p.document_id ? `/documents/${p.document_id}` : query ? `/documents/browse?${query}` : p.kind === 'report' ? '/reports' : '/documents',
      downloadable: !!p.document_id || p.kind === 'collection' };
  }).filter(Boolean);
}

// ───────── My work strip (HOME-023, Zeus roles) ─────────
export function myWork(req) {
  if (!isZeus(req.user)) return null;
  const n = (sql, ...p) => { try { return get(sql, ...p)?.n || 0; } catch { return 0; } };
  return [
    { key: 'approvals', label: 'Documents pending approval', count: n("SELECT COUNT(*) AS n FROM documents WHERE status = 'pending'"), url: '/documents/browse?status=pending' },
    { key: 'enquiries', label: 'Enquiries awaiting Zeus', count: n("SELECT COUNT(*) AS n FROM enquiries WHERE status IN ('open','awaiting_zeus')"), url: '/enquiries?status=awaiting_me' },
    { key: 'complaints', label: 'Complaints awaiting Zeus action', count: n("SELECT COUNT(*) AS n FROM complaints WHERE internal = 0 AND status IN ('new','acknowledged','investigating','implementing','verifying')"), url: '/complaints?view=awaiting' },
    { key: 'samples', label: 'Sample requests to process', count: n("SELECT COUNT(*) AS n FROM sample_requests WHERE status IN ('requested','approved','preparing')"), url: '/catalogue/samples?status=requested' },
    { key: 'orders', label: 'Reorder requests to confirm', count: n("SELECT COUNT(*) AS n FROM orders WHERE status = 'submitted'"), url: '/supply-chain/orders?chip=awaiting' },
  ];
}

// ───────── assembly ─────────
const safe = (fn) => { try { return fn(); } catch (e) { console.error('[home]', e); return { error: { code: 'internal_error', message: 'This card could not be loaded.' } }; } };

export const HOME_KPIS = ['availability', 'otif', 'quality', 'compliance', 'spend', 'co2e_change'];

export function homeParts(req, f) {
  const ctx = kpiContext(f);
  const alerts = safe(() => visibleAlerts(req, f));
  return {
    kpis: () => ctx.kpis(HOME_KPIS),
    pipeline: () => pipeline(req, f, alerts.items ? alerts : { items: [] }),
    stockByMarket: () => stockByMarket(f).map(m => ({ market: m.market, name: m.name, cases: m.cases, daysCover: m.daysCover, status: m.status, linesLow: m.linesLow })),
    alerts: () => ({ total: alerts.total, items: alerts.items.slice(0, 3) }),
    performance: () => productPerformance(),
    sustainability: () => sustainabilityProgress(ctx),
    regulatory: () => regulatory(),
    quickView: () => quickView(req),
    usage: () => usageSeries(f),
    keyDocuments: () => keyDocuments(req),
    myWork: () => myWork(req),
  };
}

export function home(req, f, only = null) {
  const parts = homeParts(req, f);
  const out = {};
  for (const [k, fn] of Object.entries(parts)) if (!only || only.includes(k)) out[k] = safe(fn);
  out.meta = { asAt: today(), market: f.singleMarket, markets: f.markets, range: f.range, commercial: seesCommercial(req),
    notFilteredBy: { performance: ['wholesaler', 'range'], regulatory: ['wholesaler', 'range'], keyDocuments: ['wholesaler', 'range'], quickView: ['market', 'wholesaler', 'range'] } };
  return out;
}

export { can };
