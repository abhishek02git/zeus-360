// Savings tracker (spec 4.10.4, 6.5.8).
import { Router } from 'express';
import { z } from 'zod';
import { h, parse } from '../lib/http.js';
import { requirePermission } from '../auth/auth.js';
import { listSavings, savingDetail, createSaving, updateSaving, agreeSaving, commentSaving } from '../services/commercial/agreements.js';

export const mountPath = '/savings';
const r = Router();
r.use(requirePermission('commercial.view'));

const Body = z.object({
  title: z.string().min(1).max(200).optional(), kind: z.string().max(40).optional(), products: z.array(z.string()).optional(),
  annual: z.any().optional(), delivered: z.any().optional(), status: z.enum(['idea', 'approved', 'in_progress', 'delivered', 'stopped']).optional(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(), ownerId: z.number().int().nullable().optional(),
  initiativeId: z.number().int().nullable().optional(), npdProjectId: z.number().int().nullable().optional(),
});

r.get('/', h(async (req, res) => res.json(listSavings(req))));
r.get('/:id', h(async (req, res) => res.json(savingDetail(req, Number(req.params.id)))));
r.post('/', requirePermission('prices.publish'), h(async (req, res) => res.status(201).json(createSaving(req, parse(Body, req.body)))));
r.patch('/:id', requirePermission('prices.publish'), h(async (req, res) => res.json(updateSaving(req, Number(req.params.id), parse(Body, req.body)))));
r.post('/:id/agree', requirePermission('prices.acknowledge'), h(async (req, res) => res.json(agreeSaving(req, Number(req.params.id)))));
r.post('/:id/comments', h(async (req, res) => res.status(201).json(commentSaving(req, Number(req.params.id), req.body?.body))));

export default r;
