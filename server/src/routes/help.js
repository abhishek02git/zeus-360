// Help (spec 4.20 GEN-010): Zeus contacts from settings, KPI definitions, portal version.
import { Router } from 'express';
import { all } from '../db.js';
import { h } from '../lib/http.js';
import { seesCommercial } from '../lib/scope.js';
import { SETTINGS } from '../services/platform/admin.js';

export const mountPath = '/help';
const r = Router();

r.get('/', h(async (req, res) => {
  const values = Object.fromEntries(all('SELECT key, value FROM settings').map(s => [s.key, s.value]));
  const def = Object.fromEntries(SETTINGS.flatMap(g => g.items).map(i => [i.key, i.default]));
  const v = k => values[k] ?? def[k] ?? null;
  const contacts = [
    { key: 'am', role: 'Key Account Manager', name: v('contact.am.name'), email: v('contact.am.email'), phone: v('contact.am.phone'), topics: 'Orders, pricing, samples, artwork, QBRs' },
    { key: 'qa', role: 'QA & Regulatory Manager', name: v('contact.qa.name'), email: v('contact.qa.email'), phone: v('contact.qa.phone'), topics: 'Specifications, testing, complaints, compliance documents' },
    { key: 'cs', role: 'Customer Service', name: v('contact.cs.name'), email: v('contact.cs.email'), phone: v('contact.cs.phone'), topics: 'Deliveries, order changes, urgent supply issues' },
  ];
  const kpis = all('SELECT metric, name, unit, pillar, good_direction, target, target_op, definition, method, commercial FROM kpi_definitions ORDER BY pillar, metric')
    .filter(k => !k.commercial || seesCommercial(req))
    .map(k => ({ metric: k.metric, name: k.name, unit: k.unit, pillar: k.pillar, goodDirection: k.good_direction, target: k.target, targetOp: k.target_op, definition: k.definition, method: k.method }));
  res.json({ contacts, supportEmail: v('portal.support_email'), emergencyPhone: v('portal.emergency_phone'), kpis,
    version: v('portal.version') || '1.0.0', environment: v('portal.environment'), asAt: v('portal.as_at') });
}));

export default r;
