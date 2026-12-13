// Executive Dashboard API (spec 4.3, 6.5.3). GET /executive returns every widget; sub-paths return one.
import { Router } from 'express';
import { h, notFound } from '../lib/http.js';
import { requirePermission } from '../auth/auth.js';
import { filtersFromReq } from '../services/kpi.js';
import { scorecard, health, marketScorecard, spendSavings, sustainabilityTarget, risks, comingUp, performanceSeries } from '../services/supply/executive.js';

export const mountPath = '/executive';
const r = Router();
r.use(requirePermission('section.executive'));

const safe = fn => { try { return fn(); } catch (e) { console.error('[executive]', e); return { error: { code: 'internal_error', message: 'This card could not be loaded.' } }; } };
const PARTS = {
  scorecard: (req, f) => scorecard(req, f), health: (req, f) => health(req, f), 'market-scorecard': (req, f) => marketScorecard(req, f),
  'spend-savings': (req, f) => spendSavings(req, f), sustainability: (_req, f) => sustainabilityTarget(f), risks: (req, f) => risks(req, f),
  'coming-up': (req, f) => comingUp(req, f, Number(req.query.days) || 120),
  performance: (req, f) => ['availability', 'otif', 'quality'].map(m => performanceSeries(f, m)),
};

r.get('/', h(async (req, res) => {
  const f = filtersFromReq(req);
  const out = {};
  for (const [k, fn] of Object.entries(PARTS)) out[k.replace(/-(\w)/g, (_, c) => c.toUpperCase())] = safe(() => fn(req, f));
  out.meta = { range: f.range, markets: f.markets, market: f.singleMarket, commercial: f.commercial };
  res.json(out);
}));
r.get('/:part', h(async (req, res) => {
  const fn = PARTS[req.params.part];
  if (!fn) throw notFound('No such Executive widget.');
  if (req.params.part === 'spend-savings' && !filtersFromReq(req).commercial) throw notFound('No such Executive widget.');
  res.json(fn(req, filtersFromReq(req)));
}));

export default r;
