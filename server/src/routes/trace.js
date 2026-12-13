// Traceability (Zeus Trace): overview and one search box across batches, material lots, shipments, orders and complaints.
import { Router } from 'express';
import { h } from '../lib/http.js';
import { requirePermission } from '../auth/auth.js';
import { traceOverview, traceSearch } from '../services/quality/trace.js';

export const mountPath = '/trace';
const r = Router();
r.use(requirePermission('section.manufacturing'));

r.get('/', h(async (req, res) => res.json(traceOverview(req))));
r.get('/search', h(async (req, res) => res.json(traceSearch(req, req.query.q))));

export default r;
