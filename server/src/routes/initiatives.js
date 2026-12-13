// Packaging reduction initiatives (SUS-030..032, 6.5.7).
import { Router } from 'express';
import { h } from '../lib/http.js';
import { requirePermission } from '../auth/auth.js';
import { listInitiatives, getInitiative, createInitiative, updateInitiative } from '../services/sustainability/initiatives.js';

export const mountPath = '/initiatives';
const r = Router();
r.use(requirePermission('section.sustainability'));

r.get('/', h(async (req, res) => res.json(listInitiatives(req))));
r.get('/:id', h(async (req, res) => res.json(getInitiative(req, req.params.id))));
r.post('/', requirePermission('sustainability.edit'), h(async (req, res) => res.status(201).json(createInitiative(req))));
r.patch('/:id', requirePermission('sustainability.edit'), h(async (req, res) => res.json(updateInitiative(req, req.params.id))));

export default r;
