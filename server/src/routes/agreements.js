// Agreements (spec 4.10.3, 6.5.8).
import { Router } from 'express';
import { z } from 'zod';
import { h, parse } from '../lib/http.js';
import { requirePermission } from '../auth/auth.js';
import { listAgreements, agreementDetail, createAgreement, updateAgreement } from '../services/commercial/agreements.js';

export const mountPath = '/agreements';
const r = Router();
r.use(requirePermission('commercial.view'));

const Body = z.object({
  title: z.string().min(1).max(200).optional(), kind: z.string().max(40).optional(), scope: z.any().optional(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(), endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  noticeDays: z.number().int().min(0).max(730).nullable().optional(),
  status: z.enum(['draft', 'active', 'expiring', 'expired', 'terminated']).optional(), value: z.any().optional(),
  terms: z.any().optional(), notes: z.string().max(4000).nullable().optional(), documentId: z.number().int().nullable().optional(),
});

r.get('/', h(async (req, res) => res.json({ items: listAgreements(req) })));
r.get('/:id', h(async (req, res) => res.json(agreementDetail(req, Number(req.params.id)))));
r.post('/', requirePermission('prices.publish'), h(async (req, res) => res.status(201).json(createAgreement(req, parse(Body, req.body)))));
r.patch('/:id', requirePermission('prices.publish'), h(async (req, res) => res.json(updateAgreement(req, Number(req.params.id), parse(Body, req.body)))));

export default r;
