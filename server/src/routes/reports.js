// Reports & QBR routes (spec 6.5.11). SQL lives in services/reports.
import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { requirePermission } from '../auth/auth.js';
import { h, parse, sendExport, badRequest, ApiError } from '../lib/http.js';
import { storeBuffer, sendStored } from '../lib/files.js';
import { audit } from '../lib/activity.js';
import { all } from '../db.js';
import * as S from '../services/reports/reports.js';

export const mountPath = '/reports';
const r = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 50 * 1024 * 1024, files: 1 } });
const access = requirePermission('section.reports');
const id = req => { const n = Number(req.params.id); if (!Number.isInteger(n)) throw badRequest('Bad id.'); return n; };
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');

r.get('/', access, h(async (req, res) => {
  const out = S.library(req);
  if (req.query.format) {
    audit(req, 'export', 'report', null, 'Report library exported');
    return sendExport(res, req.query.format === 'xlsx' ? 'xlsx' : 'csv', 'reports', [
      { key: 'title', label: 'Title' }, { key: 'rtypeLabel', label: 'Type' }, { key: 'periodLabel', label: 'Period' }, { key: 'marketsLabel', label: 'Markets' },
      { key: 'statusLabel', label: 'Status' }, { key: 'publishedAt', label: 'Published' }, { key: 'publishedBy', label: 'Published by' },
      { key: 'acknowledgedBy', label: 'Acknowledged by' }, { key: 'acknowledgedAt', label: 'Acknowledged' }], out._all);
  }
  delete out._all;
  out.meta.latest = S.latestPublished(req);
  res.json(out);
}));

const createSchema = z.object({
  rtype: z.string(), title: z.string().max(200).optional(), periodFrom: date, periodTo: date, periodLabel: z.string().optional(),
  markets: z.array(z.string()).nullable().optional(), comparison: z.enum(['previous', 'last_year']).optional(),
  sections: z.array(z.object({ kind: z.string(), title: z.string().optional(), included: z.boolean().optional(), sort: z.number().optional(), commentary: z.string().optional() })).optional(),
});
r.post('/', requirePermission('reports.build'), h(async (req, res) => res.status(201).json(S.create(req, parse(createSchema, req.body)))));

r.post('/upload', requirePermission('reports.build'), upload.single('file'), h(async (req, res) => {
  const f = req.file;
  if (!f) throw badRequest('Choose a PDF file.', { file: 'Required' });
  if (f.mimetype !== 'application/pdf' || f.buffer.subarray(0, 4).toString() !== '%PDF') throw new ApiError(415, 'unsupported_file_type', 'Upload a PDF report.');
  const stored = storeBuffer(f.buffer);
  res.status(201).json(S.createUploaded(req, { ...req.body, file: f, stored }));
}));

// People who can own a review action (active users, both organisations).
r.get('/owners', requirePermission('reports.acknowledge'), h(async (_req, res) => res.json({ items: all(`SELECT id, first_name || ' ' || last_name AS name, org
  FROM users WHERE status = 'active' ORDER BY org, last_name`) })));

r.get('/:id', access, h(async (req, res) => res.json(S.detail(req, id(req)))));
r.patch('/:id', requirePermission('reports.build'), h(async (req, res) => res.json(S.patch(req, id(req), req.body || {}))));
r.patch('/:id/sections/:sid', requirePermission('reports.build'), h(async (req, res) => res.json(S.patchSection(req, id(req), Number(req.params.sid), req.body || {}))));
r.get('/:id/sections/:sid/preview', requirePermission('reports.build'), h(async (req, res) => res.json(S.previewSection(req, id(req), Number(req.params.sid)))));
r.get('/:id/sections/:sid/comments', access, h(async (req, res) => res.json({ items: S.sectionComments(req, id(req), Number(req.params.sid)) })));
r.post('/:id/sections/:sid/comments', access, h(async (req, res) => res.status(201).json({ items: S.addComment(req, id(req), Number(req.params.sid), req.body?.body) })));
r.post('/:id/transitions', access, h(async (req, res) => {
  const b = parse(z.object({ to: z.enum(['draft', 'in_review', 'published', 'archived']), comment: z.string().max(2000).optional() }), req.body);
  res.json(S.transition(req, id(req), b));
}));
r.post('/:id/acknowledge', requirePermission('reports.acknowledge'), h(async (req, res) => res.json(S.acknowledge(req, id(req), req.body || {}))));
r.post('/:id/actions', requirePermission('reports.acknowledge'), h(async (req, res) => {
  const b = parse(z.object({ action: z.string().min(1).max(500), ownerId: z.number().int().nullable().optional(), ownerText: z.string().max(120).nullable().optional(),
    due: date, status: z.enum(['open', 'in_progress', 'done']).optional() }), req.body);
  res.status(201).json(S.addAction(req, id(req), b));
}));
r.get('/:id/data', access, h(async (req, res) => S.dataWorkbook(req, id(req), res)));
r.get('/:id/pdf', access, h(async (req, res) => S.pdf(req, id(req), res)));
r.get('/:id/file', access, h(async (req, res) => {
  const v = S.uploadedFile(req, id(req));
  audit(req, 'download', 'report', id(req), 'Uploaded report file');
  sendStored(res, v, req.query.inline === '1');
}));

export default r;
