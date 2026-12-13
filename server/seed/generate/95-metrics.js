// Materialise monthly KPI values into metrics_monthly (plan §2: "metrics_monthly is filled by the seed from those
// same rows", so the Cube seam INT-003 holds). Every value comes from services/kpi.js — the single source of formulas.
// Runs after the operational generators (10–80); tolerates empty tables.
import { all, run, tx } from '../../src/db.js';

const upsert = r => run(`INSERT OR REPLACE INTO metrics_monthly (month, market_code, dim, dim_value, metric, value, weight, source) VALUES (?,?,?,?,?,?,?,'computed')`,
  r.month, r.market_code, r.dim, r.dim_value, r.metric, r.value, r.weight);
import { monthlyMetrics, resetProductCache } from '../../src/services/kpi.js';
import { complianceCoverage } from '../../src/lib/compliance.js';
import { HISTORY_FROM, AS_AT } from '../world.js';

export async function generate() {
  resetProductCache();
  const markets = all('SELECT code FROM markets WHERE active = 1 ORDER BY sort').map(m => m.code);
  const known = new Set(all('SELECT metric FROM kpi_definitions').map(r => r.metric));
  const fromMonth = HISTORY_FROM.slice(0, 7); const toMonth = AS_AT.slice(0, 7);
  let n = 0;
  const put = (market, dim, dimValue, rows) => {
    for (const r of rows) {
      if (!known.has(r.metric)) continue;
      upsert({ month: r.month, market_code: market, dim, dim_value: dimValue, metric: r.metric, value: r.value, weight: r.weight });
      n++;
    }
  };
  tx(() => {
    run("DELETE FROM metrics_monthly WHERE source = 'computed'");
    // All markets and each market
    put('ALL', 'all', '', monthlyMetrics({ markets, fromMonth, toMonth }));
    for (const m of markets) put(m, 'all', '', monthlyMetrics({ markets: [m], fromMonth, toMonth }));
    // Volume / sustainability by material group and by store zone (all markets)
    const volumeOnly = rows => rows.filter(r => ['spend', 'units', 'weight', 'co2e', 'recycled', 'recyclability', 'certified_fibre'].includes(r.metric));
    for (const mg of ['paper_board', 'plastic', 'compostable', 'wood', 'other'])
      put('ALL', 'material_group', mg, volumeOnly(monthlyMetrics({ markets, fromMonth, toMonth, keep: (_r, p) => p.material_group === mg, includeOrders: false, includeQuality: false })));
    for (const z of all('SELECT id FROM zones ORDER BY sort').map(z => z.id))
      put('ALL', 'zone', z, volumeOnly(monthlyMetrics({ markets, fromMonth, toMonth, keep: (_r, p) => p.zone_id === z, includeOrders: false, includeQuality: false })));
    // Compliance coverage is point-in-time: as-at month only
    const c = complianceCoverage();
    if (c.required) { upsert({ month: toMonth, market_code: 'ALL', dim: 'all', dim_value: '', metric: 'compliance', value: Math.round(c.pct * 100) / 100, weight: c.required }); n++; }
  });
  console.log(`  metrics_monthly: ${n} rows`);
}
