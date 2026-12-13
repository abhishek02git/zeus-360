// EPR by country (spec 4.8.4, 6.5.7).
import { Router } from 'express';
import { h, sendExport, today } from '../lib/http.js';
import { requirePermission } from '../auth/auth.js';
import { seesCommercial } from '../lib/scope.js';
import { audit } from '../lib/activity.js';
import { schemes, patchScheme, eprData, eprExportRows } from '../services/compliance/epr.js';

export const mountPath = '/epr';
const r = Router();
r.use(requirePermission('section.compliance'));

r.get('/schemes', h(async (req, res) => res.json({ items: schemes(req) })));
r.patch('/schemes/:id', requirePermission('regulations.edit'), h(async (req, res) => res.json(patchScheme(req, req.params.id, req.body || {}))));
r.get('/data', h(async (req, res) => {
  const d = eprData(req, req.query);
  if (req.query.format) {
    const { columns, rows } = eprExportRows(d, seesCommercial(req));
    audit(req, 'export', 'epr_data', null, d.period);
    return sendExport(res, req.query.format === 'csv' ? 'csv' : 'xlsx', `epr-data-${d.period}-${req.query.market || 'all-markets'}-${today()}`, columns, rows);
  }
  res.json(d);
}));

export default r;
