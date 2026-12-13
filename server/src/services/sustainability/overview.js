// Sustainability & PPWR (spec 4.9, Appendix B). All figures computed from delivered order lines × product attributes.
import { all, get } from '../../db.js';
import { dateRange, today, addDays, addMonths, money, camel, json } from '../../lib/http.js';
import { marketSql, seesCommercial } from '../../lib/scope.js';
import {
  deliveredLines, footprint, ratios, productMap, attrsAt, efFor, byProduct, addLine, emptyFp, DELIVERED, GROUP_LABELS, GROUP_ORDER, FIBRE_GROUPS,
} from './footprint.js';
import { EF, PRIOR_WEIGHT } from '../../../seed/world.js';
import { deliveryHistoryStart } from '../kpi.js';

const shiftYear = (d, n) => `${+d.slice(0, 4) + n}${d.slice(4)}`;
const lastDay = ym => { const [y, m] = ym.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); };
const round = (v, dp = 1) => (v == null ? null : Math.round(v * 10 ** dp) / 10 ** dp);
const pctChange = (now, prior) => (prior > 0 ? ((now - prior) / prior) * 100 : null);

/** Goal panel settings (SUS-009); defaults when the settings rows are absent. */
export function goalSettings() {
  const s = Object.fromEntries(all("SELECT key, value FROM settings WHERE key LIKE 'sustainability.goal%'").map(r => [r.key, r.value]));
  return {
    text: s['sustainability.goal_text'] || 'Reduce packaging material by 10% by 2028',
    targetPct: Number(s['sustainability.goal_target_pct'] || 10),
    year: Number(s['sustainability.goal_year'] || 2028),
    baselineYear: Number(s['sustainability.goal_baseline_year'] || 2025),
  };
}

/**
 * Period and comparison period (dateRange), plus the latest delivered date in scope.
 */
export function periods(req) {
  const dr = dateRange(req.query);
  const ms = marketSql(req, 'market_code');
  const max = get(`SELECT MAX(delivered_date) AS d FROM orders WHERE status IN (${DELIVERED.map(() => '?').join(',')}) AND delivered_date <= ? AND ${ms.sql}`,
    ...DELIVERED, dr.dayTo, ...ms.params)?.d;
  const cutoff = max && max < dr.dayTo ? max : dr.dayTo;
  // Same windows as services/kpi.js (the portal's single KPI source) so Home, Executive and this page agree.
  // `latestDelivery` is reported so the UI can say how current the volumes are; trend months end there.
  return { ...dr, cutoff, latestDelivery: max || null, capped: false };
}

const dayCount = (a, b) => Math.round((new Date(b + 'T00:00:00Z') - new Date(a + 'T00:00:00Z')) / 86400000) + 1;
function annualise(fp, from, to) {
  const start = deliveryHistoryStart();
  if (!start || start <= from || start > to) return fp;
  const k = dayCount(from, to) / dayCount(start, to);
  for (const key of ['units', 'cases', 'valueMinor', 'weightKg', 'co2eKg', 'plasticKg', 'recycledPlasticKg', 'recycledKg', 'recyclableKg', 'paperKg', 'certifiedPaperKg']) fp[key] *= k;
  for (const g of Object.keys(fp.byGroup)) fp.byGroup[g] *= k;
  fp.annualised = k;
  return fp;
}

/** PPWR status per product id: product_regulations (PPWR) when held, else the product's own ppwr_status field. */
export function ppwrStatuses() {
  const reg = get("SELECT id FROM regulations WHERE code = 'PPWR'");
  const held = reg ? all('SELECT product_id, status FROM product_regulations WHERE regulation_id = ?', reg.id) : [];
  const map = new Map(held.map(r => [r.product_id, r.status]));
  for (const p of all('SELECT id, ppwr_status FROM products')) {
    if (map.has(p.id)) continue;
    const s = String(p.ppwr_status || '').toLowerCase();
    map.set(p.id, s.startsWith('compliant') ? 'compliant' : s.startsWith('action') ? 'action_required' : s.startsWith('not') ? 'not_applicable' : s ? 'review_required' : null);
  }
  return map;
}

function ppwrReadiness(category) {
  const st = ppwrStatuses();
  const prods = all("SELECT id FROM products WHERE status <> 'discontinued'" + (category ? ' AND category_id = ?' : ''), ...(category ? [category] : []));
  const inScope = prods.filter(p => st.get(p.id) && st.get(p.id) !== 'not_applicable');
  const ok = inScope.filter(p => st.get(p.id) === 'compliant').length;
  return { inScope: inScope.length, compliant: ok, pct: inScope.length ? (ok / inScope.length) * 100 : null };
}

const DEFS = {
  weight: ['Packaging Weight Reduction', 'Change in packaging weight supplied versus the same period a year earlier.',
    'Weight = units delivered (order lines in Delivered or Closed orders, by delivered date) × unit weight in force at delivery. Comparison period = same dates one year earlier.'],
  recycled: ['Recycled Content (avg.)', 'Change in the recycled share of plastic packaging tonnage, in percentage points, versus the prior year.',
    'Recycled plastic tonnage (units × unit weight × recycled %) ÷ plastic tonnage supplied. Paper and board recycled fibre is shown in the product profile.'],
  fibre: ['Certified Fibre (FSC/PEFC)', 'Share of forest-fibre packaging (paper, board and wood) supplied with a valid FSC or PEFC claim, by weight.',
    'Tonnage of paper, board and wood products carrying an FSC or PEFC claim ÷ tonnage of paper, board and wood products supplied.'],
  co2e: ['Estimated CO₂e Reduction', 'Change in estimated cradle-to-gate CO₂e of packaging supplied versus the prior year.',
    'CO₂e = units × unit weight × material emission factor (kgCO₂e/kg: paper & board 1.05, PS 3.4, PET 2.7, rPET 1.3, PP 2.0, bagasse 0.9, wood 0.55, foil laminate 4.2) + 0.08 freight.'],
  recyclability: ['Packaging Recyclability', 'Share of packaging supplied, by weight, that is classed recyclable in the markets served.',
    'Tonnage of products classed recyclable ÷ total tonnage supplied.'],
  ppwr: ['PPWR Readiness', 'In-scope products whose PPWR status is Compliant.',
    'Products with PPWR status Compliant ÷ active products in scope of PPWR (status held by Zeus QA in the compliance matrix).'],
};
const kpi = (key, value, extra) => ({ key, name: DEFS[key][0], definition: DEFS[key][1], method: DEFS[key][2], value: round(value, 1), ...extra });

/** Rolling-12-month and monthly series of weight and CO2e (SUS-003). */
function trend(req, pr, category, products) {
  const startDay = `${addMonths(pr.from, -11)}-01`;
  const rows = deliveredLinesByDay(req, startDay, pr.cutoff, category);
  const months = [];
  for (let m = pr.from; m <= pr.to; m = addMonths(m, 1)) months.push(m);
  return months.filter(m => `${m}-01` <= pr.cutoff).map(m => {
    const end = lastDay(m) < pr.cutoff ? lastDay(m) : pr.cutoff;
    const start = addDays(shiftYear(end, -1), 1);
    const roll = emptyFp(), mon = emptyFp();
    for (const r of rows) {
      if (r.month < start || r.month > end) continue;
      const p = products.get(r.productId); if (!p) continue;
      addLine(roll, p, r);
      if (r.month.slice(0, 7) === m) addLine(mon, p, r);
    }
    return { month: m, partial: end !== lastDay(m), rollingWeightT: round(roll.weightKg / 1000, 1), rollingCo2eT: round(roll.co2eKg / 1000, 1),
      weightT: round(mon.weightKg / 1000, 1), co2eT: round(mon.co2eKg / 1000, 1), units: mon.units };
  });
}

/** Same aggregation as deliveredLines but per delivered day (the `month` field then holds YYYY-MM-DD). */
function deliveredLinesByDay(req, dayFrom, dayTo, category) {
  const ms = marketSql(req, 'o.market_code');
  return all(`SELECT ol.product_id AS productId, o.delivered_date AS month,
      SUM(COALESCE(ol.cases_delivered, 0)) AS cases,
      SUM(COALESCE(ol.cases_delivered, 0) * p.case_qty) AS units, 0 AS valueMinor
    FROM order_lines ol JOIN orders o ON o.id = ol.order_id JOIN products p ON p.id = ol.product_id
    WHERE o.status IN (${DELIVERED.map(() => '?').join(',')}) AND o.delivered_date >= ? AND o.delivered_date <= ? AND ${ms.sql}
      ${category ? 'AND p.category_id = ?' : ''}
    GROUP BY ol.product_id, o.delivered_date`, ...DELIVERED, dayFrom, dayTo, ...ms.params, ...(category ? [category] : []));
}

/** Goal progress: reduction of the latest 12 months' packaging weight against the baseline calendar year. */
export function goalProgress(req, category) {
  const g = goalSettings();
  // Latest 12 months = the portal's default rolling window (same as the KPI tiles), against the baseline calendar year.
  const w = dateRange({ range: '12m' });
  const t = w.dayTo;
  const products = productMap();
  const base = footprint(deliveredLines(req, `${g.baselineYear}-01-01`, `${g.baselineYear}-12-31`, { category }), products);
  const cur = footprint(deliveredLines(req, w.dayFrom, w.dayTo, { category }), products);
  const achieved = base.weightKg > 0 ? ((base.weightKg - cur.weightKg) / base.weightKg) * 100 : null;
  return { ...g, baselineTonnes: round(base.weightKg / 1000, 0), currentTonnes: round(cur.weightKg / 1000, 0), periodTo: t,
    achievedPct: round(achieved, 1), progressPct: achieved == null ? null : round(Math.max(0, Math.min(100, (achieved / g.targetPct) * 100)), 0) };
}

export function initiativeRow(req, r) {
  const o = {
    id: r.id, title: r.title, area: r.area, description: r.description, changeLabel: r.change_label, impactLabel: r.impact_label,
    tonnesSaved: r.tonnes_saved, tco2eSaved: r.tco2e_saved, saving: money(r.saving_minor, r.currency || 'EUR'), status: r.status,
    delivered: r.delivered, targetDate: r.target_date, art: r.art, products: json(r.products, []) || [], sort: r.sort,
    scope: inRange(r) ? 'circle_k' : 'zeus_wide',
    owner: r.owner_first ? `${r.owner_first} ${r.owner_last}` : null, npdProjectId: r.npd_project_id, npdRef: r.npd_ref,
  };
  if (!seesCommercial(req)) delete o.saving;
  return o;
}
/** Initiatives linked to Circle K range products count toward Circle K totals; the rest are Zeus-wide (outside the range, OQ-04). */
export const IN_RANGE = "(i.products IS NOT NULL AND i.products NOT IN ('', '[]'))";
export const inRange = r => (json(r.products, []) || []).length > 0;
export const INITIATIVE_SQL = `SELECT i.*, u.first_name AS owner_first, u.last_name AS owner_last, n.ref AS npd_ref
  FROM initiatives i LEFT JOIN users u ON u.id = i.owner_id LEFT JOIN npd_projects n ON n.id = i.npd_project_id`;

const PROFILE_SKUS = ['CK-CUP-08', 'CK-CUP-12', 'CK-LID-12', 'CK-BAG-170'];

/** Download rows for SUS-008: pinned items, else the latest approved document of each type, plus the two generators. */
function downloads() {
  const pinned = all("SELECT * FROM pinned_items WHERE place = 'sustainability_reports' ORDER BY sort, id");
  const docOf = id => get(`SELECT d.id, d.name, v.mime, v.issue_date FROM documents d LEFT JOIN document_versions v ON v.id = d.current_version_id
      WHERE d.id = ? AND d.status = 'approved'`, id);
  const latest = type => get(`SELECT d.id, d.name, v.mime, v.issue_date FROM documents d JOIN document_versions v ON v.id = d.current_version_id
      WHERE d.type_id = ? AND d.status = 'approved' AND d.visibility = 'all' ORDER BY v.issue_date DESC, d.id DESC LIMIT 1`, type);
  const gen = (label, generator) => ({ label, kind: 'generated', generator, href: `/sustainability/reports/${generator}`, mime: 'xlsx' });
  const doc = (label, d, extra = {}) => (d ? { label, kind: 'document', documentId: d.id, documentName: d.name, mime: d.mime, issued: d.issue_date, ...extra } : { label, kind: 'missing' });
  if (pinned.length) {
    return pinned.map(p => {
      if (p.kind === 'generated') return gen(p.label, p.generator);
      if (p.kind === 'document') return doc(p.label, docOf(p.document_id));
      if (p.kind === 'report') {
        const rep = get("SELECT id, title, status FROM reports WHERE id = ?", Number(p.query || p.document_id));
        return rep ? { label: p.label, kind: 'report', reportId: rep.id } : { label: p.label, kind: 'missing' };
      }
      return { label: p.label, kind: 'collection', query: p.query };
    });
  }
  const qbr = get("SELECT id FROM reports WHERE status = 'published' ORDER BY period_to DESC, id DESC LIMIT 1");
  return [
    doc('PPWR Compliance Pack', latest('ppwr-assess'), { collection: 'category=ppwr' }),
    gen('EPR Data (by country)', 'epr-by-country'),
    gen('Packaging Weight & Material Report', 'weight-material'),
    doc('CO₂e Emissions Report', latest('carbon')),
    qbr ? { label: 'Sustainability QBR (Report)', kind: 'report', reportId: qbr.id } : doc('Sustainability QBR (Report)', latest('sus-report')),
  ];
}

/** GET /sustainability/overview */
export function overview(req) {
  const category = req.query.category || null;
  const pr = periods(req);
  const products = productMap();
  const now = footprint(deliveredLines(req, pr.dayFrom, pr.dayTo, { category }), products);
  // Prior-year volumes are annualised when the comparison window starts before delivery history, exactly as
  // services/kpi.js does, so this page and Home/Executive show the same change. Ratios are unaffected.
  const prior = annualise(footprint(deliveredLines(req, pr.prevDayFrom, pr.prevDayTo, { category }), products), pr.prevDayFrom, pr.prevDayTo);
  const rn = ratios(now), rp = ratios(prior);
  const ppwr = ppwrReadiness(category);
  const t = v => round(v / 1000, 0);

  const kpis = [
    kpi('weight', pctChange(now.weightKg, prior.weightKg), { unit: '%', tonnesChange: t(now.weightKg - prior.weightKg), currentTonnes: t(now.weightKg), priorTonnes: t(prior.weightKg) }),
    kpi('recycled', rn.recycledPlasticPct != null && rp.recycledPlasticPct != null ? rn.recycledPlasticPct - rp.recycledPlasticPct : null,
      { unit: 'pp', currentPct: round(rn.recycledPlasticPct, 1), priorPct: round(rp.recycledPlasticPct, 1), recycledTonnes: t(now.recycledPlasticKg), plasticTonnes: t(now.plasticKg) }),
    kpi('fibre', rn.certifiedFibrePct, { unit: '%', certifiedTonnes: t(now.certifiedPaperKg), fibreTonnes: t(now.paperKg) }),
    kpi('co2e', pctChange(now.co2eKg, prior.co2eKg), { unit: '%', tonnesChange: t(now.co2eKg - prior.co2eKg), currentTonnes: t(now.co2eKg), priorTonnes: t(prior.co2eKg) }),
    kpi('recyclability', rn.recyclablePct, { unit: '%', recyclableTonnes: t(now.recyclableKg), totalTonnes: t(now.weightKg), priorPct: round(rp.recyclablePct, 1) }),
    kpi('ppwr', ppwr.pct, { unit: '%', compliant: ppwr.compliant, inScope: ppwr.inScope }),
  ];

  const segments = GROUP_ORDER.filter(g => now.byGroup[g] > 0).map(g => ({
    id: g, label: GROUP_LABELS[g], tonnes: round(now.byGroup[g] / 1000, 1), pct: round((now.byGroup[g] / now.weightKg) * 100, 1),
  }));

  const statuses = ppwrStatuses();
  const profile = all(`SELECT * FROM products WHERE sku IN (${PROFILE_SKUS.map(() => '?').join(',')})`, ...PROFILE_SKUS)
    .sort((a, b) => PROFILE_SKUS.indexOf(a.sku) - PROFILE_SKUS.indexOf(b.sku)).map(p => profileRow(p, statuses));

  const inits = all(`${INITIATIVE_SQL} WHERE i.status IN ('delivered','in_progress') AND ${IN_RANGE} ORDER BY COALESCE(i.tonnes_saved, -1) DESC, i.id LIMIT 3`).map(r => initiativeRow(req, r));
  const material = get(`SELECT SUM(tonnes_saved) AS t, SUM(tco2e_saved) AS c FROM initiatives i WHERE status IN ('delivered','in_progress') AND ${IN_RANGE}`);

  const credentials = all(`SELECT c.*, d.name AS document_name FROM credentials c LEFT JOIN documents d ON d.id = c.document_id ORDER BY COALESCE(c.sort, 99), c.id`)
    .map(c => ({ id: c.id, name: c.name, description: c.description, statusLabel: c.status_label, status: c.status, icon: c.icon, validUntil: c.valid_until,
      documentId: c.document_id, documentName: c.document_name }));

  return {
    period: { from: pr.dayFrom, to: pr.dayTo, priorFrom: pr.prevDayFrom, priorTo: pr.prevDayTo, latestDelivery: pr.latestDelivery },
    kpis,
    materialMix: { totalTonnes: t(now.weightKg), segments },
    trend: trend(req, pr, category, products),
    credentials,
    initiatives: inits,
    initiativeTotals: { tonnesSaved: round(material?.t, 0), tco2eSaved: round(material?.c, 0) },
    profile,
    downloads: downloads(),
    goal: goalProgress(req, null),
    totals: { units: now.units, weightTonnes: round(now.weightKg / 1000, 1), co2eTonnes: round(now.co2eKg / 1000, 1), priorWeightTonnes: round(prior.weightKg / 1000, 1), priorCo2eTonnes: round(prior.co2eKg / 1000, 1) },
  };
}

/** One product sustainability profile row (SUS-007 / SUS-020). fp = delivered footprint for the period (optional). */
export function profileRow(p, statuses, fp) {
  const ef = efFor(p) + EF.freight;
  return {
    id: p.id, sku: p.sku, name: p.name, art: p.art, categoryId: p.category_id, zoneId: p.zone_id, material: p.material, materialGroup: p.material_group,
    materialGroupLabel: GROUP_LABELS[p.material_group] || p.material_group, recycledPct: p.recycled_pct, weightG: p.weight_g,
    recyclable: p.recyclable == null ? null : !!p.recyclable, recyclingStream: p.recycling_stream,
    // FSC | PEFC | none (fibre product without a claim) | null (To confirm) | na (not a forest-fibre product)
    fibreCert: FIBRE_GROUPS.includes(p.material_group) ? (p.fibre_cert ?? null) : 'na',
    ppwrStatus: statuses.get(p.id) || null, ppwrLabel: p.ppwr_status,
    co2ePer1000: p.co2e_kg_per_1000 != null ? p.co2e_kg_per_1000 : p.weight_g == null ? null : round(p.weight_g * ef, 2),
    priorWeightG: PRIOR_WEIGHT[p.sku] ?? null,
    annualUnits: fp ? fp.units : undefined, annualTonnes: fp ? round(fp.weightKg / 1000, 2) : undefined, annualCo2eT: fp ? round(fp.co2eKg / 1000, 2) : undefined,
    rangeStatus: p.range_status,
  };
}

/** GET /sustainability/products (SUS-020/021). Volumes over the global date range. */
export function productProfile(req) {
  const q = req.query;
  const pr = periods(req);
  const products = productMap();
  const fps = byProduct(deliveredLines(req, pr.dayFrom, pr.dayTo, {}), products);
  const statuses = ppwrStatuses();
  let rows = all("SELECT * FROM products WHERE status <> 'discontinued' ORDER BY sku").map(p => profileRow(p, statuses, fps[p.id] || emptyFp()));
  if (q.category) rows = rows.filter(r => r.categoryId === q.category);
  if (q.zone) rows = rows.filter(r => r.zoneId === q.zone);
  if (q.materialGroup) rows = rows.filter(r => r.materialGroup === q.materialGroup);
  if (q.recyclable) rows = rows.filter(r => (q.recyclable === 'yes' ? r.recyclable === true : q.recyclable === 'no' ? r.recyclable === false : r.recyclable == null));
  if (q.fibre) rows = rows.filter(r => (q.fibre === 'certified' ? ['FSC', 'PEFC'].includes(r.fibreCert) : q.fibre === 'na' ? r.fibreCert === 'na' : r.fibreCert === q.fibre));
  if (q.ppwr) rows = rows.filter(r => r.ppwrStatus === q.ppwr);
  if (q.q) { const s = String(q.q).toLowerCase(); rows = rows.filter(r => r.sku.toLowerCase().includes(s) || r.name.toLowerCase().includes(s) || (r.material || '').toLowerCase().includes(s)); }

  // Summary recomputed for the filtered rows (by weight supplied in the period).
  const sum = emptyFp();
  for (const r of rows) { const f = fps[r.id]; if (!f) continue; for (const k of ['units', 'weightKg', 'co2eKg', 'recycledKg', 'recyclableKg', 'paperKg', 'certifiedPaperKg']) sum[k] += f[k]; }
  const ra = ratios(sum);
  const summary = { products: rows.length, weightTonnes: round(sum.weightKg / 1000, 1), co2eTonnes: round(sum.co2eKg / 1000, 1), units: sum.units,
    recycledPct: round(ra.recycledPct, 1), recyclablePct: round(ra.recyclablePct, 1), certifiedFibrePct: round(ra.certifiedFibrePct, 1) };

  const SORT = { sku: 'sku', name: 'name', material: 'material', recycledPct: 'recycledPct', weightG: 'weightG', co2ePer1000: 'co2ePer1000',
    annualUnits: 'annualUnits', annualTonnes: 'annualTonnes', materialGroup: 'materialGroupLabel', ppwrStatus: 'ppwrStatus', zoneId: 'zoneId' };
  const [f, d] = String(q.sort || 'annualTonnes:desc').split(':');
  const key = SORT[f] || 'annualTonnes';
  rows.sort((a, b) => { const x = a[key], y = b[key]; const c = x == null ? 1 : y == null ? -1 : typeof x === 'number' ? x - y : String(x).localeCompare(String(y)); return d === 'desc' ? -c : c; });
  return { summary, rows, period: { from: pr.dayFrom, to: pr.dayTo } };
}

export { camel };
