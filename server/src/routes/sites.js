// Manufacturing sites and certifications (spec 4.6.2, MFG-013; API 6.5.6).
import { Router } from 'express';
import { z } from 'zod';
import { h, parse } from '../lib/http.js';
import { requirePermission } from '../auth/auth.js';
import { listSites, siteDetail, saveSite, saveCertification } from '../services/quality/manufacturing.js';

export const mountPath = '/sites';
const r = Router();
r.use(requirePermission('section.manufacturing'));

const siteSchema = z.object({
  code: z.string().max(20).optional(), name: z.string().min(1).max(120).optional(), displayName: z.string().min(1).max(120).optional(),
  kind: z.enum(['manufacturing', 'warehouse']).optional(), city: z.string().max(80).nullable().optional(), country: z.string().max(2).nullable().optional(),
  address: z.string().max(300).nullable().optional(), description: z.string().max(2000).nullable().optional(), capacity: z.string().max(120).nullable().optional(),
  status: z.enum(['approved', 'conditional', 'suspended']).optional(), approvedYear: z.number().int().nullable().optional(), families: z.array(z.string()).optional(),
});
const certSchema = z.object({
  scheme: z.string().min(1).max(120), grade: z.string().max(20).nullable().optional(), certNumber: z.string().max(60).nullable().optional(),
  body: z.string().max(120).nullable().optional(), issued: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), expires: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  documentId: z.number().int().nullable().optional(),
});

r.get('/', h(async (req, res) => res.json(listSites(req))));
r.get('/:id', h(async (req, res) => res.json(siteDetail(req, req.params.id))));
r.post('/', requirePermission('quality.edit'), h(async (req, res) => res.status(201).json(saveSite(req, null, parse(siteSchema, req.body)))));
r.patch('/:id', requirePermission('quality.edit'), h(async (req, res) => res.json(saveSite(req, Number(req.params.id), parse(siteSchema, req.body)))));
r.put('/:id/certifications/:certId?', requirePermission('quality.edit'), h(async (req, res) =>
  res.json(saveCertification(req, Number(req.params.id), req.params.certId ? Number(req.params.certId) : null, parse(certSchema, req.body)))));

export default r;
