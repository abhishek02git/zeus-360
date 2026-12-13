// Sustainability & PPWR (spec 4.9, 6.5.7). Section access: every role (SECTIONS.sustainability).
import { Router } from 'express';
import { h, sendExport, notFound } from '../lib/http.js';
import { requirePermission } from '../auth/auth.js';
import { overview, productProfile } from '../services/sustainability/overview.js';
import { GENERATORS } from '../services/sustainability/reports.js';
import { audit } from '../lib/activity.js';

export const mountPath = '/sustainability';
const r = Router();
r.use(requirePermission('section.sustainability'));

r.get('/overview', h(async (req, res) => res.json(overview(req))));
r.get('/', h(async (req, res) => res.json(overview(req))));

r.get('/products', h(async (req, res) => {
  const { summary, rows, period } = productProfile(req);
  if (req.query.format) {
    const yn = v => (v === true ? 'Yes' : v === false ? 'No' : 'To confirm');
    const fib = v => (v === 'na' ? '–' : v === 'none' ? 'None' : v ?? 'To confirm');
    return sendExport(res, req.query.format, `product-sustainability-profile-${period.from}-${period.to}`, [
      { key: 'sku', label: 'SKU' }, { key: 'name', label: 'Product' }, { key: 'zoneId', label: 'Store zone' }, { key: 'materialGroupLabel', label: 'Material group' },
      { key: 'material', label: 'Material' }, { key: 'recycledPct', label: 'Recycled content %' }, { key: 'weightG', label: 'Weight (g)' },
      { key: 'recyclableText', label: 'Recyclable' }, { key: 'recyclingStream', label: 'Recycling stream' }, { key: 'fibreText', label: 'FSC/PEFC' },
      { key: 'ppwrStatus', label: 'PPWR status' }, { key: 'co2ePer1000', label: 'kg CO2e per 1,000' }, { key: 'annualUnits', label: `Units (${period.from} to ${period.to})` },
      { key: 'annualTonnes', label: 'Weight (t)' },
    ], rows.map(x => ({ ...x, recyclableText: yn(x.recyclable), fibreText: fib(x.fibreCert) })));
  }
  res.json({ summary, items: rows, total: rows.length, page: 1, pageSize: rows.length, meta: { period } });
}));

r.get('/reports/:generator', h(async (req, res) => {
  const gen = GENERATORS[req.params.generator];
  if (!gen) throw notFound('No such report.');
  const { wb, filename } = await gen(req);
  audit(req, 'download', 'sustainability_report', req.params.generator, filename);
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}.xlsx"`);
  await wb.xlsx.write(res); res.end();
}));

export default r;
