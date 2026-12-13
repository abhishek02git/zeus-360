// Testing & Performance overview and matrix (spec 4.7.1–4.7.2, API 6.5.6).
import { Router } from 'express';
import { h, sendExport } from '../lib/http.js';
import { requirePermission } from '../auth/auth.js';
import { assertExport } from '../services/quality/common.js';
import { overview, matrix, matrixExportRows } from '../services/quality/testing.js';

export const mountPath = '/testing';
const r = Router();
r.use(requirePermission('section.testing'));

r.get(['/', '/overview'], h(async (req, res) => res.json(overview(req))));
r.get('/matrix', h(async (req, res) => {
  const m = matrix(req);
  if (req.query.format) {
    assertExport(req);
    return sendExport(res, req.query.format, 'test-matrix',
      [{ key: 'family', label: 'Family' }, { key: 'sku', label: 'SKU' }, { key: 'name', label: 'Product' }, ...m.testTypes.map(t => ({ key: t.id, label: t.name }))],
      matrixExportRows(m));
  }
  res.json(m);
}));

export default r;
