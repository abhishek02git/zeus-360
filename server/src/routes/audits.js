// Audit register and findings (spec 4.6.3, MFG-020..022; API 6.5.6).
import { Router } from 'express';
import { z } from 'zod';
import { h, parse, list, sendExport } from '../lib/http.js';
import { requirePermission } from '../auth/auth.js';
import { assertExport } from '../services/quality/common.js';
import { listAudits, auditDetail, saveAudit, saveFinding } from '../services/quality/manufacturing.js';

export const mountPath = '/audits';
const r = Router();
r.use(requirePermission('section.manufacturing'));

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const auditSchema = z.object({
  siteId: z.number().int().optional(), auditType: z.string().min(1).max(60).optional(), auditor: z.string().max(120).nullable().optional(),
  auditDate: date.nullable().optional(), status: z.enum(['scheduled', 'completed']).optional(), result: z.enum(['pass', 'pass_with_actions', 'fail']).nullable().optional(),
  score: z.number().int().nullable().optional(), grade: z.string().max(10).nullable().optional(), scope: z.string().max(500).nullable().optional(),
  nextDue: date.nullable().optional(), documentId: z.number().int().nullable().optional(),
});
const findingSchema = z.object({
  ref: z.string().max(20).optional(), clause: z.string().max(40).nullable().optional(), grade: z.enum(['major', 'minor', 'observation']).optional(),
  description: z.string().max(2000).optional(), action: z.string().max(2000).nullable().optional(), owner: z.string().max(120).nullable().optional(),
  due: date.nullable().optional(), status: z.enum(['open', 'closed']).optional(),
});

r.get('/', h(async (req, res) => {
  const rows = listAudits(req);
  if (req.query.format) {
    assertExport(req);
    return sendExport(res, req.query.format, 'audits', [
      { key: 'site', label: 'Site' }, { key: 'auditType', label: 'Audit type' }, { key: 'auditor', label: 'Auditor / body' },
      { key: 'auditDate', label: 'Date' }, { key: 'displayStatus', label: 'Status' }, { key: 'result', label: 'Result' }, { key: 'grade', label: 'Grade' },
      { key: 'majors', label: 'Major NCs' }, { key: 'minors', label: 'Minor NCs' }, { key: 'nextDue', label: 'Next due' }], rows);
  }
  res.json(list(rows, rows.length, null));
}));
r.get('/:id', h(async (req, res) => res.json(auditDetail(req, Number(req.params.id)))));
r.post('/', requirePermission('quality.edit'), h(async (req, res) => res.status(201).json(saveAudit(req, null, parse(auditSchema, req.body)))));
r.patch('/:id', requirePermission('quality.edit'), h(async (req, res) => res.json(saveAudit(req, Number(req.params.id), parse(auditSchema, req.body)))));
r.post('/:id/findings', requirePermission('quality.edit'), h(async (req, res) => res.status(201).json(saveFinding(req, Number(req.params.id), null, parse(findingSchema, req.body)))));
r.patch('/:id/findings/:fid', requirePermission('quality.edit'), h(async (req, res) => res.json(saveFinding(req, Number(req.params.id), Number(req.params.fid), parse(findingSchema, req.body)))));

export default r;
