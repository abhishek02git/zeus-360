// Report section data (spec 4.13 RPT-012, 5.7 WF-704/708). Every section is computed from operational rows for a
// period and a set of markets; the result is the snapshot stored in report_sections.data_json at publication.
// Every query tolerates empty tables (returns zeros / empty lists, never throws on missing data).
import { all, get } from '../../db.js';
import { today, addDays, json } from '../../lib/http.js';
import { complianceCoverage } from '../../lib/compliance.js';
import * as K from '../kpi.js';

// ───────── report types and section templates ─────────
export const RTYPES = {
  qbr: { label: 'QBR pack', sections: ['cover', 'exec_summary', 'supply', 'quality', 'complaints', 'compliance', 'sustainability', 'commercial', 'innovation', 'actions', 'appendix'] },
  monthly: { label: 'Monthly performance pack', sections: ['cover', 'exec_summary', 'supply', 'quality', 'complaints', 'commercial', 'actions'] },
  sustainability: { label: 'Sustainability report', sections: ['cover', 'exec_summary', 'sustainability', 'compliance', 'appendix'] },
  compliance: { label: 'Compliance pack', sections: ['cover', 'exec_summary', 'compliance', 'epr', 'appendix'] },
  epr: { label: 'EPR data pack', sections: ['cover', 'epr', 'sustainability', 'appendix'] },
  complaints: { label: 'Complaints & CAPA summary', sections: ['cover', 'exec_summary', 'complaints', 'quality', 'actions'] },
  adhoc: { label: 'Ad hoc', sections: ['cover', 'exec_summary'] },
};

export const SECTION_TITLES = {
  cover: 'Cover', exec_summary: 'Executive summary', supply: 'Supply performance', quality: 'Quality', complaints: 'Complaints & CAPA',
  compliance: 'Compliance', sustainability: 'Sustainability', commercial: 'Commercial', innovation: 'Innovation', actions: 'Actions',
  appendix: 'Appendix – KPI definitions', epr: 'EPR data', custom: 'Custom section',
};
export const COMMERCIAL_SECTIONS = new Set(['commercial']);
/** Sections that need no commentary for WF-702. */
export const NO_COMMENTARY_NEEDED = new Set(['cover', 'appendix']);

// ───────── helpers ─────────
const r1 = v => v == null || !Number.isFinite(v) ? null : Math.round(v * 10) / 10;
const r2 = v => v == null || !Number.isFinite(v) ? null : Math.round(v * 100) / 100;
const pctOf = (a, b) => b ? (a / b) * 100 : null;
const inList = (col, arr) => arr?.length ? { sql: `${col} IN (${arr.map(() => '?').join(',')})`, params: arr } : { sql: '1 = 1', params: [] };
const safe = (fn, fallback) => { try { return fn(); } catch (e) { if (process.env.DEBUG_REPORTS) console.warn('report compute:', e.message); return fallback; } };

export const allMarkets = () => safe(() => all('SELECT code, name FROM markets WHERE active = 1 ORDER BY sort'), []);
export function marketNames(codes) {
  const m = Object.fromEntries(allMarkets().map(x => [x.code, x.name]));
  return codes?.length ? codes.map(c => m[c] || c) : ['All markets'];
}

export function monthsIn(from, to) {
  const out = []; let [y, m] = from.slice(0, 7).split('-').map(Number);
  const [ty, tm] = to.slice(0, 7).split('-').map(Number);
  while (y < ty || (y === ty && m <= tm)) { out.push(`${y}-${String(m).padStart(2, '0')}`); m++; if (m > 12) { m = 1; y++; } }
  return out;
}
const lastDay = ym => { const [y, m] = ym.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); };

/** Comparison period: 'previous' (same length immediately before) or 'last_year'. */
export function comparisonPeriod(from, to, comparison = 'previous') {
  if (comparison === 'last_year') return { from: `${+from.slice(0, 4) - 1}${from.slice(4)}`, to: `${+to.slice(0, 4) - 1}${to.slice(4)}` };
  const n = monthsIn(from, to).length;
  const [y, m] = from.slice(0, 7).split('-').map(Number);
  const start = new Date(Date.UTC(y, m - 1 - n, 1)).toISOString().slice(0, 10);
  return { from: start, to: addDays(from, -1) };
}
export const previousQuarter = (from, to) => comparisonPeriod(from, to, 'previous');

/** Period end capped at the portal's as-at date (a current quarter is reported "to date"). */
const capTo = to => (to > today() ? today() : to);

// ───────── metric primitives: delegated to services/kpi.js (THE single source of KPI formulas) ─────────
const marketCodes = p => (p.markets?.length ? p.markets : allMarkets().map(m => m.code));

/** kpi.js filter set for a period [from, to] with an explicit comparison period (cmp). */
function kpiFilter(p, cmp = null) {
  const to = capTo(p.to); const c = cmp || comparisonPeriod(p.from, p.to, p.comparison || 'previous');
  return { markets: marketCodes(p), category: null, wholesaler: null, commercial: true, allMarkets: !p.markets?.length,
    range: { from: p.from.slice(0, 7), to: to.slice(0, 7), dayFrom: p.from, dayTo: to, prevDayFrom: c.from, prevDayTo: capTo(c.to) } };
}
const ctxFor = (p, cmp) => K.kpiContext(kpiFilter(p, cmp));
const val = (ctx, m) => safe(() => ctx.kpi(m), null);

export function supplyMetrics(p) {
  const ctx = ctxFor(p);
  const L = safe(() => ctx.lines(), {}) || {}; const O = safe(() => ctx.orders(), {}) || {};
  return {
    ordersDelivered: O.n || 0, otif: r1(val(ctx, 'otif')?.value), lateOrders: (O.n || 0) - (O.onTime || 0), shortOrders: (O.n || 0) - (O.inFull || 0),
    leadTimeDays: O.n ? r1(O.leadDays / O.n) : null, availability: r1(val(ctx, 'availability')?.value), units: Math.round(L.units || 0), cases: Math.round(L.delivered || 0),
    spendMinor: Math.round(L.spendMinor || 0), tonnes: r1((L.weightKg || 0) / 1000), tco2e: r1((L.co2eKg || 0) / 1000),
  };
}

export function qualityMetrics(p) {
  const ctx = ctxFor(p);
  const b = safe(() => get(`SELECT COUNT(*) AS batches, SUM(COALESCE(defects, 0)) AS defects, SUM(COALESCE(inspected, 0)) AS inspected,
      SUM(CASE WHEN result = 'on_hold' THEN 1 ELSE 0 END) AS on_hold, SUM(CASE WHEN result = 'rejected' THEN 1 ELSE 0 END) AS rejected
    FROM batches WHERE produced BETWEEN ? AND ?`, p.from, capTo(p.to)), {}) || {};
  const t = safe(() => get(`SELECT SUM(CASE WHEN outcome = 'pass' THEN 1 ELSE 0 END) AS pass, SUM(CASE WHEN outcome = 'fail' THEN 1 ELSE 0 END) AS fail
    FROM tests WHERE test_date BETWEEN ? AND ?`, p.from, capTo(p.to)), {}) || {};
  return {
    batches: b.batches || 0, onHold: b.on_hold || 0, rejected: b.rejected || 0,
    acceptance: r2(val(ctx, 'quality')?.value),
    defectPpm: b.inspected ? Math.round((b.defects / b.inspected) * 1e6) : null,
    testsPassed: t.pass || 0, testsFailed: t.fail || 0, testPassRate: r1(pctOf(t.pass || 0, (t.pass || 0) + (t.fail || 0))),
  };
}

export function complaintMetrics(p, units) {
  const f = kpiFilter(p);
  const rows = safe(() => K.complaintRows(f, p.from, capTo(p.to)), []);
  const mk = inList('market_code', marketCodes(p));
  const closed = safe(() => get(`SELECT COUNT(*) AS n FROM complaints WHERE internal = 0 AND substr(closed_at, 1, 10) BETWEEN ? AND ? AND ${mk.sql}`,
    p.from, capTo(p.to), ...mk.params)?.n, 0) || 0;
  const open = safe(() => get(`SELECT COUNT(*) AS n FROM complaints WHERE internal = 0 AND status NOT IN ('draft','closed','withdrawn','not_justified')
    AND substr(raised_at, 1, 10) <= ? AND ${mk.sql}`, capTo(p.to), ...mk.params)?.n, 0) || 0;
  return { raised: rows.length, closed, open, perMillion: units ? r2((rows.length / units) * 1e6) : null };   // WF-316
}

function sustainabilityMetrics(p, cmp) {
  const ctx = ctxFor(p, cmp);
  const rows = safe(() => K.lineRows(kpiFilter(p, cmp), p.from, capTo(p.to)), []);
  const L = safe(() => K.summarise(rows), null);
  const mix = {};
  for (const g of ['paper_board', 'plastic', 'compostable', 'wood', 'other']) {
    const t = safe(() => K.summarise(rows, (_r, pr) => (pr.material_group || 'other') === g).weightKg / 1000, 0);
    if (t > 0) mix[g] = t;
  }
  const total = L ? L.weightKg / 1000 : 0;
  const k = m => val(ctx, m);
  return {
    tonnes: r1(total), tco2e: r1(L ? L.co2eKg / 1000 : 0), recycledContent: r1(k('recycled')?.value), recycledContentPrior: r1(k('recycled')?.prior),
    recyclability: r1(k('recyclability')?.value), certifiedFibre: r1(k('certified_fibre')?.value),
    tonnesPrior: r1(k('weight')?.prior), tco2ePrior: r1(k('co2e')?.prior),
    mix: Object.entries(mix).map(([group, tonnes]) => ({ group, tonnes: r1(tonnes), pct: r1(pctOf(tonnes, total)) })).sort((a, b) => b.tonnes - a.tonnes),
  };
}

function savingsDelivered() { return safe(() => K.savings({}).deliveredToDate, 0) || 0; }

/** Monthly series from kpi.js restricted to the period's months. */
function periodSeries(p, metric) {
  const ctx = ctxFor(p); const months = new Set(monthsIn(p.from, capTo(p.to)));
  return safe(() => ctx.series(metric), []).filter(x => months.has(x.month));
}

const MG_LABEL = { paper_board: 'Paper & Board', plastic: 'Plastic', compostable: 'Compostable', wood: 'Wood', other: 'Other' };
const rag = (value, target, op, good) => {
  if (value == null || target == null) return null;
  const ok = op === '<=' ? value <= target : value >= target;
  if (ok) return 'green';
  const near = Math.abs(value - target) <= (Math.abs(target) > 20 ? 1 : Math.abs(target) * 0.1);
  return near ? 'amber' : 'red';
};
const deltaOf = (a, b) => a == null || b == null ? null : r2(a - b);
const changePct = (a, b) => a == null || !b ? null : r1(((a - b) / b) * 100);

// ───────── section computers ─────────
const COMPUTE = {
  cover: (p) => ({ periodLabel: p.periodLabel, markets: marketNames(p.markets), asAt: capTo(p.to), preparedBy: 'Zeus Packaging — Circle K account team' }),

  exec_summary: (p) => {
    const prev = previousQuarter(p.from, p.to); const pp = { ...p, ...prev };
    const s = supplyMetrics(p), sp = supplyMetrics(pp);
    const q = qualityMetrics(p), qp = qualityMetrics(pp);
    const c = complaintMetrics(p, s.units), cp = complaintMetrics(pp, sp.units);
    const cov = safe(() => complianceCoverage(), { pct: null });
    const sav = savingsDelivered();
    const scorecard = [
      { metric: 'availability', name: 'Stock Availability', unit: '%', value: s.availability, prev: sp.availability, target: 98.0, op: '>=' },
      { metric: 'otif', name: 'Delivery Performance (OTIF)', unit: '%', value: s.otif, prev: sp.otif, target: 98.5, op: '>=' },
      { metric: 'quality', name: 'Quality Acceptance', unit: '%', value: q.acceptance, prev: qp.acceptance, target: 99.5, op: '>=' },
      { metric: 'compliance', name: 'Compliance Coverage', unit: '%', value: r1(cov.pct), prev: null, target: 100, op: '>=' },
      { metric: 'spend', name: 'Spend', unit: 'EUR', value: s.spendMinor / 100, prev: sp.spendMinor / 100, target: null, commercial: true },
      { metric: 'savings', name: 'Savings Delivered (to date)', unit: 'EUR', value: sav, prev: null, target: null, commercial: true },
      { metric: 'co2e', name: 'Packaging CO₂e', unit: 't', value: s.tco2e, prev: sp.tco2e, target: null, changePct: changePct(s.tco2e, sp.tco2e), op: '<=' },
      { metric: 'complaints_open', name: 'Open Complaints', unit: 'count', value: c.open, prev: cp.open, target: null, op: '<=' },
    ].map(k => ({ ...k, delta: deltaOf(k.value, k.prev), rag: rag(k.value, k.target, k.op) }));
    return { comparisonLabel: 'vs previous quarter', comparisonPeriod: prev, scorecard, units: s.units, ordersDelivered: s.ordersDelivered };
  },

  supply: (p) => {
    const s = supplyMetrics(p);
    const mk = inList('market_code', p.markets);
    const otifS = periodSeries(p, 'otif'), availS = Object.fromEntries(periodSeries(p, 'availability').map(x => [x.month, x.value])), unitsS = Object.fromEntries(periodSeries(p, 'units').map(x => [x.month, x.value]));
    const trend = otifS.map(x => ({ month: x.month, otif: r1(x.value), availability: r1(availS[x.month]), units: Math.round(unitsS[x.month] || 0) }));
    const stock = safe(() => all(`SELECT s.market_code AS marketCode, m.name AS market, SUM(s.cases) AS cases, SUM(COALESCE(s.weekly_usage, 0)) AS weeklyUsage
      FROM stock s JOIN markets m ON m.code = s.market_code WHERE ${mk.sql.replace('market_code', 's.market_code')} GROUP BY s.market_code ORDER BY m.sort`, ...mk.params), [])
      .map(r => ({ ...r, weeksCover: r.weeklyUsage ? r1(r.cases / r.weeklyUsage) : null }));
    const exceptions = safe(() => all(`SELECT o.ref, o.market_code AS marketCode, w.name AS wholesaler, o.promised_date AS promised, o.delivered_date AS delivered,
        o.on_time AS onTime, o.in_full AS inFull, o.notes AS reason
      FROM orders o LEFT JOIN wholesalers w ON w.id = o.wholesaler_id
      WHERE o.status IN ('delivered','closed') AND o.delivered_date BETWEEN ? AND ? AND (o.on_time = 0 OR o.in_full = 0) AND ${mk.sql.replace('market_code', 'o.market_code')}
      ORDER BY o.delivered_date LIMIT 30`, p.from, capTo(p.to), ...mk.params), []);
    return { kpis: { availability: s.availability, otif: s.otif, ordersDelivered: s.ordersDelivered, lateOrders: s.lateOrders, shortOrders: s.shortOrders,
      leadTimeDays: s.leadTimeDays, units: s.units, cases: s.cases }, targets: { availability: 98.0, otif: 98.5 }, trend, stock, exceptions };
  },

  quality: (p) => {
    const q = qualityMetrics(p);
    const trend = periodSeries(p, 'quality').map(x => {
      const b = safe(() => get('SELECT SUM(COALESCE(defects, 0)) AS d, SUM(COALESCE(inspected, 0)) AS i FROM batches WHERE substr(produced, 1, 7) = ?', x.month), {}) || {};
      return { month: x.month, acceptance: r2(x.value), defectPpm: b.i ? Math.round((b.d / b.i) * 1e6) : null };
    });
    const defects = safe(() => all(`SELECT COALESCE(defect_type, 'Unspecified') AS type, SUM(COALESCE(defects, 0)) AS defects, COUNT(*) AS batches
      FROM batches WHERE produced BETWEEN ? AND ? AND COALESCE(defects, 0) > 0 GROUP BY 1 ORDER BY 2 DESC LIMIT 8`, p.from, capTo(p.to)), []);
    const audits = safe(() => all(`SELECT a.audit_date AS date, s.display_name AS site, a.audit_type AS type, a.auditor, a.result, a.score, a.grade,
        a.majors, a.minors FROM audits a JOIN sites s ON s.id = a.site_id WHERE a.audit_date BETWEEN ? AND ? ORDER BY a.audit_date`, p.from, capTo(p.to)), []);
    return { kpis: q, target: 99.5, trend, defects, audits };
  },

  complaints: (p) => {
    const s = supplyMetrics(p); const c = complaintMetrics(p, s.units);
    const mk = inList('c.market_code', p.markets);
    const base = `FROM complaints c WHERE c.internal = 0 AND c.status NOT IN ('draft','withdrawn') AND substr(c.raised_at, 1, 10) BETWEEN ? AND ? AND ${mk.sql}`;
    const args = [p.from, capTo(p.to), ...mk.params];
    const byType = safe(() => all(`SELECT c.ctype AS type, COUNT(*) AS count ${base} GROUP BY 1 ORDER BY 2 DESC`, ...args), []);
    const bySeverity = safe(() => all(`SELECT c.severity AS severity, COUNT(*) AS count ${base} GROUP BY 1`, ...args), []);
    const openCapa = safe(() => all(`SELECT c.ref, a.kind, a.description, a.due, a.status, CASE WHEN a.due < ? THEN 1 ELSE 0 END AS overdue
      FROM capa_actions a JOIN complaints c ON c.id = a.complaint_id WHERE a.status IN ('open','in_progress') AND ${mk.sql} ORDER BY a.due LIMIT 20`, today(), ...mk.params), []);
    const closed = safe(() => all(`SELECT c.ref, c.ctype AS type, c.severity, c.market_code AS marketCode, substr(c.raised_at, 1, 10) AS raised, substr(c.closed_at, 1, 10) AS closed,
        c.root_cause_category AS rootCause FROM complaints c WHERE c.internal = 0 AND substr(c.closed_at, 1, 10) BETWEEN ? AND ? AND ${mk.sql} ORDER BY c.closed_at`, p.from, capTo(p.to), ...mk.params), []);
    return { kpis: { ...c, units: s.units }, target: { perMillion: 3.0 }, byType, bySeverity, openCapa, closed };
  },

  compliance: (p) => {
    const cov = safe(() => complianceCoverage(), { required: 0, ok: 0, pct: null });
    const regulations = safe(() => all('SELECT code, short_name AS shortName, name, reference, status, status_label AS statusLabel FROM regulations ORDER BY sort'), []);
    const updates = safe(() => all(`SELECT u.title, r.short_name AS regulation, u.published, u.effective, u.impact FROM reg_updates u JOIN regulations r ON r.id = u.regulation_id
      WHERE u.status = 'published' AND u.published BETWEEN ? AND ? ORDER BY u.published DESC`, p.from, capTo(p.to)), []);
    const end = capTo(p.to);
    const expiring = safe(() => all(`SELECT d.id, d.name, t.name AS type, v.version, v.expiry_date AS expiry,
        (SELECT GROUP_CONCAT(pr.sku, ', ') FROM document_products dp JOIN products pr ON pr.id = dp.product_id WHERE dp.document_id = d.id) AS skus
      FROM documents d JOIN document_versions v ON v.id = d.current_version_id JOIN doc_types t ON t.id = d.type_id
      WHERE d.status = 'approved' AND d.visibility <> 'zeus_internal' AND v.expiry_date BETWEEN ? AND ? ORDER BY v.expiry_date LIMIT 25`, end, addDays(end, 90)), []);
    return { kpis: { coveragePct: r1(cov.pct), required: cov.required, inPlace: cov.ok, expiring90: expiring.length, updates: updates.length }, regulations, updates, expiring };
  },

  sustainability: (p) => {
    const cmp = comparisonPeriod(p.from, p.to, p.comparison === 'previous' ? 'previous' : 'last_year');
    const now = sustainabilityMetrics(p, cmp);
    const initiatives = safe(() => all(`SELECT title, area, status, change_label AS change, tonnes_saved AS tonnesSaved, tco2e_saved AS tco2eSaved, delivered, target_date AS targetDate
      FROM initiatives ORDER BY sort, id`), []);
    const materialReduction = r1(initiatives.filter(i => ['delivered', 'in_progress', 'completed', 'on_track'].includes(i.status)).reduce((a, i) => a + (i.tonnesSaved || 0), 0));
    return {
      comparisonLabel: p.comparison === 'previous' ? 'vs previous period' : 'vs same period last year', comparisonPeriod: cmp,
      kpis: { tonnes: now.tonnes, tonnesChangePct: changePct(now.tonnes, now.tonnesPrior), tco2e: now.tco2e, tco2eChangePct: changePct(now.tco2e, now.tco2ePrior),
        tco2eReduction: now.tco2ePrior != null && now.tco2e != null ? r1(now.tco2ePrior - now.tco2e) : null, materialReduction,
        recycledContent: now.recycledContent, recycledContentDelta: deltaOf(now.recycledContent, now.recycledContentPrior),
        recyclability: now.recyclability, certifiedFibre: now.certifiedFibre },
      mix: now.mix.map(m => ({ ...m, label: MG_LABEL[m.group] || m.group })), initiatives,
    };
  },

  commercial: (p) => {
    const ly = comparisonPeriod(p.from, p.to, 'last_year');
    const s = supplyMetrics(p), l = supplyMetrics({ ...p, ...ly });
    const mk = inList('o.market_code', p.markets);
    const byMarket = safe(() => all(`SELECT o.market_code AS marketCode, m.name AS market, SUM(COALESCE(ol.cases_delivered, 0) * COALESCE(ol.price_minor, pr.price_minor, 0)) / 100.0 AS spend
      FROM orders o JOIN order_lines ol ON ol.order_id = o.id JOIN products pr ON pr.id = ol.product_id JOIN markets m ON m.code = o.market_code
      WHERE o.status IN ('delivered','closed') AND o.delivered_date BETWEEN ? AND ? AND ${mk.sql} GROUP BY o.market_code ORDER BY m.sort`, p.from, capTo(p.to), ...mk.params), []).map(r => ({ ...r, spend: r2(r.spend) }));
    const savings = safe(() => all(`SELECT title, kind, status, annual_minor / 100.0 AS annual, delivered_minor / 100.0 AS delivered, start_date AS startDate
      FROM savings ORDER BY COALESCE(delivered_minor, 0) DESC LIMIT 15`), []);
    const notices = safe(() => all(`SELECT ref, title, effective, status, reason FROM price_notices WHERE effective BETWEEN ? AND ? OR substr(issued_at, 1, 10) BETWEEN ? AND ? ORDER BY effective`,
      p.from, capTo(p.to), p.from, capTo(p.to)), []);
    return { kpis: { spend: s.spendMinor / 100, spendPriorYear: l.spendMinor / 100, spendChangePct: changePct(s.spendMinor, l.spendMinor),
      savingsDelivered: savingsDelivered() }, byMarket, savings, notices };
  },

  innovation: (p) => {
    const STAGES = ['idea', 'feasibility', 'development', 'trial', 'approval', 'launch', 'launched', 'on_hold', 'rejected'];
    const counts = Object.fromEntries(safe(() => all('SELECT stage, COUNT(*) AS n FROM npd_projects GROUP BY stage'), []).map(r => [r.stage, r.n]));
    const pipeline = STAGES.map(stage => ({ stage, count: counts[stage] || 0 }));
    const launches = safe(() => all('SELECT ref, title, launched FROM npd_projects WHERE launched BETWEEN ? AND ? ORDER BY launched', p.from, capTo(p.to)), []);
    const decisions = safe(() => all(`SELECT p.ref, p.title, p.stage, g.gate, g.submitted_at AS submittedAt FROM npd_gates g JOIN npd_projects p ON p.id = g.project_id
      WHERE g.status = 'submitted' ORDER BY g.submitted_at`), []);
    const active = safe(() => all(`SELECT ref, title, stage, target_date AS targetDate, tonnes_pa AS tonnesPa FROM npd_projects
      WHERE stage NOT IN ('launched','rejected','on_hold') ORDER BY ref`), []);
    return { kpis: { active: active.length, launched: launches.length, decisionsNeeded: decisions.length }, pipeline, launches, decisions, active };
  },

  actions: (p) => {
    const rows = safe(() => all(`SELECT a.id, a.action, a.due, a.status, a.done_at AS doneAt, a.owner_text AS ownerText, r.title AS raisedIn, r.id AS reportId,
        CASE WHEN u.id IS NULL THEN NULL ELSE u.first_name || ' ' || u.last_name END AS owner, u.org AS ownerOrg
      FROM report_actions a JOIN reports r ON r.id = a.report_id LEFT JOIN users u ON u.id = a.owner_id
      WHERE (a.status <> 'done' OR substr(COALESCE(a.done_at, ''), 1, 10) BETWEEN ? AND ?) AND COALESCE(r.period_to, '') <= ?
      ORDER BY a.due`, p.from, capTo(p.to), p.to), []);
    const t = today();
    const items = rows.map(a => ({ ...a, displayStatus: a.status !== 'done' && a.due && a.due < t ? 'overdue' : a.status }));
    return { kpis: { open: items.filter(i => i.status !== 'done').length, overdue: items.filter(i => i.displayStatus === 'overdue').length, done: items.filter(i => i.status === 'done').length }, items };
  },

  appendix: () => ({ definitions: safe(() => all('SELECT metric, name, unit, target, target_op AS targetOp, definition, commercial FROM kpi_definitions ORDER BY rowid'), []) }),

  epr: (p) => {
    const mk = inList('s.market_code', p.markets);
    const schemes = safe(() => all(`SELECT s.market_code AS marketCode, m.name AS market, s.scheme, s.registration, s.status, s.period_type AS periodType,
        s.last_report AS lastReport, s.next_due AS nextDue FROM epr_schemes s JOIN markets m ON m.code = s.market_code WHERE ${mk.sql} ORDER BY m.sort`, ...mk.params), []);
    const year = capTo(p.to).slice(0, 4);
    const data = safe(() => all(`SELECT s.market_code AS marketCode, d.material_category AS material, SUM(COALESCE(d.weight_kg, 0)) / 1000.0 AS tonnes,
        SUM(COALESCE(d.fee_minor, 0)) / 100.0 AS fee FROM epr_data d JOIN epr_schemes s ON s.id = d.scheme_id
      WHERE d.period LIKE ? AND ${mk.sql} GROUP BY 1, 2 ORDER BY 1, 3 DESC`, `${year}%`, ...mk.params), []).map(r => ({ ...r, tonnes: r2(r.tonnes), fee: r2(r.fee) }));
    return { year, schemes, data };
  },

  custom: () => ({}),
};

/** Compute one section's data. period = { from, to, markets: string[]|null, comparison, periodLabel } */
export function computeSection(kind, period) {
  const fn = COMPUTE[kind] || COMPUTE.custom;
  return safe(() => ({ ...fn(period), computedAt: new Date().toISOString(), period: { from: period.from, to: period.to } }), { error: 'No data for this period' });
}

/** True when a computed section has nothing to show (RPT-022 "No data for this period"). */
export function sectionHasData(kind, d) {
  if (!d) return false;
  switch (kind) {
    case 'supply': return !!d.kpis?.ordersDelivered;
    case 'quality': return !!d.kpis?.batches || !!d.audits?.length;
    case 'complaints': return !!d.kpis?.raised || !!d.openCapa?.length;
    case 'sustainability': return !!d.kpis?.tonnes;
    case 'commercial': return !!d.kpis?.spend;
    case 'innovation': return d.pipeline?.some(x => x.count);
    case 'epr': return !!d.schemes?.length;
    default: return true;
  }
}

/**
 * Reader-specific redaction (WF-709, AUTH-002/004): commercial values removed for readers without commercial.view,
 * per-market rows outside the reader's market scope removed.
 */
export function redactSection(kind, data, { commercial, scope }) {
  if (!data) return data;
  const d = JSON.parse(JSON.stringify(data));
  if (!commercial) {
    if (d.scorecard) d.scorecard = d.scorecard.filter(k => !k.commercial);
    if (kind === 'epr' && d.data) d.data = d.data.map(({ fee, ...r }) => r);
  }
  if (scope) {
    const walk = o => {
      if (Array.isArray(o)) return o.filter(x => !(x && typeof x === 'object' && 'marketCode' in x && x.marketCode && !scope.includes(x.marketCode))).map(walk);
      if (o && typeof o === 'object') { for (const k of Object.keys(o)) o[k] = walk(o[k]); }
      return o;
    };
    return walk(d);
  }
  return d;
}

export const parseMarkets = v => { const a = json(v, null); return Array.isArray(a) && a.length ? a : null; };
