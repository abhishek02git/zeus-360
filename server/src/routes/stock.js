// Stock API (spec SUP-030..037, 6.5.5): GET /stock?view=product|market&status&zone&q&sku + global filters (CSV/XLSX export),
// PATCH /stock (stock.edit), GET /stock/locations?sku=&market=.
import { Router } from 'express';
import { z } from 'zod';
import { h, parse, list, paging, sendExport, csvList } from '../lib/http.js';
import { requirePermission } from '../auth/auth.js';
import { audit } from '../lib/activity.js';
import { filtersFromReq } from '../services/kpi.js';
import { stockByProduct, stockByMarket, stockLines, stockFreshness, patchStock, STATUS_LABEL, coverSettings } from '../services/supply/stock.js';

export const mountPath = '/stock';
const r = Router();
r.use(requirePermission('section.supply_chain'));

r.get('/', h(async (req, res) => {
  const f = filtersFromReq(req);
  const view = req.query.view === 'market' ? 'market' : 'product';
  const opts = { zone: req.query.zone || null, q: req.query.q || null, sku: req.query.sku || null };
  const statuses = csvList(req.query.status);
  const lowWatch = req.query.chip === 'low_watch';
  const keep = s => (!statuses.length || statuses.includes(s)) && (!lowWatch || s === 'low' || s === 'watch');
  let rows;
  if (view === 'market') rows = stockByMarket(f, opts).filter(m => keep(m.status) || (lowWatch && (m.linesLow || m.linesWatch)));
  else {
    rows = stockByProduct(f, opts).filter(p => keep(p.status));
    const [sf, sd] = String(req.query.sort || 'daysCover:asc').split(':');
    const val = p => sf === 'sku' ? p.sku : sf === 'name' ? p.name : sf === 'cases' ? p.cases : sf === 'weeklyUsage' ? p.weeklyUsage : (Math.min(...p.lines.map(l => l.daysCover ?? 1e9)));
    rows.sort((a, b) => { const x = val(a), y = val(b); const c = typeof x === 'string' ? x.localeCompare(y) : x - y; return sd === 'desc' ? -c : c; });
  }
  const fr = stockFreshness();
  if (req.query.format === 'csv' || req.query.format === 'xlsx') {
    const lines = stockLines(f, opts).filter(l => keep(l.status));
    return sendExport(res, req.query.format, `zeus360-stock-${fr.asAt?.slice(0, 10) || 'export'}`, [
      { key: 'sku', label: 'SKU' }, { key: 'name', label: 'Product' }, { key: 'market', label: 'Market' }, { key: 'warehouseCases', label: 'Zeus DC cases' },
      { key: 'wholesalerCases', label: 'Wholesaler cases' }, { key: 'cases', label: 'Total cases' }, { key: 'weeklyUsage', label: 'Weekly usage (cases)' },
      { key: 'daysCover', label: 'Days of cover' }, { key: 'statusLabel', label: 'Status' }, { key: 'updatedAt', label: 'Last updated' },
    ], lines.map(l => ({ ...l, statusLabel: STATUS_LABEL[l.status] })));
  }
  const pg = paging(req.query, { defaultSize: 50, max: 200 });
  const page = rows.slice(pg.offset, pg.offset + pg.limit);
  res.json(list(page, rows.length, pg, { view, stockAsAt: fr.asAt, stale: fr.stale, ...coverSettings(), markets: f.markets }));
}));

r.get('/locations', h(async (req, res) => {
  const f = filtersFromReq(req);
  res.json(stockLines(f, { sku: req.query.sku || null }));
}));

const patchSchema = z.array(z.object({ sku: z.string(), market: z.string(), locationType: z.enum(['warehouse', 'wholesaler']), locationId: z.number().int(),
  cases: z.number().int().min(0).optional(), weeklyUsage: z.number().int().min(0).optional() })).min(1);
r.patch('/', requirePermission('stock.edit'), h(async (req, res) => {
  const items = parse(patchSchema, req.body);
  const updated = patchStock(items);
  audit(req, 'stock.update', 'stock', null, `${updated} stock rows updated`, null, items);
  res.json({ updated });
}));

export default r;
