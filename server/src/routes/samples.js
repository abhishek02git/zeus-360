// Sample requests (spec 4.5.3, workflow 5.1, API 6.5.4).
import { Router } from 'express';
import { h, sendExport } from '../lib/http.js';
import { requirePermission } from '../auth/auth.js';
import { createSample, listSamples, sampleDetail, transitionSample, addComment, lastDelivery } from '../services/catalogue/samples.js';

export const mountPath = '/samples';
const r = Router();

r.get('/', h(async (req, res) => {
  if (req.query.format === 'csv' || req.query.format === 'xlsx') {
    const { items } = listSamples(req, { all: true });
    return sendExport(res, req.query.format, 'zeus360-sample-requests', [
      { key: 'ref', label: 'Reference' }, { key: 'products', label: 'Product(s)' }, { key: 'qty', label: 'Quantity (units)' }, { key: 'marketName', label: 'Market' },
      { key: 'requestedBy', label: 'Requested by' }, { key: 'createdAt', label: 'Requested on' }, { key: 'neededBy', label: 'Needed by' }, { key: 'status', label: 'Status' },
    ], items.map(i => ({ ...i, products: i.items.map(x => `${x.sku} × ${x.qty}`).join('; '), createdAt: i.createdAt?.slice(0, 10) })));
  }
  const { rows, ...out } = listSamples(req);
  res.json(out);
}));
r.get('/defaults', h(async (req, res) => res.json(lastDelivery(req))));
r.post('/', requirePermission('samples.request'), h(async (req, res) => res.status(201).json(createSample(req))));
r.get('/:ref', h(async (req, res) => res.json(sampleDetail(req, req.params.ref))));
r.post('/:ref/transitions', h(async (req, res) => res.json(transitionSample(req, req.params.ref))));
r.post('/:ref/comments', h(async (req, res) => res.status(201).json(addComment(req, req.params.ref))));

export default r;
