// Batches and Zeus Trace (spec 4.6.4, MFG-030..035; API 6.5.6).
import { Router } from 'express';
import { z } from 'zod';
import { h, parse, list, paging, sortClause, sendExport } from '../lib/http.js';
import { requirePermission } from '../auth/auth.js';
import { assertExport } from '../services/quality/common.js';
import { listBatches, BATCH_SORT, lookupBatch, batchDetail, saveBatch } from '../services/quality/manufacturing.js';

export const mountPath = '/batches';
const r = Router();

// Lookup is open to any signed-in user (complaint form, CAP-013).
r.get('/lookup', h(async (req, res) => res.json(lookupBatch(req, req.query.code))));

r.use(requirePermission('section.manufacturing'));

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const batchSchema = z.object({
  batch: z.string().min(1).max(40).optional(), sku: z.string().optional(), siteId: z.number().int().optional(), line: z.string().max(20).nullable().optional(),
  shift: z.string().max(10).nullable().optional(), produced: date.optional(), qtyCases: z.number().int().min(0).optional(),
  materialLot: z.string().max(60).nullable().optional(), materialSupplier: z.string().max(120).nullable().optional(), materialClaim: z.string().max(60).nullable().optional(),
  inspected: z.number().int().min(0).nullable().optional(), defects: z.number().int().min(0).nullable().optional(), aql: z.string().max(30).nullable().optional(),
  defectType: z.string().max(30).nullable().optional(), result: z.enum(['released', 'on_hold', 'rejected']).optional(), resultReason: z.string().max(500).nullable().optional(),
  coaDocumentId: z.number().int().nullable().optional(),
  checks: z.array(z.object({ check: z.string().min(1), spec: z.string().nullable().optional(), result: z.string().nullable().optional(), pass: z.boolean().nullable().optional() })).optional(),
});

r.get('/', h(async (req, res) => {
  const sort = sortClause(req.query, BATCH_SORT, 'b.produced DESC');
  if (req.query.format) {
    assertExport(req);
    const { items } = listBatches(req, null, sort);
    return sendExport(res, req.query.format, 'batches', [
      { key: 'batch', label: 'Batch / lot' }, { key: 'sku', label: 'SKU' }, { key: 'productName', label: 'Product' }, { key: 'site', label: 'Site' },
      { key: 'produced', label: 'Production date' }, { key: 'qtyCases', label: 'Quantity (cases)' }, { key: 'inspected', label: 'Sample inspected' },
      { key: 'defects', label: 'Defects found' }, { key: 'defectsPpm', label: 'Defect rate (ppm)' }, { key: 'defectTypeLabel', label: 'Defect type' }, { key: 'result', label: 'Result' }], items);
  }
  const pg = paging(req.query);
  const { items, total } = listBatches(req, pg, sort);
  res.json(list(items, total, pg));
}));
r.get('/:batch', h(async (req, res) => res.json(batchDetail(req, req.params.batch))));
r.post('/', requirePermission('quality.edit'), h(async (req, res) => res.status(201).json(saveBatch(req, null, parse(batchSchema, req.body)))));
r.patch('/:batch', requirePermission('quality.edit'), h(async (req, res) => res.json(saveBatch(req, req.params.batch, parse(batchSchema, req.body)))));

export default r;
