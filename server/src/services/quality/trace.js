// Traceability (Zeus Trace, spec 4.6.4 / CAT-047..049, OQ-09): batch-level trace across the supply chain.
// One search over batch codes, material lots, shipments, orders and complaints; overview of coverage and batches that need attention.
import { all, get } from '../../db.js';
import { dateRange } from '../../lib/http.js';
import { marketFilter } from '../../lib/scope.js';
import { batchScope, isZeusReq, marketName } from './common.js';
import { BATCH_SELECT, batchRow } from './manufacturing.js';

const inQ = arr => arr.map(() => '?').join(',');

/** Where each batch went: markets and cases delivered to wholesalers (within the user's market scope). */
function reach(req, ids) {
  const out = new Map(ids.map(id => [id, { markets: [], deliveredCases: 0, firstDelivered: null, lastDelivered: null }]));
  if (!ids.length) return out;
  const { markets } = marketFilter(req);
  if (!markets.length) return out;
  const rows = all(`SELECT si.batch_id, s.market_code, SUM(si.cases) cases, MIN(s.arrived) first, MAX(s.arrived) last
    FROM shipment_items si JOIN shipments s ON s.id = si.shipment_id
    WHERE si.batch_id IN (${inQ(ids)}) AND s.dest_type = 'wholesaler' AND s.market_code IN (${inQ(markets)})
    GROUP BY si.batch_id, s.market_code ORDER BY cases DESC`, ...ids, ...markets);
  for (const r of rows) {
    const o = out.get(r.batch_id);
    o.markets.push({ code: r.market_code, name: marketName(r.market_code), cases: r.cases });
    o.deliveredCases += r.cases;
    if (r.first && (!o.firstDelivered || r.first < o.firstDelivered)) o.firstDelivered = r.first;
    if (r.last && (!o.lastDelivered || r.last > o.lastDelivered)) o.lastDelivered = r.last;
  }
  return out;
}

function batchesWithReach(req, ids) {
  ids = [...new Set(ids.filter(Boolean))];
  if (!ids.length) return [];
  const sc = batchScope(req);
  const rows = all(`${BATCH_SELECT} WHERE b.id IN (${inQ(ids)}) AND ${sc.sql} ORDER BY b.produced DESC, b.id DESC`, ...ids, ...sc.params);
  const rc = reach(req, rows.map(r => r.id));
  return rows.map(b => ({ ...batchRow(b), materialLot: b.material_lot, ...rc.get(b.id) }));
}

/** Adds the cases of each batch inside the searched shipment or order, largest first. */
const withContext = (bs, per) => {
  const m = Object.fromEntries(per.map(x => [x.batch_id, x.cases]));
  return bs.map(b => ({ ...b, contextCases: m[b.id] || 0 })).sort((a, b) => b.contextCases - a.contextCases);
};

const days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

export function traceOverview(req) {
  const r = dateRange(req.query);
  const sc = batchScope(req);
  const { markets } = marketFilter(req);
  const mk = markets.length ? markets : ['__none__'];

  // Coverage: cases delivered to wholesalers in the period that carry a batch code.
  const cov = get(`SELECT SUM(si.cases) total, SUM(CASE WHEN si.batch_id IS NOT NULL THEN si.cases ELSE 0 END) traced, COUNT(DISTINCT s.id) shipments
    FROM shipment_items si JOIN shipments s ON s.id = si.shipment_id
    WHERE s.dest_type = 'wholesaler' AND s.market_code IN (${inQ(mk)}) AND s.arrived >= ? AND s.arrived <= ?`, ...mk, r.dayFrom, r.dayTo);

  const produced = all(`${BATCH_SELECT} WHERE b.produced >= ? AND b.produced <= ? AND ${sc.sql}`, r.dayFrom, r.dayTo, ...sc.params);
  const rc = reach(req, produced.map(b => b.id));
  const lead = produced.map(b => rc.get(b.id).firstDelivered && days(b.produced, rc.get(b.id).firstDelivered)).filter(v => v != null && v >= 0).sort((a, b) => a - b);
  const median = lead.length ? lead[Math.floor(lead.length / 2)] : null;

  // Needs attention: on hold or rejected batches, and batches cited by an open complaint.
  const zeus = isZeusReq(req);
  const held = all(`SELECT b.id FROM batches b WHERE b.result IN ('on_hold','rejected') AND ${sc.sql}`, ...sc.params).map(x => x.id);
  const cited = all(`SELECT c.batch_id id, c.ref, c.status FROM complaints c WHERE c.batch_id IS NOT NULL AND c.status NOT IN ('draft','closed','not_justified')
    AND c.market_code IN (${inQ(mk)}) ${zeus ? '' : 'AND (c.internal = 0 OR c.shared = 1)'}`, ...mk);
  const citedBy = {};
  for (const c of cited) (citedBy[c.id] = citedBy[c.id] || []).push(c.ref);
  const attention = batchesWithReach(req, [...held, ...Object.keys(citedBy).map(Number)])
    .map(b => ({ ...b, complaints: citedBy[b.id] || [], reason: b.result !== 'released' ? (b.result === 'on_hold' ? 'On hold' : 'Rejected') : 'Open complaint' }));

  const recent = all(`${BATCH_SELECT} WHERE ${sc.sql} AND EXISTS (SELECT 1 FROM shipment_items si JOIN shipments s ON s.id = si.shipment_id
      WHERE si.batch_id = b.id AND s.dest_type = 'wholesaler' AND s.market_code IN (${inQ(mk)}))
    ORDER BY b.produced DESC, b.id DESC LIMIT 12`, ...sc.params, ...mk);
  const rr = reach(req, recent.map(b => b.id));

  return {
    period: { from: r.dayFrom, to: r.dayTo },
    kpis: {
      coverage: { traced: cov.traced || 0, total: cov.total || 0, pct: cov.total ? (cov.traced / cov.total) * 100 : null, shipments: cov.shipments || 0 },
      batches: produced.length,
      deliveredBatches: produced.filter(b => rc.get(b.id).deliveredCases > 0).length,
      medianDaysToMarket: median,
      attention: attention.length,
    },
    attention,
    recent: recent.map(b => ({ ...batchRow(b), materialLot: b.material_lot, ...rr.get(b.id) })),
  };
}

/** Find what a code refers to and the batches behind it. */
export function traceSearch(req, raw) {
  const q = String(raw || '').trim();
  if (q.length < 3) return { query: q, matches: [] };
  const { markets } = marketFilter(req);
  const mk = markets.length ? markets : ['__none__'];
  const zeus = isZeusReq(req);
  const sc = batchScope(req);
  const matches = [];

  const batches = all(`SELECT b.id FROM batches b WHERE (b.batch = ? COLLATE NOCASE OR b.batch LIKE ?) AND ${sc.sql} ORDER BY b.batch = ? COLLATE NOCASE DESC, b.produced DESC LIMIT 10`, q, `${q}%`, q, ...sc.params);
  if (batches.length) matches.push({ kind: 'batch', label: batches.length === 1 ? 'Batch' : 'Batches', ref: q, batches: batchesWithReach(req, batches.map(x => x.id)) });

  const lots = all(`SELECT b.id, b.material_lot, b.material_supplier FROM batches b WHERE b.material_lot = ? COLLATE NOCASE AND ${sc.sql}`, q, ...sc.params);
  if (lots.length) matches.push({ kind: 'material_lot', label: 'Material lot', ref: lots[0].material_lot, detail: lots[0].material_supplier, batches: batchesWithReach(req, lots.map(x => x.id)) });

  const ship = get('SELECT * FROM shipments WHERE ref = ? COLLATE NOCASE', q);
  if (ship && (ship.dest_type !== 'wholesaler' || mk.includes(ship.market_code))) {
    const per = all('SELECT batch_id, SUM(cases) cases FROM shipment_items WHERE shipment_id = ? GROUP BY batch_id', ship.id);
    const bs = withContext(batchesWithReach(req, per.map(x => x.batch_id)), per);
    if (bs.length) matches.push({ kind: 'shipment', label: 'Shipment', ref: ship.ref, link: `/supply-chain/shipments/${encodeURIComponent(ship.ref)}`, detail: ship.market_code ? marketName(ship.market_code) : 'To Zeus warehouse', batches: bs });
  }

  const ord = get('SELECT o.*, w.name wholesaler FROM orders o LEFT JOIN wholesalers w ON w.id = o.wholesaler_id WHERE o.ref = ? COLLATE NOCASE', q);
  if (ord && mk.includes(ord.market_code)) {
    const per = all('SELECT si.batch_id, SUM(si.cases) cases FROM order_shipments x JOIN shipment_items si ON si.shipment_id = x.shipment_id WHERE x.order_id = ? GROUP BY si.batch_id', ord.id);
    matches.push({ kind: 'order', label: 'Order', ref: ord.ref, link: `/supply-chain/orders/${encodeURIComponent(ord.ref)}`, detail: [ord.wholesaler, marketName(ord.market_code)].filter(Boolean).join(' · '), batches: withContext(batchesWithReach(req, per.map(x => x.batch_id)), per) });
  }

  const cmp = get(`SELECT * FROM complaints WHERE ref = ? COLLATE NOCASE AND status <> 'draft' ${zeus ? '' : 'AND (internal = 0 OR shared = 1)'}`, q);
  if (cmp && mk.includes(cmp.market_code)) {
    matches.push({ kind: 'complaint', label: 'Complaint', ref: cmp.ref, link: `/complaints/${encodeURIComponent(cmp.ref)}`, detail: marketName(cmp.market_code), batches: batchesWithReach(req, [cmp.batch_id]) });
  }
  return { query: q, matches };
}
