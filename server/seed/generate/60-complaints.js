// Complaints & CAPA: complaints linked to real orders, batches (via shipment trace) and markets; root causes consistent with
// batch QC and with the OTIF exceptions in the order data. Quantities in cases so Quality Acceptance ≈ 99.8% (last 12 months).
import { tx, all, get, run } from '../../src/db.js';
import * as H from './_helpers.js';

const SLA = { critical: { ack: 0.5, inv: 5, close: 30 }, major: { ack: 1, inv: 10, close: 45 }, minor: { ack: 2, inv: 15, close: 60 } };

export async function generate(ctx) {
  const R = ctx.rand.fork(60);
  tx(() => build(ctx, R));
}

/** Delivered orders in a market that carried a product (optionally a given batch), with the batch from the shipment trace. */
function tracedDeliveries(market, productId, from, to, batchId = null) {
  return all(`SELECT o.id AS order_id, o.ref, o.delivered_date, o.wholesaler_id, si.batch_id, b.batch AS batch_code, b.defect_type, b.defects_ppm, si.cases
    FROM orders o JOIN order_shipments os ON os.order_id = o.id JOIN shipment_items si ON si.shipment_id = os.shipment_id AND si.product_id = ?
    JOIN batches b ON b.id = si.batch_id
    WHERE o.market_code = ? AND o.status IN ('delivered','closed') AND o.delivered_date BETWEEN ? AND ? ${batchId ? 'AND si.batch_id = ?' : ''}
    ORDER BY o.delivered_date`, productId, market, from, to, ...(batchId ? [batchId] : []));
}

function build(ctx, R) {
  const U = ctx.userIds; const AS_AT = ctx.asAt; const P = sku => ctx.products[sku];
  const bySkuId = Object.fromEntries(Object.values(ctx.products).map(p => [p.id, p]));
  const raiser = mk => mk === 'IE' ? U.aoife : mk === 'NO' ? U.olav : U.clara;
  const STORES = { IE: ['Circle K Naas Road', 'Circle K Cork Airport', 'Circle K Galway Tuam Road'], NO: ['Circle K Majorstuen', 'Circle K Lillestrøm', 'Circle K Bergen Danmarksplass'],
    SE: ['Circle K Kungens Kurva', 'Circle K Jönköping Ljungarum', 'Circle K Malmö Hyllie'], DK: ['Circle K Brøndby Strand', 'Circle K Aarhus Viby'],
    PL: ['Circle K Warszawa Puławska', 'Circle K Kraków Opolska'], BALT: ['Circle K Kaunas Savanoriai', 'Circle K Rīga Brīvības'], OTHER: ['Northstar motorway site Vantaa', 'Northstar motorway site Tampere'] };

  const specs = [];      // complaint definitions
  const from12 = H.addDays(AS_AT, -364);

  // 1. OTIF exceptions in the last 12 months → transit damage (short) and late delivery complaints
  const fails = all(`SELECT id, ref, market_code, wholesaler_id, delivered_date, promised_date, on_time, in_full, notes FROM orders
    WHERE status IN ('delivered','closed') AND (on_time = 0 OR in_full = 0) ORDER BY delivered_date`);
  for (const o of fails) {
    const line = o.in_full === 0 ? get(`SELECT l.product_id, l.cases_confirmed - l.cases_delivered AS lost, l.amend_reason FROM order_lines l WHERE l.order_id = ? AND l.cases_delivered < l.cases_confirmed`, o.id) : null;
    const anyLine = line || get('SELECT product_id FROM order_lines WHERE order_id = ? ORDER BY cases DESC LIMIT 1', o.id);
    const recent = o.delivered_date >= from12;
    if (!recent && R.chance(0.4)) continue;
    specs.push({ market: o.market_code, sku: bySkuId[anyLine.product_id].sku, orderId: o.id, orderRef: o.ref, raised: H.addWorkdays(o.delivered_date, R.int(0, 1)),
      ctype: line ? 'damage_in_transit' : 'short_or_late_delivery', severity: 'minor', qty: line ? line.lost : R.int(4, 12),
      desc: line ? `${line.lost} cases arrived crushed on the bottom layer of the pallet and were refused at goods-in. Delivery ${o.ref}.`
        : `Delivery ${o.ref} arrived a day after the promised date; stores ran short of some lines over the weekend.`,
      rc: 'transport', rootCause: line ? 'Pallet not stretch-wrapped to the base; load shifted on the ferry crossing.' : (o.notes || 'Carrier delay'),
      actions: line ? [['correction', 'Replacement cases sent on the next delivery and credit note issued.'], ['corrective', 'Base-wrap and corner boards mandatory on mixed pallets for ferry routes.'], ['preventive', 'Load-securing check added to the DC dispatch checklist.']]
        : [['correction', 'Missing lines covered from the wholesaler buffer; delivery confirmed next working day.'], ['corrective', 'Back-up carrier agreed for the lane.']],
      outcomes: line ? ['replacement', 'credit'] : ['information'], credit: !!line });
  }

  // 2. Lid-fit complaints on the on-hold CK-LID-1220 batch (NO, SE) — open
  const hold = get('SELECT id, batch FROM batches WHERE result = ? ', 'on_hold');
  const lid = P('CK-LID-1220');
  const noD = tracedDeliveries('NO', lid.id, '2026-10-01', '2026-11-27', hold.id);
  const seD = tracedDeliveries('SE', lid.id, '2026-10-01', '2026-12-09', hold.id);
  const lidCases = (rows, f) => Math.round(H.sum(rows, r => r.cases) * f);
  specs.push({ market: 'NO', sku: 'CK-LID-1220', orderId: noD.at(-1).order_id, orderRef: noD.at(-1).ref, batchId: hold.id, batchCode: hold.batch, raised: '2026-11-27', by: U.olav,
    ctype: 'quality_defect', severity: 'major', qty: Math.min(120, lidCases(noD, 0.3)), fixedQty: true, status: 'investigating',
    desc: `Lids lifting off 12oz cups when customers press the sip area; several spills reported at the coffee station in 6 Oslo stores. Case label batch ${hold.batch}. Stores have switched to the previous batch where available.`,
    containment: `Batch ${hold.batch} put on hold at the Nordic DC on 1 Dec; wholesalers asked to quarantine remaining cases; replacement stock from batch released before August allocated.`,
    rc: 'machine', rootCause: 'Rim diameter at the upper tolerance on thermoformer TF-2 after a mould insert change; fit test sample size did not detect the drift.', stockIsolated: 'isolated', outcomes: ['replacement', 'investigation'] });
  specs.push({ market: 'SE', sku: 'CK-LID-1220', orderId: seD.at(-1).order_id, orderRef: seD.at(-1).ref, batchId: hold.id, batchCode: hold.batch, raised: '2026-12-09', by: U.clara,
    ctype: 'quality_defect', severity: 'major', qty: Math.min(95, lidCases(seD, 0.25)), fixedQty: true, status: 'acknowledged',
    desc: `Same lid-fit issue as the Norway complaint: lids pop off 12 and 16oz cups in Swedish stores. Batch ${hold.batch} on the case labels.`,
    containment: `Stock of ${hold.batch} at the wholesaler isolated; replacement allocated from released batches.`, stockIsolated: 'isolated', outcomes: ['replacement', 'investigation'] });

  // 3. Quality defects traced to batches with matching QC defect types
  const QD = [
    ['IE', 'CK-CUP-12', 'print_artwork', 'print_defect', 'minor', 'Red band printed off-register on a run of 12oz cups; logo cut at the seam.', 'machine', 'Print cylinder registration drift on cup line 2; camera tolerance set too wide.'],
    ['SE', 'CK-CUP-08', 'quality_defect', 'seam_leak', 'major', '8oz cups leaking at the side seam after a few minutes with hot coffee.', 'machine', 'Side-seam heater temperature dropped on cup line 1 at the start of a night shift.'],
    ['PL', 'CK-PKT-HD', 'quality_defect', 'dimensional', 'minor', 'Hot-dog pockets too narrow for the jumbo sausage; staff double-wrapping.', 'method', 'Wrong cutting die loaded for part of the run (narrow format for another customer).'],
    ['NO', 'CK-BAG-PST-L', 'quality_defect', 'seam_leak', 'minor', 'Pastry bags opening at the bottom fold when filled with two items.', 'material', 'Glue viscosity low in a batch of adhesive from the sub-supplier.'],
    ['DK', 'CK-STR-PAP', 'quality_defect', 'other', 'minor', 'Paper straws going soft in K-freeze drinks before the drink is finished.', 'supplier', 'Sizing agent level reduced by the straw sub-supplier; Cobb test in progress (see failed test).'],
    ['BALT', 'CK-WRP-3341', 'print_artwork', 'print_defect', 'minor', 'Wrap paper pattern faded and patchy on part of the roll stock.', 'material', 'Ink viscosity drift on the flexo press; ink batch replaced.'],
    ['OTHER', 'CK-CUP-16', 'quality_defect', 'damage', 'minor', 'Sleeves of 16oz cups crushed in the case; rims deformed on the top layer.', 'transport', 'Cases stacked above the maximum height at the DC during peak.'],
    ['IE', 'CK-BWL-BAG', 'contamination', 'contamination', 'major', 'Small dark fibre specks embedded in the base of salad bowls.', 'supplier', 'Moulded-fibre sub-supplier pulp screen damaged; specks are bagasse fibre, not foreign matter.'],
    ['SE', 'CK-BAG-CAR', 'quality_defect', 'seam_leak', 'major', 'Carrier bag handles detaching when bags are filled with drinks.', 'machine', 'Handle patch glue applicator partly blocked on bag line BL-2.', 'capa_proposed'],
    ['NO', 'CK-LID-DOME-1220', 'wrong_product_or_label', 'count_packing', 'minor', 'Case labelled dome lid 12–20oz contained flat lids.', 'people', 'Mixed-up case labels at end of a run change-over.'],
    ['PL', 'CK-BAG-BB', 'wrong_product_or_label', 'count_packing', 'minor', 'Case count short: about 460 bags in cases labelled 500.', 'measurement', 'Check-weigher tare set for the previous case size.'],
    ['DK', 'CK-CUP-12', 'quality_defect', 'dimensional', 'minor', 'Some 12oz cups too tight for the lid; lids hard to press on.', 'machine', 'Rim curl roller wear on cup line 4.'],
    ['IE', 'CK-TRY-FOOD', 'quality_defect', 'damage', 'minor', 'Food trays crushed in a part of the delivery; corners split.', 'transport', 'Pallet top-loaded with heavier cases at the DC.'],
    ['SE', 'CK-PKT-BRG', 'quality_defect', 'other', 'minor', 'Burger pockets showing grease strike-through after 10 minutes on the counter.', 'material', 'Greaseproof grade at the low end of the kit range on one reel.'],
    ['PL', 'CK-CUP-20', 'quality_defect', 'seam_leak', 'minor', 'Occasional leak at the bottom seam on 20oz cups.', 'machine', 'Bottom knurl pressure low after maintenance on cup line 5.', 'implementing'],
    ['NO', 'CK-CUP-12', 'quality_defect', 'damage', 'minor', 'Cup stacks jammed in the dispenser; rims slightly oval.', 'transport', 'Cases compressed under heavier pallets in a mixed load.'],
    ['IE', 'CK-BAG-HF-L', 'quality_defect', 'seam_leak', 'minor', 'Hot food bags delaminating at the foil seam when hot.', 'material', 'Laminate adhesive below specification on one reel from the laminate supplier.'],
    ['SE', 'CK-STI-UW', 'quality_defect', 'other', 'minor', 'Wooden stirrers with rough ends; a few splinters reported by baristas.', 'supplier', 'Tumbling time shortened at the stirrer sub-supplier.'],
    ['OTHER', 'CK-LID-1220', 'quality_defect', 'dimensional', 'minor', 'A few lids hard to press onto 16oz cups.', 'machine', 'Mould temperature low at start-up on TF-1.'],
  ];
  const takenOrders = new Set(specs.map(s => s.orderId));
  for (const [i, [mk, sku, ctype, defectType, sev, desc, rc, root, status]] of QD.entries()) {
    const p = P(sku);
    // spread across the last 12 months
    const forced = status === 'capa_proposed' ? '2026-11-16' : status === 'implementing' ? '2026-11-02' : null;
    const winFrom = forced ? H.addDays(forced, -10) : H.addDays(from12, Math.round(i * 330 / QD.length));
    let rows = tracedDeliveries(mk, p.id, H.addDays(winFrom, -30), H.addDays(winFrom, 20)).filter(r => !takenOrders.has(r.order_id));
    if (!rows.length) rows = tracedDeliveries(mk, p.id, '2025-12-01', H.addDays(AS_AT, -10)).filter(r => !takenOrders.has(r.order_id));
    const match = rows.filter(r => r.defect_type === defectType);
    const r = (match.length ? match : rows).sort((a, b) => b.defects_ppm - a.defects_ppm)[0];
    takenOrders.add(r.order_id);
    let raised = H.addWorkdays(r.delivered_date, R.int(3, 12));
    if (raised >= AS_AT) raised = H.addDays(AS_AT, -3);
    if (raised < H.addDays(from12, 2)) raised = H.addWorkdays(H.addDays(from12, 2), i % 5);
    if (forced) raised = forced;
    specs.push({ market: mk, sku, orderId: r.order_id, orderRef: r.ref, batchId: r.batch_id, batchCode: r.batch_code, raised, ctype, severity: sev,
      qty: Math.max(2, Math.round(r.cases * R.float(0.08, 0.25))), desc: `${desc} Batch ${r.batch_code} on the case label (delivery ${r.ref}).`, rc, rootCause: root, status,
      outcomes: ['replacement', 'investigation'], credit: R.chance(0.4) });
  }

  // 4. Prior-year complaints (2025) so period deltas have a base: generated from the same pools
  const prior = [];
  const pool = QD.filter(q => q[2] !== 'contamination');
  for (let i = 0; i < 16; i++) {
    const [mk, sku, ctype, defectType, sev, desc, rc, root] = pool[i % pool.length];
    const p = P(sku);
    const d = H.addDays('2025-01-20', Math.round(i * 320 / 17));
    const rows = tracedDeliveries(mk, p.id, H.addDays(d, -40), d).filter(r => !takenOrders.has(r.order_id));
    if (!rows.length) continue;
    const r = rows[rows.length - 1]; takenOrders.add(r.order_id);
    prior.push({ market: mk, sku, orderId: r.order_id, orderRef: r.ref, batchId: r.batch_id, batchCode: r.batch_code, raised: H.addWorkdays(r.delivered_date, R.int(2, 10)),
      ctype, severity: sev === 'major' && R.chance(0.5) ? 'minor' : sev, qty: Math.max(3, Math.round(r.cases * R.float(0.15, 0.4))), desc: `${desc} Batch ${r.batch_code} (delivery ${r.ref}).`,
      rc, rootCause: root, outcomes: ['replacement', 'investigation'], credit: R.chance(0.4), status: i === 5 ? 'not_justified' : null });
  }

  // Scale last-12-month quantities so Quality Acceptance lands ≈ 99.8% (and prior year ≈ 99.6%)
  const casesIn = (a, b) => get(`SELECT SUM(l.cases_delivered) AS c FROM order_lines l JOIN orders o ON o.id = l.order_id WHERE o.status IN ('delivered','closed') AND o.delivered_date BETWEEN ? AND ?`, a, b).c;
  const scale = (list, a, b, target) => {
    const inWin = list.filter(s => s.raised >= a && s.raised <= b && s.status !== 'not_justified');
    const isFixed = s => s.fixedQty || s.ctype === 'damage_in_transit' || s.ctype === 'short_or_late_delivery';
    const fixed = H.sum(inWin.filter(isFixed), s => s.qty);
    const free = inWin.filter(s => !isFixed(s));
    const want = casesIn(a, b) * target - fixed;
    const have = H.sum(free, s => s.qty);
    if (have > 0) for (const s of free) s.qty = Math.max(2, Math.round(s.qty * want / have));
  };
  const all_ = [...specs, ...prior].sort((a, b) => a.raised.localeCompare(b.raised));
  scale(all_, from12, AS_AT, 0.002);
  scale(all_, H.addDays(from12, -365), H.addDays(from12, -1), 0.0041);

  // Insert
  const seqs = {};
  ctx.complaints = {};
  for (const s of all_) {
    const y = H.year(s.raised); seqs[y] = (seqs[y] || 0) + 1;
    const ref = `CMP-${y}-${H.pad(seqs[y])}`;
    const status = s.status || 'closed';
    const p = P(s.sku);
    const sla = SLA[s.severity];
    const rh = R.int(7, 10); const raisedAt = H.ts(s.raised, rh, R.int(0, 59));
    const t = {}; let d = s.raised;
    const step = (k, days) => { d = H.addWorkdays(d, days); t[k] = d; };
    step('ack', s.severity === 'major' ? 0 : 1); step('inv', 1); step('capa', R.int(4, 9)); step('impl', R.int(1, 3)); step('verify', R.int(6, 15)); step('closed', R.int(3, 8));
    const order = ['new', 'acknowledged', 'investigating', 'capa_proposed', 'implementing', 'verifying', 'closed'];
    const reached = status === 'not_justified' ? 3 : order.indexOf(status);
    const at = k => t[k] && t[k] <= AS_AT ? t[k] : null;
    const price = get('SELECT price_minor FROM order_lines WHERE order_id = ? AND product_id = ?', s.orderId, p.id)?.price_minor || p.priceMinor;
    const closed = status === 'closed';
    const id = H.ins('complaints', { ref, product_id: p.id, product_text: null, market_code: s.market, store: R.pick(STORES[s.market]), batch_code: s.batchCode || null, batch_id: s.batchId || null,
      order_id: s.orderId, ctype: s.ctype, severity: s.severity, qty: s.qty, qty_unit: 'cases', noticed: H.addDays(s.raised, -R.int(0, 2)), description: s.desc,
      outcomes: JSON.stringify(s.outcomes), stock_isolated: s.stockIsolated || (s.ctype === 'quality_defect' ? 'isolated' : 'not_known'), contact_name: null, contact_phone: null,
      status, internal: 0, shared: reached >= 3 ? 1 : 0, raised_by: s.by || raiser(s.market), raised_at: raisedAt, owner_id: U.marta,
      acknowledged_at: reached >= 1 ? H.ts(t.ack, t.ack === s.raised ? rh + R.int(2, 4) : 9, 30) : null,
      containment: s.containment || (reached >= 1 ? (s.ctype === 'damage_in_transit' ? 'Damaged cases quarantined at the wholesaler; replacement booked.' : 'Remaining stock of the batch checked at the DC; no further defects found in a 200-unit sample.') : null),
      root_cause_category: reached >= 3 ? s.rc : null, root_cause: reached >= 2 ? s.rootCause : null, method: reached >= 3 ? (s.ctype === 'quality_defect' ? '5 Whys' : 'Fishbone') : null,
      analysis: reached >= 3 ? `Retained samples and the batch QC record were reviewed; ${s.rootCause.charAt(0).toLowerCase()}${s.rootCause.slice(1)}` : null,
      conclusion: status === 'not_justified' ? 'not_justified' : reached >= 3 ? (s.ctype === 'short_or_late_delivery' ? 'partly_justified' : 'justified') : null,
      investigation_shared_at: reached >= 3 ? H.ts(t.capa, 15) : null,
      capa_decision: reached >= 4 ? 'accepted' : null, capa_decided_by: reached >= 4 ? (s.by || raiser(s.market)) : null, capa_decided_at: reached >= 4 ? H.ts(t.impl, 10) : null, capa_comment: null,
      effectiveness: closed ? 'Next 5 deliveries / batches checked: no recurrence.' : null, effectiveness_date: closed ? t.closed : null,
      replacement_qty: closed && s.outcomes.includes('replacement') ? `${s.qty} cases` : null, credit_ref: closed && s.credit ? `CN-${y}-${H.pad(R.int(100, 999), 4)}` : null,
      credit_minor: closed && s.credit ? s.qty * price : null,
      closure_statement: closed ? 'Root cause removed and verified; Circle K informed.' : status === 'not_justified' ? 'Investigation found the product within specification; the issue was caused by storage near the coffee machine steam outlet.' : null,
      closed_at: closed ? H.ts(t.closed, 16) : null, closure_confirmed_at: closed ? H.ts(H.addWorkdays(t.closed, 10), 0) : null, reopen_count: 0,
      due_ack: H.ts(H.addWorkdays(s.raised, Math.ceil(sla.ack)), 17), due_investigation: H.addWorkdays(s.raised, sla.inv), due_close: H.addDays(s.raised, sla.close), breached: (reached < 3 && reached >= 0 && !['closed','not_justified'].includes(status) && H.addWorkdays(s.raised, sla.inv) < AS_AT) ? 1 : 0,
      created_at: raisedAt, updated_at: H.ts([t.closed, t.verify, t.impl, t.capa, t.inv, t.ack].find(x => x && x <= AS_AT && order.indexOf(status) >= 1) || s.raised, 16) });
    ctx.complaints[ref] = { id, ...s, status };
    // events
    const ev = (from, to, date, user, comment = null) => H.ins('events', { entity: 'complaint', entity_id: id, kind: 'status', from_status: from, to_status: to, comment, user_id: user, created_at: date });
    ev(null, 'new', raisedAt, s.by || raiser(s.market));
    const names = { ack: 'acknowledged', inv: 'investigating', capa: 'capa_proposed', impl: 'implementing', verify: 'verifying', closed: 'closed' };
    let prev = 'new';
    for (const k of ['ack', 'inv', 'capa', 'impl', 'verify', 'closed']) {
      const to = names[k];
      if (status === 'not_justified' && k === 'capa') { ev(prev, 'not_justified', H.ts(t.capa, 15), U.marta, 'Not justified: product within specification.'); break; }
      if (order.indexOf(to) > reached) break;
      ev(prev, to, k === 'ack' ? H.ts(t.ack, t.ack === s.raised ? rh + 2 : 9, 30) : H.ts(t[k], 15), k === 'impl' ? (s.by || raiser(s.market)) : U.marta); prev = to;
    }
    // CAPA actions
    const acts = s.actions || [['correction', `Replacement stock supplied${s.batchCode ? ` from a released batch other than ${s.batchCode}` : ''}.`],
      ['corrective', `Root cause removed: ${s.rootCause}`], ['preventive', 'Inspection plan updated; check added to the start-up and change-over routine.']];
    if (reached >= 3) acts.forEach(([kind, desc], i) => {
      let st = 'verified', done = H.addWorkdays(t.impl, i + 2), ver = t.verify;
      if (status === 'capa_proposed') { st = 'open'; done = null; ver = null; }
      if (status === 'implementing') { st = i < 2 ? 'done' : 'in_progress'; done = i < 2 ? H.addWorkdays(t.impl, i) : null; ver = null; }
      if (st === 'verified' && ver > AS_AT) ver = null;
      H.ins('capa_actions', { complaint_id: id, seq: i + 1, kind, description: desc, owner_id: kind === 'correction' ? U.conor : U.marta, owner_text: kind === 'correction' ? null : 'Site QA lead',
        due: H.addWorkdays(t.capa, 5 + i * 10), status: st, na_reason: null, done_at: done ? H.ts(done, 14) : null, verified_at: ver ? H.ts(ver, 14) : null });
    });
    if (status === 'capa_proposed') { // only 1 action open on this one so the plan totals 3 open actions with the implementing complaint
      run("DELETE FROM capa_actions WHERE complaint_id = ? AND kind = 'preventive'", id);
    }
    // conversation
    if (status !== 'closed' && status !== 'not_justified') {
      H.ins('comments', { entity: 'complaint', entity_id: id, user_id: U.marta, internal: 0, body: reached >= 3 ? 'Investigation and CAPA plan shared above. Please review and accept, or request changes.' : 'Thanks — we have the retained samples and are checking the batch records now.', created_at: H.ts(t.ack, 12) });
      H.ins('followers', { entity: 'complaint', entity_id: id, user_id: s.by || raiser(s.market) });
      H.ins('followers', { entity: 'complaint', entity_id: id, user_id: U.marta });
      // an order cited by an open complaint stays Delivered (WF-209)
      run(`UPDATE orders SET status = 'delivered' WHERE id = ? AND status = 'closed'`, s.orderId);
    }
  }
  // Internal note on the lid investigation
  const noRef = Object.keys(ctx.complaints).find(k => ctx.complaints[k].status === 'investigating');
  H.ins('comments', { entity: 'complaint', entity_id: ctx.complaints[noRef].id, user_id: U.marta, internal: 1,
    body: 'TF-2 mould insert changed 28 Jul; first-off fit test passed but rim drifted +0.9 mm over the run. Increase fit-test sample to 50 lids per hour on TF lines.', created_at: '2026-12-03T09:30:00Z' });
}
