// Shipments (spec 4.4.3, 5.2 shipment states, 6.5.5).
import { Router } from 'express';
import { z } from 'zod';
import { get } from '../db.js';
import { h, parse, list, sendExport, notFound } from '../lib/http.js';
import { requirePermission } from '../auth/auth.js';
import { sendStored } from '../lib/files.js';
import { filtersFromReq } from '../services/kpi.js';
import { listShipments, shipmentDetail, transition, patchShipment, EXPORT_COLUMNS } from '../services/supply/shipments.js';

export const mountPath = '/shipments';
const r = Router();
r.use(requirePermission('section.supply_chain'));

r.get('/', h(async (req, res) => {
  const f = filtersFromReq(req);
  if (req.query.format === 'csv' || req.query.format === 'xlsx') {
    return sendExport(res, req.query.format, 'zeus360-shipments', EXPORT_COLUMNS, listShipments(req, f, req.query, { all: true }).items);
  }
  const out = listShipments(req, f, req.query);
  res.json(list(out.items, out.total, out.pg));
}));

r.get('/:ref', h(async (req, res) => res.json(shipmentDetail(req, req.params.ref))));

r.post('/:ref/transitions', requirePermission('shipments.edit'), h(async (req, res) => {
  const body = parse(z.object({ to: z.string(), actual: z.string().optional(), note: z.string().max(1000).optional().nullable() }), req.body);
  res.json(transition(req, req.params.ref, body));
}));

r.patch('/:ref', requirePermission('shipments.edit'), h(async (req, res) => {
  const body = parse(z.object({ eta: z.string().optional(), delayReason: z.string().max(500).optional(), carrier: z.string().max(120).optional(), containerRef: z.string().max(60).optional() }), req.body);
  res.json(patchShipment(req, req.params.ref, body));
}));

r.get('/:ref/documents/:id', h(async (req, res) => {
  const s = shipmentDetail(req, req.params.ref);
  const a = get("SELECT * FROM attachments WHERE id = ? AND entity = 'shipment' AND entity_id = ?", req.params.id, s.id);
  if (!a) throw notFound('Document not found.');
  sendStored(res, a, req.query.inline === '1');
}));

export default r;
