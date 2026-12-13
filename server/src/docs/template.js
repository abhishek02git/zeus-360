// Shared Zeus-branded PDF template (pdfkit, A4 portrait, built-in Helvetica).
// createPdf(meta) returns a page writer `P` with layout helpers; P.end() resolves to the PDF Buffer.
//
// Page 1: navy header band (ZEUS / PACKAGING wordmark, Zeus 360° mark with gold arc, "Prepared for Circle K"),
// gold rule, type label + title, metadata block. Following pages: compact band. Every page: footer with
// confidentiality line, document ref / version and "Page n of m".
import PDFDocument from 'pdfkit';
import { t, fmtDate } from './text.js';

export const C = {
  navy: '#082868', navyDark: '#061A40', blue: '#003B7C', green: '#159A31', gold: '#F7B508',
  ink: '#1F2937', muted: '#6B7280', faint: '#9AA3B2', line: '#D9DEE7', bg: '#F3F5F9', bgAlt: '#F8FAFC',
  danger: '#C62828', dangerBg: '#FDECEC', successBg: '#E6F4EA', warn: '#B26A00', warnBg: '#FFF4E0', white: '#FFFFFF',
};
export const PAGE = { w: 595.28, h: 841.89, ml: 40, mr: 40, top: 58, bottom: 54 };
export const CONTENT_W = PAGE.w - PAGE.ml - PAGE.mr;

function drawWordmark(doc, x, y, scale = 1) {
  doc.fillColor(C.white).font('Helvetica-Bold').fontSize(22 * scale).text('ZEUS', x, y, { lineBreak: false, characterSpacing: 1.5 * scale });
  doc.font('Helvetica').fontSize(6.6 * scale).text('PACKAGING', x + 1, y + 22 * scale, { lineBreak: false, characterSpacing: 3.1 * scale });
}

function drawZeus360(doc, x, y, scale = 1) {
  doc.fillColor(C.white).font('Helvetica-Bold').fontSize(13 * scale).text('Zeus 360°', x, y, { lineBreak: false });
  const w = doc.widthOfString('Zeus 360°');
  // Gold arc sweeping under the mark
  doc.save().lineWidth(1.8 * scale).strokeColor(C.gold)
    .path(`M ${x - 2} ${y + 15 * scale} Q ${x + w / 2} ${y + 25 * scale} ${x + w + 4} ${y + 9 * scale}`).stroke().restore();
  doc.circle(x + w + 4, y + 9 * scale, 1.8 * scale).fill(C.gold);
}

function drawBand(doc, meta, first) {
  const h = first ? 66 : 36;
  doc.save();
  doc.rect(0, 0, PAGE.w, h).fill(C.navy);
  doc.rect(0, h, PAGE.w, first ? 3.5 : 2).fill(C.gold);
  if (first) {
    drawWordmark(doc, PAGE.ml, 17);
    doc.save().strokeColor(C.white).strokeOpacity(0.35).lineWidth(0.6).moveTo(PAGE.ml + 94, 18).lineTo(PAGE.ml + 94, 48).stroke().restore();
    drawZeus360(doc, PAGE.ml + 108, 22);
    doc.fillColor(C.gold).font('Helvetica-Bold').fontSize(6.5).text('PREPARED FOR', PAGE.w - PAGE.mr - 160, 21, { width: 160, align: 'right', characterSpacing: 1.2, lineBreak: false });
    doc.fillColor(C.white).font('Helvetica-Bold').fontSize(12).text('Circle K', PAGE.w - PAGE.mr - 160, 31, { width: 160, align: 'right', lineBreak: false });
  } else {
    doc.fillColor(C.white).font('Helvetica-Bold').fontSize(11).text('ZEUS', PAGE.ml, 12, { lineBreak: false, characterSpacing: 1 });
    doc.font('Helvetica').fontSize(5.5).text('PACKAGING', PAGE.ml + 0.5, 24.5, { lineBreak: false, characterSpacing: 2 });
    doc.font('Helvetica').fontSize(8).fillColor(C.white).text(t(meta.title), PAGE.ml + 120, 14, { width: CONTENT_W - 120, align: 'right', lineBreak: false, ellipsis: true, height: 10 });
  }
  doc.restore();
}

function drawFooter(doc, meta, i, n) {
  const y = PAGE.h - 36;
  const saved = doc.page.margins.bottom;
  doc.page.margins.bottom = 0;
  doc.save().strokeColor(C.line).lineWidth(0.6).moveTo(PAGE.ml, y).lineTo(PAGE.w - PAGE.mr, y).stroke().restore();
  doc.font('Helvetica').fontSize(6.8).fillColor(C.muted);
  doc.text('Zeus Packaging · Confidential — prepared for Circle K', PAGE.ml, y + 7, { lineBreak: false });
  const mid = [meta.ref, meta.version].filter(Boolean).join(' · ');
  doc.text(t(mid), PAGE.ml + 180, y + 7, { width: CONTENT_W - 360, align: 'center', lineBreak: false });
  doc.text(`Page ${i + 1} of ${n}`, PAGE.w - PAGE.mr - 100, y + 7, { width: 100, align: 'right', lineBreak: false });
  if (meta.watermark) {
    doc.save().rotate(-35, { origin: [PAGE.w / 2, PAGE.h / 2] }).font('Helvetica-Bold').fontSize(64).fillColor(C.faint).fillOpacity(0.13)
      .text(t(meta.watermark), 0, PAGE.h / 2 - 32, { width: PAGE.w, align: 'center', lineBreak: false }).restore();
  }
  doc.page.margins.bottom = saved;
}

/**
 * Create a document. meta: { title, typeLabel, ref, version, issueDate, expiryDate, noExpiry, product: {sku,name}|null,
 * site: {code,name}|null, scope, fields?: [[label, value]…] (replaces the default 6 metadata cells), watermark? }
 */
export function createPdf(meta) {
  const issued = meta.issueDate ? new Date(`${String(meta.issueDate).slice(0, 10)}T09:00:00Z`) : new Date('2026-12-15T09:00:00Z');
  const doc = new PDFDocument({
    size: 'A4', bufferPages: true, autoFirstPage: true, compress: true,
    margins: { top: PAGE.top, bottom: PAGE.bottom, left: PAGE.ml, right: PAGE.mr },
    info: { Title: t(meta.title), Author: 'Zeus Packaging', Subject: t(meta.typeLabel || ''), Creator: 'Zeus 360', Producer: 'Zeus 360 document service', CreationDate: issued },
  });
  const chunks = [];
  doc.on('data', c => chunks.push(c));
  const done = new Promise((res, rej) => { doc.on('end', () => res(Buffer.concat(chunks))); doc.on('error', rej); });

  drawBand(doc, meta, true);
  doc.on('pageAdded', () => { drawBand(doc, meta, false); doc.y = PAGE.top; });

  const P = makeWriter(doc, meta);
  P.titleBlock();
  P.end = async () => {
    const range = doc.bufferedPageRange();
    for (let i = 0; i < range.count; i++) { doc.switchToPage(range.start + i); drawFooter(doc, meta, i, range.count); }
    doc.end();
    return done;
  };
  return P;
}

function makeWriter(doc, meta) {
  const bottom = () => PAGE.h - PAGE.bottom;
  const P = {
    doc, meta, C, PAGE, W: CONTENT_W, x: PAGE.ml,
    get y() { return doc.y; }, set y(v) { doc.y = v; },
    bottom,
    /** Start a new page if fewer than h points remain. */
    ensure(h) { if (doc.y + h > bottom()) doc.addPage(); },
    space(h = 8) { doc.y += h; },

    titleBlock() {
      doc.y = 84;
      doc.font('Helvetica-Bold').fontSize(7.5).fillColor(C.blue).text(t((meta.typeLabel || '').toUpperCase()), PAGE.ml, doc.y, { characterSpacing: 1.3 });
      doc.moveDown(0.25);
      doc.font('Helvetica-Bold').fontSize(17).fillColor(C.navyDark).text(t(meta.title), PAGE.ml, doc.y, { width: CONTENT_W });
      doc.moveDown(0.5);
      const fields = meta.fields || [
        ['Document ref', meta.ref], ['Version', meta.version], ['Issue date', fmtDate(meta.issueDate)],
        ['Expiry', meta.expiryDate ? fmtDate(meta.expiryDate) : 'No expiry'],
        meta.product ? ['Product', `${meta.product.sku} — ${meta.product.name}`] : ['Scope', meta.scope || 'Circle K programme'],
        ['Issuing site', meta.site ? `${meta.site.name}` : 'Zeus Packaging'],
      ];
      P.metaGrid(fields);
      doc.y += 14;
    },

    metaGrid(fields, cols = 3) {
      const rows = Math.ceil(fields.length / cols);
      const cw = CONTENT_W / cols, rh = 30, y0 = doc.y;
      doc.save().roundedRect(PAGE.ml, y0, CONTENT_W, rows * rh + 8, 4).fill(C.bg).restore();
      fields.forEach(([label, value], i) => {
        const x = PAGE.ml + 10 + (i % cols) * cw, y = y0 + 7 + Math.floor(i / cols) * rh;
        doc.font('Helvetica').fontSize(6.3).fillColor(C.muted).text(t(String(label).toUpperCase()), x, y, { width: cw - 16, characterSpacing: 0.6, lineBreak: false });
        doc.font('Helvetica-Bold').fontSize(8.6).fillColor(C.ink).text(t(value ?? '–'), x, y + 10, { width: cw - 16, height: 11, ellipsis: true, lineBreak: false });
      });
      doc.y = y0 + rows * rh + 8;
      doc.x = PAGE.ml;
    },

    section(title, sub) {
      P.ensure(48);
      doc.y += 6;
      const y = doc.y;
      doc.save().rect(PAGE.ml, y + 1.5, 3, 10).fill(C.gold).restore();
      doc.font('Helvetica-Bold').fontSize(10.5).fillColor(C.navyDark).text(t(title), PAGE.ml + 9, y, { width: CONTENT_W - 9, lineBreak: false });
      if (sub) doc.font('Helvetica').fontSize(7.5).fillColor(C.muted).text(t(sub), PAGE.ml + 9, y + 14, { width: CONTENT_W - 9 });
      doc.y = y + (sub ? 26 : 16);
      doc.save().strokeColor(C.line).lineWidth(0.5).moveTo(PAGE.ml, doc.y).lineTo(PAGE.ml + CONTENT_W, doc.y).stroke().restore();
      doc.y += 6; doc.x = PAGE.ml;
    },

    para(text, o = {}) {
      doc.font(o.bold ? 'Helvetica-Bold' : o.italic ? 'Helvetica-Oblique' : 'Helvetica').fontSize(o.size || 8.6).fillColor(o.color || C.ink);
      P.ensure(Math.min(60, doc.heightOfString(t(text), { width: o.width || CONTENT_W }) + 4));
      doc.text(t(text), o.x ?? PAGE.ml, doc.y, { width: o.width || CONTENT_W, align: o.align || 'left', lineGap: 1.6 });
      doc.y += o.after ?? 4; doc.x = PAGE.ml;
    },

    bullets(items, o = {}) {
      for (const it of items) {
        doc.font('Helvetica').fontSize(o.size || 8.4);
        const h = doc.heightOfString(t(it), { width: CONTENT_W - 14, lineGap: 1.4 });
        P.ensure(h + 3);
        const y = doc.y;
        doc.save().circle(PAGE.ml + 4, y + 4, 1.6).fill(o.color || C.blue).restore();
        doc.fillColor(C.ink).text(t(it), PAGE.ml + 12, y, { width: CONTENT_W - 14, lineGap: 1.4 });
        doc.y += 2.5;
      }
      doc.x = PAGE.ml; doc.y += 2;
    },

    /** Label/value pairs laid out in `cols` column pairs. */
    kv(pairs, o = {}) {
      const cols = o.cols || 2, colW = CONTENT_W / cols, lw = o.labelWidth || (cols === 1 ? 170 : 105);
      const list = pairs.filter(Boolean);
      for (let i = 0; i < list.length; i += cols) {
        const row = list.slice(i, i + cols);
        doc.fontSize(8.4);
        const h = Math.max(...row.map(([, v]) => doc.font('Helvetica-Bold').heightOfString(t(v ?? '–'), { width: colW - lw - 10 }))) + 7;
        P.ensure(h);
        const y = doc.y;
        row.forEach(([label, value], j) => {
          const x = PAGE.ml + j * colW;
          doc.font('Helvetica').fontSize(7.8).fillColor(C.muted).text(t(label), x, y + 3, { width: lw - 6 });
          doc.font('Helvetica-Bold').fontSize(8.4).fillColor(C.ink).text(t(value ?? '–'), x + lw, y + 3, { width: colW - lw - 10 });
        });
        doc.save().strokeColor(C.line).lineWidth(0.35).moveTo(PAGE.ml, y + h).lineTo(PAGE.ml + CONTENT_W, y + h).stroke().restore();
        doc.y = y + h;
      }
      doc.x = PAGE.ml; doc.y += 6;
    },

    /**
     * Table. columns: [{ label, key | get(row), width (fraction or pt), align, bold, color(row) }].
     * Repeats the header on page breaks.
     */
    table(columns, rows, o = {}) {
      const fs = o.fontSize || 7.8, pad = 4;
      const total = columns.reduce((s, c) => s + (c.width || 1), 0);
      const widths = columns.map(c => ((c.width || 1) / total) * CONTENT_W);
      const header = () => {
        doc.font('Helvetica-Bold').fontSize(fs - 0.6);
        const hh = Math.max(...columns.map((c, i) => doc.heightOfString(t(c.label), { width: widths[i] - pad * 2 }))) + pad * 2;
        const y = doc.y;
        doc.save().rect(PAGE.ml, y, CONTENT_W, hh).fill(o.headerColor || C.navy).restore();
        let x = PAGE.ml;
        columns.forEach((c, i) => { doc.fillColor(C.white).text(t(c.label), x + pad, y + pad, { width: widths[i] - pad * 2, align: c.align || 'left' }); x += widths[i]; });
        doc.y = y + hh;
      };
      P.ensure(40);
      header();
      rows.forEach((r, ri) => {
        const vals = columns.map(c => t(c.get ? c.get(r) : r[c.key]));
        const hs = vals.map((v, i) => doc.font(columns[i].bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(fs).heightOfString(v || ' ', { width: widths[i] - pad * 2 }));
        const rh = Math.max(...hs) + pad * 2 - 1;
        if (doc.y + rh > bottom()) { doc.addPage(); header(); }
        const y = doc.y;
        if (r && r.__highlight) doc.save().rect(PAGE.ml, y, CONTENT_W, rh).fill(r.__highlight).restore();
        else if (ri % 2 === 1) doc.save().rect(PAGE.ml, y, CONTENT_W, rh).fill(C.bgAlt).restore();
        let x = PAGE.ml;
        columns.forEach((c, i) => {
          doc.font(c.bold || (r && r.__bold) ? 'Helvetica-Bold' : 'Helvetica').fontSize(fs).fillColor(c.color ? c.color(r) || C.ink : C.ink)
            .text(vals[i], x + pad, y + pad - 0.5, { width: widths[i] - pad * 2, align: c.align || 'left' });
          x += widths[i];
        });
        doc.save().strokeColor(C.line).lineWidth(0.35).moveTo(PAGE.ml, y + rh).lineTo(PAGE.ml + CONTENT_W, y + rh).stroke().restore();
        doc.y = y + rh;
      });
      doc.x = PAGE.ml; doc.y += o.after ?? 8;
    },

    /** Shaded call-out box. kind: info | success | warn | danger */
    note(text, kind = 'info', title) {
      const colors = { info: [C.bg, C.blue], success: [C.successBg, C.green], warn: [C.warnBg, C.warn], danger: [C.dangerBg, C.danger] }[kind];
      doc.font('Helvetica').fontSize(8.2);
      const h = doc.heightOfString(t(text), { width: CONTENT_W - 24, lineGap: 1.4 }) + (title ? 13 : 0) + 14;
      P.ensure(h + 4);
      const y = doc.y;
      doc.save().rect(PAGE.ml, y, CONTENT_W, h).fill(colors[0]).rect(PAGE.ml, y, 3, h).fill(colors[1]).restore();
      let ty = y + 7;
      if (title) { doc.font('Helvetica-Bold').fontSize(8.4).fillColor(colors[1]).text(t(title), PAGE.ml + 12, ty, { width: CONTENT_W - 24 }); ty += 13; }
      doc.font('Helvetica').fontSize(8.2).fillColor(C.ink).text(t(text), PAGE.ml + 12, ty, { width: CONTENT_W - 24, lineGap: 1.4 });
      doc.y = y + h + 8; doc.x = PAGE.ml;
    },

    /** Row of KPI boxes: [{ label, value, sub }] */
    kpis(items, o = {}) {
      const n = Math.max(items.length, o.cols || 0), gap = 8, w = (CONTENT_W - gap * (n - 1)) / n, h = 50;
      P.ensure(h + 8);
      const y = doc.y;
      items.forEach((k, i) => {
        const x = PAGE.ml + i * (w + gap);
        doc.save().roundedRect(x, y, w, h, 4).fill(C.bg).rect(x, y, w, 2.5).fill(k.color || C.blue).restore();
        doc.font('Helvetica').fontSize(6.4).fillColor(C.muted).text(t(k.label.toUpperCase()), x + 8, y + 9, { width: w - 16, characterSpacing: 0.5, lineBreak: false, ellipsis: true });
        doc.font('Helvetica-Bold').fontSize(14).fillColor(C.navyDark).text(t(k.value), x + 8, y + 19, { width: w - 16, lineBreak: false });
        if (k.sub) doc.font('Helvetica').fontSize(6.6).fillColor(k.subColor || C.muted).text(t(k.sub), x + 8, y + 37, { width: w - 16, lineBreak: false, ellipsis: true });
      });
      doc.y = y + h + 10; doc.x = PAGE.ml;
    },

    /** Simple vertical bar chart: data [{ label, value }] */
    bars(data, o = {}) {
      const h = o.height || 110, y0 = doc.y;
      P.ensure(h + 24);
      const y = doc.y, max = Math.max(...data.map(d => d.value), 1) * 1.1;
      const bw = CONTENT_W / data.length;
      doc.save().strokeColor(C.line).lineWidth(0.4);
      for (let g = 0; g <= 4; g++) { const gy = y + h - (h * g) / 4; doc.moveTo(PAGE.ml, gy).lineTo(PAGE.ml + CONTENT_W, gy).stroke(); }
      doc.restore();
      data.forEach((d, i) => {
        const bh = (d.value / max) * h, x = PAGE.ml + i * bw + bw * 0.18;
        doc.save().rect(x, y + h - bh, bw * 0.64, bh).fill(d.color || o.color || C.blue).restore();
        doc.font('Helvetica').fontSize(6.3).fillColor(C.muted).text(t(d.label), PAGE.ml + i * bw, y + h + 3, { width: bw, align: 'center', lineBreak: false });
        if (o.valueLabels !== false) doc.font('Helvetica-Bold').fontSize(6.2).fillColor(C.ink).text(t(o.fmt ? o.fmt(d.value) : d.value), PAGE.ml + i * bw, y + h - bh - 9, { width: bw, align: 'center', lineBreak: false });
      });
      doc.y = y + h + 16; doc.x = PAGE.ml;
      if (o.caption) P.para(o.caption, { size: 7, color: C.muted });
      return y0;
    },

    /** Signature / approval blocks: [{ role, name, title, date, org }] */
    signatures(blocks) {
      const n = blocks.length, gap = 14, w = (CONTENT_W - gap * (n - 1)) / n, h = 66;
      P.ensure(h + 6);
      const y = doc.y;
      blocks.forEach((b, i) => {
        const x = PAGE.ml + i * (w + gap);
        doc.save().roundedRect(x, y, w, h, 3).lineWidth(0.6).strokeColor(C.line).stroke().restore();
        doc.font('Helvetica').fontSize(6.4).fillColor(C.muted).text(t((b.role || '').toUpperCase()), x + 9, y + 8, { width: w - 18, characterSpacing: 0.5 });
        if (b.pending) doc.font('Helvetica-Oblique').fontSize(8).fillColor(C.warn).text(t(b.pendingText || 'Awaiting signature'), x + 9, y + 25, { width: w - 18, lineBreak: false });
        else doc.font('Helvetica-Oblique').fontSize(12).fillColor(C.blue).text(t(b.name), x + 9, y + 20, { width: w - 18, lineBreak: false });
        doc.save().strokeColor(C.line).lineWidth(0.4).moveTo(x + 9, y + 37).lineTo(x + w - 9, y + 37).stroke().restore();
        doc.font('Helvetica-Bold').fontSize(7.6).fillColor(C.ink).text(t(b.name), x + 9, y + 41, { width: w - 18, lineBreak: false });
        doc.font('Helvetica').fontSize(6.8).fillColor(C.muted).text(t([b.title, b.org].filter(Boolean).join(', ')), x + 9, y + 50, { width: w - 18, lineBreak: false, ellipsis: true });
        if (b.date) doc.text(`Date: ${fmtDate(b.date)}`, x + 9, y + 58, { width: w - 18, lineBreak: false });
      });
      doc.y = y + h + 10; doc.x = PAGE.ml;
    },

    /** Rotated rubber-stamp, e.g. APPROVED. */
    stamp(text, x, y, color = C.green, sub) {
      doc.save().rotate(-12, { origin: [x, y] });
      doc.font('Helvetica-Bold').fontSize(20);
      const w = doc.widthOfString(t(text)) + 24;
      doc.lineWidth(2.2).strokeColor(color).strokeOpacity(0.85).roundedRect(x - w / 2, y - 18, w, sub ? 44 : 34, 5).stroke();
      doc.fillColor(color).fillOpacity(0.85).text(t(text), x - w / 2, y - 10, { width: w, align: 'center', lineBreak: false });
      if (sub) doc.font('Helvetica-Bold').fontSize(7).text(t(sub), x - w / 2, y + 12, { width: w, align: 'center', lineBreak: false });
      doc.restore();
    },

    /** Pass/fail pill text colour helper for tables. */
    outcomeColor: o => (o === 'fail' || o === 'FAIL' || o === 'Rejected' ? C.danger : o === 'pass' || o === 'PASS' || o === 'Released' ? C.green : C.ink),
  };
  return P;
}
