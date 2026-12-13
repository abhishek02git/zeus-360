// Enquiries / Ask Zeus (spec 4.15, 5.5, API 6.5.13).
import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { h, parse } from '../lib/http.js';
import { requirePermission } from '../auth/auth.js';
import { sendStored } from '../lib/files.js';
import { suggest } from '../services/platform/search.js';
import { ENQUIRY_CATEGORIES } from '../services/platform/common.js';
import * as S from '../services/platform/enquiries.js';

export const mountPath = '/enquiries';
const r = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 20 * 1024 * 1024, files: 5 } });

r.use(requirePermission('enquiries.create'));

r.get('/', h(async (req, res) => res.json(S.listEnquiries(req))));
r.get('/meta', h(async (req, res) => res.json(S.meta(req))));
r.get('/suggest', h(async (req, res) => res.json(suggest(req, req.query.q))));

const createSchema = z.object({
  subject: z.string().trim().min(5, 'Use at least 5 characters.').max(150, 'Use at most 150 characters.'),
  category: z.enum(ENQUIRY_CATEGORIES.map(c => c.id), { errorMap: () => ({ message: 'Choose a category.' }) }),
  contextType: z.enum(S.CONTEXT_TYPES).optional().nullable(),
  contextId: z.union([z.string(), z.number()]).optional().nullable().transform(v => v == null || v === '' ? null : String(v)),
  market: z.string().optional().nullable().transform(v => v || null),
  priority: z.enum(['normal', 'urgent']).default('normal'),
  message: z.string().trim().min(10, 'Use at least 10 characters.').max(5000, 'Use at most 5,000 characters.'),
  shared: z.boolean().default(true),
  assistantConversationId: z.union([z.string(), z.number()]).optional().nullable(),
});
r.post('/', h(async (req, res) => res.status(201).json(S.createEnquiry(req, parse(createSchema, req.body)))));

r.get('/:ref', h(async (req, res) => res.json(S.getEnquiry(req, req.params.ref))));

const truthy = v => v === true || v === 'true' || v === '1' || v === 1;
r.post('/:ref/messages', upload.array('files', 5), h(async (req, res) => {
  const out = S.replyEnquiry(req, req.params.ref, { body: req.body?.body, internal: truthy(req.body?.internal), resolve: truthy(req.body?.resolve) }, req.files || []);
  res.status(201).json(out);
}));

const patchSchema = z.object({
  assigneeId: z.number().int().nullable().optional(), category: z.string().optional(), priority: z.enum(['normal', 'urgent']).optional(),
});
r.patch('/:ref', h(async (req, res) => res.json(S.patchEnquiry(req, req.params.ref, parse(patchSchema, req.body)))));

const trSchema = z.object({ to: z.enum(['resolved', 'awaiting_zeus', 'closed']), comment: z.string().max(500).optional() });
r.post('/:ref/transitions', h(async (req, res) => res.json(S.transitionEnquiry(req, req.params.ref, parse(trSchema, req.body)))));

r.post('/:ref/convert', h(async (req, res) => res.json(S.convertEnquiry(req, req.params.ref, parse(z.object({ to: z.enum(['complaint', 'npd']) }), req.body)))));
r.post('/:ref/link', h(async (req, res) => res.json(S.linkConverted(req, req.params.ref, parse(z.object({ type: z.enum(['complaint', 'npd']), id: z.string().min(1) }), req.body)))));

r.get('/:ref/attachments/:id', h(async (req, res) => sendStored(res, S.attachmentFor(req, req.params.ref, Number(req.params.id)))));

export default r;
