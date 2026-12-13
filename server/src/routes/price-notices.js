// Price notices (spec 4.10.5, workflow 5.11, 6.5.8).
import { Router } from 'express';
import { z } from 'zod';
import { h, parse, list } from '../lib/http.js';
import { requirePermission } from '../auth/auth.js';
import { listNotices, noticeDetail, createNotice, updateNotice, transition, addComment } from '../services/commercial/notices.js';

export const mountPath = '/price-notices';
const r = Router();
r.use(requirePermission('commercial.view'));

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');
const Line = z.object({ sku: z.string().min(1), newPrice: z.union([z.number().positive(), z.object({ amount: z.number().positive() })]) });
const Create = z.object({ title: z.string().min(1).max(200), reason: z.string().max(4000).optional().nullable(), effective: date,
  shortNotice: z.boolean().optional(), shortNoticeNote: z.string().max(1000).optional().nullable(), lines: z.array(Line).max(500).default([]), issue: z.boolean().optional() });
const Patch = Create.partial().omit({ issue: true });
const Transition = z.object({ to: z.enum(['issued', 'acknowledged', 'queried', 'withdrawn']), comment: z.string().max(4000).optional().nullable() });

r.get('/', h(async (req, res) => { const items = listNotices(req); res.json(list(items, items.length)); }));
r.get('/:ref', h(async (req, res) => res.json(noticeDetail(req, req.params.ref))));
r.post('/', requirePermission('prices.publish'), h(async (req, res) => res.status(201).json(createNotice(req, parse(Create, req.body)))));
r.patch('/:ref', requirePermission('prices.publish'), h(async (req, res) => res.json(updateNotice(req, req.params.ref, parse(Patch, req.body)))));
r.post('/:ref/transitions', h(async (req, res) => res.json(transition(req, req.params.ref, parse(Transition, req.body)))));
r.post('/:ref/comments', h(async (req, res) => res.status(201).json(addComment(req, req.params.ref, req.body?.body))));

export default r;
