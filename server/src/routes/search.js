// Global search (spec 2.4 NAV-040..048, 4.16; API 6.5.3).
import { Router } from 'express';
import { h } from '../lib/http.js';
import { search, GROUPS } from '../services/platform/search.js';

export const mountPath = '/search';
const r = Router();

r.get('/', h(async (req, res) => {
  const type = GROUPS.some(g => g.type === req.query.type) ? req.query.type : undefined;
  const limit = Math.min(25, Math.max(1, parseInt(req.query.limit, 10) || 5));
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const pageSize = Math.min(100, Math.max(1, parseInt(req.query.pageSize, 10) || 25));
  res.json(search(req, { q: req.query.q, type, limit, page, pageSize }));
}));

export default r;
