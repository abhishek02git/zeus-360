// Product-level technical documents: specification, technical data sheet, technical drawing, artwork proof.
import { createPdf, C, PAGE, CONTENT_W } from '../template.js';
import { t, fmtDate, num, dimsText, MATERIAL_GROUP_LABEL } from '../text.js';
import { SIGNATORY, CK_SIGNATORY, AM_SIGNATORY, regulationsFor, isPrinted, printText } from './common.js';

const roundCats = ['cups', 'lids', 'bowls'];

// ───────────────────────── Specification ─────────────────────────
export async function spec({ meta, product: p, site, history = [] }) {
  const P = createPdf({ typeLabel: 'Product Specification', ...meta });
  P.section('1. Product identification');
  P.kv([
    ['SKU', p.sku], ['Product name', p.name], ['Category', p.category_label], ['Application', p.application],
    ['Size / capacity', p.size || (p.capacity_ml ? `${p.capacity_ml} ml` : '–')], ['Fits / used with', p.fits || '–'],
    ['Range', p.range_status === 'reference' ? 'Reference range' : 'Core range'], ['Manufacturing site', site ? site.name : '–'],
  ]);
  P.section('2. Materials and construction');
  P.kv([
    ['Material', p.material], ['Material group', MATERIAL_GROUP_LABEL[p.material_group] || p.material_group],
    ['Description', p.material_long], ['Colour', p.colour || '–'], ['Print', printText(p)],
    ['Board / paper weight', p.gsm ? `${p.gsm} g/m²` : 'n/a'], ['Wall construction', p.wall ? `${p.wall} wall` : 'n/a'],
    ['Recycled content', `${p.recycled_pct ?? 0}%`],
  ]);
  P.section('3. Dimensions, weight and tolerances');
  const rows = [];
  if (p.diameter_mm) rows.push([p.category_id === 'cups' || p.category_id === 'bowls' ? 'Top (rim) diameter' : 'Diameter', `${num(p.diameter_mm, 1)} mm`, p.dim_tol, 'Calliper, 5 pcs']);
  if (p.height_mm) rows.push(['Height', `${num(p.height_mm, 1)} mm`, p.dim_tol, 'Height gauge, 5 pcs']);
  if (p.width_mm) rows.push(['Width', `${num(p.width_mm, 1)} mm`, p.dim_tol, 'Steel rule, 5 pcs']);
  if (p.length_mm) rows.push(['Length', `${num(p.length_mm, 1)} mm`, p.dim_tol, 'Steel rule, 5 pcs']);
  if (p.gusset_mm) rows.push(['Gusset', `${num(p.gusset_mm, 1)} mm`, p.dim_tol, 'Steel rule, 5 pcs']);
  if (p.capacity_ml) rows.push(['Brim-full capacity', `${p.capacity_ml} ml`, '±3%', 'Water fill, 20 °C']);
  rows.push(['Unit weight', `${num(p.weight_g, 1)} g`, p.weight_tol || '±5%', 'Balance 0.01 g, 10 pcs']);
  if (p.gsm) rows.push(['Grammage', `${p.gsm} g/m²`, '±4%', 'ISO 536']);
  P.table([{ label: 'Characteristic', key: 0, width: 3 }, { label: 'Target', key: 1, width: 2, bold: true }, { label: 'Tolerance', key: 2, width: 1.6 }, { label: 'Method', key: 3, width: 2.4 }],
    rows.map(r => ({ 0: r[0], 1: r[1], 2: r[2], 3: r[3] })));
  P.section('4. Packing and logistics');
  P.kv([
    ['Units per sleeve', p.units_per_sleeve ? num(p.units_per_sleeve) : 'n/a'], ['Units per case', num(p.case_qty)],
    ['Case dimensions (L×W×H)', `${num(p.case_l_mm)} × ${num(p.case_w_mm)} × ${num(p.case_h_mm)} mm`], ['Case gross weight', `${num(p.case_weight_kg, 1)} kg`],
    ['Cases per layer', num(p.cases_per_layer)], ['Layers per pallet', num(p.layers_per_pallet)],
    ['Cases per pallet', num(p.pallet_cases)], ['Pallet type', p.pallet_type],
    ['Pallet volume', `${num(p.cbm, 2)} m³`], ['HS code', p.hs_code],
    ['Country of origin', p.origin], ['Lead time / MOQ', `${p.lead_time_days} days / ${p.moq_cases} cases`],
    ['GTIN (unit / case)', `${p.gtin || 'To confirm'} / ${p.case_gtin || 'To confirm'}`], ['Storage', p.storage],
  ]);
  P.section('5. Sustainability and end of life');
  P.kv([
    ['Recyclable', p.recyclable ? 'Yes' : 'No'], ['Recycling stream', p.recycling_stream],
    ['Fibre certification', p.fibre_cert === 'none' ? 'Not applicable' : `${p.fibre_cert} certified fibre`], ['PPWR status', p.ppwr_status],
    ['Carbon footprint', `${num(p.co2e_kg_per_1000, 2)} kg CO2e / 1,000 units (cradle-to-gate + freight)`], ['Recycled content', `${p.recycled_pct ?? 0}%`],
  ]);
  P.section('6. Regulatory references');
  P.bullets(regulationsFor(p).map(r => `${r.code} — ${r.title}`));
  if (history.length) {
    P.section('7. Revision history');
    P.table([{ label: 'Version', key: 'version', width: 1 }, { label: 'Issue date', get: r => fmtDate(r.date), width: 1.4 }, { label: 'Change', key: 'note', width: 6 }], history);
  }
  P.section('Approval');
  P.signatures([
    { role: 'Prepared and approved by', ...SIGNATORY, date: meta.issueDate },
    { role: 'Accepted for Circle K', ...CK_SIGNATORY, date: meta.issueDate },
  ]);
  return P.end();
}

// ───────────────────────── Technical data sheet ─────────────────────────
function materialProperties(p) {
  const g = p.gsm || 0;
  switch (p.material_group) {
    case 'paper_board': return [
      ['Grammage', 'ISO 536', `${g || '–'} g/m²`, '±4%'],
      ['Caliper', 'ISO 534', g ? `${Math.round(g * 1.28)} µm` : '–', '±5%'],
      ['Moisture content', 'ISO 287', '6.5%', '5.0 – 8.0%'],
      ['Water absorption (Cobb60)', 'ISO 535', /grease|parchment/i.test(p.material_long) ? '18 g/m²' : '24 g/m²', '<= 30 g/m²'],
      ['Grease resistance (kit)', 'TAPPI T559', /grease|parchment|barrier/i.test(p.material_long) ? 'Kit 10' : 'Kit 6', /grease|parchment|barrier/i.test(p.material_long) ? '>= 8' : '>= 5'],
      ['Fluorochemical treatment', 'Supplier declaration', 'None (PFAS-free)', 'None intended'],
      ['Fibre source', 'CoC records', p.fibre_cert !== 'none' ? `${p.fibre_cert} Mix / Recycled` : 'Virgin fibre', '–'],
    ];
    case 'plastic': return [
      ['Polymer', 'Supplier CoA', p.material, '–'],
      ['Density', 'ISO 1183', /PS/.test(p.material) && !/PET/.test(p.material) ? '1.05 g/cm³' : /PP/.test(p.material) && !/PET/.test(p.material) ? '0.90 g/cm³' : '1.34 g/cm³', '±0.02'],
      ['Nominal sheet / wall thickness', 'Micrometer', /LID/.test(p.sku) ? '0.32 mm' : '0.45 mm', '±10%'],
      ['Vicat softening point', 'ISO 306 (B50)', /PS/.test(p.material) && !/PET/.test(p.material) ? '96 °C' : /PP/.test(p.material) && !/PET/.test(p.material) ? '148 °C' : '78 °C', '–'],
      ['Recycled content', 'Mass balance / CoC', `${p.recycled_pct ?? 0}%`, `>= ${p.recycled_pct ?? 0}%`],
      ['Haze (clear grades)', 'ASTM D1003', /clear/i.test(p.material_long) ? '2.8%' : 'n/a', /clear/i.test(p.material_long) ? '<= 5%' : '–'],
      ['Odour / taint', 'EN 1230', 'Score 0.5', '<= 1.0'],
    ];
    case 'compostable': return [
      ['Fibre', 'Supplier declaration', 'Sugarcane bagasse (by-product)', '–'],
      ['Wall thickness', 'Micrometer', '0.6 mm', '±0.1 mm'],
      ['Oil resistance', 'Zeus TM-14', '120 °C oil, 30 min, no seepage', 'Pass'],
      ['Water resistance', 'Zeus TM-14', '100 °C water, 30 min, no seepage', 'Pass'],
      ['Compostability', 'EN 13432 (home: NF T51-800)', 'Conforms', 'Conforms'],
      ['Fluorochemical treatment', 'Supplier declaration', 'None (PFAS-free)', 'None intended'],
    ];
    case 'wood': return [
      ['Species', 'Supplier declaration', 'Birch (Betula pendula)', '–'],
      ['Moisture content', 'EN 13183-2', '9%', '<= 12%'],
      ['Surface finish', 'Visual', 'Smooth, sanded, untreated', 'No splinters'],
      ['Thickness', 'Calliper', '1.6 mm', '±0.2 mm'],
      ['Fibre source', 'CoC records', `${p.fibre_cert} 100%`, '–'],
    ];
    default: return [
      ['Construction', 'Supplier declaration', p.material_long, '–'],
      ['Foil gauge', 'Micrometer', '9 µm', '±1 µm'],
      ['Paper grammage', 'ISO 536', '40 g/m²', '±4%'],
      ['Delamination', 'Zeus TM-15', 'None after 30 min at 90 °C', 'Pass'],
    ];
  }
}

function useConditions(p) {
  const hot = /hot|coffee|hot food|hot drinks/i.test(`${p.application} ${p.category_label}`);
  const maxT = p.material_group === 'plastic' ? (/PS/.test(p.material) && !/PET/.test(p.material) ? 85 : /PP/.test(p.material) && !/PET/.test(p.material) ? 110 : 60) : p.material_group === 'compostable' ? 100 : hot ? 95 : 70;
  return [
    ['Service temperature', `-18 °C to ${maxT} °C`], ['Contact time', hot ? 'Short term, <= 2 h at service temperature' : 'Up to 24 h at <= 40 °C (chilled/ambient)'],
    ['Microwave', p.material_group === 'compostable' ? 'Suitable, max 2 min' : 'Not intended'], ['Freezer', p.material_group === 'plastic' || p.material_group === 'compostable' ? 'Suitable' : 'Not intended'],
    ['Food types', p.material_group === 'paper_board' && /grease/i.test(p.material_long) ? 'Dry, fatty and moist foods' : hot ? 'Hot beverages and foods' : 'All food types'],
    ['Shelf life (packed)', '24 months from production, stored as specified'],
  ];
}

export async function tds({ meta, product: p, site }) {
  const P = createPdf({ typeLabel: 'Technical Data Sheet', ...meta });
  P.para(`${p.name} (${p.sku}) — ${p.material_long}. Made at ${site ? site.name : 'a Zeus-approved site'} for the Circle K ${p.application ? p.application.toLowerCase() : ''} application.`, { size: 9 });
  P.section('Material properties');
  P.table([{ label: 'Property', key: 0, width: 3 }, { label: 'Method', key: 1, width: 2.2 }, { label: 'Typical value', key: 2, width: 2.6, bold: true }, { label: 'Specification', key: 3, width: 1.8 }],
    materialProperties(p).map(r => ({ ...r })));
  P.section('Finished article');
  P.kv([['Dimensions', dimsText(p)], ['Tolerance', p.dim_tol], ['Unit weight', `${num(p.weight_g, 1)} g (${p.weight_tol || '±5%'})`], ['Capacity', p.capacity_ml ? `${p.capacity_ml} ml` : 'n/a'],
    ['Colour', p.colour || '–'], ['Print', printText(p)]]);
  P.section('Conditions of use');
  P.kv(useConditions(p));
  P.section('Storage and handling');
  P.bullets([p.storage, 'Keep in original cases; do not stack higher than the pallet configuration in the specification.', 'Rotate stock first-in, first-out. Protect from moisture, odours and direct heat.']);
  P.note('Typical values are averages of production testing and are not a specification. Limits that are binding for supply are in the Product Specification.', 'info');
  return P.end();
}

// ───────────────────────── Technical drawing ─────────────────────────
function arrow(doc, x, y, dir) {
  const s = 3.2; doc.save().fillColor(C.ink);
  if (dir === 'l') doc.polygon([x, y], [x + s * 2, y - s], [x + s * 2, y + s]);
  if (dir === 'r') doc.polygon([x, y], [x - s * 2, y - s], [x - s * 2, y + s]);
  if (dir === 'u') doc.polygon([x, y], [x - s, y + s * 2], [x + s, y + s * 2]);
  if (dir === 'd') doc.polygon([x, y], [x - s, y - s * 2], [x + s, y - s * 2]);
  doc.fill().restore();
}
function dimH(doc, x1, x2, y, label, ext1, ext2) {
  doc.save().lineWidth(0.4).strokeColor(C.ink);
  if (ext1 !== undefined) doc.moveTo(x1, ext1).lineTo(x1, y + 3).stroke();
  if (ext2 !== undefined) doc.moveTo(x2, ext2).lineTo(x2, y + 3).stroke();
  doc.moveTo(x1, y).lineTo(x2, y).stroke().restore();
  arrow(doc, x1, y, 'l'); arrow(doc, x2, y, 'r');
  doc.font('Helvetica-Bold').fontSize(7.5).fillColor(C.ink);
  const w = doc.widthOfString(t(label)) + 6;
  doc.save().rect((x1 + x2) / 2 - w / 2, y - 5, w, 10).fill(C.white).restore();
  doc.fillColor(C.ink).text(t(label), (x1 + x2) / 2 - w / 2, y - 3.5, { width: w, align: 'center', lineBreak: false });
}
function dimV(doc, y1, y2, x, label, ext1, ext2) {
  doc.save().lineWidth(0.4).strokeColor(C.ink);
  if (ext1 !== undefined) doc.moveTo(ext1, y1).lineTo(x - 3, y1).stroke();
  if (ext2 !== undefined) doc.moveTo(ext2, y2).lineTo(x - 3, y2).stroke();
  doc.moveTo(x, y1).lineTo(x, y2).stroke().restore();
  arrow(doc, x, y1, 'u'); arrow(doc, x, y2, 'd');
  doc.save().rotate(-90, { origin: [x, (y1 + y2) / 2] });
  doc.font('Helvetica-Bold').fontSize(7.5);
  const w = doc.widthOfString(t(label)) + 6;
  doc.rect(x - w / 2, (y1 + y2) / 2 - 5, w, 10).fill(C.white);
  doc.fillColor(C.ink).text(t(label), x - w / 2, (y1 + y2) / 2 - 3.5, { width: w, align: 'center', lineBreak: false });
  doc.restore();
}
function centreLine(doc, x1, y1, x2, y2) {
  doc.save().lineWidth(0.35).strokeColor(C.muted).dash(8, { space: 2 }).moveTo(x1, y1).lineTo(x2, y2).stroke().undash().restore();
}
function viewLabel(doc, text, x, y, w) {
  doc.font('Helvetica-Bold').fontSize(7).fillColor(C.muted).text(t(text), x, y, { width: w, align: 'center', characterSpacing: 0.8, lineBreak: false });
}

/** Draws views of the product inside the box (x, y, w, h). Returns nothing; all units in mm scaled. */
function drawViews(doc, p, box) {
  const { x, y, w, h } = box;
  const line = () => doc.lineWidth(1).strokeColor(C.navyDark);
  const cat = p.category_id;
  if (roundCats.includes(cat) || (p.diameter_mm && p.height_mm)) {
    const D = p.diameter_mm || 90, H = p.height_mm || 40;
    const isLid = cat === 'lids';
    const bottomD = isLid ? D * 0.96 : cat === 'bowls' ? D * 0.72 : p.sku === 'CK-FNL-OIL' ? D * 0.16 : p.sku === 'CK-CPW-01' ? D : D * 0.66;
    const s = Math.min((w * 0.5) / D, (h - 80) / H, 3.2);
    const cx = x + w * 0.3, baseY = y + h - 40, topY = baseY - H * s;
    // Elevation
    line();
    if (isLid) {
      const rimH = Math.min(6, H * 0.3) * s;
      doc.moveTo(cx - D * s / 2, baseY).lineTo(cx - D * s / 2, baseY - rimH).lineTo(cx - D * s * 0.42, baseY - rimH)
        .bezierCurveTo(cx - D * s * 0.40, topY, cx - D * s * 0.25, topY, cx - D * s * 0.18, topY).lineTo(cx + D * s * 0.18, topY)
        .bezierCurveTo(cx + D * s * 0.25, topY, cx + D * s * 0.40, topY, cx + D * s * 0.42, baseY - rimH).lineTo(cx + D * s / 2, baseY - rimH).lineTo(cx + D * s / 2, baseY).closePath().stroke();
    } else {
      doc.moveTo(cx - D * s / 2, topY).lineTo(cx + D * s / 2, topY).lineTo(cx + bottomD * s / 2, baseY).lineTo(cx - bottomD * s / 2, baseY).closePath().stroke();
      if (cat === 'cups') { doc.lineWidth(0.6).moveTo(cx - D * s / 2 + 1, topY + 4).lineTo(cx + D * s / 2 - 1, topY + 4).stroke(); doc.lineWidth(0.6).moveTo(cx - bottomD * s / 2 + 0.6, baseY - 7).lineTo(cx + bottomD * s / 2 - 0.6, baseY - 7).stroke(); }
    }
    centreLine(doc, cx, topY - 14, cx, baseY + 10);
    dimH(doc, cx - D * s / 2, cx + D * s / 2, topY - 22, `Ø ${num(D, 1)}`, topY - 2, topY - 2);
    if (!isLid) dimH(doc, cx - bottomD * s / 2, cx + bottomD * s / 2, baseY + 18, `Ø ${num(bottomD, 1)} (ref.)`, baseY + 2, baseY + 2);
    dimV(doc, topY, baseY, cx + D * s / 2 + 26, `${num(H, 1)}`, isLid ? cx + D * s * 0.2 : cx + D * s / 2 + 2, cx + Math.max(bottomD, isLid ? D : 0) * s / 2 + 2);
    viewLabel(doc, 'ELEVATION', cx - 80, y + 4, 160);
    // Plan view
    const px = x + w * 0.78, py = y + h / 2 - 10, r = Math.min((w * 0.36) / 2, (h - 90) / 2, (D * s) / 2);
    line(); doc.circle(px, py, r).stroke();
    doc.lineWidth(0.6).circle(px, py, r * (isLid ? 0.84 : bottomD / D)).stroke();
    if (isLid) doc.lineWidth(0.8).ellipse(px + r * 0.55, py, r * 0.12, r * 0.05).stroke();
    centreLine(doc, px - r - 10, py, px + r + 10, py); centreLine(doc, px, py - r - 10, px, py + r + 10);
    viewLabel(doc, 'PLAN', px - 60, y + 4, 120);
    return;
  }
  if (['cutlery', 'straws'].includes(cat) || (p.length_mm && !p.width_mm)) {
    const L = p.length_mm || 160, Wd = cat === 'straws' ? (p.diameter_mm || 8) : /STI/.test(p.sku) ? 6 : /SPN/.test(p.sku) ? 34 : /FRK/.test(p.sku) ? 26 : 20;
    const s = Math.min((w * 0.86) / L, 3);
    const x0 = x + (w - L * s) / 2, cy = y + h / 2 - 10, hw = (Wd * s) / 2;
    line();
    if (/FRK|SPN|KNF/.test(p.sku)) {
      const head = L * 0.36 * s, neck = Math.max(3, hw * 0.25);
      doc.moveTo(x0, cy - neck).lineTo(x0 + L * s - head, cy - neck).bezierCurveTo(x0 + L * s - head * 0.6, cy - hw, x0 + L * s, cy - hw, x0 + L * s, cy)
        .bezierCurveTo(x0 + L * s, cy + hw, x0 + L * s - head * 0.6, cy + hw, x0 + L * s - head, cy + neck).lineTo(x0, cy + neck).closePath().stroke();
      if (/FRK/.test(p.sku)) for (let k = 1; k <= 3; k++) { const yy = cy - hw + (2 * hw * k) / 4; doc.lineWidth(0.6).moveTo(x0 + L * s - head * 0.55, yy).lineTo(x0 + L * s, yy).stroke(); }
    } else {
      doc.roundedRect(x0, cy - hw, L * s, hw * 2, Math.min(hw, 4)).stroke();
    }
    centreLine(doc, x0 - 10, cy, x0 + L * s + 10, cy);
    dimH(doc, x0, x0 + L * s, cy + hw + 28, `${num(L, 0)}`, cy + hw + 2, cy + hw + 2);
    dimV(doc, cy - hw, cy + hw, x0 - 22, `${num(Wd, 0)}`, x0 - 2, x0 - 2);
    viewLabel(doc, 'PLAN', x + w / 2 - 60, y + 4, 120);
    return;
  }
  // Flat / bag / box: front view W × L (or W × H), side view gusset or tray height
  const Wd = p.width_mm || 200, L = p.length_mm || p.height_mm || 200, G = p.gusset_mm || (p.category_id === 'pockets-trays' && p.height_mm ? p.height_mm : 0);
  const avail = w * (G ? 0.62 : 0.8);
  const s = Math.min(avail / Wd, (h - 80) / L, 2.4);
  const x0 = x + 30, y0 = y + 30 + Math.max(0, (h - 80 - L * s) / 2);
  line(); doc.rect(x0, y0, Wd * s, L * s).stroke();
  if (p.category_id === 'bags') { doc.lineWidth(0.5).dash(3, { space: 2 }).moveTo(x0, y0 + L * s - G * s * 0.5).lineTo(x0 + Wd * s, y0 + L * s - G * s * 0.5).stroke().undash(); }
  if (/window/i.test(p.material_long)) doc.lineWidth(0.6).rect(x0 + Wd * s * 0.3, y0 + L * s * 0.15, Wd * s * 0.4, L * s * 0.55).stroke();
  dimH(doc, x0, x0 + Wd * s, y0 + L * s + 24, `${num(Wd, 0)}`, y0 + L * s + 2, y0 + L * s + 2);
  dimV(doc, y0, y0 + L * s, x0 - 16, `${num(L, 0)}`, x0 - 2, x0 - 2);
  viewLabel(doc, 'FRONT', x0, y + 4, Wd * s);
  if (G) {
    const gx = x0 + Wd * s + 70;
    line(); doc.rect(gx, y0, G * s, L * s).stroke();
    if (p.category_id === 'bags') doc.lineWidth(0.5).dash(3, { space: 2 }).moveTo(gx + (G * s) / 2, y0).lineTo(gx + (G * s) / 2, y0 + L * s).stroke().undash();
    dimH(doc, gx, gx + G * s, y0 + L * s + 24, `${num(G, 0)}`, y0 + L * s + 2, y0 + L * s + 2);
    viewLabel(doc, p.category_id === 'bags' ? 'SIDE (GUSSET)' : 'SIDE', gx - 30, y + 4, G * s + 60);
  }
}

export async function drawing({ meta, product: p, site }) {
  const P = createPdf({ typeLabel: 'Technical Drawing', ...meta });
  const { doc } = P;
  const box = { x: PAGE.ml, y: doc.y, w: CONTENT_W, h: 370 };
  doc.save().lineWidth(0.8).strokeColor(C.line).rect(box.x, box.y, box.w, box.h).stroke().restore();
  drawViews(doc, p, { x: box.x + 10, y: box.y + 10, w: box.w - 20, h: box.h - 20 });
  doc.y = box.y + box.h + 10;
  P.para('All dimensions in millimetres. Do not scale. Dimensions marked (ref.) are for reference only. Third-angle projection.', { size: 7.4, color: C.muted });
  // Title block
  const tb = [
    ['Drawing no.', meta.ref], ['Revision', meta.version], ['Title', p.name], ['SKU', p.sku],
    ['Material', p.material], ['Unit weight', `${num(p.weight_g, 1)} g (${p.weight_tol || '±5%'})`],
    ['General tolerance', p.dim_tol || '±2 mm'], ['Scale', 'NTS (A4)'], ['Units', 'mm'],
    ['Drawn', 'Zeus Technical Services'], ['Checked', 'Marta Nowak'], ['Date', fmtDate(meta.issueDate)],
    ['Site', site ? site.name : '–'], ['Sheet', '1 of 1'], ['Status', meta.status === 'pending' ? 'For approval' : 'Released'],
  ];
  const cols = 3, cw = CONTENT_W / cols, rh = 24, y0 = doc.y + 4;
  P.ensure(rh * 5 + 10);
  tb.forEach(([k, v], i) => {
    const x = PAGE.ml + (i % cols) * cw, y = y0 + Math.floor(i / cols) * rh;
    doc.save().lineWidth(0.5).strokeColor(C.ink).rect(x, y, cw, rh).stroke().restore();
    doc.font('Helvetica').fontSize(6).fillColor(C.muted).text(t(k.toUpperCase()), x + 5, y + 4, { width: cw - 10, lineBreak: false });
    doc.font('Helvetica-Bold').fontSize(8).fillColor(C.ink).text(t(v), x + 5, y + 12, { width: cw - 10, height: 10, lineBreak: false, ellipsis: true });
  });
  doc.y = y0 + Math.ceil(tb.length / cols) * rh + 8;
  return P.end();
}

// ───────────────────────── Artwork proof ─────────────────────────
export async function artwork({ meta, product: p, site, history = [], approval }) {
  const P = createPdf({ typeLabel: 'Artwork Proof', ...meta });
  const { doc } = P;
  const printed = isPrinted(p);
  const box = { x: PAGE.ml, y: doc.y, w: CONTENT_W * 0.64, h: 250 };
  doc.save().rect(box.x, box.y, box.w, box.h).fill('#FBFBFD').lineWidth(0.6).strokeColor(C.line).rect(box.x, box.y, box.w, box.h).stroke().restore();
  doc.font('Helvetica-Bold').fontSize(6.8).fillColor(C.muted).text(printed ? 'DIELINE AND PRINT AREA' : 'CASE LABEL / EMBOSSING LAYOUT', box.x + 8, box.y + 7, { lineBreak: false, characterSpacing: 0.8 });
  const cx = box.x + box.w / 2;
  const red = '#C8102E';
  if (p.category_id === 'cups' && p.diameter_mm && p.height_mm) {
    // Developed cup wall: annular sector
    const D = p.diameter_mm, d = D * 0.66, H = p.height_mm;
    const slant = Math.sqrt(H * H + ((D - d) / 2) ** 2), R = (slant * D) / (D - d), r = R - slant, ang = (Math.PI * D) / R;
    const s = Math.min((box.w - 40) / (2 * R * Math.sin(Math.min(ang, Math.PI) / 2)), (box.h - 60) / (R - r * Math.cos(ang / 2)));
    const ox = cx, oy = box.y + 34 - r * s * Math.cos(ang / 2) + 0;
    const pt = (rad, a) => [ox + rad * s * Math.sin(a), oy + rad * s * Math.cos(a)];
    const a0 = -ang / 2, a1 = ang / 2;
    const [x1, y1] = pt(R, a0), [x2, y2] = pt(R, a1), [x3, y3] = pt(r, a1), [x4, y4] = pt(r, a0);
    doc.save().path(`M ${x1} ${y1} A ${R * s} ${R * s} 0 0 0 ${x2} ${y2} L ${x3} ${y3} A ${r * s} ${r * s} 0 0 1 ${x4} ${y4} Z`).fillOpacity(0.12).fill(printed ? red : C.faint).restore();
    doc.save().path(`M ${x1} ${y1} A ${R * s} ${R * s} 0 0 0 ${x2} ${y2} L ${x3} ${y3} A ${r * s} ${r * s} 0 0 1 ${x4} ${y4} Z`).lineWidth(1).strokeColor(red).dash(5, { space: 3 }).stroke().undash().restore();
    const [mx, my] = pt((R + r) / 2, 0);
    doc.save().roundedRect(mx - 50, my - 13, 100, 26, 3).lineWidth(0.8).strokeColor(C.muted).stroke().restore();
    doc.font('Helvetica-Bold').fontSize(9).fillColor(C.muted).text('CIRCLE K', mx - 50, my - 9, { width: 100, align: 'center', lineBreak: false });
    doc.font('Helvetica').fontSize(5.5).text('brand artwork (placeholder)', mx - 50, my + 2, { width: 100, align: 'center', lineBreak: false });
    doc.font('Helvetica').fontSize(6.5).fillColor(C.ink).text(`Developed wall: R ${num(R, 1)} / r ${num(r, 1)} mm, ${num((ang * 180) / Math.PI, 1)}°, seam overlap 8 mm`, box.x + 8, box.y + box.h - 14, { lineBreak: false });
  } else {
    const Wd = p.width_mm || p.diameter_mm || 150, L = p.length_mm || p.height_mm || 150;
    const s = Math.min((box.w - 60) / Wd, (box.h - 70) / L);
    const x0 = cx - (Wd * s) / 2, y0 = box.y + 30;
    doc.save().rect(x0 - 6, y0 - 6, Wd * s + 12, L * s + 12).lineWidth(0.4).strokeColor('#00A0E0').dash(2, { space: 2 }).stroke().undash().restore();
    doc.save().rect(x0, y0, Wd * s, L * s).fillOpacity(0.10).fill(printed ? red : C.faint).restore();
    doc.save().rect(x0, y0, Wd * s, L * s).lineWidth(1).strokeColor(red).dash(5, { space: 3 }).stroke().undash().restore();
    const mx = cx, my = y0 + (L * s) / 2;
    doc.save().roundedRect(mx - 50, my - 13, 100, 26, 3).lineWidth(0.8).strokeColor(C.muted).stroke().restore();
    doc.font('Helvetica-Bold').fontSize(9).fillColor(C.muted).text(printed ? 'CIRCLE K' : 'ZEUS CASE LABEL', mx - 50, my - 9, { width: 100, align: 'center', lineBreak: false });
    doc.font('Helvetica').fontSize(5.5).text(printed ? 'brand artwork (placeholder)' : 'SKU, batch, GTIN, quantity', mx - 50, my + 2, { width: 100, align: 'center', lineBreak: false });
    dimH(doc, x0, x0 + Wd * s, y0 + L * s + 16, `${num(Wd, 0)} mm`, y0 + L * s + 2, y0 + L * s + 2);
  }
  // Legend
  const lx = box.x + 8, ly = box.y + box.h - 30;
  doc.save().lineWidth(1).strokeColor(red).dash(5, { space: 3 }).moveTo(lx, ly).lineTo(lx + 18, ly).stroke().undash().restore();
  doc.font('Helvetica').fontSize(6.3).fillColor(C.ink).text('Cut line', lx + 22, ly - 3, { lineBreak: false });
  doc.save().lineWidth(0.4).strokeColor('#00A0E0').dash(2, { space: 2 }).moveTo(lx + 60, ly).lineTo(lx + 78, ly).stroke().undash().restore();
  doc.text('Bleed 3 mm', lx + 82, ly - 3, { lineBreak: false });

  // Colour / print panel at right
  const px = box.x + box.w + 12, pw = CONTENT_W - box.w - 12;
  let py = box.y;
  doc.font('Helvetica-Bold').fontSize(8).fillColor(C.navyDark).text('Colour and print', px, py, { lineBreak: false }); py += 14;
  const inks = printed
    ? [[red, 'Brand red', 'Spot colour per Circle K brand guide'], ['#1A1A1A', 'Black', 'Process black, text and icons'], ['#FFFFFF', 'Substrate', p.material]]
    : [['#1A1A1A', 'Black', 'Case label only (thermal transfer)'], ['#FFFFFF', 'Substrate', p.colour || p.material]];
  for (const [col, name, note] of inks) {
    doc.save().rect(px, py, 22, 22).fill(col).lineWidth(0.5).strokeColor(C.line).rect(px, py, 22, 22).stroke().restore();
    doc.font('Helvetica-Bold').fontSize(7.6).fillColor(C.ink).text(t(name), px + 28, py + 2, { width: pw - 28, lineBreak: false });
    doc.font('Helvetica').fontSize(6.6).fillColor(C.muted).text(t(note), px + 28, py + 12, { width: pw - 28, lineBreak: false, ellipsis: true });
    py += 30;
  }
  py += 4;
  const spec = [
    ['Process', printed ? 'Flexographic, 2 colours' : 'Unprinted article'], ['Inks', printed ? 'Water-based, low-migration' : 'n/a'],
    ['Print side', printed ? 'Outside only (non-food-contact)' : 'n/a'], ['Substrate', p.material], ['Min. text', '6 pt / 0.15 mm line'],
    ['Recycling mark', p.recyclable ? `${p.recycling_stream}` : 'Dispose as general waste'], ['Fibre claim', p.fibre_cert !== 'none' ? `${p.fibre_cert} label (licence on CoC certificate)` : 'None'],
  ];
  for (const [k, v] of spec) {
    doc.font('Helvetica').fontSize(6.3).fillColor(C.muted).text(t(k.toUpperCase()), px, py, { width: pw, lineBreak: false }); py += 8;
    doc.font('Helvetica-Bold').fontSize(7.4).fillColor(C.ink).text(t(v), px, py, { width: pw }); py = doc.y + 4;
  }
  // Stamp
  const st = meta.status === 'pending' ? ['FOR APPROVAL', C.warn] : meta.status === 'rejected' ? ['REJECTED', C.danger] : ['APPROVED', C.green];
  P.stamp(st[0], box.x + box.w - 70, box.y + 46, st[1], st[0] === 'APPROVED' ? fmtDate(approval?.date || meta.issueDate).toUpperCase() : null);
  doc.y = box.y + box.h + 12; doc.x = PAGE.ml;

  P.section('Proof details');
  P.kv([['Product', `${p.sku} — ${p.name}`], ['Dimensions', dimsText(p)], ['Artwork version', meta.version], ['Proof date', fmtDate(meta.issueDate)],
    ['Printer / site', site ? site.name : '–'], ['Colour standard', printed ? 'Drawdown on production substrate, D50 viewing' : 'n/a']]);
  if (history.length) {
    P.section('Version history');
    P.table([{ label: 'Version', key: 'version', width: 1 }, { label: 'Date', get: r => fmtDate(r.date), width: 1.3 }, { label: 'Change', key: 'note', width: 6 }], history.slice(-4), { fontSize: 7.2 });
  }
  P.section('Approval');
  P.signatures([
    { role: meta.status === 'pending' ? 'Submitted by' : 'Approved for print — Zeus', ...AM_SIGNATORY, date: approval?.date || meta.issueDate },
    { role: meta.status === 'pending' ? 'Awaiting approval — Circle K' : 'Approved — Circle K', ...CK_SIGNATORY, date: meta.status === 'pending' ? null : approval?.date || meta.issueDate, pending: meta.status === 'pending', pendingText: 'Awaiting Circle K approval' },
  ]);
  return P.end();
}
