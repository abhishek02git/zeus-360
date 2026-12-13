// Executive Dashboard (spec 4.3 EXE-001..012) and the Supply Chain overview (SUP-001..007).
import { all, get } from '../../db.js';
import { today, addDays, addMonths, daysBetween, money } from '../../lib/http.js';
import { seesCommercial } from '../../lib/scope.js';
import { kpiContext, filtersFor, savings, openComplaints, lineRows, summarise } from '../kpi.js';
import { stockByMarket, stockLines } from './stock.js';
import { visibleAlerts, pipeline } from './home.js';
import { listShipments } from './shipments.js';
import { listOrders } from './orders.js';
import { usageSeries } from './forecast.js';

const inList = (col, vals) => vals.length ? { sql: `${col} IN (${vals.map(() => '?').join(',')})`, params: vals } : { sql: '1 = 0', params: [] };

// ───────── Supply chain overview ─────────
export function supplyOverview(req, f) {
  const ctx = kpiContext(f);
  const lines = stockLines(f).filter(l => l.status !== 'no_usage').sort((a, b) => (a.daysCover ?? 1e9) - (b.daysCover ?? 1e9));
  const markets = Object.fromEntries(all('SELECT code, name FROM markets').map(m => [m.code, m.name]));
  return {
    kpis: ctx.kpis(['availability', 'otif', 'open_orders', 'shipments_in_transit', 'lead_time_days', 'low_stock_lines']),
    pipeline: pipeline(req, f),
    stockByMarket: stockByMarket(f),
    lowStock: lines.slice(0, 6).map(l => ({ sku: l.sku, name: l.name, art: l.art, categoryId: l.categoryId, market: l.market, marketName: markets[l.market],
      cases: l.cases, weeklyUsage: l.weeklyUsage, daysCover: l.daysCover, status: l.status })),
    inTransit: listShipments(req, f, { status: 'in_transit', sort: 'eta:asc', pageSize: 5 }).items,
    recentOrders: listOrders(req, f, { chip: 'all', sort: 'orderDate:desc', pageSize: 5 }).items,
    usage: usageSeries(f),
    products: all(`SELECT sku, name FROM products WHERE status <> 'discontinued'${f.category ? ' AND category_id = ?' : ''} ORDER BY sku`, ...(f.category ? [f.category] : [])),
  };
}

// ───────── Executive ─────────
export const EXEC_KPIS = ['availability', 'otif', 'quality', 'compliance', 'spend', 'savings_delivered', 'co2e_change', 'complaints_open'];
const PILLARS = [
  { pillar: 'supply_chain', label: 'Supply chain', url: '/supply-chain' }, { pillar: 'quality', label: 'Quality', url: '/manufacturing' },
  { pillar: 'compliance', label: 'Compliance', url: '/compliance' }, { pillar: 'sustainability', label: 'Sustainability', url: '/sustainability' },
  { pillar: 'commercial', label: 'Commercial', url: '/commercial' },
];

export function scorecard(req, f) {
  const ctx = kpiContext(f);
  const k = ctx.kpis(EXEC_KPIS);
  // Open complaints: delta vs the count open at the start of the period (prior period)
  const oc = k.find(x => x.metric === 'complaints_open');
  if (oc) {
    const start = f.range.dayFrom;
    const prev = get(`SELECT COUNT(*) AS n FROM complaints c WHERE c.internal = 0 AND substr(c.raised_at,1,10) < ? AND (c.closed_at IS NULL OR substr(c.closed_at,1,10) >= ?)
      AND c.status NOT IN ('draft') AND ${inList('c.market_code', f.markets).sql}`, start, start, ...f.markets).n;
    oc.delta = oc.value - prev; oc.deltaFormatted = `${oc.delta > 0 ? '+' : oc.delta < 0 ? '−' : '±'}${Math.abs(oc.delta)} vs period start`; oc.deltaGood = oc.delta === 0 ? null : oc.delta < 0;
    oc.subLabel = `${oc.overdue} overdue`;
    oc.rag = oc.overdue > 0 ? 'red' : oc.value > 5 ? 'amber' : 'green';
  }
  return k;
}

export function health(req, f) {
  const alerts = visibleAlerts(req, f).items;
  return PILLARS.filter(p => p.pillar !== 'commercial' || seesCommercial(req)).map(p => {
    const hit = alerts.filter(a => a.pillar === p.pillar);
    const worst = hit.find(a => a.level === 'danger') || hit.find(a => a.level === 'warning');
    const status = !worst ? 'on_track' : worst.level === 'danger' ? 'action_needed' : 'watch';
    return { pillar: p.pillar, label: p.label, status, statusLabel: { on_track: 'On track', watch: 'Watch', action_needed: 'Action needed' }[status],
      reason: worst?.title || (hit.length ? `${hit.length} information item${hit.length > 1 ? 's' : ''}` : 'No open issues'), url: worst?.link || p.url, open: hit.length };
  });
}

export function marketScorecard(req, f) {
  const commercial = seesCommercial(req);
  const markets = all(`SELECT code, name, sites FROM markets WHERE active = 1 AND ${inList('code', f.markets).sql} ORDER BY sort`, ...f.markets);
  const stock = Object.fromEntries(stockByMarket(f).map(s => [s.market, s]));
  const rows = markets.map(m => {
    const mf = { ...f, markets: [m.code] };
    const ctx = kpiContext(mf);
    const av = ctx.kpi('availability'); const ot = ctx.kpi('otif');
    const r = { market: m.code, name: m.name, sites: m.sites, cases: stock[m.code]?.cases ?? 0, daysCover: stock[m.code]?.daysCover ?? null, coverStatus: stock[m.code]?.status,
      availability: av.value, availabilityRag: av.rag, otif: ot.value, otifRag: ot.rag, openComplaints: openComplaints(mf).open };
    if (commercial) r.spend = money(Math.round(ctx.lines().spendMinor));
    return r;
  });
  // Total row: computed on the whole filter set (not an average of rows)
  const ctx = kpiContext(f); const av = ctx.kpi('availability'); const ot = ctx.kpi('otif');
  const totalCases = rows.reduce((a, r) => a + r.cases, 0);
  const totalUsage = Object.values(stock).reduce((a, s) => a + s.weeklyUsage, 0);
  const total = { market: 'TOTAL', name: 'Total', sites: rows.reduce((a, r) => a + (r.sites || 0), 0), cases: totalCases,
    daysCover: totalUsage ? Math.floor(totalCases / (totalUsage / 7)) : null, availability: av.value, availabilityRag: av.rag, otif: ot.value, otifRag: ot.rag,
    openComplaints: openComplaints(f).open };
  if (commercial) total.spend = money(Math.round(ctx.lines().spendMinor));
  return { rows, total, targets: { availability: av.target, otif: ot.target } };
}

/** Monthly spend (12 months to range end), prior-year spend and cumulative savings delivered (by start month). */
export function spendSavings(req, f) {
  if (!seesCommercial(req)) return null;
  const to = f.range.to; const from = addMonths(to, -11);
  const g = byMonth(lineRows(f, `${from}-01`, f.range.dayTo)); const gp = byMonth(lineRows(f, `${addMonths(from, -12)}-01`, `${addMonths(to, -12)}-31`));
  const sv = all("SELECT start_date, delivered_minor FROM savings WHERE status = 'delivered' AND start_date IS NOT NULL ORDER BY start_date");
  const points = [];
  for (let m = from; m <= to; m = addMonths(m, 1)) {
    const cum = sv.filter(s => s.start_date.slice(0, 7) <= m).reduce((a, s) => a + (s.delivered_minor || 0), 0) / 100;
    points.push({ month: m, spend: g[m] ? Math.round(g[m].spendMinor / 100) : 0, spendPrior: gp[addMonths(m, -12)] ? Math.round(gp[addMonths(m, -12)].spendMinor / 100) : 0, savingsCumulative: Math.round(cum) });
  }
  const s = savings(f);
  return { points, totalSpend: points.reduce((a, p) => a + p.spend, 0), totalPrior: points.reduce((a, p) => a + p.spendPrior, 0), savingsDelivered: s.delivered, savingsTarget: 500000 };
}
function byMonth(rows) {
  const g = {};
  for (const r of rows) (g[r.month] ||= []).push(r);
  return Object.fromEntries(Object.entries(g).map(([m, rs]) => [m, summarise(rs)]));
}

export function sustainabilityTarget(f) {
  const ctx = kpiContext(f);
  const w = ctx.kpi('weight_change'); const c = ctx.kpi('co2e_change'); const mat = ctx.kpi('material_reduction_t');
  const rec = ctx.kpi('recycled'); const rcy = ctx.kpi('recyclability');
  const target = -10;
  return { headline: 'Reduce packaging material by 10% by 2028', achieved: w.value, achievedFormatted: w.formatted, target, progress: w.value != null ? Math.max(0, Math.min(1, w.value / target)) : 0,
    co2e: c.formatted, figures: [
      { label: 'material', value: mat.value == null ? null : `${mat.value >= 0 ? '−' : '+'}${Math.round(Math.abs(mat.value)).toLocaleString('en-GB')} tonnes`, raw: mat.value },
      { label: 'recycled content', value: rec.delta == null ? null : `${rec.delta >= 0 ? '+' : '−'}${Math.abs(rec.delta).toFixed(0)} pp`, raw: rec.delta },
      { label: 'recyclable by weight', value: rcy.value == null ? null : `${rcy.value.toFixed(0)}%`, raw: rcy.value },
    ], caption: 'Baseline: prior year' };
}

export function risks(req, f) {
  const a = visibleAlerts(req, f, { limit: 5 });
  const open = get(`SELECT COUNT(DISTINCT c.id) AS n, SUM(CASE WHEN ca.due < ? AND ca.status IN ('open','in_progress') THEN 1 ELSE 0 END) AS overdue
    FROM complaints c JOIN capa_actions ca ON ca.complaint_id = c.id WHERE c.status IN ('capa_proposed','implementing','verifying') AND ${inList('c.market_code', f.markets).sql}`, today(), ...f.markets);
  return { items: a.items, total: a.total, capasOpen: open?.n || 0, capasOverdue: open?.overdue || 0 };
}

/** EXE-008: next dated items in the coming `days`. */
export function comingUp(req, f, days = 120) {
  const t = today(); const end = addDays(t, days); const commercial = seesCommercial(req);
  const items = [];
  const push = (date, type, title, url, extra = {}) => { if (date && date >= t && date <= end) items.push({ date, type, title, url, daysRemaining: daysBetween(t, date), ...extra }); };
  const q = (sql, ...p) => { try { return all(sql, ...p); } catch { return []; } };
  for (const m of q(`SELECT rm.due, rm.due_label, rm.title, r.code, r.short_name FROM regulation_milestones rm JOIN regulations r ON r.id = rm.regulation_id WHERE rm.status <> 'done'`))
    push(m.due, 'regulation', `${m.short_name} – ${m.title}`, `/compliance/regulations/${m.code}`, { dateLabel: m.due_label });
  for (const c of q(`SELECT sc.expires, sc.scheme, s.display_name, sc.document_id, s.id AS site_id FROM site_certifications sc JOIN sites s ON s.id = sc.site_id`))
    push(c.expires, 'certificate', `${c.scheme} certificate expiry – ${c.display_name}`, c.document_id ? `/documents/${c.document_id}` : `/manufacturing/sites/${c.site_id}`);
  for (const d of q(`SELECT d.id, d.name, v.expiry_date, d.visibility FROM documents d JOIN document_versions v ON v.id = d.current_version_id
      WHERE d.status = 'approved' AND v.expiry_date BETWEEN ? AND ? AND d.type_id NOT IN ('fsc-cert','pefc-cert','iso-cert','brc-cert')`, t, end))
    if (d.visibility !== 'commercial' || commercial) push(d.expiry_date, 'document', `Document expiry – ${d.name}`, `/documents/${d.id}`);
  if (commercial) for (const a of q("SELECT id, title, end_date FROM agreements WHERE status NOT IN ('ended','terminated')")) push(a.end_date, 'agreement', `Agreement ends – ${a.title}`, '/commercial/agreements');
  for (const n of q("SELECT ref, title, target_date, stage FROM npd_projects WHERE stage NOT IN ('launched','rejected','on_hold')")) push(n.target_date, 'npd', `NPD ${n.ref} – ${n.title}`, `/innovation/${n.ref}`);
  for (const a of q("SELECT a.next_due, a.audit_type, s.display_name, s.id FROM audits a JOIN sites s ON s.id = a.site_id WHERE a.next_due IS NOT NULL AND a.status = 'completed' AND NOT EXISTS (SELECT 1 FROM audits a2 WHERE a2.site_id = a.site_id AND a2.audit_type = a.audit_type AND a2.status = 'scheduled')")) push(a.next_due, 'audit', `${a.audit_type} audit due – ${a.display_name}`, `/manufacturing/sites/${a.id}`);
  for (const a of q("SELECT a.audit_date, a.audit_type, s.display_name, s.id FROM audits a JOIN sites s ON s.id = a.site_id WHERE a.status = 'scheduled'")) push(a.audit_date, 'audit', `${a.audit_type} audit – ${a.display_name}`, `/manufacturing/sites/${a.id}`);
  for (const r of q("SELECT id, title, period_label, period_to FROM reports WHERE rtype = 'qbr' AND status <> 'published'")) {
    const qbr = get("SELECT value FROM settings WHERE key = 'reports.next_qbr_date'")?.value;
    push(qbr || null, 'qbr', `${r.period_label || r.title} QBR`, `/reports/${r.id}`);
  }
  const seen = new Set();
  return items.filter(i => { const k = `${i.date}|${i.title}`; if (seen.has(k)) return false; seen.add(k); return true; })
    .sort((a, b) => a.date.localeCompare(b.date)).slice(0, 6);
}

export function performanceSeries(f, metric) {
  const ctx = kpiContext(f);
  return { metric, unit: '%', points: ctx.series(metric), target: ctx.kpi(metric)?.target ?? null };
}

export { filtersFor };
