// Reference data for filters and forms (spec 6.5.3). Scoped to the user's markets.
import { Router } from 'express';
import { all, get } from '../db.js';
import { h, camel, json } from '../lib/http.js';
import { userMarkets } from '../lib/scope.js';
import { can } from '../auth/permissions.js';

export const mountPath = '/reference';
const r = Router();

r.use((_req, res, next) => { res.setHeader('Cache-Control', 'private, max-age=300'); next(); });

r.get('/', h(async (req, res) => {
  const scope = userMarkets(req.user);
  const markets = all('SELECT code, name, countries, sites, currency FROM markets WHERE active = 1 ORDER BY sort')
    .filter(m => scope.includes(m.code)).map(m => ({ ...camel(m), countries: json(m.countries, []) }));
  const wholesalers = all(`SELECT w.id, w.name, GROUP_CONCAT(wm.market_code) AS markets FROM wholesalers w
      JOIN wholesaler_markets wm ON wm.wholesaler_id = w.id WHERE w.active = 1 GROUP BY w.id ORDER BY w.name`)
    .map(w => ({ id: w.id, name: w.name, markets: w.markets.split(',') }))
    .filter(w => w.markets.some(m => scope.includes(m)));
  res.json({
    markets, wholesalers,
    zones: all('SELECT * FROM zones ORDER BY sort').map(camel),
    categories: all('SELECT id, name, shape_class, silhouette FROM product_categories ORDER BY sort').map(camel),
    families: all('SELECT * FROM families ORDER BY sort').map(camel),
    materialGroups: [
      { id: 'paper_board', name: 'Paper & Board' }, { id: 'plastic', name: 'Plastic (PP/PET/rPET)' },
      { id: 'compostable', name: 'Compostable (D2E)' }, { id: 'wood', name: 'Wood' }, { id: 'other', name: 'Other (Foil, etc.)' },
    ],
    sites: all('SELECT id, code, display_name AS name, kind, country, status FROM sites ORDER BY kind DESC, code').map(camel),
    docCategories: all('SELECT * FROM doc_categories ORDER BY sort').filter(c => !c.commercial || can(req.user, 'commercial.view')).map(camel),
    docTypes: all('SELECT * FROM doc_types ORDER BY category_id, priority').map(camel),
    testTypes: all('SELECT * FROM test_types ORDER BY sort').map(camel),
    regulations: all('SELECT id, code, short_name, name, status, status_label FROM regulations ORDER BY sort').map(camel),
    settings: Object.fromEntries(all("SELECT key, value FROM settings WHERE key LIKE 'portal.%' OR key LIKE 'kpi.%' OR key LIKE 'seed_notice.%'").map(s => [s.key, s.value])),
    asAt: get("SELECT value FROM settings WHERE key = 'portal.as_at'")?.value || new Date().toISOString().slice(0, 10),
  });
}));

export default r;
