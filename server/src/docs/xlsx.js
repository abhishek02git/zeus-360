// Zeus-branded XLSX helpers (ExcelJS): navy title band, gold rule, document metadata, styled tables, print footer.
import ExcelJS from 'exceljs';
import { fmtDate } from './text.js';

const NAVY = 'FF082868', GOLD = 'FFF7B508', BG = 'FFF3F5F9', WHITE = 'FFFFFFFF';

export function workbook(meta) {
  const wb = new ExcelJS.Workbook();
  const d = new Date(`${String(meta.issueDate || '2026-12-15').slice(0, 10)}T09:00:00Z`);
  wb.creator = 'Zeus Packaging'; wb.lastModifiedBy = 'Zeus 360'; wb.created = d; wb.modified = d;
  wb.title = meta.title; wb.company = 'Zeus Packaging';
  return wb;
}

/** Add a sheet with the Zeus band and metadata rows. Returns the sheet; the next free row is ws.rowCount + 2. */
export function brandSheet(wb, name, meta, info = []) {
  const ws = wb.addWorksheet(name.slice(0, 31), { views: [{ showGridLines: false }], pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
  ws.headerFooter.oddFooter = `&L&8Zeus Packaging · Confidential — prepared for Circle K&C&8${meta.ref || ''} · ${meta.version || ''}&R&8Page &P of &N`;
  const band = (r, h, fill) => { ws.getRow(r).height = h; for (let c = 1; c <= 10; c++) ws.getCell(r, c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: fill } }; };
  band(1, 26, NAVY); band(2, 16, NAVY); band(3, 4, GOLD);
  ws.getCell('A1').value = 'ZEUS  PACKAGING'; ws.getCell('A1').font = { bold: true, size: 15, color: { argb: WHITE } };
  ws.getCell('A2').value = 'Zeus 360°  ·  Prepared for Circle K'; ws.getCell('A2').font = { size: 9, color: { argb: GOLD } };
  ws.getCell('A5').value = meta.title; ws.getCell('A5').font = { bold: true, size: 14, color: { argb: 'FF061A40' } };
  ws.getCell('A6').value = [`Ref ${meta.ref || '–'}`, `Version ${meta.version || '–'}`, `Issued ${fmtDate(meta.issueDate)}`, meta.expiryDate ? `Expires ${fmtDate(meta.expiryDate)}` : 'No expiry'].join('   ·   ');
  ws.getCell('A6').font = { size: 9, color: { argb: 'FF6B7280' } };
  let r = 8;
  for (const [k, v] of info) {
    ws.getCell(r, 1).value = k; ws.getCell(r, 1).font = { size: 9, color: { argb: 'FF6B7280' } };
    ws.getCell(r, 2).value = v; ws.getCell(r, 2).font = { bold: true, size: 10 };
    r++;
  }
  ws.__next = r + 1;
  return ws;
}

/** Write a table starting at ws.__next. columns: [{header, key, width, numFmt}]; opts.totals: keys to sum. */
export function tableBlock(ws, columns, rows, opts = {}) {
  const start = ws.__next || 1;
  columns.forEach((c, i) => {
    const col = ws.getColumn(i + 1);
    col.width = Math.max(col.width || 0, c.width || 14);
    const cell = ws.getCell(start, i + 1);
    cell.value = c.header; cell.font = { bold: true, color: { argb: WHITE }, size: 9 };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } };
    cell.alignment = { vertical: 'middle', wrapText: true };
  });
  ws.getRow(start).height = 30;
  rows.forEach((row, ri) => {
    columns.forEach((c, i) => {
      const cell = ws.getCell(start + 1 + ri, i + 1);
      cell.value = row[c.key] ?? null; cell.font = { size: 9 };
      if (c.numFmt) cell.numFmt = c.numFmt;
      if (ri % 2 === 1) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: BG } };
      cell.border = { bottom: { style: 'hair', color: { argb: 'FFD9DEE7' } } };
    });
  });
  let end = start + rows.length;
  if (opts.totals && rows.length) {
    end++;
    ws.getCell(end, 1).value = 'Total'; ws.getCell(end, 1).font = { bold: true, size: 9 };
    columns.forEach((c, i) => {
      const cell = ws.getCell(end, i + 1);
      if (opts.totals.includes(c.key)) {
        const L = ws.getColumn(i + 1).letter;
        const total = rows.reduce((s, r) => s + (Number(r[c.key]) || 0), 0);
        cell.value = { formula: `SUM(${L}${start + 1}:${L}${start + rows.length})`, result: Math.round(total * 1e6) / 1e6 };
        if (c.numFmt) cell.numFmt = c.numFmt;
        cell.font = { bold: true, size: 9 };
      }
      cell.border = { top: { style: 'thin', color: { argb: NAVY } } };
    });
  }
  ws.__next = end + 2;
  return end;
}
