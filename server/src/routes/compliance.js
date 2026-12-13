// Regulatory & Compliance (spec 4.8, 6.5.7): overview, matrix, product–regulation record, compliance pack.
import { Router } from 'express';
import ExcelJS from 'exceljs';
import archiver from 'archiver';
import fs from 'node:fs';
import { h, sendExport, today } from '../lib/http.js';
import { requirePermission } from '../auth/auth.js';
import { absPath } from '../lib/files.js';
import { audit } from '../lib/activity.js';
import { overview, matrix, matrixExportRows, packDocuments } from '../services/compliance/overview.js';
import { getRecord } from '../services/compliance/regulations.js';

export const mountPath = '/compliance';
const r = Router();
r.use(requirePermission('section.compliance'));

r.get('/overview', h(async (req, res) => res.json(overview(req, req.query))));

r.get('/matrix', h(async (req, res) => {
  const m = matrix(req, req.query);
  if (req.query.format) {
    const { columns, rows } = matrixExportRows(m);
    audit(req, 'export', 'compliance_matrix', null, `${rows.length} rows`);
    return sendExport(res, req.query.format === 'csv' ? 'csv' : 'xlsx', `compliance-matrix-${today()}`, columns, rows);
  }
  res.json(m);
}));

r.get('/matrix/:sku/:code', h(async (req, res) => res.json(getRecord(req, req.params.sku, req.params.code))));

/** ZIP of current evidence documents for the filtered products, with index.xlsx (REG header action). */
r.get('/pack', h(async (req, res) => {
  const docs = packDocuments(req, req.query);
  const wb = new ExcelJS.Workbook(); wb.creator = 'Zeus 360';
  const ws = wb.addWorksheet('Index');
  ws.addRow(['Zeus 360° – Circle K compliance pack']).font = { bold: true, size: 14 };
  ws.addRow([`Generated ${today()} by ${req.user.first_name} ${req.user.last_name}. Filters: market ${req.query.market || 'All'}, category ${req.query.category || 'All'}, regulation ${req.query.regulation || 'All'}.`]);
  ws.addRow(['Information provided by Zeus Packaging for guidance. It is not legal advice.']);
  ws.addRow([]);
  const head = ws.addRow(['File', 'Document', 'Regulation', 'Type', 'Version', 'Issued', 'Expires', 'Products']);
  head.font = { bold: true, color: { argb: 'FFFFFFFF' } }; head.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF082868' } };
  const names = new Set();
  const files = [];
  for (const d of docs) {
    let name = `${d.regulation || 'Other'}/${d.file_name}`;
    for (let i = 2; names.has(name); i++) name = `${d.regulation || 'Other'}/${d.id}-${i}-${d.file_name}`;
    names.add(name);
    let ok = false; try { ok = fs.existsSync(absPath(d.file_path)); } catch { ok = false; }
    if (ok) files.push({ name, path: absPath(d.file_path) });
    ws.addRow([ok ? name : `${name} (file missing)`, d.name, d.regulation, d.type_id, d.version, d.issue_date, d.expiry_date || 'No expiry', d.skus]);
  }
  [32, 48, 14, 16, 9, 12, 12, 60].forEach((w, i) => { ws.getColumn(i + 1).width = w; });
  const buf = Buffer.from(await wb.xlsx.writeBuffer());
  audit(req, 'export', 'compliance_pack', null, `${files.length} documents`);
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', `attachment; filename="circle-k-compliance-pack-${today()}.zip"`);
  const zip = archiver('zip', { zlib: { level: 6 } });
  zip.on('error', e => res.destroy(e));
  zip.pipe(res);
  zip.append(buf, { name: 'index.xlsx' });
  for (const f of files) zip.file(f.path, { name: f.name });
  await zip.finalize();
}));

export default r;
