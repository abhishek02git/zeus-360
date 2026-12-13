// Open actions recorded against reports and QBRs (spec RPT-004, WF-710).
import { Router } from 'express';
import { z } from 'zod';
import { requirePermission } from '../auth/auth.js';
import { h, parse, list } from '../lib/http.js';
import * as S from '../services/reports/reports.js';

export const mountPath = '/report-actions';
const r = Router();

r.get('/', requirePermission('section.reports'), h(async (req, res) => {
  const items = S.actionsFor(req, { status: req.query.status || null });
  res.json(list(items, items.length, null));
}));
r.patch('/:id', requirePermission('reports.acknowledge'), h(async (req, res) => {
  const b = parse(z.object({ status: z.enum(['open', 'in_progress', 'done']).optional(), due: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    action: z.string().max(500).optional(), ownerId: z.number().int().nullable().optional(), ownerText: z.string().max(120).nullable().optional() }), req.body);
  res.json(S.patchAction(req, Number(req.params.id), b));
}));

export default r;
