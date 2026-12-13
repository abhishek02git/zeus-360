// Alerts (rule-sourced, as the rules in spec §5.12 would raise them from this data), personal notifications per role and
// market scope, workflow events for orders and shipments, reference sequences, and the Data Manager sanity summary.
import { tx, all, get } from '../../src/db.js';
import * as H from './_helpers.js';

export async function generate(ctx) {
  const R = ctx.rand.fork(80);
  tx(() => {
    orderEvents(ctx); shipmentEvents(ctx); alerts(ctx); notifications(ctx, R); sequences();
    for (const [key, value] of [['portal.emergency_phone', '+353 1 000 0000 (to confirm)'], ['manufacturing.show_site_names', 'true']])
      H.ins('settings', { key, value, updated_at: H.ts(ctx.asAt, 6) });
  });
  summary(ctx);
}

function orderEvents(ctx) {
  const U = ctx.userIds;
  const rows = all(`SELECT id, ref, origin, status, prior_status, hold_reason, reject_reason, order_date, dispatched_date, delivered_date, created_by, created_at, amended, on_time, in_full, notes, promised_date
    FROM orders ORDER BY id`);
  for (const o of rows) {
    const ev = (from, to, at, user, comment = null) => H.ins('events', { entity: 'order', entity_id: o.id, kind: 'status', from_status: from, to_status: to, comment, user_id: user, created_at: at });
    let prev;
    if (o.origin === 'portal') { ev(null, 'submitted', o.created_at, o.created_by); prev = 'submitted'; }
    else prev = null;
    if (o.status === 'submitted') continue;
    if (o.status === 'cancelled') { ev('submitted', 'cancelled', H.ts(H.addDays(o.order_date, 1), 9), o.created_by, o.notes); continue; }
    if (o.status === 'rejected') { ev('submitted', 'rejected', H.ts(H.addWorkdays(o.order_date, 1), 10), U.conor, o.reject_reason); continue; }
    const confAt = H.ts(H.addWorkdays(o.order_date, o.origin === 'portal' ? 1 : 0), o.origin === 'portal' ? 10 : 16);
    let comment = o.origin === 'zeus_cs' ? 'Imported from Zeus customer service' : null;
    if (o.amended) {
      const short = all(`SELECT p.sku, l.cases, l.cases_confirmed, l.amend_reason FROM order_lines l JOIN products p ON p.id = l.product_id WHERE l.order_id = ? AND l.cases_confirmed < l.cases`, o.id);
      comment = `Zeus amended this order: ${short.map(s => `${s.sku} confirmed ${s.cases_confirmed} of ${s.cases} (${s.amend_reason})`).join('; ')}`;
    }
    ev(prev, 'confirmed', confAt, o.origin === 'portal' ? U.conor : null, comment); prev = 'confirmed';
    if (o.status === 'on_hold') { ev('confirmed', 'on_hold', H.ts('2026-12-11', 10), U.conor, o.hold_reason); continue; }
    if (o.status === 'in_production') { ev('confirmed', 'in_production', H.ts('2026-12-09', 8), U.conor); continue; }
    if (o.dispatched_date) { ev(prev, 'dispatched', H.ts(o.dispatched_date, 14), null, 'Shipment departed'); prev = 'dispatched'; }
    if (o.delivered_date) {
      ev(prev, 'delivered', H.ts(o.delivered_date, 15), null, o.on_time && o.in_full ? null : o.notes);
      if (o.status === 'closed') ev('delivered', 'closed', H.ts(H.addDays(o.delivered_date, 14), 2), null, 'Closed automatically after 14 days with no open complaint');
    }
  }
}

function shipmentEvents(ctx) {
  for (const s of all('SELECT id, status, delayed, delay_reason, departed, arrived, eta, eta_original FROM shipments')) {
    const ev = (from, to, at, kind = 'status', comment = null) => H.ins('events', { entity: 'shipment', entity_id: s.id, kind, from_status: from, to_status: to, comment, user_id: null, created_at: at });
    ev('booked', 'in_transit', H.ts(s.departed, 13));
    if (s.delayed) ev(null, null, H.ts(H.addDays(s.eta_original, -2), 9), 'note', `Delay flagged: ${s.delay_reason} ETA ${s.eta_original} → ${s.eta}.`);
    if (s.arrived) ev('in_transit', 'delivered', H.ts(s.arrived, 15));
  }
}

function alerts(ctx) {
  const AS_AT = ctx.asAt; const S = ctx.supply;
  const A = (row) => H.ins('alerts', { manual: 0, commercial: 0, owner_side: null, resolved_at: null, resolved_by: null, market_code: null, ...row });
  const cover = S.cup12IE.cover;
  A({ level: 'danger', pillar: 'supply_chain', title: 'Projected low stock – 12oz Cups (IE)', detail: `${cover} days cover – Replenishment recommended`,
    link: '/supply-chain/stock?market=IE&sku=CK-CUP-12', market_code: 'IE', source_key: 'low_stock:CK-CUP-12:IE', owner_side: 'zeus', created_at: '2026-12-10T02:00:00Z' });
  const del = get('SELECT s.ref, s.eta, s.eta_original FROM shipments s WHERE s.delayed = 1 AND s.status = ?', 'in_transit');
  A({ level: 'warning', pillar: 'supply_chain', title: `Shipment delayed – ${del.ref}`, detail: `Site A → Dublin DC · ETA ${H.fmtDate(del.eta)} (+${H.diffDays(del.eta, del.eta_original)} days)`,
    link: `/supply-chain/shipments/${del.ref}`, market_code: 'IE', source_key: `shipment_delayed:${del.ref}`, owner_side: 'zeus', created_at: '2026-12-12T09:00:00Z' });
  A({ level: 'warning', pillar: 'compliance', title: 'Regulatory update – PPWR', detail: 'New guidance published – Review impacts', link: `/compliance/updates?id=${ctx.ppwrUpdateId}`,
    source_key: `reg_update:${ctx.ppwrUpdateId}`, owner_side: 'circle_k', created_at: '2026-12-01T09:00:00Z' });
  const fsc = get(`SELECT c.id, c.expires, s.id AS site_id FROM site_certifications c JOIN sites s ON s.id = c.site_id WHERE s.code = 'MFG-A' AND c.scheme LIKE 'FSC%'`);
  A({ level: 'info', pillar: 'compliance', title: 'Certificate expiry', detail: `FSC Chain of Custody – Expires in ${H.diffDays(fsc.expires, AS_AT)} days`,
    link: `/manufacturing/sites/${fsc.site_id}`, source_key: `cert_expiring:${fsc.id}`, owner_side: 'zeus', created_at: '2026-11-30T02:00:00Z' });
  const hb = get("SELECT b.batch, p.name FROM batches b JOIN products p ON p.id = b.product_id WHERE b.result = 'on_hold'");
  A({ level: 'warning', pillar: 'quality', title: `Batch on hold – ${hb.batch}`, detail: `${hb.name} · lid fit under investigation (complaints NO, SE)`,
    link: `/manufacturing/batches/${hb.batch}`, source_key: `batch_hold:${hb.batch}`, owner_side: 'zeus', created_at: H.ts(S.holdDate, 10) });
  const ft = get(`SELECT t.id, p.name, tt.name AS test, t.next_due FROM tests t JOIN products p ON p.id = t.product_id JOIN test_types tt ON tt.id = t.test_type_id WHERE t.outcome = 'fail'`);
  A({ level: 'danger', pillar: 'quality', title: `Test failed – ${ft.name} – ${ft.test}`, detail: `Retest scheduled ${H.fmtDate(ft.next_due)}`,
    link: `/testing/results?test=${ft.id}`, source_key: `test_failed:${ft.id}`, owner_side: 'zeus', created_at: '2026-11-27T10:00:00Z' });
  const au = get(`SELECT a.id, a.audit_date FROM audits a JOIN sites s ON s.id = a.site_id WHERE s.code = 'MFG-A' AND a.status = 'scheduled' AND a.audit_type = 'FSC CoC'`);
  A({ level: 'info', pillar: 'quality', title: 'Audit due – Site A FSC CoC recertification', detail: `${H.fmtDate(au.audit_date)} (in ${H.diffDays(au.audit_date, AS_AT)} days)`,
    link: '/manufacturing/audits', source_key: `audit_due:${au.id}`, owner_side: 'zeus', created_at: '2026-11-13T02:00:00Z' });
  // resolved history: rejected batch, earlier delayed shipments, an earlier low-stock line
  const rb = get("SELECT b.batch, b.produced, p.name FROM batches b JOIN products p ON p.id = b.product_id WHERE b.result = 'rejected'");
  A({ level: 'danger', pillar: 'quality', title: `Batch rejected – ${rb.batch}`, detail: `${rb.name} · seam strength below specification; not shipped`, link: `/manufacturing/batches/${rb.batch}`,
    source_key: `batch_rejected:${rb.batch}`, owner_side: 'zeus', created_at: H.ts(H.addDays(rb.produced, 1), 10), resolved_at: H.ts(H.addDays(rb.produced, 8), 10) });
  for (const s of all("SELECT ref, eta, eta_original, arrived, market_code FROM shipments WHERE delayed = 1 AND status = 'delivered' ORDER BY departed DESC LIMIT 12"))
    A({ level: 'warning', pillar: 'supply_chain', title: `Shipment delayed – ${s.ref}`, detail: `ETA ${H.fmtDate(s.eta)} (+${H.diffDays(s.eta, s.eta_original)} days)`, link: `/supply-chain/shipments/${s.ref}`,
      market_code: s.market_code, source_key: `shipment_delayed:${s.ref}`, owner_side: 'zeus', created_at: H.ts(H.addDays(s.eta_original, -2), 9), resolved_at: H.ts(s.arrived, 15) });
  for (const u of all("SELECT u.id, u.title, u.published, u.reviewed_at, g.short_name FROM reg_updates u JOIN regulations g ON g.id = u.regulation_id WHERE u.impact IN ('high','medium') AND u.reviewed_at IS NOT NULL"))
    A({ level: 'warning', pillar: 'compliance', title: `Regulatory update – ${u.short_name}`, detail: `${u.title} – Review impacts`, link: `/compliance/updates?id=${u.id}`,
      source_key: `reg_update:${u.id}`, owner_side: 'circle_k', created_at: H.ts(u.published, 9), resolved_at: u.reviewed_at });
}

function notifications(ctx, R) {
  const U = ctx.userIds; const S = ctx.supply;
  const rows = [];
  const N = (users, n) => { for (const u of users) rows.push({ user: u, ...n }); };
  const del = get('SELECT id, ref, eta FROM shipments WHERE delayed = 1 AND status = ?', 'in_transit');
  const ppwr = ctx.ppwrUpdateId;
  const pn3 = get("SELECT id, ref, title, effective FROM price_notices WHERE ref = 'PN-2026-003'");
  const pn2 = get("SELECT id, ref FROM price_notices WHERE ref = 'PN-2026-002'");
  const g5 = get("SELECT id, ref, title FROM npd_projects WHERE ref = 'NPD-2026-007'");
  const idea = get("SELECT id, ref, title FROM npd_projects WHERE ref = 'NPD-2026-009'");
  const capa = get("SELECT id, ref FROM complaints WHERE status = 'capa_proposed'");
  const cNO = get("SELECT id, ref FROM complaints WHERE status = 'investigating'");
  const cSE = get("SELECT id, ref FROM complaints WHERE status = 'acknowledged'");
  const ft = get("SELECT t.id, p.name FROM tests t JOIN products p ON p.id = t.product_id WHERE t.outcome = 'fail'");
  const hb = get("SELECT batch FROM batches WHERE result = 'on_hold'");
  const submitted = all("SELECT id, ref, market_code, created_at, urgent FROM orders WHERE status = 'submitted'");
  const amendedIE = get("SELECT id, ref FROM orders WHERE market_code = 'IE' AND status = 'confirmed' AND amended = 1");
  const dispNO = get("SELECT id, ref FROM orders WHERE market_code = 'NO' AND status = 'dispatched'");
  const unreadEnq = all(`SELECT e.id, e.ref, e.subject, e.last_message_at FROM enquiries e JOIN enquiry_reads r ON r.enquiry_id = e.id AND r.user_id = ? WHERE r.read_at < e.last_message_at`, U.clara);
  const smp = ctx.samples;
  const lowStock = { type: 'low_stock', group: 'supply', priority: 'immediate', title: 'Projected low stock – 12oz Cups (IE)', detail: `${S.cup12IE.cover} days cover – Replenishment recommended`,
    link: '/supply-chain/stock?market=IE&sku=CK-CUP-12', entity: 'product', entityId: ctx.products['CK-CUP-12'].id, at: '2026-12-10T02:00:00Z', key: 'low_stock:CK-CUP-12:IE:2026-12-10' };
  N([U.clara, U.aoife, U.conor], lowStock);
  N([U.clara, U.aoife, U.conor], { type: 'shipment_delayed', group: 'supply', priority: 'immediate', title: `Shipment delayed – ${del.ref}`, detail: `Site A → Dublin DC · new ETA ${H.fmtDate(del.eta)}`,
    link: `/supply-chain/shipments/${del.ref}`, entity: 'shipment', entityId: del.id, at: '2026-12-12T09:00:00Z', key: `shipment_delayed:${del.id}:2026-12-12` });
  N([U.clara, U.sanna, U.erik], { type: 'reg_update', group: 'regulatory', priority: 'digest', title: 'Regulatory update – PPWR', detail: 'New guidance published – Review impacts',
    link: `/compliance/updates?id=${ppwr}`, entity: 'reg_update', entityId: ppwr, at: '2026-12-01T09:05:00Z', key: `reg_update:${ppwr}:published` });
  N([U.clara], { type: 'price_notice_issued', group: 'commercial', priority: 'immediate', title: `New price notice ${pn3.ref}`, detail: `${pn3.title} – effective ${H.fmtDate(pn3.effective)}`,
    link: `/commercial/notices?ref=${pn3.ref}`, entity: 'price_notice', entityId: pn3.id, at: '2026-12-08T10:00:00Z', key: `pn-${pn3.id}-issued` });
  N([U.conor], { type: 'price_notice_acknowledged', group: 'commercial', priority: 'immediate', title: `Price notice ${pn2.ref} acknowledged`, detail: 'Acknowledged by Clara Kelly',
    link: `/commercial/notices?ref=${pn2.ref}`, entity: 'price_notice', entityId: pn2.id, at: '2026-10-27T14:00:00Z', key: `pn-${pn2.id}-ack` });
  N([U.clara], { type: 'npd_gate_submitted', group: 'npd', priority: 'immediate', title: `Gate G5 awaiting your decision – ${g5.ref}`, detail: g5.title,
    link: `/innovation/${g5.ref}`, entity: 'npd', entityId: g5.id, at: '2026-12-04T10:00:00Z', key: `npd-${g5.id}-G5-submitted` });
  N([U.conor], { type: 'npd_idea', group: 'npd', priority: 'immediate', title: `New idea submitted – ${idea.ref}`, detail: idea.title, link: `/innovation/${idea.ref}`, entity: 'npd', entityId: idea.id, at: '2026-12-02T10:00:00Z', key: `npd-${idea.id}-idea` });
  N([U.clara], { type: 'complaint_capa', group: 'complaints', priority: 'immediate', title: `CAPA plan to review – ${capa.ref}`, detail: 'Investigation and corrective actions shared by Zeus QA',
    link: `/complaints/${capa.ref}`, entity: 'complaint', entityId: capa.id, at: H.ts(get('SELECT substr(investigation_shared_at,1,10) d FROM complaints WHERE id = ?', capa.id).d, 15), key: `complaint-${capa.id}-capa` });
  N([U.olav], { type: 'complaint_acknowledged', group: 'complaints', priority: 'immediate', title: `Complaint acknowledged – ${cNO.ref}`, detail: 'Owner: Marta Nowak (Zeus QA); batch put on hold',
    link: `/complaints/${cNO.ref}`, entity: 'complaint', entityId: cNO.id, at: '2026-11-27T15:00:00Z', key: `complaint-${cNO.id}-ack` });
  N([U.clara], { type: 'complaint_acknowledged', group: 'complaints', priority: 'immediate', title: `Complaint acknowledged – ${cSE.ref}`, detail: 'Owner: Marta Nowak (Zeus QA)',
    link: `/complaints/${cSE.ref}`, entity: 'complaint', entityId: cSE.id, at: '2026-12-10T11:00:00Z', key: `complaint-${cSE.id}-ack` });
  N([U.marta, U.conor], { type: 'complaint_raised', group: 'complaints', priority: 'immediate', title: `Complaint raised – ${cSE.ref}`, detail: 'Quality defect · 12–20 OZ LID · Sweden',
    link: `/complaints/${cSE.ref}`, entity: 'complaint', entityId: cSE.id, at: '2026-12-09T10:00:00Z', key: `complaint-${cSE.id}-raised` });
  N([U.marta, U.conor], { type: 'complaint_raised', group: 'complaints', priority: 'immediate', title: `Complaint raised – ${cNO.ref}`, detail: 'Quality defect · 12–20 OZ LID · Norway',
    link: `/complaints/${cNO.ref}`, entity: 'complaint', entityId: cNO.id, at: '2026-11-27T09:00:00Z', key: `complaint-${cNO.id}-raised` });
  N([U.marta, U.conor], { type: 'test_failed', group: 'documents', priority: 'critical', title: `Test failed – ${ft.name} – Water absorption (Cobb60)`, detail: 'Retest scheduled 22 Dec 2026',
    link: `/testing/results?test=${ft.id}`, entity: 'test', entityId: ft.id, at: '2026-11-27T10:00:00Z', key: `test-${ft.id}-failed` });
  N([U.marta], { type: 'batch_on_hold', group: 'complaints', priority: 'immediate', title: `Batch on hold – ${hb.batch}`, detail: 'Lid fit investigation (NO, SE)', link: `/manufacturing/batches/${hb.batch}`,
    entity: 'batch', entityId: hb.batch, at: H.ts(S.holdDate, 10), key: `batch-${hb.batch}-hold` });
  N([U.marta, U.sanna], { type: 'document_expiring', group: 'documents', priority: 'digest', title: 'Certificate expiring – FSC Chain of Custody (Site A)', detail: 'Expires 29 Jan 2027 (45 days); recertification audit 12 Jan 2027',
    link: '/documents?status=expiring', entity: 'site_certification', entityId: 'MFG-A-FSC', at: '2026-12-15T02:00:00Z', key: 'cert-MFG-A-FSC-45d' });
  N([U.marta], { type: 'audit_due', group: 'documents', priority: 'digest', title: 'Audit due in 28 days – Site A FSC CoC recertification', detail: '12 Jan 2027', link: '/manufacturing/audits',
    entity: 'audit', entityId: 'MFG-A-FSC', at: '2026-12-15T02:00:00Z', key: 'audit-MFG-A-FSC-28d' });
  N([U.sanna, U.marta], { type: 'epr_due', group: 'regulatory', priority: 'digest', title: 'EPR return due in 26 days – Denmark', detail: 'Quarterly return Q4 2026 due 10 Jan 2027', link: '/compliance/epr?market=DK',
    entity: 'epr_scheme', entityId: 'DK', at: '2026-12-15T02:00:00Z', key: 'epr-DK-2027-01-10-30d' });
  for (const o of submitted) N([U.conor], { type: 'order_submitted', group: 'supply', priority: 'immediate', title: `${o.urgent ? 'Urgent reorder' : 'Reorder request'} submitted – ${o.ref}`, detail: `Market ${o.market_code} · awaiting confirmation`,
    link: `/supply-chain/orders/${o.ref}`, entity: 'order', entityId: o.id, at: o.created_at, key: `order-${o.id}-submitted` });
  if (amendedIE) N([U.aoife], { type: 'order_amendment', group: 'supply', priority: 'immediate', title: `Zeus amended order ${amendedIE.ref}`, detail: 'CK-CUP-12 confirmed short; balance on the delayed shipment',
    link: `/supply-chain/orders/${amendedIE.ref}`, entity: 'order', entityId: amendedIE.id, at: '2026-12-08T12:00:00Z', key: `order-${amendedIE.id}-amended` });
  if (dispNO) N([U.olav], { type: 'order_update', group: 'supply', priority: 'immediate', title: `Order dispatched – ${dispNO.ref}`, detail: 'Delivery to Fjordline Grossist on 16 Dec',
    link: `/supply-chain/orders/${dispNO.ref}`, entity: 'order', entityId: dispNO.id, at: '2026-12-14T14:00:00Z', key: `order-${dispNO.id}-dispatched` });
  for (const e of unreadEnq) N([U.clara], { type: 'enquiry_reply', group: 'enquiries', priority: 'immediate', title: `New reply – ${e.ref}`, detail: e.subject, link: `/enquiries/${e.ref}`,
    entity: 'enquiry', entityId: e.id, at: e.last_message_at, key: `enq-${e.id}-reply-${e.last_message_at}` });
  const aEnq = get("SELECT id, ref, subject, last_message_at FROM enquiries WHERE created_by = ? AND status = 'awaiting_customer'", U.aoife);
  if (aEnq) N([U.aoife], { type: 'enquiry_reply', group: 'enquiries', priority: 'immediate', title: `New reply – ${aEnq.ref}`, detail: aEnq.subject, link: `/enquiries/${aEnq.ref}`, entity: 'enquiry', entityId: aEnq.id, at: aEnq.last_message_at, key: `enq-${aEnq.id}-reply`, read: true });
  const sEnq = get("SELECT id, ref, subject, last_message_at FROM enquiries WHERE status = 'awaiting_zeus'");
  if (sEnq) N([U.marta], { type: 'enquiry_reply', group: 'enquiries', priority: 'immediate', title: `New reply – ${sEnq.ref}`, detail: sEnq.subject, link: `/enquiries/${sEnq.ref}`, entity: 'enquiry', entityId: sEnq.id, at: sEnq.last_message_at, key: `enq-${sEnq.id}-reply` });
  N([U.aoife], { type: 'sample_status', group: 'samples', priority: 'immediate', title: `Sample request dispatched – ${smp.dispatched.ref}`, detail: 'Parcel carrier (tracked) TRK-IE-58201944', link: `/catalogue/samples?ref=${smp.dispatched.ref}`,
    entity: 'sample_request', entityId: smp.dispatched.id, at: '2026-12-11T15:00:00Z', key: `smp-${smp.dispatched.id}-dispatched` });
  N([U.clara], { type: 'sample_status', group: 'samples', priority: 'immediate', title: `Sample request approved – ${smp.approved.ref}`, detail: 'Expected dispatch within 5 working days', link: `/catalogue/samples?ref=${smp.approved.ref}`,
    entity: 'sample_request', entityId: smp.approved.id, at: '2026-12-10T12:00:00Z', key: `smp-${smp.approved.id}-approved` });
  N([U.clara], { type: 'sample_feedback', group: 'samples', priority: 'immediate', title: `Please give feedback – ${smp.delivered.ref}`, detail: 'Samples delivered on 27 Nov', link: `/catalogue/samples?ref=${smp.delivered.ref}`,
    entity: 'sample_request', entityId: smp.delivered.id, at: '2026-11-27T12:00:00Z', key: `smp-${smp.delivered.id}-feedback` });
  N([U.conor], { type: 'sample_requested', group: 'samples', priority: 'immediate', title: `Sample request – ${smp.requested.ref}`, detail: 'Olav Berg · Norway · 3 products', link: `/catalogue/samples?ref=${smp.requested.ref}`,
    entity: 'sample_request', entityId: smp.requested.id, at: '2026-12-14T10:00:00Z', key: `smp-${smp.requested.id}-requested` });
  N([U.admin], { type: 'enquiry_new', group: 'enquiries', priority: 'immediate', title: 'Portal support enquiry closed', detail: 'Portal access for the Baltic category assistant', link: '/enquiries?status=closed',
    entity: 'enquiry', entityId: null, at: '2026-09-28T02:00:00Z', key: 'enq-portal-closed', read: true });

  // Read state: older than 3 days read (unless flagged unread on purpose); newest stay unread.
  const keepUnread = new Set(['low_stock', 'shipment_delayed', 'npd_gate_submitted', 'complaint_capa', 'enquiry_reply', 'order_submitted', 'epr_due', 'document_expiring', 'audit_due', 'sample_requested', 'order_dispatched']);
  for (const n of rows) {
    const old = n.at < '2026-12-12';
    const unread = !n.read && (keepUnread.has(n.type) ? true : !old);
    const readAt = unread ? null : H.ts(H.addDays(n.at.slice(0, 10), R.int(0, 1)), 17);
    H.ins('notifications', { user_id: n.user, type: n.type, type_group: n.group, priority: n.priority, title: n.title, detail: n.detail, link: n.link,
      entity: n.entity, entity_id: n.entityId == null ? null : String(n.entityId), dedupe_key: n.key, created_at: n.at, read_at: readAt,
      emailed_at: n.priority === 'immediate' || n.priority === 'critical' ? n.at : null });
  }
}

function sequences() {
  const set = (prefix, table, col = 'ref') => {
    for (const r of all(`SELECT substr(${col}, ${prefix.length + 2}, 4) AS y, MAX(CAST(substr(${col}, ${prefix.length + 7}) AS INTEGER)) AS n FROM ${table} WHERE ${col} LIKE '${prefix}-%' GROUP BY y`))
      H.ins('sequences', { prefix, year: Number(r.y), next: r.n + 1 });
  };
  set('ORD', 'orders'); set('SHP', 'shipments'); set('CMP', 'complaints'); set('ENQ', 'enquiries'); set('SMP', 'sample_requests'); set('NPD', 'npd_projects'); set('PN', 'price_notices');
}

function summary(ctx) {
  const S = ctx.supply; const AS = ctx.asAt; const f12 = H.addDays(AS, -364);
  const del = (a, b) => get(`SELECT SUM(l.cases_delivered * l.price_minor) / 100.0 AS eur, SUM(l.cases_delivered * p.case_qty) AS units, SUM(l.cases_delivered) AS cases,
      SUM(l.cases) AS ordered, SUM(MIN(l.cases_delivered, l.cases)) AS filled
    FROM order_lines l JOIN orders o ON o.id = l.order_id JOIN products p ON p.id = l.product_id WHERE o.status IN ('delivered','closed') AND o.delivered_date BETWEEN ? AND ?`, a, b);
  const prior = ctx.world.PRIOR_WEIGHT;
  const tonnes = (a, b) => H.sum(all(`SELECT p.sku, p.weight_g, o.delivered_date < '2026-01-01' AS old, SUM(l.cases_delivered * p.case_qty) AS u FROM order_lines l JOIN orders o ON o.id = l.order_id
      JOIN products p ON p.id = l.product_id WHERE o.status IN ('delivered','closed') AND o.delivered_date BETWEEN ? AND ? GROUP BY 1, 3`, a, b),
    r => r.u * (r.old && prior[r.sku] ? prior[r.sku] : r.weight_g) / 1e6);
  const otif = (a, b) => get(`SELECT COUNT(*) AS n, SUM(on_time = 1 AND in_full = 1) AS ok FROM orders WHERE status IN ('delivered','closed') AND delivered_date BETWEEN ? AND ?`, a, b);
  const y25 = del('2025-01-01', '2025-12-31'), y26 = del('2026-01-01', '2026-12-31'), r12 = del(f12, AS);
  const o12 = otif(f12, AS);
  const comp = get(`SELECT SUM(qty) AS q FROM complaints WHERE internal = 0 AND status NOT IN ('draft','withdrawn','not_justified') AND substr(raised_at,1,10) BETWEEN ? AND ?`, f12, AS).q || 0;
  const dc = get("SELECT SUM(cases) AS c FROM stock WHERE location_type = 'warehouse'").c, ws = get("SELECT SUM(cases) AS c FROM stock WHERE location_type = 'wholesaler'").c;
  const it = get("SELECT COUNT(*) AS n, SUM(delayed) AS d FROM shipments WHERE status = 'in_transit'");
  const m = v => `€${(v / 1e6).toFixed(2)}M`;
  const pct = (a, b) => `${(a / b * 100).toFixed(2)}%`;
  const L = [
    ['Spend delivered 2025 (calendar)', m(y25.eur)], ['Spend delivered 2026 (to as-at)', m(y26.eur)], ['Spend delivered, last 12 months', `${m(r12.eur)} (${((r12.eur / y25.eur - 1) * 100).toFixed(1)}% vs 2025)`],
    ['Units delivered 2026 / last 12 m', `${(y26.units / 1e6).toFixed(1)}M / ${(r12.units / 1e6).toFixed(1)}M (${(r12.units / 12e6).toFixed(1)}M per month)`],
    ['Tonnage 2025 / last 12 months', `${Math.round(tonnes('2025-01-01', '2025-12-31'))} t / ${Math.round(tonnes(f12, AS))} t`],
    ['OTIF, last 12 months', `${pct(o12.ok, o12.n)} (${o12.n - o12.ok} of ${o12.n} orders late or short)`],
    ['Line fill (availability), last 12 m', pct(r12.filled, r12.ordered)],
    ['Quality acceptance, last 12 months', `${(100 - comp / r12.cases * 100).toFixed(2)}% (${comp} complaint cases / ${r12.cases} delivered)`],
    ['Shipments in transit', `${it.n} (${it.d} delayed)`],
    ['CK-CUP-12 / IE cover', `${S.cup12IE.cover} days (DC ${S.cup12IE.dc} + wholesaler ${S.cup12IE.ws} cases; usage ${Math.round(S.cup12IE.usage)}/week)`],
    ['Stock: DC / wholesalers', `${dc.toLocaleString('en-GB')} / ${ws.toLocaleString('en-GB')} cases`],
    ['Batches last 12 m / mean ppm', (() => { const b = get(`SELECT COUNT(*) AS n, AVG(defects_ppm) AS p FROM batches WHERE produced BETWEEN ? AND ?`, f12, AS); return `${b.n} / ${Math.round(b.p)} ppm`; })()],
  ];
  console.log('\n  ── Data Manager sanity summary (as at ' + AS + ') ──');
  for (const [k, v] of L) console.log(`  ${k.padEnd(38)} ${v}`);
  console.log('');
}
