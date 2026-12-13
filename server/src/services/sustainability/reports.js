// Generated sustainability downloads (SUS-008): Excel built from current data for the active filters.
import ExcelJS from 'exceljs';
import { all } from '../../db.js';
import { deliveredLines, productMap, attrsAt, GROUP_LABELS, GROUP_ORDER } from './footprint.js';
import { periods } from './overview.js';

const HEAD = { font: { bold: true, color: { argb: 'FFFFFFFF' } }, fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF082868' } } };

function sheet(wb, name, title, meta, columns) {
  const ws = wb.addWorksheet(name);
  ws.addRow([title]).font = { bold: true, size: 14, color: { argb: 'FF082050' } };
  for (const m of meta) ws.addRow([m]).font = { color: { argb: 'FF5B6880' } };
  ws.addRow([]);
  const hr = ws.addRow(columns.map(c => c.label));
  hr.font = HEAD.font; hr.eachCell(c => { c.fill = HEAD.fill; });
  columns.forEach((c, i) => { ws.getColumn(i + 1).width = c.width || Math.max(12, c.label.length + 4); if (c.fmt) ws.getColumn(i + 1).numFmt = c.fmt; });
  return ws;
}

function metaLines(req, pr) {
  const m = req.query.market || 'All markets in scope';
  const c = req.query.category || 'All packaging';
  return [`Period: ${pr.dayFrom} to ${pr.dayTo} (delivered volumes)`, `Filters: market ${m}; category ${c}`,
    `Generated ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC by ${req.user.first_name} ${req.user.last_name} — Zeus 360°`,
    'Calculated from delivered volumes and product weights held by Zeus. Demonstration data.'];
}

/** Packaging Weight & Material Report: per product and per material group. */
export async function weightMaterial(req) {
  const pr = periods(req);
  const products = productMap();
  const lines = deliveredLines(req, pr.dayFrom, pr.dayTo, { category: req.query.category || null });
  const per = new Map();
  for (const l of lines) {
    const p = products.get(l.productId); if (!p) continue;
    const a = attrsAt(p, l.month); const kg = (l.units * a.weightG) / 1000;
    const r = per.get(p.id) || { sku: p.sku, name: p.name, group: GROUP_LABELS[p.material_group], material: p.material, weightG: p.weight_g, units: 0, kg: 0, recycledKg: 0, co2eKg: 0, recyclable: p.recyclable ? 'Yes' : 'No', fibre: p.fibre_cert };
    r.units += l.units; r.kg += kg; r.recycledKg += kg * a.recycledPct / 100; r.co2eKg += kg * a.ef;
    per.set(p.id, r);
  }
  const wb = new ExcelJS.Workbook(); wb.creator = 'Zeus 360';
  const ws = sheet(wb, 'By product', 'Packaging Weight & Material Report', metaLines(req, pr), [
    { label: 'SKU', width: 18 }, { label: 'Product', width: 34 }, { label: 'Material group', width: 22 }, { label: 'Material', width: 22 },
    { label: 'Unit weight (g)', fmt: '0.0' }, { label: 'Units delivered', fmt: '#,##0' }, { label: 'Weight (kg)', fmt: '#,##0' },
    { label: 'Recycled content (kg)', fmt: '#,##0' }, { label: 'CO2e (kg)', fmt: '#,##0' }, { label: 'Recyclable' }, { label: 'Fibre claim' }]);
  const rows = [...per.values()].sort((a, b) => b.kg - a.kg);
  for (const r of rows) ws.addRow([r.sku, r.name, r.group, r.material, r.weightG, r.units, Math.round(r.kg), Math.round(r.recycledKg), Math.round(r.co2eKg), r.recyclable, r.fibre]);
  const tot = rows.reduce((a, r) => ({ units: a.units + r.units, kg: a.kg + r.kg, rec: a.rec + r.recycledKg, co2: a.co2 + r.co2eKg }), { units: 0, kg: 0, rec: 0, co2: 0 });
  ws.addRow(['Total', '', '', '', null, tot.units, Math.round(tot.kg), Math.round(tot.rec), Math.round(tot.co2)]).font = { bold: true };

  const ws2 = sheet(wb, 'By material group', 'Packaging weight by material group', metaLines(req, pr), [
    { label: 'Material group', width: 24 }, { label: 'Weight (kg)', fmt: '#,##0' }, { label: 'Share (%)', fmt: '0.0' }]);
  for (const g of GROUP_ORDER) {
    const kg = rows.filter(r => r.group === GROUP_LABELS[g]).reduce((a, r) => a + r.kg, 0);
    if (kg > 0) ws2.addRow([GROUP_LABELS[g], Math.round(kg), tot.kg ? (kg / tot.kg) * 100 : 0]);
  }
  return { wb, filename: `packaging-weight-material-${pr.dayFrom}-${pr.dayTo}` };
}

/** EPR Data (by country): weight placed on the market per market × material group, from delivered volumes. */
export async function eprByCountry(req) {
  const pr = periods(req);
  const products = productMap();
  const lines = deliveredLines(req, pr.dayFrom, pr.dayTo, { category: req.query.category || null });
  const names = Object.fromEntries(all('SELECT code, name FROM markets').map(m => [m.code, m.name]));
  const agg = new Map();
  for (const l of lines) {
    const p = products.get(l.productId); if (!p) continue;
    const a = attrsAt(p, l.month); const key = `${l.market}|${p.material_group}`;
    const r = agg.get(key) || { market: l.market, group: p.material_group, units: 0, kg: 0 };
    r.units += l.units; r.kg += (l.units * a.weightG) / 1000; agg.set(key, r);
  }
  const wb = new ExcelJS.Workbook(); wb.creator = 'Zeus 360';
  const ws = sheet(wb, 'EPR by country', 'EPR Data (by country)', metaLines(req, pr), [
    { label: 'Market', width: 14 }, { label: 'Material category', width: 24 }, { label: 'Units placed on market', fmt: '#,##0' }, { label: 'Weight (kg)', fmt: '#,##0' }]);
  const rows = [...agg.values()].sort((a, b) => a.market.localeCompare(b.market) || GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group));
  let cur = null, sub = null;
  const flush = () => { if (sub) ws.addRow([`${names[cur] || cur} total`, '', sub.units, Math.round(sub.kg)]).font = { bold: true }; };
  for (const r of rows) {
    if (r.market !== cur) { flush(); cur = r.market; sub = { units: 0, kg: 0 }; }
    ws.addRow([names[r.market] || r.market, GROUP_LABELS[r.group], r.units, Math.round(r.kg)]);
    sub.units += r.units; sub.kg += r.kg;
  }
  flush();
  return { wb, filename: `epr-data-by-country-${pr.dayFrom}-${pr.dayTo}` };
}

export const GENERATORS = { 'weight-material': weightMaterial, 'epr-by-country': eprByCountry };
