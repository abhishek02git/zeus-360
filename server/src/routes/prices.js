// Price list and history (spec 4.10.2, 6.5.8).
import { Router } from 'express';
import { h, list, sendExport, today } from '../lib/http.js';
import { requirePermission } from '../auth/auth.js';
import { audit } from '../lib/activity.js';
import { listPrices, priceHistory, EXPORT_COLUMNS } from '../services/commercial/prices.js';
import { CONFIDENTIAL } from '../services/commercial/common.js';
import { applyDueNotices } from '../services/commercial/notices.js';

export const mountPath = '/prices';
const r = Router();
r.use(requirePermission('commercial.view'));

r.get('/', h(async (req, res) => {
  applyDueNotices();
  const fmt = req.query.format;
  if (fmt === 'csv' || fmt === 'xlsx') {
    const { items } = listPrices(req, { all: true });
    audit(req, 'export', 'price_list', null, `Exported price list (${items.length} rows, ${fmt})`);
    const who = `${req.user.first_name} ${req.user.last_name}`;
    // "Commercial – confidential" header and footer rows (COM-013).
    const banner = (text) => Object.fromEntries(EXPORT_COLUMNS.map((c, i) => [c.key, i === 0 ? text : null]));
    const rows = [banner(`${CONFIDENTIAL} · Exported ${today()} by ${who}`), ...items, banner(CONFIDENTIAL)];
    return sendExport(res, fmt, `zeus360-price-list-${today()}`, EXPORT_COLUMNS, rows);
  }
  const { items, total, pg, currencies } = listPrices(req);
  res.json(list(items, total, pg, { currencies }));
}));

r.get('/:sku/history', h(async (req, res) => { applyDueNotices(); res.json(priceHistory(req, req.params.sku)); }));

export default r;
