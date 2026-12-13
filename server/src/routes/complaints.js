// Complaints & CAPA (spec 4.12, workflow 5.3, API 6.5.10).
import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { h, parse, list, paging, sortClause, sendExport } from '../lib/http.js';
import { sendStored } from '../lib/files.js';
import { requirePermission } from '../auth/auth.js';
import { assertExport } from '../services/quality/common.js';
import {
  listComplaints, COMPLAINT_SORT, EXPORT_COLUMNS, overview, complaintDetail, createComplaint, patchComplaint, transition,
  saveAction, addMessage, addAttachments, attachmentFile, formOptions, STATES, TYPES,
} from '../services/quality/complaints.js';

export const mountPath = '/complaints';
const r = Router();
r.use(requirePermission('section.complaints'));
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 100 * 1024 * 1024, files: 10 } });

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');
const typeIds = TYPES.map(t => t[0]);
const draft = {
  productId: z.number().int().nullable().optional(), sku: z.string().nullable().optional(), productText: z.string().max(200).nullable().optional(),
  market: z.string().optional(), store: z.string().max(120, 'At most 120 characters').nullable().optional(),
  batchCode: z.string().max(40, 'At most 40 characters').nullable().optional(), orderRef: z.string().max(40).nullable().optional(),
  type: z.enum(typeIds).optional(), severity: z.enum(['critical', 'major', 'minor']).optional(),
  qty: z.number().min(0).nullable().optional(), qtyUnit: z.enum(['units', 'cases', 'pallets']).nullable().optional(), noticed: date.optional(),
  description: z.string().max(4000, 'At most 4,000 characters').optional(), outcomes: z.array(z.string()).optional(),
  stockIsolated: z.enum(['isolated', 'in_use', 'unknown']).nullable().optional(), contactName: z.string().max(120).nullable().optional(),
  contactPhone: z.string().max(40).nullable().optional(), shareWithCircleK: z.boolean().optional(),
};
const investigation = {
  ownerId: z.number().int().nullable().optional(), containment: z.string().max(2000).nullable().optional(),
  rootCauseCategory: z.enum(['material', 'machine', 'method', 'people', 'measurement', 'transport', 'supplier', 'not_confirmed']).nullable().optional(),
  rootCause: z.string().max(4000).nullable().optional(), method: z.enum(['5_whys', 'fishbone', 'other']).nullable().optional(), analysis: z.string().max(8000).nullable().optional(),
  conclusion: z.enum(['justified', 'partly_justified', 'not_justified']).nullable().optional(), effectiveness: z.string().max(4000).nullable().optional(),
  effectivenessDate: date.nullable().optional(), replacementQty: z.string().max(60).nullable().optional(), creditRef: z.string().max(60).nullable().optional(),
  credit: z.object({ amount: z.number(), currency: z.string().default('EUR') }).nullable().optional(), closureStatement: z.string().max(4000).nullable().optional(),
  shareInvestigation: z.boolean().optional(), expectedUpdatedAt: z.string().optional(),
};
const createSchema = z.object({ ...draft, submit: z.boolean().default(false) });
const patchSchema = z.object({ ...draft, ...investigation });
const transitionSchema = z.object({ to: z.enum([...STATES, 'confirm_closure']), comment: z.string().max(4000).nullable().optional(), ...investigation });
const actionSchema = z.object({
  kind: z.enum(['correction', 'corrective', 'preventive']).optional(), description: z.string().min(1).max(2000).optional(),
  ownerId: z.number().int().nullable().optional(), ownerText: z.string().max(120).nullable().optional(), due: date.nullable().optional(),
  status: z.enum(['open', 'in_progress', 'done', 'verified', 'na']).optional(), naReason: z.string().max(1000).nullable().optional(),
});
const messageSchema = z.object({ body: z.string().trim().min(1, 'Write a message').max(4000), internal: z.boolean().optional() });

r.get('/overview', h(async (req, res) => res.json(overview(req))));
r.get('/form-options', h(async (req, res) => res.json(formOptions(req))));
r.get('/', h(async (req, res) => {
  const sort = req.query.sort ? sortClause(req.query, COMPLAINT_SORT, null) : null;
  if (req.query.format) {
    assertExport(req);
    const { items } = listComplaints(req, null, sort);
    return sendExport(res, req.query.format, 'complaints', EXPORT_COLUMNS, items);
  }
  const pg = paging(req.query);
  const { items, total } = listComplaints(req, pg, sort);
  res.json(list(items, total, pg));
}));
r.post('/', requirePermission('complaints.raise'), h(async (req, res) => {
  const { ref, critical } = createComplaint(req, parse(createSchema, req.body));
  res.status(201).json({ ...complaintDetail(req, ref), criticalAlert: !!critical });
}));
r.get('/:ref', h(async (req, res) => res.json(complaintDetail(req, req.params.ref))));
r.patch('/:ref', h(async (req, res) => res.json(patchComplaint(req, req.params.ref, parse(patchSchema, req.body)))));
r.post('/:ref/transitions', h(async (req, res) => res.json(transition(req, req.params.ref, parse(transitionSchema, req.body)))));
r.post('/:ref/actions', requirePermission('complaints.investigate'), h(async (req, res) => res.status(201).json(saveAction(req, req.params.ref, null, parse(actionSchema, req.body)))));
r.patch('/:ref/actions/:id', requirePermission('complaints.investigate'), h(async (req, res) => res.json(saveAction(req, req.params.ref, Number(req.params.id), parse(actionSchema, req.body)))));
r.post('/:ref/messages', h(async (req, res) => res.status(201).json(addMessage(req, req.params.ref, parse(messageSchema, req.body)))));
r.post('/:ref/attachments', upload.array('files', 10), h(async (req, res) =>
  res.status(201).json(addAttachments(req, req.params.ref, req.files, req.body?.actionId ? Number(req.body.actionId) : null))));
r.get('/:ref/attachments/:id', h(async (req, res) => {
  const f = attachmentFile(req, req.params.ref, req.params.id);
  res.setHeader('Cache-Control', 'private, max-age=3600');
  sendStored(res, f, req.query.inline === '1' || /^image\//.test(f.mime));
}));

export default r;
