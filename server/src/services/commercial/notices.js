// Price notices (spec 4.10.5, workflow 5.11). Effective dates are applied lazily (no nightly job in phase 1).
import { all, get, run, insert, update, tx, nowIso } from '../../db.js';
import { today, addDays, daysBetween, money, toMinor, badRequest, notFound, forbidden, ruleViolation, conflict, camel } from '../../lib/http.js';
import { can } from '../../auth/permissions.js';
import { event, eventsFor, notify, raiseAlert, resolveAlert, audit } from '../../lib/activity.js';
import { governingAgreement, userName } from './common.js';

export const NOTICE_STATES = ['draft', 'issued', 'acknowledged', 'queried', 'effective', 'withdrawn'];

/** Transition table (5.11): from → [{ to, perm, comment }] */
const T = {
  draft: [{ to: 'issued', perm: 'prices.publish' }, { to: 'withdrawn', perm: 'prices.publish', comment: true }],
  issued: [{ to: 'acknowledged', perm: 'prices.acknowledge' }, { to: 'queried', perm: 'prices.acknowledge', comment: true }, { to: 'withdrawn', perm: 'prices.publish', comment: true }],
  acknowledged: [{ to: 'queried', perm: 'prices.acknowledge', comment: true }, { to: 'withdrawn', perm: 'prices.publish', comment: true }],
  queried: [{ to: 'issued', perm: 'prices.publish' }, { to: 'withdrawn', perm: 'prices.publish', comment: true }],
  effective: [], withdrawn: [],
};
const LABEL = { issued: 'Issue', acknowledged: 'Acknowledge receipt', queried: 'Query', withdrawn: 'Withdraw' };

export function allowedTransitions(user, n) {
  return (T[n.status] || []).filter(t => can(user, t.perm))
    .map(t => ({ to: t.to, label: n.status === 'queried' && t.to === 'issued' ? 'Respond and re-issue' : LABEL[t.to], commentRequired: !!t.comment }));
}

/** Move due notices to Effective and apply prices; flag queried notices past their date (WF-1105). Idempotent. */
export function applyDueNotices() {
  const t = today();
  const due = all("SELECT * FROM price_notices WHERE status IN ('issued','acknowledged') AND effective <= ?", t);
  for (const n of due) {
    tx(() => {
      const lines = all('SELECT * FROM price_notice_lines WHERE notice_id = ?', n.id);
      for (const l of lines) {
        const p = get('SELECT id, price_minor, currency FROM products WHERE id = ?', l.product_id);
        const old = p?.price_minor ?? l.old_minor;
        insert('price_history', { product_id: l.product_id, market_code: null, effective: n.effective, price_minor: l.new_minor, currency: l.currency,
          change_pct: old ? Math.round(((l.new_minor - old) / old) * 10000) / 100 : null, reason: n.reason || n.title, notice_id: n.id,
          created_by: n.created_by, created_at: nowIso(), source: 'portal' });
        run('UPDATE products SET price_minor = ?, price_valid_from = ?, updated_at = ? WHERE id = ?', l.new_minor, n.effective, nowIso(), l.product_id);
      }
      run("UPDATE price_notices SET status = 'effective', updated_at = ? WHERE id = ?", nowIso(), n.id);
      event('price_notice', n.id, { from: n.status, to: 'effective', comment: `Effective ${n.effective}: ${lines.length} prices updated in the price list.` });
      notify({ roles: ['ck_category', 'zeus_am'] }, { type: 'price_notice_effective', group: 'commercial', title: `Price notice ${n.ref} is now effective`,
        detail: n.title, link: `/commercial/notices?ref=${n.ref}`, entity: 'price_notice', entityId: n.id, dedupeKey: `pn-effective-${n.id}` });
      resolveAlert(`price_notice_blocked:${n.id}`);
    });
  }
  for (const n of all("SELECT * FROM price_notices WHERE status = 'queried' AND effective <= ?", t)) {
    raiseAlert({ sourceKey: `price_notice_blocked:${n.id}`, level: 'warning', pillar: 'commercial', commercial: 1, ownerSide: 'zeus',
      title: `Price notice ${n.ref} not applied`, detail: 'Still queried on its effective date – respond to the query to apply it.', link: `/commercial/notices?ref=${n.ref}` });
  }
  return due.length;
}

function lineAgg(noticeId) {
  return get(`SELECT COUNT(*) AS n, SUM(new_minor) AS newSum, SUM(old_minor) AS oldSum,
      AVG(CASE WHEN old_minor > 0 THEN (new_minor - old_minor) * 100.0 / old_minor END) AS avgPct FROM price_notice_lines WHERE notice_id = ?`, noticeId);
}

function shape(n, user) {
  const a = lineAgg(n.id);
  const t = today();
  return {
    id: n.id, ref: n.ref, title: n.title, reason: n.reason, effective: n.effective, status: n.status, revision: n.revision,
    issuedAt: n.issued_at, shortNotice: !!n.short_notice, shortNoticeNote: n.short_notice_note,
    acknowledgedBy: userName(n.acknowledged_by), acknowledgedAt: n.acknowledged_at, withdrawnReason: n.withdrawn_reason,
    createdBy: userName(n.created_by), createdAt: n.created_at, updatedAt: n.updated_at,
    products: a.n, avgChangePct: a.avgPct == null ? null : Math.round(a.avgPct * 10) / 10,
    daysToEffective: daysBetween(t, n.effective), blocked: n.status === 'queried' && n.effective <= t,
    revisedAt: n.revision > 1 ? n.updated_at : null,
    allowedTransitions: user ? allowedTransitions(user, n) : [],
  };
}

export function listNotices(req) {
  applyDueNotices();
  const w = []; const p = [];
  if (!can(req.user, 'prices.publish')) w.push("status <> 'draft'");
  if (req.query.status) { w.push('status = ?'); p.push(req.query.status); }
  if (req.query.sku) { w.push('EXISTS (SELECT 1 FROM price_notice_lines nl JOIN products np ON np.id = nl.product_id WHERE nl.notice_id = price_notices.id AND np.sku = ?)'); p.push(String(req.query.sku)); }
  const rows = all(`SELECT * FROM price_notices ${w.length ? 'WHERE ' + w.join(' AND ') : ''} ORDER BY COALESCE(issued_at, created_at) DESC, id DESC`, ...p);
  return rows.map(n => shape(n, req.user));
}

export function findNotice(req, ref) {
  const n = get('SELECT * FROM price_notices WHERE ref = ? OR id = ?', ref, Number(ref) || -1);
  if (!n || (n.status === 'draft' && !can(req.user, 'prices.publish'))) throw notFound('Price notice not found.');
  return n;
}

export function noticeDetail(req, ref) {
  applyDueNotices();
  const n = findNotice(req, ref);
  const lines = all(`SELECT l.*, p.sku, p.name, p.case_qty, p.price_minor AS current_minor FROM price_notice_lines l JOIN products p ON p.id = l.product_id
    WHERE l.notice_id = ? ORDER BY p.sku`, n.id).map(l => {
    const old = n.status === 'effective' ? l.old_minor : (l.current_minor ?? l.old_minor);
    return { id: l.id, sku: l.sku, name: l.name, caseQty: l.case_qty, currentPrice: money(old, l.currency), newPrice: money(l.new_minor, l.currency),
      changePct: old ? Math.round(((l.new_minor - old) / old) * 1000) / 10 : null, effective: n.effective };
  });
  const comments = all(`SELECT c.id, c.body, c.created_at, u.first_name, u.last_name, u.org FROM comments c JOIN users u ON u.id = c.user_id
    WHERE c.entity = 'price_notice' AND c.entity_id = ? AND (c.internal = 0 OR ? = 'zeus') ORDER BY c.created_at, c.id`, n.id, req.user.org)
    .map(c => ({ id: c.id, body: c.body, createdAt: c.created_at, author: `${c.first_name} ${c.last_name}`, firstName: c.first_name, lastName: c.last_name, org: c.org }));
  const attachments = all("SELECT id, file_name, mime, size, created_at FROM attachments WHERE entity = 'price_notice' AND entity_id = ?", n.id).map(camel);
  const docs = all(`SELECT d.id, d.name, v.mime FROM documents d LEFT JOIN document_versions v ON v.id = d.current_version_id
    WHERE d.type_id = 'price-notice' AND d.status = 'approved' AND (d.reference_no = ? OR d.name LIKE ?)`, n.ref, `%${n.ref}%`).map(camel);
  const ag = governingAgreement();
  return { ...shape(n, req.user), lines, comments, attachments, documents: docs, events: eventsFor('price_notice', n.id),
    noticeDays: ag?.notice_days ?? null, agreement: ag ? { id: ag.id, title: ag.title } : null };
}

/** Validate + resolve lines [{ sku, newPrice }] (newPrice as amount or {amount}). */
function resolveLines(lines) {
  if (!Array.isArray(lines)) return [];
  const seen = new Set();
  return lines.map(l => {
    const p = get('SELECT id, sku, price_minor, currency FROM products WHERE sku = ?', l.sku);
    if (!p) throw badRequest(`Unknown product ${l.sku}.`, { lines: `Unknown product ${l.sku}` });
    if (seen.has(p.id)) throw badRequest(`${l.sku} is listed twice.`, { lines: `${l.sku} is listed twice` });
    seen.add(p.id);
    const nm = toMinor(l.newPrice);
    if (!(nm > 0)) throw badRequest(`Enter a new price for ${l.sku}.`, { lines: `Enter a new price for ${l.sku}` });
    return { product_id: p.id, old_minor: p.price_minor, new_minor: nm, currency: p.currency || 'EUR' };
  });
}

function checkNoticePeriod(effective, shortNotice, note) {
  const t = today();
  if (effective <= t) throw ruleViolation('The effective date must be in the future.');
  const ag = governingAgreement();
  if (ag?.notice_days && effective < addDays(t, ag.notice_days)) {
    if (!shortNotice) throw ruleViolation(`The agreement requires ${ag.notice_days} days' notice (effective on or after ${addDays(t, ag.notice_days)}). Tick "Shorter notice agreed with Circle K" to proceed.`);
    if (!note?.trim()) throw badRequest('Add a note about the shorter notice agreed.', { shortNoticeNote: 'Required with shorter notice' });
  }
}

function nextNoticeRef() {
  const y = today().slice(0, 4);
  const rows = all('SELECT ref FROM price_notices WHERE ref LIKE ?', `PN-${y}-%`);
  const max = rows.reduce((m, r) => Math.max(m, parseInt(r.ref.split('-')[2], 10) || 0), 0);
  return `PN-${y}-${String(max + 1).padStart(3, '0')}`;
}

export function createNotice(req, body) {
  const lines = resolveLines(body.lines);
  if (!body.title?.trim()) throw badRequest('Enter a title.', { title: 'Required' });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(body.effective || '')) throw badRequest('Enter the effective date.', { effective: 'Required' });
  if (body.issue) {
    if (!lines.length) throw ruleViolation('Add at least one product line before issuing.');
    checkNoticePeriod(body.effective, body.shortNotice, body.shortNoticeNote);
  }
  const at = nowIso();
  const id = tx(() => {
    const id = insert('price_notices', { ref: nextNoticeRef(), title: body.title.trim(), reason: body.reason || null, effective: body.effective,
      short_notice: body.shortNotice ? 1 : 0, short_notice_note: body.shortNoticeNote || null, status: 'draft', revision: 1,
      created_by: req.user.id, created_at: at, updated_at: at });
    for (const l of lines) insert('price_notice_lines', { notice_id: id, ...l });
    event('price_notice', id, { to: 'draft', userId: req.user.id, comment: 'Draft created' });
    return id;
  });
  const n = get('SELECT * FROM price_notices WHERE id = ?', id);
  audit(req, 'create', 'price_notice', id, `Created price notice ${n.ref}`);
  if (body.issue) return transition(req, n.ref, { to: 'issued' });
  return noticeDetail(req, n.ref);
}

/** Edit a Draft, or revise a Queried notice (revision + 1, WF-1104). */
export function updateNotice(req, ref, body) {
  const n = findNotice(req, ref);
  if (!['draft', 'queried'].includes(n.status)) throw conflict('Only a draft or queried notice can be changed.');
  const changes = { updated_at: nowIso() };
  if (body.title !== undefined) changes.title = body.title;
  if (body.reason !== undefined) changes.reason = body.reason;
  if (body.effective !== undefined) changes.effective = body.effective;
  if (body.shortNotice !== undefined) changes.short_notice = body.shortNotice ? 1 : 0;
  if (body.shortNoticeNote !== undefined) changes.short_notice_note = body.shortNoticeNote;
  const revising = n.status === 'queried';
  if (revising) changes.revision = n.revision + 1;
  tx(() => {
    update('price_notices', n.id, changes);
    if (body.lines) { const lines = resolveLines(body.lines); run('DELETE FROM price_notice_lines WHERE notice_id = ?', n.id); for (const l of lines) insert('price_notice_lines', { notice_id: n.id, ...l }); }
    event('price_notice', n.id, { kind: 'edit', userId: req.user.id, comment: revising ? `Revised (revision ${n.revision + 1})` : 'Draft edited' });
  });
  audit(req, revising ? 'revise' : 'update', 'price_notice', n.id, `${revising ? 'Revised' : 'Edited'} ${n.ref}`, n, changes);
  return noticeDetail(req, n.ref);
}

export function transition(req, ref, { to, comment }) {
  const n = findNotice(req, ref);
  const rule = (T[n.status] || []).find(t => t.to === to);
  if (!rule) throw conflict(`A ${n.status} notice cannot move to ${to}.`, 'invalid_transition');
  if (!can(req.user, rule.perm)) throw forbidden();
  if (rule.comment && !comment?.trim()) throw badRequest(to === 'withdrawn' ? 'Enter a reason.' : 'Enter your query.', { comment: 'Required' });
  const at = nowIso();
  const changes = { status: to, updated_at: at };
  if (to === 'issued') {
    const nLines = get('SELECT COUNT(*) AS n FROM price_notice_lines WHERE notice_id = ?', n.id).n;
    if (!nLines) throw ruleViolation('Add at least one product line before issuing.');
    if (n.status === 'draft') { checkNoticePeriod(n.effective, n.short_notice, n.short_notice_note); changes.issued_at = at; }
    // refresh the "current price" snapshot at issue
    run('UPDATE price_notice_lines SET old_minor = (SELECT price_minor FROM products WHERE id = price_notice_lines.product_id) WHERE notice_id = ?', n.id);
  }
  if (to === 'acknowledged') { changes.acknowledged_by = req.user.id; changes.acknowledged_at = at; }
  if (to === 'withdrawn') changes.withdrawn_reason = comment.trim();
  tx(() => {
    update('price_notices', n.id, changes);
    if (comment?.trim() && to !== 'withdrawn') insert('comments', { entity: 'price_notice', entity_id: n.id, user_id: req.user.id, internal: 0, body: comment.trim(), created_at: at });
    event('price_notice', n.id, { from: n.status, to, comment: comment?.trim() || null, userId: req.user.id });
  });
  audit(req, 'transition', 'price_notice', n.id, `${n.ref}: ${n.status} → ${to}`);
  const link = `/commercial/notices?ref=${n.ref}`;
  const base = { group: 'commercial', link, entity: 'price_notice', entityId: n.id, exclude: req.user.id };
  if (to === 'issued') notify({ roles: ['ck_category'] }, { ...base, type: 'price_notice_issued', title: n.status === 'queried' ? `Price notice ${n.ref} revised and re-issued` : `New price notice ${n.ref}`, detail: `${n.title} – effective ${n.effective}`, dedupeKey: `pn-${n.id}-issued-${n.revision}-${at}` });
  if (to === 'acknowledged') notify({ roles: ['zeus_am'] }, { ...base, type: 'price_notice_acknowledged', title: `${n.ref} acknowledged by Circle K`, detail: n.title, dedupeKey: `pn-${n.id}-ack-${at}` });
  if (to === 'queried') notify({ roles: ['zeus_am'] }, { ...base, type: 'price_notice_queried', priority: 'immediate', title: `${n.ref} queried by Circle K`, detail: comment.trim().slice(0, 140), dedupeKey: `pn-${n.id}-query-${at}` });
  if (to === 'withdrawn') { notify({ roles: ['ck_category'] }, { ...base, type: 'price_notice_withdrawn', title: `${n.ref} withdrawn`, detail: comment.trim().slice(0, 140), dedupeKey: `pn-${n.id}-wd` }); resolveAlert(`price_notice_blocked:${n.id}`); }
  if (to === 'issued') resolveAlert(`price_notice_blocked:${n.id}`);
  return noticeDetail(req, n.ref);
}

export function addComment(req, ref, body) {
  const n = findNotice(req, ref);
  if (!body?.trim()) throw badRequest('Enter a comment.', { body: 'Required' });
  insert('comments', { entity: 'price_notice', entity_id: n.id, user_id: req.user.id, internal: 0, body: body.trim(), created_at: nowIso() });
  return noticeDetail(req, n.ref);
}
