// Product catalogue API (spec 6.5.4): list, detail and per-product sub-resources. SQL lives in services/catalogue.
import { Router } from 'express';
import { h, sendExport, forbidden, list } from '../lib/http.js';
import { requirePermission } from '../auth/auth.js';
import {
  listProducts, productDetail, loadVisibleProduct, productStock, priceHistory, productTests, productBatches, productComplaints, productEpr, volumeSpend,
} from '../services/catalogue/products.js';
import { productDocuments, productChecks } from '../services/catalogue/common.js';
import { patchProduct, productHistory, EDITABLE } from '../services/catalogue/edit.js';
import { audit } from '../lib/activity.js';

export const mountPath = '/products';
const r = Router();

const EXPORT_COLS = [
  { key: 'sku', label: 'SKU' }, { key: 'name', label: 'Product' }, { key: 'zoneName', label: 'Store zone' }, { key: 'categoryName', label: 'Category' },
  { key: 'application', label: 'Application' }, { key: 'material', label: 'Material' }, { key: 'materialGroupName', label: 'Material group' },
  { key: 'statusLabel', label: 'Status' },
];

// GET /products — ProductSummary list; meta.totalAll = all products visible to the user (CAT-020).
r.get('/', h(async (req, res) => {
  const { items, total, totalAll, favourites } = listProducts(req);
  if (req.query.format === 'csv' || req.query.format === 'xlsx') {
    audit(req, 'export', 'product', null, `Product list export (${req.query.format}, ${items.length} rows)`);
    return sendExport(res, req.query.format, 'zeus360-products', EXPORT_COLS, items.map(i => ({ ...i, zoneName: i.zoneName || 'Unassigned' })));
  }
  res.json(list(items, total, null, { totalAll, favourites }));
}));

// Editable fields for the Zeus edit drawer.
r.get('/meta/editable', h(async (req, res) => {
  res.json({ fields: Object.fromEntries(Object.entries(EDITABLE).filter(([, f]) => req.user.org === 'zeus' && (f.group === 'technical' ? req.user.role !== 'zeus_am' : req.user.role !== 'zeus_qa')).map(([k, f]) => [k, f])) });
}));

r.get('/:sku', h(async (req, res) => res.json(productDetail(req, req.params.sku))));

r.patch('/:sku', requirePermission('products.edit.technical', 'products.edit.commercial'), h(async (req, res) => {
  const p = loadVisibleProduct(req, req.params.sku);
  patchProduct(req, p);
  res.json(productDetail(req, p.sku));
}));

r.get('/:sku/checks', h(async (req, res) => res.json(productChecks(req, loadVisibleProduct(req, req.params.sku)))));
r.get('/:sku/stock', h(async (req, res) => res.json(productStock(req, loadVisibleProduct(req, req.params.sku)))));
r.get('/:sku/tests', h(async (req, res) => res.json(productTests(req, loadVisibleProduct(req, req.params.sku), { history: req.query.history === '1' }))));
r.get('/:sku/batches', h(async (req, res) => res.json(productBatches(req, loadVisibleProduct(req, req.params.sku), Math.min(100, Number(req.query.limit) || 10)))));
r.get('/:sku/documents', h(async (req, res) => res.json(productDocuments(req, loadVisibleProduct(req, req.params.sku).id, { type: req.query.type || undefined }))));
r.get('/:sku/complaints', h(async (req, res) => res.json(productComplaints(req, loadVisibleProduct(req, req.params.sku)))));
r.get('/:sku/epr', h(async (req, res) => {
  const p = loadVisibleProduct(req, req.params.sku);
  const rows = productEpr(req, p);
  if (req.query.format === 'csv') return sendExport(res, 'csv', `zeus360-epr-${p.sku}`, [
    { key: 'marketName', label: 'Market' }, { key: 'country', label: 'Country' }, { key: 'scheme', label: 'Scheme' }, { key: 'packagingCategory', label: 'Packaging category' },
    { key: 'material', label: 'Material' }, { key: 'weightG', label: 'Weight per unit (g)' }, { key: 'feeBand', label: 'Fee rate per kg' }], rows);
  res.json(rows);
}));
r.get('/:sku/price-history', requirePermission('commercial.view'), h(async (req, res) => res.json(priceHistory(req, loadVisibleProduct(req, req.params.sku)))));
r.get('/:sku/volume', requirePermission('commercial.view'), h(async (req, res) => res.json(volumeSpend(req, loadVisibleProduct(req, req.params.sku)))));
r.get('/:sku/history', h(async (req, res) => {
  if (req.user.org !== 'zeus') throw forbidden();
  res.json(productHistory(loadVisibleProduct(req, req.params.sku)));
}));

export default r;
