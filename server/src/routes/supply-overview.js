// Alias of the Supply Chain overview at the spec path GET /supply/overview (6.5.5).
import { Router } from 'express';
import { h } from '../lib/http.js';
import { requirePermission } from '../auth/auth.js';
import { filtersFromReq } from '../services/kpi.js';
import { supplyOverview } from '../services/supply/executive.js';

export const mountPath = '/supply';
const r = Router();
r.use(requirePermission('section.supply_chain'));
r.get('/overview', h(async (req, res) => res.json(supplyOverview(req, filtersFromReq(req)))));
export default r;
