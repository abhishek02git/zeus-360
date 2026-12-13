// Supply Chain overview (spec SUP-001..007): GET /supply-chain → { kpis, pipeline, stockByMarket, lowStock, inTransit, recentOrders, usage }.
import { Router } from 'express';
import { h } from '../lib/http.js';
import { requirePermission } from '../auth/auth.js';
import { filtersFromReq } from '../services/kpi.js';
import { supplyOverview } from '../services/supply/executive.js';

export const mountPath = '/supply-chain';
const r = Router();
r.use(requirePermission('section.supply_chain'));
r.get('/', h(async (req, res) => res.json(supplyOverview(req, filtersFromReq(req)))));
r.get('/overview', h(async (req, res) => res.json(supplyOverview(req, filtersFromReq(req)))));
export default r;
