// Forecast API (SUP-050..053): GET /forecast?sku&unit=units|cases + global filters → { kpis, points, … }; CSV/XLSX export.
import { Router } from 'express';
import { h, sendExport } from '../lib/http.js';
import { requirePermission } from '../auth/auth.js';
import { filtersFromReq } from '../services/kpi.js';
import { usageSeries, forecastKpis } from '../services/supply/forecast.js';

export const mountPath = '/forecast';
const r = Router();
r.use(requirePermission('section.supply_chain'));

r.get('/', h(async (req, res) => {
  const f = filtersFromReq(req);
  const unit = req.query.unit === 'cases' ? 'cases' : 'units';
  const s = usageSeries(f, { sku: req.query.sku || null, unit, ahead: 6 });
  if (req.query.format === 'csv' || req.query.format === 'xlsx') {
    return sendExport(res, req.query.format, 'zeus360-usage-forecast', [
      { key: 'month', label: 'Month' }, { key: 'actual', label: `Actual (${unit})` }, { key: 'forecast', label: `Forecast (${unit})` },
      { key: 'variance', label: 'Variance' }, { key: 'variancePct', label: 'Variance %' }, { key: 'prior', label: 'Prior year' }, { key: 'priorPct', label: 'vs prior year %' },
    ], s.points);
  }
  res.json({ ...s, kpis: forecastKpis(s), source: 'Forecast supplied by Zeus demand planning. Updated monthly.' });
}));

export default r;
