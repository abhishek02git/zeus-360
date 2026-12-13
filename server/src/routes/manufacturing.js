// Manufacturing & QC overview (spec 4.6.1, API 6.5.6).
import { Router } from 'express';
import { h } from '../lib/http.js';
import { requirePermission } from '../auth/auth.js';
import { overview } from '../services/quality/manufacturing.js';

export const mountPath = '/manufacturing';
const r = Router();
r.use(requirePermission('section.manufacturing'));

r.get(['/', '/overview'], h(async (req, res) => res.json(overview(req))));

export default r;
