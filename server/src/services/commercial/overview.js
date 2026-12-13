// Commercial overview (COM-001..007). Spend = delivered order lines × line price, under market scope and global filters.
import { all, get } from '../../db.js';
import { today, addDays, daysBetween, money, addMonths } from '../../lib/http.js';
import { can } from '../../auth/permissions.js';
import { spendLines, groupBy, sum, priceChange, monthList, agreementStatus, SAVING_KINDS, kindLabel } from './common.js';
import { listSavings } from './agreements.js';
import { kpiContext } from '../kpi.js';
import { applyDueNotices, listNotices } from './notices.js';

export function overview(req) {
  applyDueNotices();
  const { f, range, cur, prev, products } = spendLines(req);
  const spendKpi = kpiContext(f).kpi('spend');
  const t = today();
  const spend = sum(cur, 'valueMinor'), prior = sum(prev, 'valueMinor');

  // Trend: one row per month of the range, prior year = same month a year earlier.
  const byM = groupBy(cur, l => l.month), byPM = groupBy(prev, l => l.month);
  const spendTrend = monthList(range.from, range.to).map(m => {
    const g = byM.get(m), p = byPM.get(addMonths(m, -12));
    return { month: m, spend: money(g?.valueMinor || 0), prior: money(p?.valueMinor || 0), cases: g?.cases || 0, priorCases: p?.cases || 0 };
  });

  const zones = all('SELECT id, name, color, sort FROM zones ORDER BY sort');
  const byZone = groupBy(cur, l => products.get(l.productId)?.zone_id || null);
  const spendByZone = [...zones.map(z => ({ zoneId: z.id, name: z.name, color: z.color, g: byZone.get(z.id) })),
    { zoneId: 'unassigned', name: 'Reference range', color: null, g: byZone.get(null) }]
    .filter(z => z.g?.valueMinor).map(z => ({ zoneId: z.zoneId, name: z.name, color: z.color, spend: money(z.g.valueMinor), cases: z.g.cases, sharePct: spend ? (z.g.valueMinor / spend) * 100 : 0 }));

  const markets = all('SELECT code, name, sort FROM markets ORDER BY sort');
  const byMkt = groupBy(cur, l => l.market), byPMkt = groupBy(prev, l => l.market);
  const spendByMarket = markets.filter(m => byMkt.get(m.code)?.valueMinor).map(m => {
    const g = byMkt.get(m.code), p = byPMkt.get(m.code);
    return { market: m.code, name: m.name, spend: money(g.valueMinor), sharePct: spend ? (g.valueMinor / spend) * 100 : 0,
      changePct: p?.valueMinor ? (g.valueMinor / p.valueMinor - 1) * 100 : null };
  }).sort((a, b) => b.spend.amount - a.spend.amount);

  const byP = groupBy(cur, l => l.productId), byPP = groupBy(prev, l => l.productId);
  const topProducts = [...byP.entries()].sort((a, b) => b[1].valueMinor - a[1].valueMinor).slice(0, 8).map(([id, g]) => {
    const p = products.get(id); const q = byPP.get(id);
    const avg = g.cases ? g.valueMinor / g.cases : null, pavg = q?.cases ? q.valueMinor / q.cases : null;
    return { sku: p.sku, name: p.name, art: p.art, cases: g.cases, spend: money(g.valueMinor), sharePct: spend ? (g.valueMinor / spend) * 100 : 0,
      priceChangePct: avg && pavg ? (avg / pavg - 1) * 100 : null };
  });

  const sav = listSavings({ ...req, query: {} });
  const savingsSummary = Object.entries(SAVING_KINDS).map(([kind, label]) => {
    const rows = sav.items.filter(s => s.kind === kind);
    return { kind, label, target: money(rows.reduce((a, s) => a + Math.round((s.annual?.amount || 0) * 100), 0)),
      delivered: money(rows.filter(s => s.status === 'delivered').reduce((a, s) => a + Math.round((s.delivered?.amount || 0) * 100), 0)), count: rows.length };
  }).concat(sav.items.filter(s => !SAVING_KINDS[s.kind]).length ? [{ kind: 'other', label: 'Other', count: 0, target: money(0), delivered: money(0) }] : [])
    .filter(s => s.count || s.kind !== 'other');

  const agreements = all('SELECT * FROM agreements').map(a => ({ ...a, st: agreementStatus(a, t) }));
  const agreementsEnding = agreements.filter(a => a.end_date && a.end_date >= t && a.end_date <= addDays(t, 180) && !['draft', 'terminated'].includes(a.status))
    .sort((a, b) => a.end_date.localeCompare(b.end_date))
    .map(a => ({ id: a.id, title: a.title, endDate: a.end_date, daysRemaining: daysBetween(t, a.end_date), status: a.st }));
  const active = agreements.filter(a => ['active', 'expiring'].includes(a.st));

  const notices = listNotices(req);
  const noticesOpen = notices.filter(n => ['issued', 'acknowledged', 'queried', 'draft'].includes(n.status) && n.effective >= t)
    .map(n => ({ ref: n.ref, title: n.title, effective: n.effective, status: n.status, products: n.products, avgChangePct: n.avgChangePct }));

  const validTo = get(`SELECT MIN(price_valid_to) AS v FROM products WHERE status <> 'discontinued' AND price_minor IS NOT NULL AND price_valid_to >= ?`, t)?.v
    || get("SELECT MAX(price_valid_to) AS v FROM products WHERE status <> 'discontinued'")?.v || null;
  const priceAgreement = active.find(a => a.kind === 'price');

  return {
    range: { from: range.from, to: range.to },
    kpis: {
      spend: { value: money(spend), prior: money(prior), changePct: prior ? (spend / prior - 1) * 100 : null, kpi: spendKpi },
      savings: { delivered: sav.totals.deliveredCounted, target: sav.totals.target, count: sav.totals.deliveredCount },
      priceChange: { pct: priceChange(cur, prev) },
      agreements: { active: active.length },
      priceList: { validTo, daysRemaining: validTo ? daysBetween(t, validTo) : null, agreementEnd: priceAgreement?.end_date || null },
      notices: { awaiting: notices.filter(n => n.status === 'issued').length, queried: notices.filter(n => n.status === 'queried').length },
    },
    spendTrend, spendByZone, spendByMarket, topProducts, savingsSummary, agreementsEnding, noticesOpen,
    canPublish: can(req.user, 'prices.publish'),
  };
}
export { kindLabel };
