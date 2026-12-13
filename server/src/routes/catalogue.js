// Catalogue overview by store zone and catalogue export (spec 4.5.1, 4.5.4, 6.5.4).
import { Router } from 'express';
import { z } from 'zod';
import { h, parse } from '../lib/http.js';
import { requirePermission } from '../auth/auth.js';
import { zonesOverview } from '../services/catalogue/products.js';
import { runExport, exportCount } from '../services/catalogue/export.js';

export const mountPath = '/catalogue';
const r = Router();

r.get('/zones', h(async (req, res) => res.json(zonesOverview(req))));

const exportSchema = z.object({
  scope: z.enum(['filters', 'product', 'favourites', 'all']).default('filters'),
  format: z.enum(['xlsx', 'csv', 'html']).default('xlsx'),
  content: z.array(z.enum(['specs', 'logistics', 'compliance', 'pricing'])).optional(),
  sku: z.string().optional(),
  filters: z.record(z.string().optional()).optional(),
});
const FILTER_KEYS = ['q', 'zone', 'category', 'family', 'material', 'status', 'market', 'favourites', 'sort'];
/** GET form: ?scope=&format=&content=a,b&sku=&<filter keys> */
const fromQuery = q => ({
  scope: q.scope, format: q.format, sku: q.sku,
  content: q.content ? String(q.content).split(',').filter(Boolean) : undefined,
  filters: Object.fromEntries(FILTER_KEYS.filter(k => q[k]).map(k => [k, String(q[k])])),
});

// Scope counts for the export dialog (CAT-060).
r.get('/export/counts', h(async (req, res) => {
  const f = fromQuery(req.query).filters;
  res.json({ filters: exportCount(req, { scope: 'filters', filters: f }), favourites: exportCount(req, { scope: 'favourites' }), all: exportCount(req, { scope: 'all' }) });
}));

r.post('/export', requirePermission('products.export'), h(async (req, res) => runExport(req, res, parse(exportSchema, req.body || {}))));
r.get('/export', requirePermission('products.export'), h(async (req, res) => runExport(req, res, parse(exportSchema, fromQuery(req.query)))));

export default r;
