// Key sustainability credentials (SUS-004): list and edit (6.5.7 PATCH /credentials/:id).
import { Router } from 'express';
import { all } from '../db.js';
import { h, camel } from '../lib/http.js';
import { requirePermission } from '../auth/auth.js';
import { updateCredential } from '../services/sustainability/initiatives.js';

export const mountPath = '/credentials';
const r = Router();
r.use(requirePermission('section.sustainability'));

r.get('/', h(async (_req, res) => res.json({ items: all('SELECT * FROM credentials ORDER BY COALESCE(sort, 99), id').map(camel) })));
r.patch('/:id', requirePermission('sustainability.edit'), h(async (req, res) => res.json(camel(updateCredential(req, req.params.id)))));

export default r;
