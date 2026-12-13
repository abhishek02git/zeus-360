// Orders and reorder requests (spec 4.4.2, 5.2, 6.5.5).
import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { get, insert, nowIso } from '../db.js';
import { h, parse, list, sendExport, notFound, badRequest } from '../lib/http.js';
import { requirePermission } from '../auth/auth.js';
import { storeBuffer, sendStored, ALLOWED_MIME, MAX_FILE_BYTES } from '../lib/files.js';
import { audit, event } from '../lib/activity.js';
import { filtersFromReq } from '../services/kpi.js';
import { listOrders, orderDetail, transition, acknowledgeAmendment, addComment, saveRequest, formOptions, loadOrder, EXPORT_COLUMNS } from '../services/supply/orders.js';

export const mountPath = '/orders';
const r = Router();
r.use(requirePermission('section.supply_chain'));
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_FILE_BYTES, files: 1 } });

r.get('/', h(async (req, res) => {
  const f = filtersFromReq(req);
  if (req.query.format === 'csv' || req.query.format === 'xlsx') {
    const out = listOrders(req, f, req.query, { all: true });
    const cols = f.commercial ? [...EXPORT_COLUMNS, { key: 'value', label: 'Value (EUR)' }] : EXPORT_COLUMNS;
    return sendExport(res, req.query.format, 'zeus360-orders', cols, out.items);
  }
  const out = listOrders(req, f, req.query);
  res.json(list(out.items, out.total, out.pg, { summary: out.summary, chip: out.chip }));
}));

r.get('/form-options', requirePermission('orders.request'), h(async (req, res) => {
  if (!req.query.market) throw badRequest('Choose a market.', { market: 'Choose a market.' });
  res.json(formOptions(req, String(req.query.market)));
}));

const lineSchema = z.object({ sku: z.string().min(1), cases: z.coerce.number() });
const createSchema = z.object({
  market: z.string().min(1, 'Choose a market.'), wholesalerId: z.coerce.number({ invalid_type_error: 'Choose a wholesaler.' }),
  requestedDate: z.string().optional().nullable(), urgent: z.boolean().optional(), poNumber: z.string().max(40).optional().nullable(),
  deliveryAddress: z.string().max(500).optional().nullable(), notes: z.string().max(2000).optional().nullable(),
  lines: z.array(lineSchema).min(1, 'Add at least one line.'), submit: z.boolean().optional(),
});
r.post('/', requirePermission('orders.request'), h(async (req, res) => {
  const body = parse(createSchema, req.body);
  res.status(201).json(saveRequest(req, body));
}));

r.get('/:ref', h(async (req, res) => res.json(orderDetail(req, req.params.ref))));

r.patch('/:ref', requirePermission('orders.request'), h(async (req, res) => {
  const body = parse(createSchema, req.body);
  res.json(saveRequest(req, body, req.params.ref));
}));

const transitionSchema = z.object({
  to: z.string().min(1), comment: z.string().max(2000).optional().nullable(), promisedDate: z.string().optional().nullable(), deliveredDate: z.string().optional().nullable(),
  expectedUpdatedAt: z.string().optional(),
  lines: z.array(z.object({ id: z.coerce.number(), casesConfirmed: z.number().int().optional(), casesDelivered: z.number().int().optional(), amendReason: z.string().max(500).optional().nullable() })).optional(),
});
r.post('/:ref/transitions', h(async (req, res) => res.json(transition(req, req.params.ref, parse(transitionSchema, req.body)))));

r.post('/:ref/amendment', h(async (req, res) => {
  const body = parse(z.object({ response: z.enum(['accept', 'query']), comment: z.string().max(2000).optional().nullable() }), req.body);
  res.json(acknowledgeAmendment(req, req.params.ref, body));
}));

r.post('/:ref/comments', h(async (req, res) => {
  const body = parse(z.object({ body: z.string().min(1, 'Write a comment.').max(2000) }), req.body);
  res.status(201).json(addComment(req, req.params.ref, body.body));
}));

r.post('/:ref/documents', requirePermission('orders.process'), upload.single('file'), h(async (req, res) => {
  const o = loadOrder(req, req.params.ref);
  if (!req.file) throw badRequest('Choose a file.', { file: 'Choose a file.' });
  if (!ALLOWED_MIME[req.file.mimetype]) { const e = badRequest('This file type is not allowed.'); e.status = 415; e.code = 'unsupported_file_type'; throw e; }
  const stored = storeBuffer(req.file.buffer);
  const kind = String(req.body.kind || 'document');
  const id = insert('attachments', { entity: 'order', entity_id: o.id, file_path: stored.file_path, file_name: req.file.originalname, mime: req.file.mimetype,
    size: stored.size, sha256: stored.sha256, uploaded_by: req.user.id, created_at: nowIso() });
  event('order', o.id, { kind: 'note', comment: `Document added (${kind}): ${req.file.originalname}`, userId: req.user.id });
  audit(req, 'order.document.upload', 'order', o.id, `${o.ref}: ${req.file.originalname}`);
  res.status(201).json({ id, name: req.file.originalname, mime: req.file.mimetype, size: stored.size, createdAt: nowIso() });
}));

r.get('/:ref/documents/:id', h(async (req, res) => {
  const o = loadOrder(req, req.params.ref);
  const a = get("SELECT * FROM attachments WHERE id = ? AND entity = 'order' AND entity_id = ?", req.params.id, o.id);
  if (!a) throw notFound('Document not found.');
  audit(req, 'order.document.download', 'order', o.id, `${o.ref}: ${a.file_name}`);
  sendStored(res, a, req.query.inline === '1');
}));

export default r;
