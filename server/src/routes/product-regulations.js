// Product–regulation record edit (REG-021, WF-1001). Only this path is defined on /products here.
import { Router } from 'express';
import { h } from '../lib/http.js';
import { requirePermission } from '../auth/auth.js';
import { putRecord } from '../services/compliance/regulations.js';

export const mountPath = '/products';
const r = Router();

r.put('/:sku/regulations/:code', requirePermission('regulations.edit'), h(async (req, res) => res.json(putRecord(req, req.params.sku, req.params.code, req.body))));

export default r;
