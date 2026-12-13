// Regulations (spec 4.8.2, 6.5.7).
import { Router } from 'express';
import { h } from '../lib/http.js';
import { requirePermission } from '../auth/auth.js';
import { listRegulations, getRegulation, patchRegulation } from '../services/compliance/regulations.js';

export const mountPath = '/regulations';
const r = Router();
r.use(requirePermission('section.compliance'));

r.get('/', h(async (req, res) => res.json({ items: listRegulations(req, req.query) })));
r.get('/:code', h(async (req, res) => res.json(getRegulation(req, req.params.code))));
r.patch('/:code', requirePermission('regulations.edit'), h(async (req, res) => res.json(patchRegulation(req, req.params.code, req.body || {}))));

export default r;
