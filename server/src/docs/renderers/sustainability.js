// Sustainability documents: packaging weight & material breakdown (XLSX), carbon footprint report, quarterly
// sustainability report.
import { createPdf, C } from '../template.js';
import { fmtDate, fmtMonth, num, MATERIAL_GROUP_LABEL } from '../text.js';
import { SIGNATORY, AM_SIGNATORY } from './common.js';
import { compositionOf, recyclabilityGrade } from './compliance.js';
import { workbook, brandSheet, tableBlock } from '../xlsx.js';

// ───────────────────────── Weight & material breakdown (XLSX) ─────────────────────────
/** data: { meta, product, components } */
export async function weightBreakdown({ meta, product: p, components }) {
  const wb = workbook(meta);
  const comp = compositionOf(p, components);
  const tw = comp.reduce((s, c) => s + (c.weight_g || 0), 0) || 1;
  const ws = brandSheet(wb, 'Weight & material', meta, [
    ['Product', `${p.sku} — ${p.name}`], ['Material', p.material_long], ['Unit weight (g)', p.weight_g], ['Case quantity', p.case_qty],
  ]);
  tableBlock(ws, [
    { header: 'Component', key: 'component', width: 26 }, { header: 'Material', key: 'material', width: 40 }, { header: 'Material group', key: 'group', width: 18 },
    { header: 'Weight per unit (g)', key: 'g', width: 18, numFmt: '0.00' }, { header: 'Share of unit (%)', key: 'share', width: 16, numFmt: '0.0' },
    { header: 'Recycled content (%)', key: 'rc', width: 18, numFmt: '0' }, { header: 'Recycled weight (g)', key: 'rg', width: 18, numFmt: '0.00' },
    { header: 'Weight per case (kg)', key: 'case', width: 18, numFmt: '0.000' },
  ], comp.map(c => ({ component: c.component, material: c.material, group: MATERIAL_GROUP_LABEL[c.group] || c.group, g: c.weight_g, share: ((c.weight_g || 0) / tw) * 100,
    rc: c.recycled_pct || 0, rg: ((c.weight_g || 0) * (c.recycled_pct || 0)) / 100, case: ((c.weight_g || 0) * (p.case_qty || 0)) / 1000 })), { totals: ['g', 'share', 'rg', 'case'] });
  const g = recyclabilityGrade(p);
  const ws2 = brandSheet(wb, 'End of life', meta, []);
  tableBlock(ws2, [{ header: 'Attribute', key: 'k', width: 34 }, { header: 'Value', key: 'v', width: 60 }], [
    { k: 'Recyclable', v: p.recyclable ? 'Yes' : 'No' }, { k: 'Recycling stream', v: p.recycling_stream }, { k: 'Design-for-recycling grade', v: `${g.grade} — ${g.label}` },
    { k: 'Fibre certification', v: p.fibre_cert === 'none' ? 'Not applicable' : p.fibre_cert }, { k: 'PPWR status', v: p.ppwr_status },
    { k: 'Carbon footprint (kg CO2e / 1,000 units)', v: p.co2e_kg_per_1000 }, { k: 'Pallet (cases / pallet)', v: p.pallet_cases },
  ]);
  return wb.xlsx.writeBuffer().then(b => Buffer.from(b));
}

// ───────────────────────── Carbon footprint report ─────────────────────────
/** data: { meta, period: {label}, byMaterial: [{group, tonnes, factor, tco2e}], byCategory: [{name, tonnes, tco2e}], monthly: [{month, tco2e, tonnes}], prior: {tonnes, tco2e} } */
export async function carbon({ meta, period, byMaterial = [], byCategory = [], monthly = [], prior }) {
  const P = createPdf({ typeLabel: 'Carbon Footprint Report', ...meta });
  const tt = byMaterial.reduce((s, r) => s + r.tonnes, 0), tc = byMaterial.reduce((s, r) => s + r.tco2e, 0);
  const ch = (a, b) => (b ? `${a >= b ? '+' : ''}${num(((a - b) / b) * 100, 1)}% vs prior period` : '');
  P.para(`Cradle-to-gate greenhouse-gas emissions of the packaging supplied to Circle K in ${period.label}, plus inbound and outbound freight (0.08 kg CO2e per kg). Activity data are units delivered to wholesalers × unit weight; emission factors are Zeus programme factors by material.`, { size: 8.6 });
  P.kpis([
    { label: 'Packaging supplied', value: `${num(tt, 1)} t`, sub: prior ? ch(tt, prior.tonnes) : '' },
    { label: 'Emissions', value: `${num(tc, 1)} tCO2e`, sub: prior ? ch(tc, prior.tco2e) : '', color: C.green },
    { label: 'Intensity', value: `${num(tt ? tc / tt : 0, 2)}`, sub: 'kg CO2e per kg packaging' },
  ]);
  if (monthly.length) P.bars(monthly.map(m => ({ label: fmtMonth(m.month).slice(0, 3), value: m.tco2e })), { height: 95, color: C.green, fmt: v => num(v, 0), caption: 'Monthly emissions, tCO2e' });
  P.section('Emissions by material');
  P.table([{ label: 'Material', get: r => MATERIAL_GROUP_LABEL[r.group] || r.group, width: 2.6 }, { label: 'Tonnes', get: r => num(r.tonnes, 1), width: 1.2, align: 'right' }, { label: 'Factor (kg CO2e/kg)', get: r => num(r.factor, 2), width: 1.6, align: 'right' },
    { label: 'tCO2e', get: r => num(r.tco2e, 1), width: 1.2, align: 'right', bold: true }, { label: 'Share', get: r => `${num(tc ? (r.tco2e / tc) * 100 : 0, 1)}%`, width: 1, align: 'right' }],
  [...byMaterial, { group: 'Total', tonnes: tt, factor: tt ? tc / tt : 0, tco2e: tc, __bold: true, __highlight: C.bg }]);
  if (byCategory.length) {
    P.section('Emissions by product category');
    P.table([{ label: 'Category', key: 'name', width: 3 }, { label: 'Tonnes', get: r => num(r.tonnes, 1), width: 1.2, align: 'right' }, { label: 'tCO2e', get: r => num(r.tco2e, 1), width: 1.2, align: 'right', bold: true }], byCategory);
  }
  P.section('Method and boundaries');
  P.bullets(['Scope: packaging materials (cradle-to-gate) and freight to wholesaler; excludes in-store use and end of life.', 'Factors: paper & board 1.05, PS 3.4, PET 2.7, rPET 1.3, PP 2.0, bagasse 0.9, wood 0.55, composite 4.2 kg CO2e/kg; recycled plastic content weighted pro rata.', 'Data quality: activity data from delivered order lines (primary); factors are secondary data to be replaced by supplier-specific values as LCAs complete.']);
  P.signatures([{ role: 'Prepared by', ...SIGNATORY, date: meta.issueDate }]);
  return P.end();
}

// ───────────────────────── Sustainability report (quarterly) ─────────────────────────
/** data: { meta, period: {label}, kpis: {units, tonnes, tco2e, recycled, recyclability, certifiedFibre, tonnesPrior, tco2ePrior}, monthly: [{month, tonnes, tco2e}], byMaterial, initiatives: [{title, impact_label, status}] } */
export async function susReport({ meta, period, kpis: k, monthly = [], byMaterial = [], initiatives = [] }) {
  const P = createPdf({ typeLabel: 'Sustainability Report', ...meta });
  const ch = (a, b) => (b ? `${a >= b ? '+' : '−'}${num(Math.abs(((a - b) / b) * 100), 1)}% y/y` : '');
  P.para(`Packaging sustainability performance for the Circle K programme in ${period.label}, computed from units delivered to wholesalers in all seven markets.`, { size: 8.8 });
  P.kpis([
    { label: 'Packaging supplied', value: `${num(k.tonnes, 1)} t`, sub: ch(k.tonnes, k.tonnesPrior), subColor: k.tonnes <= k.tonnesPrior ? C.green : C.danger },
    { label: 'CO2e', value: `${num(k.tco2e, 1)} t`, sub: ch(k.tco2e, k.tco2ePrior), subColor: k.tco2e <= k.tco2ePrior ? C.green : C.danger, color: C.green },
    { label: 'Units delivered', value: `${num(k.units / 1e6, 1)} m`, sub: period.label },
  ]);
  P.kpis([
    { label: 'Recycled content (plastics)', value: `${num(k.recycled, 1)}%`, sub: 'rPET share of plastic tonnage', color: C.green },
    { label: 'Recyclability (by weight)', value: `${num(k.recyclability, 1)}%`, sub: 'Target >= 90%', color: k.recyclability >= 90 ? C.green : C.gold },
    { label: 'Certified fibre', value: `${num(k.certifiedFibre, 1)}%`, sub: 'FSC / PEFC share of fibre', color: C.green },
  ]);
  if (monthly.length) P.bars(monthly.map(m => ({ label: fmtMonth(m.month), value: m.tonnes })), { height: 90, fmt: v => num(v, 0), caption: 'Packaging supplied by month, tonnes' });
  if (byMaterial.length) {
    P.section('Material mix');
    const tt = byMaterial.reduce((s, r) => s + r.tonnes, 0);
    P.table([{ label: 'Material', get: r => MATERIAL_GROUP_LABEL[r.group] || r.group, width: 2.6 }, { label: 'Tonnes', get: r => num(r.tonnes, 1), width: 1.2, align: 'right' }, { label: 'Share', get: r => `${num(tt ? (r.tonnes / tt) * 100 : 0, 1)}%`, width: 1, align: 'right' }, { label: 'tCO2e', get: r => num(r.tco2e, 1), width: 1.2, align: 'right' }], byMaterial);
  }
  if (initiatives.length) {
    P.section('Initiatives');
    P.table([{ label: 'Initiative', key: 'title', width: 3.2, bold: true }, { label: 'Impact', get: r => r.impact_label || r.change_label || '–', width: 3 }, { label: 'Status', get: r => (r.status || '').replace(/_/g, ' '), width: 1.2 }], initiatives);
  }
  P.section('Notes');
  P.bullets(['Figures are computed from delivered order lines and unit weights; they reconcile to the Sustainability dashboard for the same period.', 'Year-on-year comparison is against the same quarter of 2025.', 'Emission factors and boundaries as in the Carbon Footprint Report.']);
  P.signatures([{ role: 'Prepared by', ...SIGNATORY, date: meta.issueDate }, { role: 'Issued by', ...AM_SIGNATORY, date: meta.issueDate }]);
  return P.end();
}
