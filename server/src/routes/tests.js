// Test results (spec 4.7.3, TST-020..023; API 6.5.6). JSON or multipart (field `data` = JSON, `file` = report).
import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { h, parse, list, paging, sortClause, sendExport, badRequest } from '../lib/http.js';
import { MAX_FILE_BYTES } from '../lib/files.js';
import { requirePermission } from '../auth/auth.js';
import { assertExport } from '../services/quality/common.js';
import { listTests, TEST_SORT, testDetail, saveTest } from '../services/quality/testing.js';

export const mountPath = '/tests';
const r = Router();
r.use(requirePermission('section.testing'));
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_FILE_BYTES, files: 1 } });

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const testSchema = z.object({
  productId: z.number().int().optional(), sku: z.string().optional(), testTypeId: z.string().optional(), method: z.string().max(200).nullable().optional(),
  value: z.number().nullable().optional(), unit: z.string().max(20).nullable().optional(), resultText: z.string().max(200).nullable().optional(),
  conditions: z.string().max(500).nullable().optional(), specOp: z.enum(['>=', '<=', '>', '<', '=']).nullable().optional(), specLimit: z.number().nullable().optional(),
  specText: z.string().max(120).nullable().optional(), outcome: z.enum(['pass', 'fail', 'info']).optional(), testDate: date.optional(), nextDue: date.nullable().optional(),
  lab: z.string().min(1).max(120).optional(), independent: z.boolean().optional(), accreditation: z.string().max(120).nullable().optional(),
  visibleToCustomer: z.boolean().optional(), notes: z.string().max(2000).nullable().optional(), documentId: z.number().int().nullable().optional(),
});
const PDF_OK = ['application/pdf', 'image/png', 'image/jpeg', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'];
function body(req) {
  const raw = req.is('multipart/form-data') ? (() => { try { return JSON.parse(req.body.data || '{}'); } catch { throw badRequest('Invalid form data.'); } })() : req.body;
  if (req.file && !PDF_OK.includes(req.file.mimetype)) { const e = badRequest('The report must be a PDF, image or spreadsheet.'); e.status = 415; e.code = 'unsupported_file_type'; throw e; }
  return parse(testSchema, raw);
}

r.get('/', h(async (req, res) => {
  const sort = sortClause(req.query, TEST_SORT, 't.test_date DESC');
  if (req.query.format) {
    assertExport(req);
    const { items } = listTests(req, null, sort);
    return sendExport(res, req.query.format, 'test-results', [
      { key: 'date', label: 'Date' }, { key: 'sku', label: 'SKU' }, { key: 'productName', label: 'Product' }, { key: 'testName', label: 'Test' },
      { key: 'method', label: 'Method / standard' }, { key: 'result', label: 'Result' }, { key: 'spec', label: 'Specification' }, { key: 'outcome', label: 'Outcome' },
      { key: 'lab', label: 'Laboratory' }, { key: 'independent', label: 'Independent' }, { key: 'nextDue', label: 'Next due' }], items);
  }
  const pg = paging(req.query);
  const { items, total } = listTests(req, pg, sort);
  res.json(list(items, total, pg));
}));
r.get('/:id', h(async (req, res) => res.json(testDetail(req, req.params.id))));
r.post('/', requirePermission('quality.edit'), upload.single('file'), h(async (req, res) => res.status(201).json(saveTest(req, null, body(req), req.file))));
r.patch('/:id', requirePermission('quality.edit'), upload.single('file'), h(async (req, res) => res.json(saveTest(req, Number(req.params.id), body(req), req.file))));

export default r;
