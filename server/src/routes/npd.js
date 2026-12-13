// Innovation & NPD routes (spec 6.5.9). SQL and rules live in services/npd/npd.js.
import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { requirePermission } from '../auth/auth.js';
import { h, parse, sendExport, ApiError } from '../lib/http.js';
import { sendStored, ALLOWED_MIME } from '../lib/files.js';
import * as S from '../services/npd/npd.js';

export const mountPath = '/npd';
const r = Router();
const access = requirePermission('section.innovation');

const OFFICE = ['application/vnd.openxmlformats-officedocument.presentationml.presentation', 'application/msword', 'application/vnd.ms-excel'];
const upload = multer({
  storage: multer.memoryStorage(), limits: { fileSize: 20 * 1024 * 1024, files: 5 },
  fileFilter: (_req, f, cb) => (ALLOWED_MIME[f.mimetype] || OFFICE.includes(f.mimetype)) ? cb(null, true)
    : cb(new ApiError(415, 'unsupported_file_type', `${f.originalname}: this file type is not allowed.`)),
});
/** Accept JSON or multipart (fields in `meta` JSON or as plain fields). */
const body = req => {
  if (typeof req.body?.meta === 'string') { try { return JSON.parse(req.body.meta); } catch { return {}; } }
  return req.body || {};
};

const IdeaSchema = z.object({
  title: z.string().trim().min(1, 'Required').max(120),
  problem: z.string().trim().min(1, 'Required').max(2000),
  proposal: z.string().max(2000).optional().nullable(),
  zoneId: z.string().optional().nullable(),
  categoryId: z.string().optional().nullable(),
  products: z.array(z.string()).optional(),
  benefits: z.array(z.enum(S.BENEFITS)).min(1, 'Choose at least one benefit'),
  markets: z.array(z.string()).optional(),
});

r.get('/', access, h(async (req, res) => {
  const out = S.listProjects(req);
  if (req.query.format) {
    const rows = out.projects.map(p => ({ ...p, stage: p.stageLabel, owner: p.owner?.name, benefits: p.benefits.join(', '),
      tonnes: p.impact.tonnesPa, tco2e: p.impact.tco2ePa, gateStatus: p.gateStatus ? `${p.gate} ${p.gateStatus}` : '' }));
    return sendExport(res, req.query.format, 'npd-projects', [
      { key: 'ref', label: 'Reference' }, { key: 'title', label: 'Title' }, { key: 'zoneId', label: 'Zone' }, { key: 'categoryId', label: 'Category' },
      { key: 'stage', label: 'Stage' }, { key: 'benefits', label: 'Benefits' }, { key: 'owner', label: 'Owner' }, { key: 'started', label: 'Started' },
      { key: 'targetDate', label: 'Target launch' }, { key: 'daysInStage', label: 'Days in stage' }, { key: 'gateStatus', label: 'Gate status' },
      { key: 'checklistProgress', label: 'Checklist %' }, { key: 'tonnes', label: 'Material saving t p.a.' }, { key: 'tco2e', label: 'tCO2e p.a.' },
    ], rows);
  }
  res.json(out);
}));

r.post('/', requirePermission('npd.submit'), upload.array('files', 5), h(async (req, res) => {
  const b = parse(IdeaSchema, body(req));
  res.status(201).json(S.createProject(req, b, req.files || []));
}));

r.get('/:ref', access, h(async (req, res) => res.json(S.projectDetail(req, req.params.ref))));

r.patch('/:ref', requirePermission('npd.manage'), h(async (req, res) => {
  const b = parse(z.object({
    title: z.string().trim().min(1).max(120).optional(), problem: z.string().max(2000).optional(), proposal: z.string().max(2000).nullable().optional(),
    zoneId: z.string().nullable().optional(), categoryId: z.string().nullable().optional(), ownerId: z.number().int().nullable().optional(),
    sponsorId: z.number().int().nullable().optional(), targetDate: z.string().nullable().optional(), tonnesPa: z.number().nullable().optional(),
    tco2ePa: z.number().nullable().optional(), savingPa: z.any().optional(), benefits: z.array(z.enum(S.BENEFITS)).optional(),
    benefitTable: z.array(z.object({ type: z.string(), measure: z.string().optional(), baseline: z.string().optional(), target: z.string().optional(), evidence: z.string().optional() })).optional(),
    markets: z.array(z.string()).optional(), products: z.array(z.string()).optional(), expectedUpdatedAt: z.string().optional(),
  }), req.body);
  res.json(S.patchProject(req, req.params.ref, b));
}));

r.patch('/:ref/gates/:gate/items/:itemId', access, h(async (req, res) => {
  const b = parse(z.object({ status: z.enum(['open', 'done', 'na']), naReason: z.string().optional().nullable(),
    evidenceDocumentId: z.number().int().optional().nullable(), evidenceNote: z.string().max(1000).optional().nullable() }), req.body);
  res.json(S.patchGateItem(req, req.params.ref, req.params.gate, Number(req.params.itemId), b));
}));

r.post('/:ref/gates/:gate/submit', requirePermission('npd.manage'), h(async (req, res) => res.json(S.submitGate(req, req.params.ref, req.params.gate))));

r.post('/:ref/gates/:gate/decision', requirePermission('npd.decide', 'npd.manage'), h(async (req, res) => {
  const b = parse(z.object({ decision: z.enum(['approve', 'changes', 'reject']), comment: z.string().max(2000).optional().nullable() }), req.body);
  res.json(S.decideGate(req, req.params.ref, req.params.gate, b));
}));

r.post('/:ref/transitions', requirePermission('npd.manage'), h(async (req, res) => {
  const b = parse(z.object({ to: z.string(), reason: z.string().optional().nullable(), comment: z.string().optional().nullable(),
    holdReview: z.string().optional().nullable(), productSku: z.string().optional().nullable(), launched: z.string().optional().nullable() }), req.body);
  res.json(S.transition(req, req.params.ref, b));
}));

r.post('/:ref/trials', requirePermission('npd.manage'), h(async (req, res) => {
  const b = parse(z.object({ market: z.string().optional().nullable(), stores: z.string().max(500).optional().nullable(), startDate: z.string().optional().nullable(),
    endDate: z.string().optional().nullable(), result: z.string().max(2000).optional().nullable(), documentId: z.number().int().optional().nullable() }), req.body);
  res.status(201).json(S.addTrial(req, req.params.ref, b));
}));

r.post('/:ref/comments', access, upload.array('files', 5), h(async (req, res) => {
  const b = body(req);
  res.status(201).json(S.addComment(req, req.params.ref, b.body, req.files || [], !!b.internal));
}));

r.get('/:ref/attachments/:id', access, h(async (req, res) => {
  const a = S.attachment(req, req.params.ref, Number(req.params.id));
  sendStored(res, a, req.query.inline === '1');
}));

r.put('/:ref/follow', access, h(async (req, res) => { S.setFollow(req, req.params.ref, true); res.status(204).end(); }));
r.delete('/:ref/follow', access, h(async (req, res) => { S.setFollow(req, req.params.ref, false); res.status(204).end(); }));

export default r;
