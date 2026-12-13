// Generic KPI API (spec 6.5.3): GET /kpis?metrics=a,b,c&market=…&category=…&wholesaler=…&range=… → Kpi[]
// GET /kpis/:metric/series → { metric, unit, points: [{ month, value, target, prior }] }. All values from services/kpi.js.
import { Router } from 'express';
import { h, csvList, notFound } from '../lib/http.js';
import { filtersFromReq, kpiContext, KPI_METRICS, metricDef } from '../services/kpi.js';

export const mountPath = '/kpis';
const r = Router();

r.get('/', h(async (req, res) => {
  const f = filtersFromReq(req);
  const metrics = csvList(req.query.metrics);
  const list = metrics.length ? metrics : KPI_METRICS();
  res.json(kpiContext(f).kpis(list.filter(m => metricDef(m))));
}));

r.get('/definitions', h(async (_req, res) => {
  res.json(KPI_METRICS().map(m => ({ metric: m, ...metricDef(m) })));
}));

r.get('/:metric/series', h(async (req, res) => {
  const def = metricDef(req.params.metric);
  if (!def) throw notFound('Unknown metric.');
  const f = filtersFromReq(req);
  if (def.commercial && !f.commercial) throw notFound('Unknown metric.');
  res.json({ metric: req.params.metric, unit: def.unit, points: kpiContext(f).series(req.params.metric) });
}));

export default r;
