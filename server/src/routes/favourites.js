// Favourites (WF-801/802): per-user, idempotent, not audit-logged.
import { Router } from 'express';
import { h, list } from '../lib/http.js';
import { run, nowIso } from '../db.js';
import { requirePermission } from '../auth/auth.js';
import { listProducts, loadVisibleProduct } from '../services/catalogue/products.js';

export const mountPath = '/favourites';
const r = Router();

r.get('/', h(async (req, res) => {
  const { items } = listProducts(req, { favourites: '1', sort: req.query.sort });
  res.json(list(items, items.length, null));
}));
r.put('/:sku', requirePermission('favourites.manage'), h(async (req, res) => {
  const p = loadVisibleProduct(req, req.params.sku);
  run('INSERT OR IGNORE INTO favourites (user_id, product_id, created_at) VALUES (?, ?, ?)', req.user.id, p.id, nowIso());
  res.status(204).end();
}));
r.delete('/:sku', requirePermission('favourites.manage'), h(async (req, res) => {
  const p = loadVisibleProduct(req, req.params.sku);
  run('DELETE FROM favourites WHERE user_id = ? AND product_id = ?', req.user.id, p.id);
  res.status(204).end();
}));

export default r;
