// Supply simulation (plan §5–6): weekly wholesaler replenishment orders, factory → DC and DC → wholesaler shipments,
// production batches (FIFO through DC stock, so Zeus Trace works), stock at the as-at date, monthly usage.
// Everything is derived from the drivers in world.js; nothing is typed in.
import { tx } from '../../src/db.js';
import * as H from './_helpers.js';

const SIM_START = '2024-12-02';        // first factory departures; DC opening stock (Monday)
const FIRST_DELIVERY = '2025-01-01';   // wholesaler deliveries (and consumption) from here
const ORDER_LEAD = 14;                 // order date → requested delivery (days)

// Wholesaler ordering pattern: delivery weekday (0=Sun) and DC → wholesaler transit in working days.
const WS_CFG = {
  'W-IE':   { dow: 1, transit: 1, mode: 'road', po: n => `EFD-45${H.pad(n, 6)}` },
  'W-NO':   { dow: 3, transit: 2, mode: 'road', po: n => `FG-PO-${H.pad(n, 5)}`, customs: true },
  'W-SE':   { dow: 4, transit: 1, mode: 'road', po: n => `NE-${H.pad(n, 6)}` },
  'W-DK':   { dow: 5, transit: 1, mode: 'road', po: n => `OFS-${H.pad(n, 5)}` },
  'W-PL1':  { dow: 1, transit: 3, mode: 'road', po: n => `WH/ZAM/${H.pad(n, 5)}` },
  'W-PL2':  { dow: 1, transit: 3, mode: 'road', po: n => `KL-ZAM-${H.pad(n, 5)}` },
  'W-BALT': { dow: 1, transit: 3, mode: 'road', po: n => `BRS-${H.pad(n, 5)}` },
  'W-OTH':  { dow: 4, transit: 4, mode: 'sea',  po: n => `NFS-${H.pad(n, 6)}` },
};

// Factory → DC lanes: weekly departure weekday, planned transit days.
const LANES = [
  { site: 'MFG-A', dc: 'WH-NORD', mode: 'road', dow: 4, transit: 6,  carrier: 'Contract haulier — road/ferry (PL → SE)' },
  { site: 'MFG-C', dc: 'WH-NORD', mode: 'road', dow: 1, transit: 4,  carrier: 'Contract haulier — road/ferry (LT → SE)' },
  { site: 'MFG-B', dc: 'WH-NORD', mode: 'sea',  dow: 5, transit: 17, carrier: 'Short-sea container service (PT → SE)' },
  { site: 'MFG-A', dc: 'WH-DUB',  mode: 'sea',  dow: 3, transit: 19, carrier: 'Container service via hub port (PL → IE)' },
  { site: 'MFG-B', dc: 'WH-DUB',  mode: 'sea',  dow: 3, transit: 9,  carrier: 'Short-sea container service (PT → IE)' },
  { site: 'MFG-C', dc: 'WH-DUB',  mode: 'sea',  dow: 4, transit: 16, carrier: 'Container service via hub port (LT → IE)' },
];

// The Home story (plan §6.3): Site A line rebuild limits CK-CUP-12 for Ireland; the catch-up shipment is delayed 3 days.
const IE_CONSTRAINT = { sku: 'CK-CUP-12', market: 'IE', from: '2026-09-23', to: '2026-11-18', coverWeeks: 0.15 };
const DELAYED = { site: 'MFG-A', dc: 'WH-DUB', depart: '2026-11-25', days: 3,
  reason: 'Container rolled to the next feeder sailing at the transhipment port (vessel schedule change). New ETA 17 Dec 2026.' };
const HOLD = { sku: 'CK-LID-1220', producedFrom: '2026-07-27', holdDate: '2026-12-01',
  reason: 'Lid fit: rim diameter at upper tolerance; lid lift reported on 12 oz cups in NO and SE. Retained stock quarantined pending investigation.' };
const REJECT = { sku: 'CK-BAG-BB', producedFrom: '2026-08-01',
  reason: 'Bottom seam strength below specification on 3 of 13 samples (glue applicator fault). Batch scrapped; replacement run produced.' };

const SHORT_REASONS = ['Allocation: production schedule at the making site', 'Damaged cases written off at the DC',
  'Pallet rounding agreed with wholesaler', 'Stock on QC hold at the DC', 'Reduced at wholesaler request (stock count)'];
const LATE_REASONS = ['Vehicle breakdown en route; delivered next working day', 'Ferry cancellation (weather); delivered next working day',
  'Wholesaler goods-in closed at arrival; rebooked next day'];
const DELAY_REASONS = ['Port congestion at the discharge port', 'Vessel schedule change at the transhipment port',
  'Ferry cancellation (weather)', 'Customs documentation query', 'Haulier capacity shortfall; loaded next day'];
const SITE_LINES = {
  'MFG-A': ['Cup line 1', 'Cup line 2', 'Cup line 3', 'Cup line 4', 'Cup line 5', 'Sleeve line 1'],
  'MFG-B': ['Thermoformer TF-1', 'Thermoformer TF-2', 'Thermoformer TF-3', 'Injection IM-4'],
  'MFG-C': ['Bag line BL-1', 'Bag line BL-2', 'Pocket line PL-1', 'Sheeting S-1', 'Fibre & wood consolidation'],
};
const SHIFTS = ['A (06–14)', 'B (14–22)', 'C (22–06)'];

export async function generate(ctx) {
  const R = ctx.rand.fork(10);
  tx(() => { const sim = simulate(ctx, R); persist(ctx, R, sim); });
  if (process.env.SEED_DEBUG) console.log('  supply:', JSON.stringify({ ...ctx.supply, quarantined: undefined }));
}

// ───────────────────────────── pricing (shared with 40-commercial via ctx.pricing) ─────────────────────────────
function makePricing(ctx) {
  const W = ctx.world;
  const HF = ['CK-BAG-HF-L', 'CK-BAG-HF-S'];
  const PN1_EFFECTIVE = '2026-04-01', PN1_PCT = 4.0;
  const jan2026 = sku => HF.includes(sku) ? Math.round(ctx.products[sku].priceMinor / (1 + PN1_PCT / 100)) : ctx.products[sku].priceMinor;
  const p2025 = sku => Math.round(jan2026(sku) / W.YOY.price);
  const priceFor = (sku, date) => date < '2026-01-01' ? p2025(sku) : (HF.includes(sku) && date < PN1_EFFECTIVE ? jan2026(sku) : ctx.products[sku].priceMinor);
  return { priceFor, p2025, jan2026, HF, PN1_EFFECTIVE, PN1_PCT };
}

// ───────────────────────────── simulation ─────────────────────────────
function simulate(ctx, R) {
  const W = ctx.world, AS_AT = ctx.asAt;
  const pricing = ctx.pricing = makePricing(ctx);
  const products = W.PRODUCTS.map(p => ctx.products[p.sku]);
  const market = Object.fromEntries(W.MARKETS.map(m => [m.code, m]));
  const wsList = W.WHOLESALERS.map(w => ({ ...w, ...WS_CFG[w.key], market: w.markets[0], shareOf: w.share[w.markets[0]], id: ctx.wholesalers[w.key].id }));
  const dcMarkets = { 'WH-DUB': W.MARKETS.filter(m => m.dc === 'WH-DUB').map(m => m.code), 'WH-NORD': W.MARKETS.filter(m => m.dc === 'WH-NORD').map(m => m.code) };

  // Expected weekly units for a market (no noise). Year factor: 2025 rows ÷ YOY.volume.
  const yearF = d => (d < '2026-01-01' ? 1 / W.YOY.volume : 1);
  const expUnits = (p, mk, d) => p.d * W.DEMAND_SCALE * market[mk].sites * market[mk].demandIndex * W.SEASON[p.s][H.monthIdx(d)] * yearF(d);
  const expCases = (p, mk, d) => expUnits(p, mk, d) / p.cq;

  // ── batches (production plan, FIFO allocation) ──
  const annualCases = Object.fromEntries(products.map(p => [p.sku, W.MARKETS.reduce((a, m) => a + expCases(p, m.code, '2026-06-15') * 52, 0)]));
  const runsPerYear = sku => Math.max(2, Math.min(16, Math.round(2 + annualCases[sku] / 1800)));
  const batches = [];                       // {key, sku, site, produced, qty, remaining, result, reason}
  const openBatch = {};                     // sku → current batch with remaining
  const lastProduced = {};
  let holdBatch = null, rejectBatch = null;
  const newBatch = (p, needBy, extra = {}) => {
    let produced = H.addDays(needBy, -R.int(3, 9));
    if (lastProduced[p.sku] && produced <= lastProduced[p.sku]) produced = H.addDays(lastProduced[p.sku], 1);
    produced = H.prevWorkday(produced);
    if (lastProduced[p.sku] && produced <= lastProduced[p.sku]) produced = H.addDays(lastProduced[p.sku], 1);
    lastProduced[p.sku] = produced;
    const lines = SITE_LINES[p.site];
    const run = Math.round(annualCases[p.sku] / runsPerYear(p.sku) * R.float(0.85, 1.15));
    const b = { key: batches.length, sku: p.sku, site: p.site, produced, qty: Math.max(run, 4), remaining: 0, result: 'released', reason: null,
      line: lines[(p.sku.length + p.sku.charCodeAt(4)) % lines.length], shift: R.pick(SHIFTS), ...extra };
    b.remaining = b.qty;
    batches.push(b);
    return b;
  };
  const take = (p, qty, needBy) => {             // → [{b, cases}]
    const out = [];
    while (qty > 0) {
      let b = openBatch[p.sku];
      if (!b || b.remaining <= 0) {
        if (p.sku === REJECT.sku && !rejectBatch && needBy >= REJECT.producedFrom) {
          rejectBatch = newBatch(p, H.addDays(needBy, -8), { result: 'rejected', reason: REJECT.reason });
          rejectBatch.remaining = 0;               // never shipped
        }
        b = openBatch[p.sku] = newBatch(p, needBy);
        if (p.sku === HOLD.sku && !holdBatch && b.produced >= HOLD.producedFrom) { holdBatch = b; }
      }
      const c = Math.min(qty, b.remaining);
      b.remaining -= c; qty -= c; out.push({ b, cases: c });
    }
    return out;
  };

  // ── DC stock: lots per dc|market|sku ──
  const lots = {};                                // key → [{b, cases}]
  const lk = (dc, mk, sku) => `${dc}|${mk}|${sku}`;
  const onHand = k => H.sum(lots[k] || [], l => l.cases);
  const target = {};                              // DC target cover weeks per key
  for (const [dc, mks] of Object.entries(dcMarkets)) for (const mk of mks) for (const p of products) {
    const k = lk(dc, mk, p.sku);
    target[k] = R.float(8.6, 11.2);
    const lane = LANES.find(l => l.site === p.site && l.dc === dc);
    const open = Math.round(expCases(p, mk, SIM_START) * (target[k] + lane.transit / 7));
    lots[k] = open > 0 ? take(p, open, H.addDays(SIM_START, -R.int(5, 40))) : [];
  }

  // ── wholesaler slots (weekly deliveries) ──
  const slots = [];                               // all order slots, by order date
  for (const w of wsList) {
    for (let d = H.onOrAfterDow(FIRST_DELIVERY, w.dow); H.addDays(d, -ORDER_LEAD) <= AS_AT; d = H.addDays(d, 7)) {
      const delivery = H.prevWorkday(d);
      const orderDate = H.prevWorkday(H.addDays(d, -ORDER_LEAD));
      slots.push({ w, nominal: d, delivery, orderDate, dispatch: H.addWorkdays(delivery, -w.transit) });
    }
  }
  slots.sort((a, b) => a.orderDate.localeCompare(b.orderDate) || a.w.key.localeCompare(b.w.key));

  const wsState = {};                             // key|sku → {carry, delivered, consumed (cases)}
  const wsS = (w, sku) => (wsState[`${w.key}|${sku}`] ||= { carry: 0, delivered: 0, cons: [], init: 0 });
  for (const w of wsList) for (const p of products) {
    const s = wsS(w, p.sku); s.coverInit = R.float(1.2, 2.6); s.init = s.coverInit * expCases(p, w.market, FIRST_DELIVERY) * w.shareOf;
  }

  // ── build orders at their order date; dispatch / deliver by date ──
  const orders = [];
  const byDispatch = {}, byOrderDate = {};
  for (const s of slots) (byOrderDate[s.orderDate] ||= []).push(s);
  const factoryShipments = [], wsShipments = [];
  const inTransit = [];                           // factory shipments not yet arrived
  const quarantined = {};
  let poSeq = 1000;

  const portalUser = mk => mk === 'IE' ? (R.chance(0.6) ? ctx.userIds.aoife : ctx.userIds.clara) : mk === 'NO' ? (R.chance(0.6) ? ctx.userIds.olav : ctx.userIds.clara) : ctx.userIds.clara;

  for (let day = SIM_START; day < AS_AT; day = H.addDays(day, 1)) {
    // 1. factory arrivals at DC
    for (let i = inTransit.length - 1; i >= 0; i--) {
      const sh = inTransit[i];
      if (sh.arrived === day) {
        for (const a of sh.alloc) (lots[lk(sh.dc, a.mk, a.sku)] ||= []).push({ b: a.b, cases: a.cases });
        inTransit.splice(i, 1);
      }
    }
    // 2. quarantine of the on-hold batch
    if (day === HOLD.holdDate && holdBatch) {
      for (const k of Object.keys(lots)) {
        if (!k.endsWith('|' + HOLD.sku)) continue;
        const q = H.sum(lots[k].filter(l => l.b === holdBatch), l => l.cases);
        if (q) { quarantined[k.split('|')[0]] = (quarantined[k.split('|')[0]] || 0) + q; lots[k] = lots[k].filter(l => l.b !== holdBatch); }
      }
    }
    // 3. DC dispatches to wholesalers
    for (const o of byDispatch[day] || []) dispatchOrder(o, day);
    // 4. factory departures
    for (const lane of LANES) {
      if (H.dow(day) !== lane.dow || H.isHoliday(day)) continue;
      departLane(lane, day);
    }
    // 5. orders placed today
    for (const s of byOrderDate[day] || []) placeOrder(s);
  }
  // Orders placed on the as-at date itself (none dispatch before as-at)
  for (const s of byOrderDate[AS_AT] || []) placeOrder(s);

  function placeOrder(s) {
    const w = s.w;
    const lines = [];
    for (const p of products) {
      const st = wsS(w, p.sku);
      const units = expUnits(p, w.market, s.nominal) * w.shareOf * R.noise(0.06);
      const cases = units / p.cq;
      st.cons.push({ start: s.nominal, cases });                    // consumption in the delivery week
      const need = cases + st.carry;
      const thr = 2;
      if (need >= thr) {
        const qty = Math.ceil(need);
        st.carry = need - qty;
        lines.push({ p, cases: qty, confirmed: null, delivered: null, reason: null, items: [] });
      } else st.carry = need;
    }
    const portal = s.orderDate >= '2025-03-01' && R.chance(0.07);
    const o = { slot: s, w, market: w.market, orderDate: s.orderDate, requested: s.delivery, promised: s.delivery, dispatch: s.dispatch,
      delivered: null, lines, origin: portal ? 'portal' : 'zeus_cs', createdBy: portal ? portalUser(w.market) : null, po: w.po(++poSeq),
      fail: null, notes: null };
    // OTIF failures: about 1 order in 120, only in settled history
    if (s.delivery < '2026-12-01' && R.chance(0.0075)) o.fail = R.chance(0.6) ? 'late' : 'short';
    if (o.fail === 'late') { o.delivered = H.addWorkdays(s.delivery, 1); o.notes = R.pick(LATE_REASONS); }
    else o.delivered = s.delivery;
    orders.push(o);
    (byDispatch[o.dispatch] ||= []).push(o);
  }

  function dispatchOrder(o, day) {
    const dc = market[o.market].dc;
    for (const l of o.lines) {
      const k = lk(dc, o.market, l.p.sku);
      const avail = Math.floor(onHand(k));
      let conf = Math.min(l.cases, avail);
      if (conf < l.cases) l.reason = o.market === IE_CONSTRAINT.market && l.p.sku === IE_CONSTRAINT.sku
        ? 'Allocation: Site A line 3 rebuild — CK-CUP-12 output limited; balance on the next delivery'
        : (l.p.sku === HOLD.sku && day >= HOLD.holdDate ? 'Stock on QC hold at the DC (batch quarantined)' : 'Allocation: stock at the DC');
      else if (R.chance(0.021) && l.cases >= 2) { conf = l.cases - Math.max(1, Math.round(l.cases * R.float(0.35, 0.9))); l.reason = R.pick(SHORT_REASONS); }
      l.confirmed = conf;
      // pick FIFO
      let left = conf; const q = lots[k] || [];
      while (left > 0 && q.length) {
        const lot = q[0]; const c = Math.min(left, lot.cases);
        l.items.push({ b: lot.b, cases: c }); lot.cases -= c; left -= c;
        if (lot.cases <= 1e-9) q.shift();
      }
      l.delivered = conf;
      wsS(o.w, l.p.sku).carry += l.cases - conf;     // back-order the shortfall on the next order
    }
    if (o.fail === 'short') {
      const cand = o.lines.filter(l => l.delivered >= 4);
      if (cand.length) {
        const l = R.pick(cand); const lost = R.int(1, Math.min(6, Math.floor(l.delivered / 3)));
        l.delivered -= lost; l.reason = `${lost} case${lost > 1 ? 's' : ''} damaged in transit — refused at goods-in; credit note issued`;
        // remove from the picked items (damaged goods do not reach the wholesaler)
        let r = lost; for (const it of l.items) { const c = Math.min(r, it.cases); it.cases -= c; r -= c; if (!r) break; }
        l.items = l.items.filter(it => it.cases > 0);
        o.notes = `Short delivered: ${l.p.sku} ${lost} case${lost > 1 ? 's' : ''} damaged in transit and refused at goods-in; credit note issued.`;
      } else o.fail = null;
    }
    o.dispatched = day;
    const delivered = o.delivered;
    if (delivered < AS_AT) for (const l of o.lines) wsS(o.w, l.p.sku).delivered += l.delivered;
    wsShipments.push({ order: o, departed: day, arrival: delivered, dc });
  }

  function departLane(lane, day) {
    const sitesProducts = products.filter(p => p.site === lane.site);
    const alloc = [];
    const late = day < '2026-11-01' && R.chance(0.04);
    const noise = day < '2026-11-01' ? R.int(-1, 1) : 0;
    let plannedArrival = H.addDays(day, lane.transit + noise);
    let arrived = plannedArrival, delayed = 0, reason = null;
    if (lane.site === DELAYED.site && lane.dc === DELAYED.dc && day === DELAYED.depart) { arrived = H.addDays(plannedArrival, DELAYED.days); delayed = 1; reason = DELAYED.reason; }
    else if (late) { arrived = H.addDays(plannedArrival, R.int(2, 4)); delayed = 1; reason = R.pick(DELAY_REASONS); }
    const lookAhead = H.addDays(day, lane.transit + 21);
    for (const p of sitesProducts) {
      for (const mk of dcMarkets[lane.dc]) {
        const k = lk(lane.dc, mk, p.sku);
        const fc = expCases(p, mk, lookAhead);
        const pos = onHand(k) + H.sum(inTransit.filter(s => s.dc === lane.dc), s => H.sum(s.alloc.filter(a => a.mk === mk && a.sku === p.sku), a => a.cases));
        let cover = target[k];
        const constrained = p.sku === IE_CONSTRAINT.sku && mk === IE_CONSTRAINT.market && day >= IE_CONSTRAINT.from && day <= IE_CONSTRAINT.to;
        if (constrained) cover = IE_CONSTRAINT.coverWeeks;
        const S = (cover + lane.transit / 7 + 1) * fc;
        let q = Math.ceil(S - pos);
        if (q < Math.max(1, 0.25 * fc) && !constrained) continue;
        if (q <= 0) continue;
        for (const part of take(p, q, day)) alloc.push({ mk, sku: p.sku, b: part.b, cases: part.cases });
      }
    }
    if (!alloc.length) return;
    const sh = { lane, dc: lane.dc, site: lane.site, departed: day, plannedArrival, arrived, delayed, reason, alloc };
    factoryShipments.push(sh);
    inTransit.push(sh);
  }

  // ── stock at as-at ──
  const daysInto = (start) => Math.max(0, Math.min(7, H.diffDays(AS_AT, start)));
  const usage8 = (w, sku) => {                      // mean weekly consumption (cases) over the last 8 completed slots
    const cons = wsS(w, sku).cons.filter(c => c.start < AS_AT).slice(-8);
    return cons.length ? H.sum(cons, c => c.cases) / cons.length : 0;
  };
  const wsStock = {};
  for (const w of wsList) for (const p of products) {
    const st = wsS(w, p.sku);
    const consumed = H.sum(st.cons.filter(c => c.start < AS_AT), c => c.cases * daysInto(c.start) / 7);
    wsStock[`${w.key}|${p.sku}`] = { delta: st.delivered - consumed, init: st.init, usage: usage8(w, p.sku) };
  }
  // CK-CUP-12 / IE: solve the wholesaler's opening stock so the market total lands on the story (≈ 6 days of cover).
  {
    const w = wsList.find(x => x.market === IE_CONSTRAINT.market);
    const k = `${w.key}|${IE_CONSTRAINT.sku}`;
    const dcCases = onHand(lk(market.IE.dc, 'IE', IE_CONSTRAINT.sku));
    const usage = wsStock[k].usage;
    const want = usage * 6.4 / 7;                    // total cases at as-at ⇒ floor(cover) = 6 days
    const init = want - dcCases - wsStock[k].delta;
    wsStock[k].init = init;
    ctx.storyCheck = { dcCases, usage, init, initWeeks: init / usage, delta: wsStock[k].delta };
  }

  return { wsState, products, wsList, dcMarkets, orders, factoryShipments, wsShipments, inTransit, lots, onHand, lk, wsStock, batches, holdBatch, rejectBatch,
    quarantined, expUnits, expCases, market };
}

// ───────────────────────────── persistence ─────────────────────────────
function persist(ctx, R, sim) {
  const AS_AT = ctx.asAt, W = ctx.world;
  const { priceFor } = ctx.pricing;
  const U = ctx.userIds;
  const siteId = code => ctx.sites[code].id;
  const at0 = H.ts(AS_AT, 6, 0);

  // ── batches ──
  const seq = {};
  const sortedBatches = [...sim.batches].sort((a, b) => a.produced.localeCompare(b.produced) || a.key - b.key);
  for (const b of sortedBatches) {
    const letter = b.site.slice(-1);
    const yy = b.produced.slice(2, 4);
    const sk = letter + yy;
    seq[sk] = (seq[sk] || 1000) + R.int(1, 6);       // site sequence also carries other customers' batches
    b.code = `${letter}${yy}-${seq[sk]}`;
    const released = b.result === 'rejected' ? null : H.ts(H.addWorkdays(b.produced, R.int(1, 2)), R.int(8, 16), R.int(0, 59));
    b.id = H.ins('batches', { batch: b.code, product_id: ctx.products[b.sku].id, site_id: siteId(b.site), line: b.line, shift: b.shift,
      produced: b.produced, qty_cases: b.qty, result: b === sim.holdBatch ? 'on_hold' : b.result,
      result_reason: b === sim.holdBatch ? HOLD.reason : b.reason, released_at: released,
      created_at: H.ts(b.produced, 18), updated_at: b === sim.holdBatch ? H.ts(HOLD.holdDate, 10) : (released || H.ts(b.produced, 18)) });
  }

  // ── orders ──
  const ordSeq = {};
  const ref = (prefix, date, seqs) => { const y = H.year(date); seqs[y] = (seqs[y] || 0) + 1; return `${prefix}-${y}-${H.pad(seqs[y])}`; };
  const allOrders = [...sim.orders];

  // Open-order statuses at as-at (spec §5.2)
  const open = allOrders.filter(o => o.delivered > AS_AT || !o.dispatched);
  const portalSubmit = ['W-IE', 'W-PL1', 'W-PL2', 'W-BALT'];
  for (const o of open) {
    if (o.dispatched && o.dispatched <= AS_AT) { o.status = 'dispatched'; continue; }
    const age = H.diffDays(AS_AT, o.orderDate);
    if (age <= 2 && portalSubmit.includes(o.w.key)) { o.status = 'submitted'; o.origin = 'portal'; o.createdBy = o.market === 'IE' ? U.aoife : U.clara; }
    else o.status = 'confirmed';
  }
  // two orders with made-to-order lines; one on hold
  const conf = open.filter(o => o.status === 'confirmed').sort((a, b) => a.requested.localeCompare(b.requested));
  for (const o of conf.filter(o => ['W-SE', 'W-DK'].includes(o.w.key)).slice(0, 2)) { o.status = 'in_production'; o.notes = 'Printed lines made to order at the making site; DC stock covers the balance.'; }
  const holdO = conf.find(o => o.w.key === 'W-BALT' && o.status === 'confirmed');
  if (holdO) { holdO.status = 'on_hold'; holdO.prior = 'confirmed'; holdO.hold = 'Wholesaler stocktake and racking works at Kaunas DC 17–19 Dec; delivery to be re-planned with the wholesaler.'; }
  // Open orders: confirmed quantities are what the DC can cover (submitted ones are not confirmed yet)
  for (const o of open) {
    if (o.status === 'dispatched') continue;
    for (const l of o.lines) {
      if (o.status === 'submitted') { l.confirmed = null; l.delivered = null; continue; }
      const k = sim.lk(sim.market[o.market].dc, o.market, l.p.sku);
      const avail = Math.floor(sim.onHand(k));
      l.confirmed = Math.min(l.cases, avail);
      if (l.confirmed < l.cases) l.reason = l.p.sku === IE_CONSTRAINT.sku ? 'Allocation: balance follows on SHP arriving 17 Dec (delayed)' : 'Allocation: stock at the DC';
      l.delivered = null;
    }
    if (o.status === 'submitted') o.promised = null;
  }

  // Extra portal records: an urgent top-up for the low-stock line, plus a few cancelled / rejected requests in history.
  const ieW = sim.wsList.find(w => w.key === 'W-IE');
  const cup12 = sim.products.find(p => p.sku === 'CK-CUP-12');
  const lid1220 = sim.products.find(p => p.sku === 'CK-LID-1220');
  const ieUsage = Math.round(sim.wsStock[`W-IE|CK-CUP-12`].usage);
  allOrders.push({ w: ieW, market: 'IE', orderDate: AS_AT, requested: H.addWorkdays(AS_AT, 2), promised: null, origin: 'portal', createdBy: U.aoife,
    status: 'submitted', urgent: 1, po: 'CK-IE-REQ-0412', lines: [{ p: cup12, cases: Math.max(20, Math.round(ieUsage * 0.8 / 10) * 10), items: [] }, { p: lid1220, cases: 20, items: [] }],
    notes: 'Urgent top-up: 12oz cups at about 6 days cover in Ireland. Please expedite from the delayed Site A shipment due at Dublin DC on 17 Dec.', createdAt: H.ts(AS_AT, 8, 12) });
  const extras = [
    { key: 'W-NO', date: '2025-06-10', status: 'cancelled', by: U.olav, note: 'Duplicate of the weekly order placed by the wholesaler; cancelled by requester.' },
    { key: 'W-IE', date: '2025-11-04', status: 'rejected', by: U.aoife, reject: 'Requested delivery date before the standard lead time and stock was already on the weekly order; lines added to ORD weekly delivery instead.' },
    { key: 'W-SE', date: '2026-03-17', status: 'cancelled', by: U.clara, note: 'Store refit postponed; request withdrawn before confirmation.' },
    { key: 'W-DK', date: '2026-09-08', status: 'rejected', by: U.clara, reject: 'Below minimum order quantity for the products requested (MOQ 10 cases per line); combined with the next weekly order.' },
  ];
  for (const e of extras) {
    const w = sim.wsList.find(x => x.key === e.key);
    const pick = R.shuffle(sim.products.filter(p => p.d >= 40)).slice(0, R.int(2, 4));
    allOrders.push({ w, market: w.market, orderDate: e.date, requested: H.addDays(e.date, 10), promised: null, origin: 'portal', createdBy: e.by, status: e.status,
      po: `CK-${w.market}-REQ-${H.pad(R.int(100, 399), 4)}`, lines: pick.map(p => ({ p, cases: R.int(4, 30), items: [] })), notes: e.note || null, reject: e.reject || null });
  }

  allOrders.sort((a, b) => a.orderDate.localeCompare(b.orderDate) || a.w.key.localeCompare(b.w.key));
  const orderStats = { delivered: 0, otif: 0, lines: 0, linesFull: 0 };
  for (const o of allOrders) {
    if (!o.status) o.status = H.diffDays(AS_AT, o.delivered) > 14 ? 'closed' : 'delivered';
    const isDone = ['delivered', 'closed'].includes(o.status);
    o.ref = ref('ORD', o.orderDate, ordSeq);
    const valueLines = o.lines.map(l => ({ ...l, price: priceFor(l.p.sku, o.requested) }));
    const value = H.sum(valueLines, l => (isDone ? l.delivered : (l.confirmed ?? l.cases)) * l.price);
    const amended = o.lines.some(l => l.confirmed != null && l.confirmed < l.cases) ? 1 : 0;
    const onTime = isDone ? (o.delivered <= o.promised ? 1 : 0) : null;
    const inFull = isDone ? (o.lines.every(l => l.delivered >= l.confirmed) ? 1 : 0) : null;
    if (isDone) { orderStats.delivered++; if (onTime && inFull) orderStats.otif++; for (const l of o.lines) { orderStats.lines++; if (l.delivered >= l.cases) orderStats.linesFull++; } }
    const created = o.createdAt || H.ts(o.orderDate, R.int(7, 15), R.int(0, 59));
    const confirmedAt = ['submitted', 'cancelled', 'rejected'].includes(o.status) ? null : H.addWorkdays(o.orderDate, o.origin === 'portal' ? 1 : 0);
    o.confirmedAt = confirmedAt;
    o.id = H.ins('orders', {
      ref: o.ref, po_number: o.po, market_code: o.market, wholesaler_id: o.w.id, origin: o.origin, status: o.status,
      prior_status: o.prior || null, hold_reason: o.hold || null, reject_reason: o.reject || null,
      order_date: o.orderDate, requested_date: o.requested, promised_date: ['submitted', 'cancelled', 'rejected'].includes(o.status) ? null : o.promised,
      dispatched_date: o.dispatched && o.dispatched <= AS_AT ? o.dispatched : null, delivered_date: isDone ? o.delivered : null,
      urgent: o.urgent || 0, delivery_address: `${o.w.name}, Goods-in, ${o.w.city}`, notes: o.notes || null, currency: 'EUR', value_minor: value,
      on_time: onTime, in_full: inFull, amended, amendment_ack: amended && o.origin === 'portal' && isDone ? 'accepted' : null,
      created_by: o.createdBy || null, zeus_contact: U.conor, created_at: created,
      updated_at: isDone ? H.ts(o.delivered, 16) : (o.dispatched && o.dispatched <= AS_AT ? H.ts(o.dispatched, 14) : (confirmedAt ? H.ts(confirmedAt, 11) : created)),
      source: 'seed', external_id: o.origin === 'zeus_cs' ? `SO-${H.pad(60000 + allOrders.indexOf(o), 6)}` : null,
    });
    for (const l of valueLines) {
      l.id = H.ins('order_lines', { order_id: o.id, product_id: l.p.id, cases: l.cases, cases_confirmed: l.confirmed ?? null,
        cases_delivered: isDone ? l.delivered : null, price_minor: l.price, amend_reason: l.reason || null });
    }
  }

  // ── shipments: collect, sort by departure, number, insert ──
  const shipments = [];
  for (const s of sim.factoryShipments) shipments.push({ kind: 'factory', ...s });
  for (const s of sim.wsShipments) if (s.departed <= AS_AT) shipments.push({ kind: 'ws', ...s });
  shipments.sort((a, b) => a.departed.localeCompare(b.departed) || (a.kind === b.kind ? 0 : a.kind === 'factory' ? -1 : 1));
  const shpSeq = {};
  let inTransitCount = 0, inTransitCases = 0;
  const ppl = sku => ctx.products[sku].ppl;
  for (const s of shipments) {
    s.ref = ref('SHP', s.departed, shpSeq);
    if (s.kind === 'factory') {
      const items = {};
      for (const a of s.alloc) { const k = `${a.sku}|${a.b.key}`; (items[k] ||= { sku: a.sku, b: a.b, cases: 0 }).cases += a.cases; }
      const its = Object.values(items);
      const cases = H.sum(its, i => i.cases);
      const pallets = H.sum(Object.entries(its.reduce((m, i) => (m[i.sku] = (m[i.sku] || 0) + i.cases, m), {})), ([sku, c]) => Math.ceil(c / ppl(sku)));
      const enRoute = s.arrived > AS_AT;
      if (enRoute) { inTransitCount++; inTransitCases += cases; }
      const status = enRoute ? 'in_transit' : 'delivered';
      const isSea = s.lane.mode === 'sea';
      s.id = H.ins('shipments', { ref: s.ref, origin_site_id: siteId(s.site), dest_type: 'warehouse', dest_id: siteId(s.dc), market_code: null,
        mode: s.lane.mode, carrier: s.lane.carrier, container_ref: isSea ? `ZPKU ${H.pad(R.int(100000, 999999), 6)}-${R.int(0, 9)}` : `TRL-${s.site.slice(-1)}${H.pad(R.int(1000, 9999))}`,
        status, delayed: s.delayed, delay_reason: s.reason, departed: s.departed, eta: s.arrived, eta_original: s.plannedArrival,
        arrived: enRoute ? null : s.arrived, cases, containers: isSea ? Math.max(1, Math.ceil(pallets / 24)) : null, pallets,
        created_at: H.ts(H.addDays(s.departed, -7), 9), updated_at: H.ts(enRoute ? (s.delayed ? '2026-12-12' : s.departed) : s.arrived, 15) });
      for (const i of its) H.ins('shipment_items', { shipment_id: s.id, product_id: ctx.products[i.sku].id, batch_id: i.b.id, cases: i.cases });
      const ms = [['booked', H.addDays(s.departed, -7), H.addDays(s.departed, -7)], ['departed', s.departed, s.departed]];
      if (isSea) ms.push(['at_port', H.addDays(s.delayed && enRoute ? s.arrived : s.plannedArrival, -1), enRoute ? null : H.addDays(s.arrived, -1)]);
      ms.push(['arrived', s.delayed && enRoute ? s.arrived : s.plannedArrival, enRoute ? null : s.arrived]);
      ms.push(['delivered', s.delayed && enRoute ? s.arrived : s.plannedArrival, enRoute ? null : s.arrived]);
      ms.forEach(([code, planned, actual], i) => H.ins('shipment_milestones', { shipment_id: s.id, code, planned, actual: actual && actual <= AS_AT ? actual : null,
        note: code === 'arrived' && s.delayed ? s.reason : null, sort: i + 1 }));
      s.cases = cases;
    } else {
      const o = s.order;
      const items = [];
      for (const l of o.lines) for (const it of l.items) items.push({ pid: l.p.id, sku: l.p.sku, b: it.b, cases: it.cases });
      const merged = {};
      for (const it of items) { const k = `${it.pid}|${it.b.key}`; (merged[k] ||= { ...it, cases: 0 }).cases += it.cases; }
      const its = Object.values(merged).filter(i => i.cases > 0);
      const cases = H.sum(its, i => i.cases);
      const pallets = Math.max(1, Math.ceil(H.sum(its, i => i.cases / ppl(i.sku))));
      const enRoute = s.arrival > AS_AT;
      if (enRoute) { inTransitCount++; inTransitCases += cases; }
      const cfg = WS_CFG[o.w.key];
      s.id = H.ins('shipments', { ref: s.ref, origin_site_id: siteId(s.dc), dest_type: 'wholesaler', dest_id: o.w.id, market_code: o.market,
        mode: cfg.mode, carrier: cfg.mode === 'sea' ? 'Ro-ro ferry service with contract haulier (IE → FI)' : 'Zeus contract haulier', container_ref: `VEH-${o.market}-${H.pad(R.int(100, 999), 3)}`,
        status: enRoute ? 'in_transit' : 'delivered', delayed: 0, delay_reason: o.fail === 'late' ? o.notes : null, departed: s.departed,
        eta: o.delivered, eta_original: o.promised, arrived: enRoute ? null : o.delivered, cases, containers: cfg.mode === 'sea' ? 1 : null, pallets,
        created_at: H.ts(o.confirmedAt || o.orderDate, 12), updated_at: H.ts(enRoute ? s.departed : o.delivered, 16) });
      for (const i of its) H.ins('shipment_items', { shipment_id: s.id, product_id: i.pid, batch_id: i.b.id, cases: i.cases });
      H.ins('order_shipments', { order_id: o.id, shipment_id: s.id });
      const ms = [['booked', o.confirmedAt, o.confirmedAt], ['departed', s.departed, s.departed]];
      if (cfg.customs) ms.push(['customs', H.addDays(s.departed, 1), H.addDays(s.departed, 1)]);
      ms.push(['delivered', o.promised, o.delivered]);
      ms.forEach(([code, planned, actual], i) => H.ins('shipment_milestones', { shipment_id: s.id, code, planned, actual: actual && actual <= AS_AT ? actual : null,
        note: code === 'delivered' && o.fail === 'late' ? o.notes : null, sort: i + 1 }));
    }
  }
  if (inTransitCount !== 12) throw new Error(`Expected exactly 12 shipments in transit at ${AS_AT}, got ${inTransitCount}`);

  // ── stock at as-at ──
  const stockAt = H.ts(AS_AT, 6, 0);
  let dcTotal = 0, wsTotal = 0;
  const usageByMkt = {};
  for (const w of sim.wsList) for (const p of sim.products) {
    const s = sim.wsStock[`${w.key}|${p.sku}`];
    const k = `${w.market}|${p.sku}`; usageByMkt[k] = (usageByMkt[k] || 0) + s.usage;
  }
  for (const [dc, mks] of Object.entries(sim.dcMarkets)) for (const mk of mks) for (const p of sim.products) {
    const cases = Math.max(0, Math.floor(sim.onHand(sim.lk(dc, mk, p.sku))));
    dcTotal += cases;
    H.ins('stock', { product_id: p.id, market_code: mk, location_type: 'warehouse', location_id: siteId(dc), cases,
      weekly_usage: Math.round(usageByMkt[`${mk}|${p.sku}`]), updated_at: stockAt, source: 'seed' });
  }
  for (const w of sim.wsList) for (const p of sim.products) {
    const s = sim.wsStock[`${w.key}|${p.sku}`];
    const cases = Math.max(0, Math.round(s.init + s.delta));
    wsTotal += cases;
    H.ins('stock', { product_id: p.id, market_code: w.market, location_type: 'wholesaler', location_id: w.id, cases,
      weekly_usage: Math.round(s.usage), updated_at: stockAt, source: 'seed' });
  }

  // ── usage_monthly: store consumption (units) by month — actual to the as-at date, forecast, prior year; 3 future months forecast-only ──
  const act = {};                                  // month|mk|pid → units consumed
  for (const w of sim.wsList) for (const p of sim.products) {
    for (const c of sim.wsState[`${w.key}|${p.sku}`].cons) {
      const perDay = c.cases * p.cq / 7;
      for (let i = 0; i < 7; i++) {
        const d = H.addDays(c.start, i);
        if (d >= AS_AT) break;
        const k = `${H.month(d)}|${w.market}|${p.id}`; act[k] = (act[k] || 0) + perDay;
      }
    }
  }
  const months = H.monthsBetween('2025-01', '2027-03');
  const curMonth = H.month(AS_AT);
  for (const mk of W.MARKETS.map(m => m.code)) {
    const totals = {};
    for (const m of months) {
      const future = m > curMonth;
      let ta = 0, tf = 0, tp = 0, anyPrior = false;
      for (const p of sim.products) {
        const a = future ? null : Math.round(act[`${m}|${mk}|${p.id}`] || 0);
        const daysIn = new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 0)).getUTCDate();
        const expMonth = Math.round(sim.expUnits(p, mk, `${m}-15`) * daysIn / 7);
        const f = future || m === curMonth ? Math.round(expMonth * R.noise(0.03)) : Math.round(a * R.noise(0.04));
        const pm = `${Number(m.slice(0, 4)) - 1}${m.slice(4)}`;
        const prior = pm >= '2025-01' ? Math.round(act[`${pm}|${mk}|${p.id}`] || 0) : null;
        H.ins('usage_monthly', { month: m, market_code: mk, product_id: p.id, wholesaler_id: 0, units_actual: a, units_forecast: f, units_prior: prior, source: 'seed' });
        ta += a || 0; tf += f; if (prior != null) { tp += prior; anyPrior = true; }
      }
      H.ins('usage_monthly', { month: m, market_code: mk, product_id: 0, wholesaler_id: 0, units_actual: future ? null : ta, units_forecast: tf, units_prior: anyPrior ? tp : null, source: 'seed' });
    }
  }

  // ── hand-offs for later generators ──
  const ieDc = Math.floor(sim.onHand(sim.lk('WH-DUB', 'IE', 'CK-CUP-12')));
  const ieWs = Math.round(sim.wsStock['W-IE|CK-CUP-12'].init + sim.wsStock['W-IE|CK-CUP-12'].delta);
  ctx.supply = {
    holdBatchId: sim.holdBatch?.id, holdBatchCode: sim.holdBatch?.code, holdDate: HOLD.holdDate, rejectBatchId: sim.rejectBatch?.id, rejectBatchCode: sim.rejectBatch?.code,
    delayedShipmentRef: shipments.find(s => s.kind === 'factory' && s.departed === DELAYED.depart && s.site === DELAYED.site && s.dc === DELAYED.dc)?.ref,
    inTransitCount, inTransitCases, dcTotal, wsTotal, quarantined: sim.quarantined,
    cup12IE: { dc: ieDc, ws: ieWs, usage: usageByMkt['IE|CK-CUP-12'], cover: Math.floor((ieDc + ieWs) / (usageByMkt['IE|CK-CUP-12'] / 7)) },
    orderStats, urgentOrderRef: allOrders.find(o => o.urgent)?.ref, storyCheck: ctx.storyCheck,
  };
}
