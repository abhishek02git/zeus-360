// Engagement: sample requests (one per main state), enquiry threads (statuses per spec §5.5; 3 unread replies for Clara),
// favourites and followers.
import { tx, get, all } from '../../src/db.js';
import * as H from './_helpers.js';

export async function generate(ctx) {
  const R = ctx.rand.fork(70);
  tx(() => { samples(ctx, R); enquiries(ctx, R); favourites(ctx); });
}

function samples(ctx, R) {
  const U = ctx.userIds; const P = sku => ctx.products[sku].id;
  const ADDR = {
    IE: ['Circle K Ireland — Category team', 'Circle K Ireland', 'Unit 4, Business Park', 'Kilmainham', 'Dublin 8', 'D08 XY12', 'IE'],
    NO: ['Circle K Norge — Butikkdrift', 'Circle K Norge', 'Postboks 1', null, 'Oslo', '0150', 'NO'],
    SE: ['Circle K Sverige — Kategori', 'Circle K Sverige', 'Box 52', null, 'Stockholm', '111 22', 'SE'],
    DK: ['Circle K Danmark — Kategori', 'Circle K Danmark', 'Postboks 9', null, 'København', '2100', 'DK'],
  };
  const defs = [
    { status: 'requested', by: U.olav, mk: 'NO', created: '2026-12-14', purpose: 'Range review', notes: 'Samples for the Oslo store managers\' panel on 8 Jan: hot-food pockets and the new block-bottom bag.', needed: '2027-01-06',
      items: [['CK-PKT-HD', 2], ['CK-PKT-FHD-1', 1], ['CK-BAG-BB', 2]] },
    { status: 'approved', by: U.clara, mk: 'SE', created: '2026-12-09', purpose: 'New store format', notes: 'Pack for the Kungens Kurva concept store fit-out.', needed: '2026-12-22',
      items: [['CK-CUP-12', 2], ['CK-LID-1220', 2], ['CK-SLV-12', 1], ['CK-BAG-CAR', 1]], approved: '2026-12-10' },
    { status: 'dispatched', by: U.aoife, mk: 'IE', created: '2026-12-01', purpose: 'NPD trial', notes: 'Extra trial stock of the black rPET lid for two more Dublin stores (NPD-2026-004).', needed: '2026-12-16',
      items: [['CK-LID-12', 2], ['CK-CUP-08', 2]], approved: '2026-12-02', dispatched: '2026-12-11', carrier: 'Parcel carrier (tracked)', tracking: 'TRK-IE-58201944', npd: 'NPD-2026-004' },
    { status: 'delivered', by: U.clara, mk: 'DK', created: '2026-11-17', purpose: 'Range review', notes: 'Compare cold cups and dome lid for the summer 2027 K-freeze range.', needed: '2026-12-01',
      items: [['CK-CCUP-12', 1], ['CK-CCUP-20', 1], ['CK-LID-DOME-1220', 2], ['CK-STR-PAP', 1]], approved: '2026-11-18', dispatched: '2026-11-24', delivered: '2026-11-27', carrier: 'Parcel carrier (tracked)', tracking: 'TRK-DK-30917735' },
    { status: 'feedback_received', by: U.olav, mk: 'NO', created: '2026-07-20', purpose: 'NPD trial', notes: 'Compostable hot-dog pocket for the Oslo/Bergen trial (NPD-2026-007).', needed: '2026-07-31',
      items: [['CK-PKT-HD', 2]], approved: '2026-07-21', dispatched: '2026-07-24', delivered: '2026-07-28', carrier: 'Parcel carrier (tracked)', tracking: 'TRK-NO-77120458', npd: 'NPD-2026-007',
      feedback: ['approved_for_use', 5, 'Grease hold-out as good as the current pocket; staff like the feel. Approved for the store trial.'] },
    { status: 'closed', by: U.aoife, mk: 'IE', created: '2026-06-08', purpose: 'Replacement product', notes: 'Hot food bag alternative (mono-material) for the Dublin trial (NPD-2026-008).', needed: '2026-06-26',
      items: [['CK-BAG-HF-L', 2], ['CK-BAG-HF-S', 2]], approved: '2026-06-09', dispatched: '2026-06-15', delivered: '2026-06-17', carrier: 'Parcel carrier (tracked)', tracking: 'TRK-IE-41077290', npd: 'NPD-2026-008',
      feedback: ['more_testing_needed', 4, 'Good heat retention; the small bag gusset is tight for two wraps. Please test a wider gusset.'], closed: '2026-07-10' },
    { status: 'declined', by: U.clara, mk: 'SE', created: '2026-10-05', purpose: 'Range review', notes: 'Samples of a plastic-free cold cup for a buyer meeting.', needed: '2026-10-12',
      items: [['CK-CCUP-12', 2]], declined: '2026-10-06', reason: 'The plastic-free cold cup is still in development (NPD-2026-005); prototypes are not food-contact approved yet. We will send samples at the trial stage.' },
  ];
  ctx.samples = {};
  defs.forEach((d, i) => {
    const ref = `SMP-2026-${H.pad(i + 1 + 30)}`;
    const a = ADDR[d.mk];
    const u = get('SELECT first_name, last_name, phone FROM users WHERE id = ?', d.by);
    const last = d.closed || d.feedback && H.addDays(d.delivered, 5) || d.delivered || d.dispatched || d.approved || d.declined || d.created;
    const id = H.ins('sample_requests', { ref, user_id: d.by, market_code: d.mk, purpose: d.purpose, needed_by: d.needed, notes: d.notes,
      contact_name: `${u.first_name} ${u.last_name}`, company: a[1], address1: a[2], address2: a[3], city: a[4], postcode: a[5], country: a[6], phone: null,
      status: d.status, decline_reason: d.reason || null, carrier: d.carrier || null, tracking_ref: d.tracking || null,
      dispatched_at: d.dispatched ? H.ts(d.dispatched, 15) : null, delivered_at: d.delivered ? H.ts(d.delivered, 12) : null,
      feedback_outcome: d.feedback?.[0] || null, feedback_rating: d.feedback?.[1] || null, feedback_comment: d.feedback?.[2] || null,
      npd_project_id: d.npd ? ctx.npd[d.npd] : null, created_at: H.ts(d.created, 10), updated_at: H.ts(last, 15) });
    for (const [sku, qty] of d.items) H.ins('sample_request_items', { request_id: id, product_id: P(sku), qty });
    const ev = (from, to, date, user, comment = null) => H.ins('events', { entity: 'sample_request', entity_id: id, kind: 'status', from_status: from, to_status: to, comment, user_id: user, created_at: H.ts(date, 12) });
    ev(null, 'requested', d.created, d.by);
    if (d.declined) ev('requested', 'declined', d.declined, U.conor, d.reason);
    if (d.approved) ev('requested', 'approved', d.approved, U.conor);
    if (d.dispatched) ev('approved', 'dispatched', d.dispatched, U.conor, `${d.carrier} ${d.tracking}`);
    if (d.delivered) ev('dispatched', 'delivered', d.delivered, U.conor);
    if (d.feedback) ev('delivered', 'feedback_received', H.addDays(d.delivered, 5), d.by, d.feedback[2]);
    if (d.closed) ev('feedback_received', 'closed', d.closed, U.conor);
    ctx.samples[d.status] = { id, ref };
  });
}

function enquiries(ctx, R) {
  const U = ctx.userIds; const AS_AT = ctx.asAt;
  const cup12 = ctx.products['CK-CUP-12'].id;
  const hfl = ctx.products['CK-BAG-HF-L'].id;
  const ieOrder = get("SELECT ref FROM orders WHERE market_code = 'IE' AND status = 'submitted' AND urgent = 1");
  const ieOpen = get("SELECT ref FROM orders WHERE market_code = 'IE' AND status = 'confirmed' ORDER BY order_date LIMIT 1");
  const noComplaint = get("SELECT ref FROM complaints WHERE status = 'investigating'");
  const delayed = get('SELECT ref FROM shipments WHERE delayed = 1 AND status = ?', 'in_transit');
  // [subject, category, status, by, market, context, priority, messages [[who, body, ts]], readUpTo for creator]
  const T = [
    { s: 'When will the delayed Site A shipment reach Dublin?', cat: 'order_delivery', st: 'awaiting_customer', by: U.aoife, mk: 'IE', ctx: ['shipment', delayed.ref], pr: 'urgent', m: [
      [U.aoife, `Our 12oz cups are down to about 6 days cover. Can you confirm when ${delayed.ref} will arrive at the Dublin DC and when stores will see the stock?`, '2026-12-14T08:40:00Z'],
      [U.conor, `${delayed.ref} was rolled to the next feeder sailing; new ETA at Dublin DC is 17 Dec. We will cross-dock the CK-CUP-12 pallets for delivery to the wholesaler on 18 Dec. I have also logged your urgent top-up ${ieOrder.ref}. Can you confirm 60 cases is enough until the 21 Dec delivery?`, '2026-12-14T11:05:00Z']], unreadFor: [] },
    { s: 'Lid lifting on 12oz cups — batch on hold?', cat: 'quality_testing', st: 'awaiting_customer', by: U.clara, mk: 'NO', ctx: ['complaint', noComplaint.ref], pr: 'normal', m: [
      [U.clara, 'Olav tells me Norwegian stores are seeing lids pop off. Is the batch on hold and do we need to pull stock from other markets?', '2026-11-30T09:10:00Z'],
      [U.marta, 'Yes — the batch is on hold at the Nordic DC since 1 Dec. Stores in NO and SE received it; IE, DK, PL, BALT and OTHER received small quantities with no reports so far. We are replacing affected stock from released batches. Could you ask the SE team to check their case labels?', '2026-12-11T14:25:00Z']], unreadFor: [U.clara] },
    { s: 'PPWR guidance: impact on hot food bags', cat: 'compliance_regulatory', st: 'awaiting_customer', by: U.clara, mk: null, ctx: ['product', 'CK-BAG-HF-L'], pr: 'normal', m: [
      [U.clara, 'The new PPWR guidance mentions paper/aluminium laminates. Does that affect our hot food bags and the change-over date?', '2026-12-02T10:30:00Z'],
      [U.marta, 'It confirms our assessment: the foil-lined bags would grade below C. The mono-material bag (NPD-2026-008) launches 1 Feb 2027 and solves it. Can you confirm the change-over plan for all markets so we can run down foil stock by end of February?', '2026-12-10T16:05:00Z']], unreadFor: [U.clara] },
    { s: 'Price notice PN-2026-003 — index data', cat: 'pricing_commercial', st: 'awaiting_customer', by: U.clara, mk: null, ctx: null, pr: 'normal', m: [
      [U.clara, 'Can you share the kraft index data behind PN-2026-003 before we acknowledge?', '2026-12-09T08:15:00Z'],
      [U.conor, 'Index data for Q3 and Q4 is attached to the notice. In short: +8.5% over two quarters; we pass through +3.8%. Happy to walk through it — would Thursday 17 Dec work?', '2026-12-14T09:45:00Z']], unreadFor: [U.clara] },
    { s: 'DoC for the oil funnel', cat: 'document_request', st: 'awaiting_zeus', by: U.sanna, mk: null, ctx: ['product', 'CK-FNL-OIL'], pr: 'normal', m: [
      [U.sanna, 'The compliance matrix shows Review required for the oil funnel. When will the Declaration of Compliance be available?', '2026-11-26T13:00:00Z'],
      [U.marta, 'The moulder is re-issuing the DoC with the 2026 plastics amendment wording; expected mid-December.', '2026-11-27T08:50:00Z'],
      [U.sanna, 'Thanks. Our internal audit is on 12 Jan — can we have it before then?', '2026-12-11T10:20:00Z']], unreadFor: [] },
    { s: 'Delivery slot change for Kraków wholesaler over Christmas', cat: 'order_delivery', st: 'open', by: U.clara, mk: 'PL', ctx: null, pr: 'normal', m: [
      [U.clara, 'Karpaty Logistyka asks whether the 28 Dec delivery can move to 30 Dec because of reduced goods-in staffing.', '2026-12-15T07:55:00Z']], unreadFor: [] },
    { s: 'Recyclability figure in the sustainability report', cat: 'sustainability', st: 'resolved', by: U.sanna, mk: null, ctx: null, pr: 'normal', m: [
      [U.sanna, 'The deck says 93% recyclable by weight but the portal shows a lower figure. Which is right?', '2026-11-12T09:00:00Z'],
      [U.marta, `The portal figure (${ctx.recyclabilityPct}%) is computed from delivered weight. Wooden cutlery, baking papers, bagasse bowls and foil-lined bags count as not recyclable; the 93% in the deck excluded cutlery. The hot food bag change-over adds about 3 points in 2027.`, '2026-11-13T11:30:00Z'],
      [U.sanna, 'Clear, thank you — we will use the portal figure.', '2026-11-13T15:10:00Z']], resolved: '2026-11-13', unreadFor: [] },
    { s: 'Artwork update for the 12oz cup (v6)', cat: 'artwork', st: 'closed', by: U.clara, mk: null, ctx: ['product', 'CK-CUP-12'], pr: 'normal', m: [
      [U.clara, 'Attached the approved v6 artwork with the new recycling icon. When can it go to print?', '2026-09-28T10:00:00Z'],
      [U.conor, 'Plates ordered; first production on v6 from week 42, approved artwork uploaded to the Document Centre on 5 Oct.', '2026-09-29T09:15:00Z']], resolved: '2026-10-05', closed: '2026-10-19', unreadFor: [] },
    { s: 'Sample of block-bottom bags for the panel', cat: 'samples', st: 'resolved', by: U.olav, mk: 'NO', ctx: null, pr: 'normal', m: [
      [U.olav, 'Can I get a few block-bottom bags quickly for a store panel?', '2026-12-14T12:00:00Z'],
      [U.conor, 'Easiest via a sample request — I see you raised one this afternoon; we will approve it tomorrow.', '2026-12-14T15:30:00Z']], resolved: '2026-12-14', unreadFor: [] },
    { s: 'Heat retention test method for 16oz cups', cat: 'quality_testing', st: 'closed', by: U.clara, mk: null, ctx: ['product', 'CK-CUP-16'], pr: 'normal', m: [
      [U.clara, 'Is the 16oz cup tested the same way as the 12oz (92 °C fill, 20 min)?', '2026-10-22T09:00:00Z'],
      [U.marta, 'Yes, same method (Zeus TM-01) by the same accredited laboratory; results are in Testing & Performance.', '2026-10-22T13:40:00Z']], resolved: '2026-10-22', closed: '2026-11-05', unreadFor: [] },
    { s: 'Portal access for the Baltic category assistant', cat: 'portal_support', st: 'closed', by: U.clara, mk: 'BALT', ctx: null, pr: 'normal', m: [
      [U.clara, 'Please add a viewer account for our Baltic category assistant.', '2026-09-14T09:30:00Z'],
      [U.admin, 'Invitation sent; the account is limited to the Baltics market.', '2026-09-14T11:00:00Z']], resolved: '2026-09-14', closed: '2026-09-28', unreadFor: [] },
    { s: 'Confirm delivery date for the next Dublin order', cat: 'order_delivery', st: 'resolved', by: U.aoife, mk: 'IE', ctx: ['order', ieOpen.ref], pr: 'normal', m: [
      [U.aoife, `Can you confirm ${ieOpen.ref} will arrive on time, given the cup shortage?`, '2026-12-08T10:10:00Z'],
      [U.conor, `${ieOpen.ref} is confirmed for 21 Dec. The CK-CUP-12 line is confirmed short (DC allocation); the balance follows on the delayed shipment.`, '2026-12-08T12:40:00Z']], resolved: '2026-12-08', unreadFor: [] },
  ];
  const assignee = cat => ['product_spec', 'quality_testing', 'compliance_regulatory', 'sustainability', 'document_request'].includes(cat) ? U.marta : cat === 'portal_support' ? U.admin : U.conor;
  const ckUsers = [U.clara, U.olav, U.aoife, U.sanna, U.erik];
  const allMarkets = new Set([U.clara, U.sanna, U.erik]);
  const userMk = { [U.olav]: 'NO', [U.aoife]: 'IE' };
  T.forEach((t, i) => {
    const ref = `ENQ-2026-${H.pad(118 + i * 3)}`;
    const created = t.m[0][2];
    const firstZeus = t.m.find(m => ![...ckUsers].includes(m[0]));
    const last = t.m[t.m.length - 1][2];
    const cd = created.slice(0, 10);
    const id = H.ins('enquiries', { ref, subject: t.s, category: t.cat, context_type: t.ctx ? t.ctx[0] : null, context_id: t.ctx ? t.ctx[1] : null, market_code: t.mk,
      priority: t.pr, status: t.st, shared: 1, created_by: t.by, assignee_id: assignee(t.cat), first_response_at: firstZeus ? firstZeus[2] : null,
      due_first_response: H.ts(H.addWorkdays(cd, 1), created.slice(11, 13) * 1, 0), due_resolution: H.ts(H.addWorkdays(cd, t.pr === 'urgent' ? 2 : 5), 17),
      resolved_at: t.resolved ? H.ts(t.resolved, 16) : null, closed_at: t.closed ? H.ts(t.closed, 2) : null, last_message_at: last,
      converted_type: null, converted_id: null, created_at: created, updated_at: t.closed ? H.ts(t.closed, 2) : t.resolved ? H.ts(t.resolved, 16) : last });
    H.ins('enquiry_messages', { enquiry_id: id, user_id: null, kind: 'system', internal: 0, body: `Assigned to ${assignee(t.cat) === U.marta ? 'Marta Nowak (QA & Regulatory)' : assignee(t.cat) === U.admin ? 'Zeus Admin (Portal support)' : 'Conor Walsh (Key Account Manager)'}`, created_at: created });
    for (const [u, body, at] of t.m) H.ins('enquiry_messages', { enquiry_id: id, user_id: u, kind: 'message', internal: 0, body, created_at: at });
    if (t.resolved) H.ins('enquiry_messages', { enquiry_id: id, user_id: null, kind: 'system', internal: 0, body: 'Marked as resolved', created_at: H.ts(t.resolved, 16) });
    if (t.closed) H.ins('enquiry_messages', { enquiry_id: id, user_id: null, kind: 'system', internal: 0, body: 'Closed automatically after 14 days', created_at: H.ts(t.closed, 2) });
    if (t.cat === 'quality_testing' && t.st === 'awaiting_customer') H.ins('enquiry_messages', { enquiry_id: id, user_id: U.marta, kind: 'message', internal: 1,
      body: 'Internal: SE wholesaler received 370 cases of the held batch; ask Conor to arrange collection of remaining cases.', created_at: '2026-12-11T14:30:00Z' });
    // Reads: every Circle K user who can see the thread has read it — except the unread replies for Clara.
    const lastAt = t.closed ? H.ts(t.closed, 2) : t.resolved ? H.ts(t.resolved, 16) : last;
    for (const u of ckUsers) {
      const sees = u === t.by || allMarkets.has(u) || (t.mk && userMk[u] === t.mk);
      if (!sees || (t.cat === 'pricing_commercial' && u !== U.clara)) continue;
      if (t.unreadFor.includes(u)) { const prevMsg = t.m[t.m.length - 2]; H.ins('enquiry_reads', { enquiry_id: id, user_id: u, read_at: prevMsg[2] }); continue; }
      H.ins('enquiry_reads', { enquiry_id: id, user_id: u, read_at: lastAt });
    }
    for (const u of [U.conor, U.marta, U.admin]) H.ins('enquiry_reads', { enquiry_id: id, user_id: u, read_at: lastAt });
  });
}

function favourites(ctx) {
  const U = ctx.userIds; const P = sku => ctx.products[sku].id;
  const fav = { [U.clara]: ['CK-CUP-12', 'CK-CUP-08', 'CK-LID-1220', 'CK-LID-DOME-1220', 'CK-BAG-HF-L', 'CK-PKT-HD'], [U.aoife]: ['CK-CUP-12', 'CK-LID-08', 'CK-BAG-CAR', 'CK-WRP-3341'] };
  for (const [u, skus] of Object.entries(fav)) skus.forEach((s, i) => H.ins('favourites', { user_id: Number(u), product_id: P(s), created_at: H.ts(H.addDays('2026-09-01', i * 9), 10) }));
  // order followers: requesters follow their open portal orders; Aoife follows open IE orders
  for (const o of all("SELECT id, created_by, market_code FROM orders WHERE status IN ('submitted','confirmed','in_production','dispatched','on_hold')")) {
    const f = new Set(); if (o.created_by) f.add(o.created_by); if (o.market_code === 'IE') f.add(U.aoife); if (o.market_code === 'NO') f.add(U.olav);
    for (const u of f) H.ins('followers', { entity: 'order', entity_id: o.id, user_id: u });
  }
}
