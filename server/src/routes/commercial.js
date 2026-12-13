// Pricing & Commercial overview (spec 4.10.1, 6.5.8). Whole section requires commercial.view.
import { Router } from 'express';
import { h } from '../lib/http.js';
import { requirePermission } from '../auth/auth.js';
import { overview } from '../services/commercial/overview.js';

export const mountPath = '/commercial';
const r = Router();
r.use(requirePermission('commercial.view'));

r.get('/overview', h(async (req, res) => res.json(overview(req))));

export default r;
