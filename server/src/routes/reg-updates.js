// Regulatory updates (spec 4.8.5, 5.10, 6.5.7).
import { Router } from 'express';
import { h, list } from '../lib/http.js';
import { requirePermission } from '../auth/auth.js';
import { listUpdates, getUpdate, createUpdate, patchUpdate, reviewUpdate, addComment } from '../services/compliance/updates.js';

export const mountPath = '/reg-updates';
const r = Router();
r.use(requirePermission('section.compliance'));

r.get('/', h(async (req, res) => { const l = listUpdates(req, req.query); res.json(list(l.items, l.total, l.pg, { toReview: l.toReview })); }));
r.get('/:id', h(async (req, res) => res.json(getUpdate(req, req.params.id))));
r.post('/', requirePermission('regulations.edit'), h(async (req, res) => res.status(201).json(createUpdate(req, req.body || {}))));
r.patch('/:id', requirePermission('regulations.edit'), h(async (req, res) => res.json(patchUpdate(req, req.params.id, req.body || {}))));
r.post('/:id/review', requirePermission('regulations.acknowledge'), h(async (req, res) => res.json(reviewUpdate(req, req.params.id, req.body?.note))));
r.post('/:id/comments', h(async (req, res) => res.status(201).json(addComment(req, req.params.id, req.body?.body))));

export default r;
