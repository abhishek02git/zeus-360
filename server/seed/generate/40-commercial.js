// Commercial: price history (2025 list → 2026 agreed −2% → notices), agreements, price notices + lines, savings
// (annual and delivered values computed from delivered volumes and the same prices used on the order lines).
import { tx, all, get } from '../../src/db.js';
import * as H from './_helpers.js';

export async function generate(ctx) {
  tx(() => {
    const notices = priceNotices(ctx);
    priceHistory(ctx, notices);
    agreements(ctx);
    savings(ctx);
  });
}

function priceNotices(ctx) {
  const U = ctx.userIds; const pr = ctx.pricing;
  const P = ctx.products;
  const bagSkus = ctx.world.PRODUCTS.filter(p => p.cat === 'bags' && p.mg === 'paper_board').map(p => p.sku);
  const cutlery = ['CK-CUT-FRK', 'CK-CUT-KNF', 'CK-CUT-SPN', 'CK-STI-UW', 'CK-STI-SW'];
  const defs = [
    { ref: 'PN-2026-001', title: 'Foil-lined hot food bags — aluminium index adjustment', status: 'effective', effective: pr.PN1_EFFECTIVE, issued: '2026-01-26',
      ack: [U.clara, '2026-02-03'], reason: 'Aluminium foil index (LME-linked supplier index) up 11% since the 2026 price agreement; contract clause 7.3 allows a pass-through above a 5% index movement. Change limited to +4.0%.',
      lines: pr.HF.map(s => [s, pr.jan2026(s), P[s].priceMinor]) },
    { ref: 'PN-2026-002', title: 'Wooden cutlery and stirrers — birch supply cost', status: 'acknowledged', effective: '2027-01-01', issued: '2026-10-15',
      ack: [U.clara, '2026-10-27'], reason: 'FSC birch log prices up 9% year on year in the Baltic supply region; sub-supplier price increase effective 1 Jan 2027. Pass-through +2.5%.',
      lines: cutlery.map(s => [s, P[s].priceMinor, Math.round(P[s].priceMinor * 1.025)]) },
    { ref: 'PN-2026-003', title: 'Paper bags — kraft paper index', status: 'issued', effective: '2027-02-15', issued: '2026-12-08', ack: null,
      reason: 'Kraft paper index up 8.5% over two consecutive quarters (Q3–Q4 2026); framework agreement clause 7.3. Proposed pass-through +3.8% on paper bags; 60 days notice.',
      lines: bagSkus.map(s => [s, P[s].priceMinor, Math.round(P[s].priceMinor * 1.038)]) },
  ];
  const out = {};
  for (const d of defs) {
    const id = H.ins('price_notices', { ref: d.ref, title: d.title, reason: d.reason, effective: d.effective, short_notice: 0, short_notice_note: null, status: d.status, revision: 1,
      issued_at: H.ts(d.issued, 10), acknowledged_by: d.ack ? d.ack[0] : null, acknowledged_at: d.ack ? H.ts(d.ack[1], 14) : null, withdrawn_reason: null,
      created_by: U.conor, created_at: H.ts(H.addDays(d.issued, -5), 9), updated_at: H.ts(d.status === 'effective' ? d.effective : d.ack ? d.ack[1] : d.issued, 14) });
    for (const [sku, o, n] of d.lines) H.ins('price_notice_lines', { notice_id: id, product_id: P[sku].id, old_minor: o, new_minor: n, currency: 'EUR' });
    const ev = (from, to, date, user, comment = null) => H.ins('events', { entity: 'price_notice', entity_id: id, kind: 'status', from_status: from, to_status: to, comment, user_id: user, created_at: date });
    ev(null, 'draft', H.ts(H.addDays(d.issued, -5), 9), U.conor);
    ev('draft', 'issued', H.ts(d.issued, 10), U.conor);
    if (d.ack) ev('issued', 'acknowledged', H.ts(d.ack[1], 14), d.ack[0], 'Receipt acknowledged.');
    if (d.status === 'effective') ev('acknowledged', 'effective', H.ts(d.effective, 0), null, 'Effective date reached; price list updated.');
    out[d.ref] = id;
  }
  H.ins('comments', { entity: 'price_notice', entity_id: out['PN-2026-003'], user_id: U.conor, internal: 0,
    body: 'Index data for Q3 and Q4 attached in the notice pack. Happy to walk through it at the Q4 QBR on 21 Jan.', created_at: H.ts('2026-12-08', 10, 20) });
  ctx.notices = out;
  return out;
}

function priceHistory(ctx, notices) {
  const pr = ctx.pricing; const U = ctx.userIds;
  for (const wp of ctx.world.PRODUCTS) {
    const p = ctx.products[wp.sku];
    const p25 = pr.p2025(wp.sku), j26 = pr.jan2026(wp.sku);
    H.ins('price_history', { product_id: p.id, market_code: null, effective: '2025-01-01', price_minor: p25, currency: 'EUR', change_pct: null, reason: '2025 price list (framework supply agreement)',
      notice_id: null, created_by: U.conor, created_at: H.ts('2024-11-29', 10), source: 'seed' });
    H.ins('price_history', { product_id: p.id, market_code: null, effective: '2026-01-01', price_minor: j26, currency: 'EUR', change_pct: H.round((j26 / p25 - 1) * 100, 1),
      reason: '2026 agreed price (annual review: −2.0% across the range)', notice_id: null, created_by: U.conor, created_at: H.ts('2025-11-28', 10), source: 'seed' });
    if (pr.HF.includes(wp.sku))
      H.ins('price_history', { product_id: p.id, market_code: null, effective: pr.PN1_EFFECTIVE, price_minor: p.priceMinor, currency: 'EUR', change_pct: H.round((p.priceMinor / j26 - 1) * 100, 1),
        reason: 'Aluminium index adjustment', notice_id: notices['PN-2026-001'], created_by: U.conor, created_at: H.ts(pr.PN1_EFFECTIVE, 0), source: 'seed' });
  }
}

function agreements(ctx) {
  const annual = get(`SELECT SUM(l.cases_delivered * l.price_minor) AS v FROM order_lines l JOIN orders o ON o.id = l.order_id
    WHERE o.status IN ('delivered','closed') AND o.delivered_date BETWEEN ? AND ?`, H.addDays(ctx.asAt, -364), ctx.asAt).v;
  const SL = { availability: '≥ 98.0%', otif: '≥ 98.5%', quality: '≥ 99.5%' };
  const defs = [
    { title: 'Framework supply agreement', kind: 'supply', scope: { markets: 'All 7 markets', range: 'Full Circle K packaging range' }, start: '2025-01-01', end: '2027-12-31', notice: 180, value: annual,
      terms: { paymentTerms: '60 days end of month', incoterm: 'DDP wholesaler (via Zeus DCs)', priceReview: 'Annual, effective 1 January; raw-material index clause 7.3 (kraft, cupboard, PS/PET, aluminium, birch) with 60 days notice', serviceLevels: SL, liability: 'Standard Zeus terms, capped at annual contract value' },
      notes: 'Two-year extension option to be discussed at the Q2 2027 QBR.' },
    { title: 'Stockholding agreement', kind: 'service_level', scope: { markets: 'All 7 markets', sites: 'Zeus DC Dublin, Zeus Nordic DC' }, start: '2025-01-01', end: '2027-12-31', notice: 90, value: null,
      terms: { stockCover: 'Ring-fenced stock per market: 8–12 weeks cover at Zeus DCs', obsolescence: 'Circle K buys back stock of discontinued Circle K-printed items up to 12 weeks cover', reporting: 'Weekly stock and cover by market in Zeus 360', serviceLevels: SL } },
    { title: 'Artwork & print agreement', kind: 'service_level', scope: { markets: 'All 7 markets', range: 'Printed items (cups, sleeves, bags, pockets, wraps)' }, start: '2025-03-01', end: '2028-02-29', notice: 90, value: null,
      terms: { artworkOwnership: 'Circle K owns brand artwork; Zeus owns print tooling', approval: 'Circle K approves each artwork version in Zeus 360 before plate making', leadTime: 'New artwork to first delivery: 6 weeks' } },
    { title: 'Sustainability addendum', kind: 'supply', scope: { markets: 'All 7 markets', range: 'Full range' }, start: '2026-01-01', end: '2027-12-31', notice: 90, value: null,
      terms: { goal: 'Reduce packaging material by 10% by 2028 (baseline: prior year)', recycledContent: 'Plastic items to reach ≥ 30% recycled content by 2028', reporting: 'Quarterly tonnage, CO₂e and EPR data in Zeus 360; annual sustainability report' } },
  ];
  ctx.agreements = {};
  for (const d of defs) {
    ctx.agreements[d.title] = H.ins('agreements', { title: d.title, kind: d.kind, scope: JSON.stringify(d.scope), start_date: d.start, end_date: d.end, notice_days: d.notice,
      status: 'active', value_minor: d.value, currency: 'EUR', terms: JSON.stringify(d.terms), notes: d.notes || null, document_id: null,
      created_at: H.ts(H.addDays(d.start, -30), 9), updated_at: H.ts(H.addDays(d.start, -2), 9) });
  }
}

function savings(ctx) {
  const U = ctx.userIds; const pr = ctx.pricing; const W = ctx.world;
  const AS_AT = ctx.asAt; const from12 = H.addDays(AS_AT, -364);
  const lines = all(`SELECT p.sku, o.delivered_date AS d, l.cases_delivered AS c, l.price_minor AS price, p.case_qty AS cq
    FROM order_lines l JOIN orders o ON o.id = l.order_id JOIN products p ON p.id = l.product_id
    WHERE o.status IN ('delivered','closed') AND o.delivered_date BETWEEN ? AND ?`, from12, AS_AT);
  const ytd = l => l.d >= '2026-01-01';
  // Price agreement: (2025 price − price paid) × cases
  const priceSave = rows => H.sum(rows, l => (pr.p2025(l.sku) - l.price) * l.c);
  // Lightweighting: board saved × board cost (as initiatives)
  const BOARD = 1450, KRAFT = 1180;
  const wSave = (skus, eurT) => rows => H.sum(rows.filter(l => skus.includes(l.sku)), l => l.c * l.cq * (W.PRIOR_WEIGHT[l.sku] - ctx.products[l.sku].w) / 1e6 * eurT * 100);
  const cups = ['CK-CUP-08', 'CK-CUP-12', 'CK-CUP-16', 'CK-CUP-20', 'CK-CUP-04SW'];
  const trays = ['CK-TRY-FOOD', 'CK-BOX-LID'];
  const bags = ['CK-BAG-CAR', 'CK-BAG-OWN'];
  // rPET: EPR eco-modulation benefit on recycled plastic tonnes (€ per tonne)
  const rpet = Object.keys(W.PRIOR_RECYCLED);
  const rSave = rows => H.sum(rows.filter(l => rpet.includes(l.sku)), l => { const p = ctx.products[l.sku]; return l.c * l.cq * p.w / 1e6 * (p.rc - W.PRIOR_RECYCLED[l.sku]) / 100 * 380 * 100; });
  // Logistics: consolidated Nordic road loads (factory → Nordic DC) — €640 per load avoided, 1 load avoided per 2 departures
  const loads = all(`SELECT departed FROM shipments s JOIN sites o ON o.id = s.origin_site_id JOIN sites d ON d.id = s.dest_id
    WHERE s.dest_type = 'warehouse' AND d.code = 'WH-NORD' AND s.mode = 'road' AND s.departed BETWEEN ? AND ?`, from12, AS_AT);
  const logi = rows => rows.length * 0.5 * 640 * 100;
  const defs = [
    { title: 'Price agreement 2026 (−2.0%)', kind: 'volume_rebate', skus: [], f: priceSave, start: '2026-01-01', owner: U.conor, agreed: [U.clara, '2026-04-21'] },
    { title: 'Coffee cup lightweighting', kind: 'specification', skus: cups, f: wSave(cups, BOARD), start: '2026-01-12', owner: U.conor, init: 'cups', agreed: [U.clara, '2026-04-21'] },
    { title: 'Hot food tray and box board reduction', kind: 'specification', skus: trays, f: wSave(trays, BOARD), start: '2026-03-02', owner: U.conor, init: 'trays', agreed: [U.clara, '2026-07-22'] },
    { title: 'Carrier bag downgauging', kind: 'specification', skus: bags, f: wSave(bags, KRAFT), start: '2026-02-16', owner: U.conor, init: 'bags', agreed: null },
    { title: 'rPET adoption — EPR fee eco-modulation', kind: 'material', skus: rpet, f: rSave, start: '2026-01-05', owner: U.marta, init: 'rpet', agreed: null },
    { title: 'Nordic DC full-load consolidation', kind: 'logistics', skus: [], f: null, logistics: true, start: '2026-01-05', owner: U.conor, agreed: [U.clara, '2026-10-20'] },
  ];
  ctx.savings = {};
  for (const d of defs) {
    const annual = Math.round(d.logistics ? logi(loads) : d.f(lines));
    const delivered = Math.round(d.logistics ? logi(loads.filter(l => l.departed >= '2026-01-01')) : d.f(lines.filter(ytd)));
    ctx.savings[d.title] = H.ins('savings', { title: d.title, kind: d.kind, products: JSON.stringify(d.skus), annual_minor: annual, delivered_minor: delivered, currency: 'EUR',
      status: 'delivered', start_date: d.start, owner_id: d.owner, initiative_id: d.init ? ctx.initiatives[d.init] : null, npd_project_id: null,
      agreed_by: d.agreed ? d.agreed[0] : null, agreed_at: d.agreed ? H.ts(d.agreed[1], 15) : null, created_at: H.ts(H.addDays(d.start, -20), 9), updated_at: H.ts('2026-12-01', 9) });
  }
  // A pipeline item not yet delivered
  ctx.savings.hf = H.ins('savings', { title: 'Hot food bag mono-material change-over', kind: 'material', products: JSON.stringify(['CK-BAG-HF-L', 'CK-BAG-HF-S']),
    annual_minor: 4100000, delivered_minor: 0, currency: 'EUR', status: 'approved', start_date: '2027-02-01', owner_id: U.conor, initiative_id: null, npd_project_id: null,
    agreed_by: null, agreed_at: null, created_at: H.ts('2026-11-20', 9), updated_at: H.ts('2026-11-20', 9) });
}
