// Home dashboard API (spec 6.5.3): GET /home returns every card in one call (each card carries its own error);
// GET /home/<card> returns one card (pipeline, stock-by-market, alerts, performance, sustainability, regulatory,
// quick-view, usage, key-documents, my-work, kpis).
import { Router } from 'express';
import { h, notFound } from '../lib/http.js';
import { requirePermission } from '../auth/auth.js';
import { filtersFromReq } from '../services/kpi.js';
import { home } from '../services/supply/home.js';

export const mountPath = '/home';
const r = Router();
r.use(requirePermission('section.home'));

const PARTS = { kpis: 'kpis', pipeline: 'pipeline', 'stock-by-market': 'stockByMarket', alerts: 'alerts', performance: 'performance', sustainability: 'sustainability',
  regulatory: 'regulatory', 'quick-view': 'quickView', usage: 'usage', 'key-documents': 'keyDocuments', 'my-work': 'myWork' };

r.get('/', h(async (req, res) => res.json(home(req, filtersFromReq(req)))));
r.get('/:part', h(async (req, res) => {
  const key = PARTS[req.params.part];
  if (!key) throw notFound('No such Home card.');
  const out = home(req, filtersFromReq(req), [key]);
  res.json(out[key]);
}));

export default r;
