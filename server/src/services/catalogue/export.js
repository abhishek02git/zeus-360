// Catalogue export (CAT-060..063, WF-803..805): XLSX workbook (Products, Compliance, Notes), CSV, printable HTML.
import ExcelJS from 'exceljs';
import { all } from '../../db.js';
import { today, badRequest, forbidden, ApiError } from '../../lib/http.js';
import { seesCommercial } from '../../lib/scope.js';
import { audit } from '../../lib/activity.js';
import { listProducts } from './products.js';
import { productChecks, provisional, STATUS_LABELS, MATERIAL_GROUPS, CHECK_LABELS, scopeOf } from './common.js';

const GROUPS = ['specs', 'logistics', 'compliance', 'pricing'];

const COLS = {
  base: [
    ['sku', 'SKU'], ['name', 'Product'], ['zone_name', 'Store zone'], ['category_name', 'Category'], ['application', 'Application'],
    ['material', 'Material'], ['material_group', 'Material group', p => MATERIAL_GROUPS[p.material_group]], ['status', 'Status', p => STATUS_LABELS[p.status]],
    ['range_status', 'Range', p => (p.range_status === 'reference' ? 'Reference (no zone)' : 'Core')],
  ],
  specs: [
    ['size', 'Size'], ['capacity_ml', 'Capacity (ml)', null, 'n'], ['weight_g', 'Weight (g)', null, 'n'], ['weight_tol', 'Weight tolerance'],
    ['diameter_mm', 'Diameter (mm)', null, 'n'], ['width_mm', 'Width (mm)', null, 'n'], ['length_mm', 'Length (mm)', null, 'n'], ['height_mm', 'Height (mm)', null, 'n'],
    ['gusset_mm', 'Gusset (mm)', null, 'n'], ['dim_tol', 'Dimension tolerance'], ['colour', 'Colour'], ['print', 'Print'], ['gsm', 'Board / paper weight (gsm)', null, 'n'],
    ['wall', 'Wall type'], ['fits', 'Fits'], ['use_note', 'Use'],
  ],
  logistics: [
    ['case_qty', 'Case quantity (units)', null, 'n'], ['units_per_sleeve', 'Units per sleeve', null, 'n'], ['case_l_mm', 'Case L (mm)', null, 'n'], ['case_w_mm', 'Case W (mm)', null, 'n'],
    ['case_h_mm', 'Case H (mm)', null, 'n'], ['case_weight_kg', 'Case gross weight (kg)', null, 'n'], ['case_cbm', 'Case volume (CBM)', p => (p.case_l_mm && p.case_w_mm && p.case_h_mm ? +((p.case_l_mm * p.case_w_mm * p.case_h_mm) / 1e9).toFixed(4) : null), 'n'], ['cbm', 'Pallet volume (CBM)', null, 'n'], ['pallet_cases', 'Cases per pallet', null, 'n'],
    ['pallet_type', 'Pallet type'], ['gtin', 'Barcode (GTIN, unit)'], ['case_gtin', 'Barcode (case, ITF-14)'], ['origin', 'Country of origin'], ['site_name', 'Manufacturing site'],
    ['hs_code', 'HS code'], ['lead_time_days', 'Lead time (days)', null, 'n'], ['moq_cases', 'MOQ (cases)', null, 'n'], ['storage', 'Storage'],
  ],
  compliance: [
    ['recycled_pct', 'Recycled content (%)', null, 'n'], ['recyclable', 'Recyclable', p => (p.recyclable == null ? null : p.recyclable ? 'Yes' : 'No')],
    ['recycling_stream', 'Recycling stream'], ['fibre_cert', 'Certified fibre', p => (p.fibre_cert === 'none' ? 'None' : p.fibre_cert)], ['ppwr_status', 'PPWR status'],
    ['co2e_kg_per_1000', 'kg CO2e per 1,000 units', null, 'n'],
  ],
  pricing: [
    ['price', 'Agreed price per case', p => (p.price_minor == null ? null : p.price_minor / 100), 'n'], ['currency', 'Currency'], ['price_basis', 'Price basis'],
    ['price_valid_from', 'Valid from'], ['price_valid_to', 'Valid to'],
  ],
};

// Rate limit: 10 exports per user per 10 minutes (WF-805).
const recent = new Map();
function rateLimit(userId) {
  const now = Date.now(); const list = (recent.get(userId) || []).filter(t => now - t < 600_000);
  if (list.length >= 10) throw new ApiError(429, 'rate_limited', 'Too many exports. Try again in a few minutes.');
  list.push(now); recent.set(userId, list);
}

/** Resolve scope + filters → product rows. */
export function exportRows(req, input) {
  const scope = input.scope || 'filters';
  const f = input.filters || {};
  let q;
  if (scope === 'product') { if (!input.sku) throw badRequest('Choose a product to export.', { sku: 'Required' }); q = { sku: input.sku }; }
  else if (scope === 'favourites') q = { favourites: '1' };
  else if (scope === 'all') q = {};
  else q = { q: f.q, zone: f.zone, category: f.category, family: f.family, material: f.material, status: f.status, market: f.market, favourites: f.favourites, sort: f.sort };
  const { rows } = listProducts(req, q);
  const sites = Object.fromEntries(all('SELECT id, display_name FROM sites').map(s => [s.id, s.display_name]));
  for (const r of rows) r.site_name = sites[r.site_id] || null;
  return { rows, scope, filters: q };
}

function columnsFor(req, content) {
  const groups = content?.length ? content : ['specs', 'logistics', 'compliance'];
  for (const g of groups) if (!GROUPS.includes(g)) throw badRequest(`Unknown content group "${g}".`);
  if (groups.includes('pricing') && !seesCommercial(req)) throw forbidden('Pricing can only be exported by users who can see commercial information.');
  return { groups, cols: [...COLS.base, ...groups.flatMap(g => COLS[g])] };
}

function value(p, [key, , fn]) {
  const v = fn ? fn(p) : p[key];
  return v === undefined || v === '' ? null : v;
}

/** Cell text: value, "(provisional)" marker, or "To confirm" (CAT-030/031). */
// Shape-dependent specification fields: blank when the product does not have them (CAT-032 "rows appear only when …").
const OPTIONAL = new Set(['size', 'capacity_ml', 'diameter_mm', 'width_mm', 'length_mm', 'height_mm', 'gusset_mm', 'dim_tol', 'weight_tol', 'gsm', 'wall', 'fits', 'use_note', 'colour', 'print']);
function cellOut(p, col, prov, asNumber) {
  const v = value(p, col);
  if (v == null) return OPTIONAL.has(col[0]) ? '' : 'To confirm';
  if (prov.includes(col[0])) return `${v} (provisional)`;
  return asNumber && col[3] === 'n' ? Number(v) : v;
}

export async function runExport(req, res, input) {
  const format = input.format || 'xlsx';
  if (!['xlsx', 'csv', 'html'].includes(format)) throw badRequest('Format must be xlsx, csv or html.');
  const { groups, cols } = columnsFor(req, input.content);
  const { rows, scope, filters } = exportRows(req, input);
  rateLimit(req.user.id);
  const stamp = today().replace(/-/g, '');
  const filename = `zeus360-catalogue-${stamp}`;
  audit(req, 'export', 'catalogue', null, `Catalogue export (${format}, scope ${scope}, ${rows.length} products, ${groups.join('+')})`, null, { scope, filters, format, content: groups, rows: rows.length });
  res.setHeader('X-Row-Count', String(rows.length));
  res.setHeader('Access-Control-Expose-Headers', 'X-Row-Count, Content-Disposition');

  if (format === 'csv') {
    const esc = v => { const s = v == null ? '' : String(v); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const lines = [cols.map(c => esc(c[1])).join(',')];
    for (const p of rows) { const prov = provisional(p); lines.push(cols.map(c => esc(cellOut(p, c, prov, false))).join(',')); }
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}.csv"`);
    return res.send('﻿' + lines.join('\r\n'));
  }

  if (format === 'html') {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.send(printHtml(req, rows, groups, filters));
  }

  const wb = new ExcelJS.Workbook(); wb.creator = 'Zeus 360'; wb.created = new Date();
  const head = ws => {
    const r = ws.getRow(1); r.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    r.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF082868' } }; r.height = 20;
    ws.views = [{ state: 'frozen', ySplit: 1, xSplit: 1 }];
  };
  const ws = wb.addWorksheet('Products');
  ws.columns = cols.map(c => ({ header: c[1], key: c[0], width: Math.min(48, Math.max(12, c[1].length + 4, ...rows.map(p => String(value(p, c) ?? 'To confirm').length + 2))) }));
  for (const p of rows) { const prov = provisional(p); ws.addRow(Object.fromEntries(cols.map(c => [c[0], cellOut(p, c, prov, true)]))); }
  head(ws);

  if (groups.includes('compliance')) {
    const cs = wb.addWorksheet('Compliance');
    cs.columns = [{ header: 'SKU', key: 'sku', width: 18 }, { header: 'Product', key: 'name', width: 36 }, { header: 'Requirement', key: 'req', width: 26 },
      { header: 'Kind', key: 'kind', width: 12 }, { header: 'Status', key: 'status', width: 18 }, { header: 'Basis / evidence', key: 'basis', width: 60 }];
    const lbl = s => String(s || '').replace(/_/g, ' ').replace(/^\w/, c => c.toUpperCase());
    for (const p of rows) {
      const regs = all(`SELECT r.short_name, pr.status, pr.basis FROM product_regulations pr JOIN regulations r ON r.id = pr.regulation_id WHERE pr.product_id = ? ORDER BY r.sort`, p.id);
      for (const r of regs) cs.addRow({ sku: p.sku, name: p.name, req: r.short_name, kind: 'Regulation', status: lbl(r.status), basis: r.basis || 'To confirm' });
      for (const c of productChecks(req, p)) cs.addRow({ sku: p.sku, name: p.name, req: CHECK_LABELS[c.type], kind: 'Check', status: lbl(c.status), basis: c.documentIds.length ? `${c.documentIds.length} linked document(s)` : 'No linked document' });
    }
    head(cs);
  }

  const notes = wb.addWorksheet('Notes');
  notes.columns = [{ header: 'Item', key: 'k', width: 26 }, { header: 'Value', key: 'v', width: 90 }];
  const fdesc = Object.entries(filters).filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join('; ') || 'None';
  [['Title', 'Circle K Packaging Catalogue'], ['Exported', new Date().toISOString().replace('T', ' ').slice(0, 16) + ' UTC'], ['Portal as-at date', today()],
    ['Exported by', `${req.user.first_name} ${req.user.last_name} (${req.user.email})`], ['Scope', scope], ['Filters', fdesc],
    ['Markets in scope', scopeOf(req).join(', ')], ['Content', groups.join(', ')], ['Products', rows.length],
    ['"To confirm"', 'The value has not yet been confirmed in the Circle K Product & Specs workbook.'],
    ['"(provisional)"', 'Provisional value awaiting confirmation from the Circle K Product & Specs workbook.'],
    ['Source', 'Generated from Zeus 360°. Demonstration data for the Zeus 360° proposal.']].forEach(([k, v]) => notes.addRow({ k, v }));
  head(notes);

  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}.xlsx"`);
  await wb.xlsx.write(res); return res.end();
}

// ───────── printable HTML (CAT-062) ─────────
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const tc = v => (v == null || v === '' ? '<span class="tc">To confirm</span>' : esc(v));

function printHtml(req, rows, groups, filters) {
  const zones = all('SELECT id, name, color, tint, sort FROM zones ORDER BY sort');
  const sections = [...zones, { id: null, name: 'Reference range (no store zone)', color: '#5B6880', tint: '#EEF1F5' }]
    .map(z => ({ z, items: rows.filter(p => (p.zone_id || null) === z.id) })).filter(s => s.items.length);
  const date = today();
  const fdesc = Object.entries(filters).filter(([, v]) => v).map(([k, v]) => `${esc(k)}: ${esc(v)}`).join(' · ') || 'Whole catalogue';
  const dims = p => [p.diameter_mm && `Ø ${p.diameter_mm} mm`, p.width_mm && `W ${p.width_mm} mm`, p.length_mm && `L ${p.length_mm} mm`, p.height_mm && `H ${p.height_mm} mm`, p.gusset_mm && `G ${p.gusset_mm} mm`].filter(Boolean).join(' × ');
  const block = p => `
    <tr>
      <td class="sku">${esc(p.sku)}</td>
      <td><b>${esc(p.name)}</b><div class="muted">${esc(p.category_name || '')}${p.application ? ` · ${esc(p.application)}` : ''}</div></td>
      <td>${tc(p.material)}</td>
      ${groups.includes('specs') ? `<td>${p.weight_g != null ? `${esc(p.weight_g)} g ${esc(p.weight_tol || '')}` : tc(null)}<div class="muted">${dims(p) ? esc(dims(p)) + (p.dim_tol ? ` ${esc(p.dim_tol)}` : '') : 'Dimensions to confirm'}</div></td>` : ''}
      ${groups.includes('logistics') ? `<td>${p.case_qty != null ? `${esc(p.case_qty.toLocaleString('en-GB'))} / case` : tc(null)}<div class="muted">${p.pallet_cases ? `${esc(p.pallet_cases)} cases / pallet` : ''}</div></td>` : ''}
      ${groups.includes('compliance') ? `<td>${p.recycled_pct != null ? `${esc(p.recycled_pct)}% recycled` : tc(null)}<div class="muted">${p.fibre_cert && p.fibre_cert !== 'none' ? esc(p.fibre_cert) + ' · ' : ''}${esc(p.recycling_stream || '')}</div></td>` : ''}
      ${groups.includes('pricing') ? `<td>${p.price_minor != null ? `${esc(p.currency || 'EUR')} ${(p.price_minor / 100).toFixed(2)}` : tc(null)}<div class="muted">per case</div></td>` : ''}
      <td><span class="badge ${p.status}">${esc(STATUS_LABELS[p.status])}</span></td>
    </tr>`;
  const headCells = ['SKU', 'Product', 'Material', groups.includes('specs') && 'Key specifications', groups.includes('logistics') && 'Packing',
    groups.includes('compliance') && 'Sustainability', groups.includes('pricing') && 'Agreed price', 'Status'].filter(Boolean).map(h => `<th>${h}</th>`).join('');
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Circle K Packaging Catalogue · Zeus 360°</title>
<style>
  @page { size: A4 landscape; margin: 12mm 12mm 16mm; }
  * { box-sizing: border-box; } body { font-family: Inter, "Segoe UI", system-ui, sans-serif; color: #0B1730; font-size: 10.5px; margin: 0; }
  .cover { height: 180mm; display: flex; flex-direction: column; justify-content: space-between; page-break-after: always; border-top: 1px solid #DDE4EE; padding: 18mm 8mm 8mm; }
  .logos { display: flex; align-items: center; gap: 18px; font-weight: 800; }
  .zeus { color: #082050; font-size: 26px; letter-spacing: .02em; line-height: 1; } .zeus small { display:block; font-size: 9px; letter-spacing: .3em; }
  .ck { background: #D01828; color: #fff; padding: 6px 14px; border-radius: 6px; font-size: 18px; letter-spacing: .04em; }
  .z360 { color: #003B7C; font-size: 22px; } .z360 sup { color: #F7B508; }
  h1 { font-size: 34px; margin: 0 0 6px; color: #082050; } .rule { width: 120px; height: 4px; background: #F7B508; margin: 10px 0 14px; }
  .muted { color: #5B6880; font-size: 9.5px; margin-top: 2px; } .tc { color: #8591A6; font-style: italic; }
  .zone { margin: 0 0 10px; page-break-inside: avoid; } .zh { padding: 8px 2px; font-weight: 600; font-size: 13px; border-bottom: 1px solid #DDE4EE; display:flex; align-items:center; gap:8px; } .dot { width:8px; height:8px; border-radius:999px; display:inline-block; }
  table { width: 100%; border-collapse: collapse; } th { text-align: left; font-size: 9.5px; color: #5B6880; background: #fff; padding: 5px 8px; border-bottom: 1px solid #DDE4EE; }
  td { padding: 6px 8px; border-bottom: 1px solid #EBF0F6; vertical-align: top; } tr { page-break-inside: avoid; } td.sku { font-weight: 700; white-space: nowrap; }
  .badge { display: inline-block; padding: 2px 8px; border-radius: 999px; font-weight: 600; font-size: 9px; white-space: nowrap; }
  .badge.approved { background: #E3F5E8; color: #0B7A33; } .badge.review_required { background: #FDF0D5; color: #8A5300; } .badge.in_development { background: #E3EEFB; color: #0A4FA3; } .badge.discontinued { background: #EEF1F5; color: #33415C; }
  .foot { position: fixed; bottom: -10mm; left: 0; right: 0; font-size: 8.5px; color: #5B6880; display: flex; justify-content: space-between; }
  .bar { display:none; } @media screen { body { background:#F4F7FB; } main { background:#fff; max-width: 297mm; margin: 0 auto; padding: 12mm; box-shadow: 0 4px 12px rgba(11,23,48,.1); }
    .bar { display:flex; position: sticky; top: 0; background:#082050; color:#fff; padding:10px 16px; gap:12px; align-items:center; justify-content: space-between; font-size: 13px; }
    .bar button { background:#F7B508; border:0; color:#0B1730; font-weight:700; padding:8px 14px; border-radius:6px; cursor:pointer; } .foot { position: static; margin-top: 10mm; } }
</style></head><body>
<div class="bar"><span>Choose “Save as PDF” in the print window.</span><button onclick="window.print()">Print / Save as PDF</button></div>
<main>
<section class="cover">
  <div class="logos"><div class="zeus">ZEUS<small>PACKAGING</small></div><div class="ck">CIRCLE K</div><div class="z360">Zeus 360<sup>°</sup></div></div>
  <div><h1>Circle K Packaging Catalogue</h1><div class="rule"></div>
    <p style="font-size:14px;margin:0">${rows.length} products · ${esc(date)}</p>
    <p class="muted" style="font-size:11px">Filters: ${fdesc}</p>
    <p class="muted" style="font-size:11px">Prepared for ${esc(req.user.first_name)} ${esc(req.user.last_name)} · Markets: ${esc(scopeOf(req).join(', '))}</p></div>
  <p class="muted">“To confirm” marks a value awaiting the Circle K Product & Specs workbook. Demonstration data for the Zeus 360° proposal.</p>
</section>
${sections.map(({ z, items }) => `<section class="zone">
  <div class="zh"><span class="dot" style="background:${esc(z.color)}"></span>${esc(z.name)} <span class="muted">(${items.length} product${items.length === 1 ? '' : 's'})</span></div>
  <table><thead><tr>${headCells}</tr></thead><tbody>${items.map(block).join('')}</tbody></table></section>`).join('')}
<div class="foot"><span>Generated from Zeus 360° on ${esc(date)}</span><span>Zeus Packaging · Circle K</span></div>
</main>
<script>window.addEventListener('load', function () { setTimeout(function () { window.print(); }, 400); });</script>
</body></html>`;
}

export const exportCount = (req, input) => exportRows(req, input).rows.length;
