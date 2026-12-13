// Enquiries / Ask Zeus (spec 4.15, workflow 5.5, API 6.5.13).
import { all, get, run, insert, update, tx, nowIso, nextRef } from '../../db.js';
import { notFound, forbidden, conflict, badRequest, ruleViolation, paging, list } from '../../lib/http.js';
import { userMarkets, seesCommercial } from '../../lib/scope.js';
import { audit, notify, recipients } from '../../lib/activity.js';
import { can } from '../../auth/permissions.js';
import { storeBuffer, ALLOWED_MIME } from '../../lib/files.js';
import { indexOne } from '../../lib/search.js';
import {
  isZeus, ENQUIRY_CATEGORIES, ENQUIRY_STATUS, OPEN_STATES, categoryLabel, categoryDef, userBrief, zeusAssignees,
  enquiryDue, setting, fullName,
} from './common.js';

export const CONTEXT_TYPES = ['product', 'order', 'shipment', 'document', 'regulation', 'complaint', 'report', 'batch'];

/** WF-509 visibility as an SQL fragment over alias `a` (requester, Zeus roles, Circle K colleagues within scope when shared). */
export function enquiryVisibility(req, a = 'e') {
  const u = req.user;
  if (isZeus(u)) return { sql: '1 = 1', params: [] };
  const scope = req.scope || (req.scope = userMarkets(u));
  const inScope = scope.length ? `${a}.market_code IN (${scope.map(() => '?').join(',')})` : '1 = 0';
  const commercial = seesCommercial(req) ? 1 : 0;
  return {
    sql: `(${a}.created_by = ? OR (${a}.shared = 1 AND (${a}.market_code IS NULL OR ${inScope})))
      AND (${a}.category <> 'pricing_commercial' OR ${commercial} = 1 OR ${a}.created_by = ?)`,
    params: [u.id, ...scope, u.id],
  };
}

const manage = req => can(req.user, 'enquiries.manage');

function sweep() {
  // WF-505: resolved for 14 days with no reply → closed.
  const cutoff = new Date(Date.now() - 14 * 864e5).toISOString();
  const rows = all("SELECT id FROM enquiries WHERE status = 'resolved' AND resolved_at IS NOT NULL AND resolved_at < ?", cutoff);
  for (const r of rows) {
    const at = nowIso();
    run("UPDATE enquiries SET status = 'closed', closed_at = ?, updated_at = ? WHERE id = ?", at, at, r.id);
    insert('enquiry_messages', { enquiry_id: r.id, user_id: null, kind: 'system', internal: 0, body: 'Closed automatically after 14 days without a reply', created_at: at });
  }
}

function load(req, ref) {
  const v = enquiryVisibility(req, 'e');
  const e = get(`SELECT e.* FROM enquiries e WHERE e.ref = ? AND ${v.sql}`, ref, ...v.params);
  if (!e) throw notFound('This enquiry does not exist or you cannot see it.');
  return e;
}

// ───────── list ─────────
export function listEnquiries(req) {
  sweep();
  const u = req.user; const q = req.query; const zeus = isZeus(u);
  const pg = paging(q);
  const v = enquiryVisibility(req, 'e');
  const base = [v.sql]; const params = [...v.params];
  if (q.mine === '1' || q.mine === 'true') {
    if (zeus) { base.push('(e.created_by = ? OR e.assignee_id = ?)'); params.push(u.id, u.id); }
    else { base.push('e.created_by = ?'); params.push(u.id); }
  }
  if (q.category) { base.push('e.category = ?'); params.push(q.category); }
  if (q.priority) { base.push('e.priority = ?'); params.push(q.priority); }
  if (q.q) {
    base.push(`(e.ref LIKE ? OR e.subject LIKE ? OR EXISTS (SELECT 1 FROM enquiry_messages mm WHERE mm.enquiry_id = e.id AND mm.kind = 'message' AND mm.body LIKE ? ${zeus ? '' : 'AND mm.internal = 0'}))`);
    const like = `%${q.q}%`; params.push(like, like, like);
  }
  const chips = {
    open: { sql: `e.status IN ('open','awaiting_zeus','awaiting_customer')`, params: [] },
    awaiting_me: zeus
      ? { sql: `e.status IN ('open','awaiting_zeus') AND (e.assignee_id = ? OR e.assignee_id IS NULL)`, params: [u.id] }
      : { sql: `e.status = 'awaiting_customer' AND e.created_by = ?`, params: [u.id] },
    resolved: { sql: `e.status IN ('resolved','closed')`, params: [] },
    all: { sql: '1 = 1', params: [] },
  };
  const status = chips[q.status] ? q.status : (q.status ? null : 'open');
  const counts = {};
  for (const [k, c] of Object.entries(chips)) counts[k] = get(`SELECT COUNT(*) n FROM enquiries e WHERE ${base.join(' AND ')} AND ${c.sql}`, ...params, ...c.params).n;

  const where = [...base]; const wp = [...params];
  if (status) { where.push(chips[status].sql); wp.push(...chips[status].params); }
  else if (q.status) { where.push(`e.status IN (${q.status.split(',').map(() => '?').join(',')})`); wp.push(...q.status.split(',')); }
  const W = where.join(' AND ');
  const total = get(`SELECT COUNT(*) n FROM enquiries e WHERE ${W}`, ...wp).n;
  const rows = all(`SELECT e.*, r.read_at,
      (SELECT m.body FROM enquiry_messages m WHERE m.enquiry_id = e.id AND m.kind = 'message' ${zeus ? '' : 'AND m.internal = 0'} ORDER BY m.created_at DESC, m.id DESC LIMIT 1) AS snippet,
      (SELECT COUNT(*) FROM enquiry_messages m WHERE m.enquiry_id = e.id AND m.kind = 'message' ${zeus ? '' : 'AND m.internal = 0'}) AS message_count
    FROM enquiries e LEFT JOIN enquiry_reads r ON r.enquiry_id = e.id AND r.user_id = ?
    WHERE ${W} ORDER BY COALESCE(e.last_message_at, e.created_at) DESC, e.id DESC LIMIT ? OFFSET ?`, u.id, ...wp, pg.limit, pg.offset);
  const items = rows.map(e => summary(e, u));
  return list(items, total, pg, { counts, status: status || q.status || 'open' });
}

function summary(e, u) {
  return {
    id: e.id, ref: e.ref, subject: e.subject, category: e.category, categoryLabel: categoryLabel(e.category), status: e.status,
    statusLabel: ENQUIRY_STATUS[e.status] || e.status, priority: e.priority, market: e.market_code,
    lastMessageAt: e.last_message_at || e.created_at, createdAt: e.created_at, snippet: e.snippet ? String(e.snippet).replace(/\s+/g, ' ').slice(0, 160) : null,
    messageCount: e.message_count, unread: !!e.last_message_at && (!e.read_at || e.last_message_at > e.read_at) && e.last_message_at !== null,
    assignee: userBrief(e.assignee_id), createdBy: userBrief(e.created_by), mine: e.created_by === u.id,
    contextType: e.context_type, contextId: e.context_id, shared: !!e.shared,
  };
}

// ───────── context links (ENQ-012) ─────────
export function resolveContext(type, id) {
  if (!type || id == null || id === '') return null;
  const s = String(id);
  const by = {
    product: () => { const r = get('SELECT sku, name FROM products WHERE sku = ? OR CAST(id AS TEXT) = ?', s, s); return r && { id: r.sku, label: `${r.sku} · ${r.name}`, link: `/catalogue/products/${encodeURIComponent(r.sku)}` }; },
    order: () => { const r = get('SELECT ref, market_code FROM orders WHERE ref = ? OR CAST(id AS TEXT) = ?', s, s); return r && { id: r.ref, label: `Order ${r.ref}`, link: `/supply-chain/orders/${encodeURIComponent(r.ref)}`, market: r.market_code }; },
    shipment: () => { const r = get('SELECT ref FROM shipments WHERE ref = ? OR CAST(id AS TEXT) = ?', s, s); return r && { id: r.ref, label: `Shipment ${r.ref}`, link: `/supply-chain/shipments/${encodeURIComponent(r.ref)}` }; },
    document: () => { const r = get('SELECT id, name FROM documents WHERE CAST(id AS TEXT) = ?', s); return r && { id: String(r.id), label: r.name, link: `/documents/${r.id}` }; },
    regulation: () => { const r = get('SELECT code, short_name, name FROM regulations WHERE code = ? OR CAST(id AS TEXT) = ?', s, s); return r && { id: r.code, label: `${r.short_name} – ${r.name}`, link: `/compliance/regulations/${encodeURIComponent(r.code)}` }; },
    complaint: () => { const r = get('SELECT ref, market_code FROM complaints WHERE ref = ? OR CAST(id AS TEXT) = ?', s, s); return r && { id: r.ref, label: `Complaint ${r.ref}`, link: `/complaints/${encodeURIComponent(r.ref)}`, market: r.market_code }; },
    report: () => { const r = get('SELECT id, title FROM reports WHERE CAST(id AS TEXT) = ?', s); return r && { id: String(r.id), label: r.title, link: `/reports/${r.id}` }; },
    batch: () => { const r = get('SELECT batch FROM batches WHERE batch = ? OR CAST(id AS TEXT) = ?', s, s); return r && { id: r.batch, label: `Batch ${r.batch}`, link: `/manufacturing/batches/${encodeURIComponent(r.batch)}` }; },
  }[type];
  let r = null;
  try { r = by?.(); } catch { r = null; }
  return r ? { type, ...r } : { type, id: s, label: `${type[0].toUpperCase()}${type.slice(1)} ${s}`, link: null };
}

// ───────── detail ─────────
export function getEnquiry(req, ref, { markRead = true } = {}) {
  sweep();
  const u = req.user; const zeus = isZeus(u);
  const e = load(req, ref);
  const prevRead = get('SELECT read_at FROM enquiry_reads WHERE enquiry_id = ? AND user_id = ?', e.id, u.id)?.read_at || null;
  const msgs = all(`SELECT m.*, u.first_name, u.last_name, u.org, u.role FROM enquiry_messages m LEFT JOIN users u ON u.id = m.user_id
    WHERE m.enquiry_id = ? ${zeus ? '' : 'AND m.internal = 0'} ORDER BY m.created_at, m.id`, e.id);
  const att = all(`SELECT a.id, a.entity_id, a.file_name, a.mime, a.size FROM attachments a
    WHERE a.entity = 'enquiry_message' AND a.entity_id IN (SELECT id FROM enquiry_messages WHERE enquiry_id = ?)`, e.id);
  const messages = msgs.map(m => ({
    id: m.id, kind: m.kind, internal: !!m.internal, body: m.body, createdAt: m.created_at, userId: m.user_id,
    author: m.user_id ? `${m.first_name} ${m.last_name}` : 'Zeus 360', firstName: m.first_name, lastName: m.last_name, org: m.org, role: m.role,
    mine: m.user_id === u.id,
    unread: !!prevRead ? m.created_at > prevRead && m.user_id !== u.id : m.user_id !== u.id,
    attachments: att.filter(a => a.entity_id === m.id).map(a => ({ id: a.id, name: a.file_name, mime: a.mime, size: a.size })),
  }));
  const firstUnread = prevRead == null ? null : messages.find(m => m.unread && m.kind === 'message')?.id || null;
  if (markRead) run(`INSERT INTO enquiry_reads (enquiry_id, user_id, read_at) VALUES (?,?,?)
    ON CONFLICT (enquiry_id, user_id) DO UPDATE SET read_at = excluded.read_at`, e.id, u.id, nowIso());
  const isRequester = e.created_by === u.id;
  const m = manage(req);
  return {
    id: e.id, ref: e.ref, subject: e.subject, category: e.category, categoryLabel: categoryLabel(e.category),
    status: e.status, statusLabel: ENQUIRY_STATUS[e.status] || e.status, priority: e.priority, market: e.market_code, shared: !!e.shared,
    createdAt: e.created_at, updatedAt: e.updated_at, lastMessageAt: e.last_message_at, resolvedAt: e.resolved_at, closedAt: e.closed_at,
    createdBy: userBrief(e.created_by), assignee: userBrief(e.assignee_id),
    context: resolveContext(e.context_type, e.context_id),
    converted: e.converted_type ? { type: e.converted_type, id: e.converted_id, link: convertedLink(e) } : null,
    sla: sla(e), messages, firstUnreadId: firstUnread,
    assistantConversation: assistantTranscript(e.assistant_conversation_id),
    isRequester, canManage: m, canReply: e.status !== 'closed', canInternal: zeus,
    allowedTransitions: allowedTransitions(e, req),
    ...(m ? { assignees: zeusAssignees(), categories: categoriesFor(req) } : {}),
  };
}

/** AST-034: the Ask Zeus conversation that led to this enquiry, read-only (questions, answer text, sources). */
function assistantTranscript(convId) {
  if (!convId) return null;
  const rows = all('SELECT id, role, text, outcome, answer_json, created_at FROM assistant_messages WHERE conversation_id = ? ORDER BY id', convId);
  if (!rows.length) return null;
  const messages = rows.map(m => {
    if (m.role === 'question') return { id: String(m.id), role: 'question', text: m.text, createdAt: m.created_at };
    let a = {}; try { a = JSON.parse(m.answer_json || '{}'); } catch { a = {}; }
    return { id: String(m.id), role: 'answer', outcome: m.outcome, createdAt: m.created_at, blocks: a.blocks || [], sources: a.sources || [] };
  });
  return { id: String(convId), turns: rows.filter(m => m.role === 'question').length, messages };
}

function convertedLink(e) {
  if (!e.converted_id) return null;
  return e.converted_type === 'complaint' ? `/complaints/${encodeURIComponent(e.converted_id)}` : `/innovation/${encodeURIComponent(e.converted_id)}`;
}

function sla(e) {
  const now = nowIso();
  const out = { firstResponseDue: e.due_first_response, firstResponseAt: e.first_response_at, resolutionDue: e.due_resolution };
  if (e.first_response_at && e.created_at) out.respondedInHours = Math.max(0, Math.round((new Date(e.first_response_at) - new Date(e.created_at)) / 36e5 * 10) / 10);
  out.firstResponseBreached = !!e.due_first_response && (e.first_response_at ? e.first_response_at > e.due_first_response : now > e.due_first_response);
  const done = e.resolved_at || e.closed_at;
  out.resolutionBreached = !!e.due_resolution && (done ? done > e.due_resolution : now > e.due_resolution);
  return out;
}

export function allowedTransitions(e, req) {
  const u = req.user; const m = manage(req); const requester = e.created_by === u.id;
  const out = [];
  if (OPEN_STATES.includes(e.status) && (requester || m)) out.push({ to: 'resolved', label: 'Mark as resolved' });
  if (e.status === 'resolved' && (requester || m)) out.push({ to: 'awaiting_zeus', label: 'Reopen' });
  if (e.status === 'resolved' && m) out.push({ to: 'closed', label: 'Close' });
  if (e.status === 'closed' && (requester || m) && e.closed_at && Date.now() - new Date(e.closed_at) <= 30 * 864e5) out.push({ to: 'awaiting_zeus', label: 'Reopen' });
  return out;
}

export function categoriesFor(req) {
  return ENQUIRY_CATEGORIES.filter(c => !c.commercial || seesCommercial(req)).map(c => ({ id: c.id, label: c.label }));
}

export function meta(req) {
  const scope = req.scope || (req.scope = userMarkets(req.user));
  return { categories: categoriesFor(req), contextTypes: CONTEXT_TYPES, markets: scope, canManage: manage(req), assignees: manage(req) ? zeusAssignees() : undefined };
}

// ───────── create (ENQ-010..018, WF-501) ─────────
function defaultAssignee(category) {
  const fromSetting = Number(setting(`enquiries.assignee.${category}`, 0));
  if (fromSetting && get("SELECT 1 x FROM users WHERE id = ? AND org = 'zeus' AND status = 'active'", fromSetting)) return fromSetting;
  const role = categoryDef(category)?.assignee || 'zeus_am';
  return get("SELECT id FROM users WHERE role = ? AND status = 'active' ORDER BY id LIMIT 1", role)?.id
    || get("SELECT id FROM users WHERE role = 'zeus_am' AND status = 'active' ORDER BY id LIMIT 1")?.id || null;
}

function freshRef() {
  const year = new Date().getUTCFullYear();
  for (let i = 0; i < 50; i++) {
    const ref = nextRef('ENQ', year);
    if (!get('SELECT 1 x FROM enquiries WHERE ref = ?', ref)) return ref;
  }
  throw conflict('Could not allocate a reference.');
}

export function createEnquiry(req, body) {
  const u = req.user;
  const cat = categoryDef(body.category);
  if (!cat) throw badRequest('Some fields are not valid.', { category: 'Choose a category.' });
  if (cat.commercial && !seesCommercial(req)) throw forbidden('Pricing & commercial enquiries are limited to commercial roles.');
  const scope = req.scope || (req.scope = userMarkets(u));
  let market = body.market || null;
  if (market && !scope.includes(market)) throw badRequest('Some fields are not valid.', { market: 'Choose one of your markets.' });
  if (!market && !u.all_markets && scope.length === 1) market = scope[0];
  let contextType = body.contextType || null; let contextId = body.contextId || null;
  if (contextType) {
    const c = resolveContext(contextType, contextId);
    if (!c?.link) throw badRequest('Some fields are not valid.', { contextId: 'The related record was not found.' });
    contextId = c.id;
    if (c.market && !market) market = c.market;
  }
  const at = nowIso();
  const assignee = defaultAssignee(cat.id);
  const due = enquiryDue(at, body.priority, setting);
  const id = tx(() => {
    const ref = freshRef();
    const id = insert('enquiries', {
      ref, subject: body.subject.trim(), category: cat.id, context_type: contextType, context_id: contextId, market_code: market,
      priority: body.priority, status: 'open', shared: body.shared === false ? 0 : 1, created_by: u.id, assignee_id: assignee,
      due_first_response: due.due_first_response, due_resolution: due.due_resolution, last_message_at: at, created_at: at, updated_at: at,
    });
    insert('enquiry_messages', { enquiry_id: id, user_id: u.id, kind: 'message', internal: 0, body: body.message.trim(), created_at: at });
    if (assignee) insert('enquiry_messages', { enquiry_id: id, user_id: null, kind: 'system', internal: 0, body: `Assigned to ${userBrief(assignee).name}`, created_at: at });
    run('INSERT INTO enquiry_reads (enquiry_id, user_id, read_at) VALUES (?,?,?)', id, u.id, at);
    audit(req, 'create', 'enquiry', ref, `Enquiry ${ref} opened: ${body.subject.trim()}`, null, { category: cat.id, priority: body.priority, assigneeId: assignee, market });
    const link = `/enquiries/${ref}`;
    if (assignee) notify([assignee], { type: 'enquiry_new', group: 'enquiries', priority: 'immediate', title: `New enquiry ${ref}`, detail: body.subject.trim(), link, entity: 'enquiry', entityId: id, dedupeKey: `enquiry:${id}:created`, exclude: u.id });
    const role = get('SELECT role FROM users WHERE id = ?', assignee)?.role;
    if (role) notify(recipients({ roles: [role] }).filter(x => x !== assignee), { type: 'enquiry_new', group: 'enquiries', priority: 'digest', title: `New enquiry ${ref}`, detail: body.subject.trim(), link, entity: 'enquiry', entityId: id, dedupeKey: `enquiry:${id}:created`, exclude: u.id });
    return id;
  });
  indexOne('enquiry', id);
  if (body.assistantConversationId) {   // AST-032: link the Ask Zeus conversation the user started from (own conversations only)
    const c = get('SELECT id, enquiry_id FROM assistant_conversations WHERE id = ? AND user_id = ? AND deleted_at IS NULL', Number(body.assistantConversationId), u.id);
    if (c && !c.enquiry_id) {
      run('UPDATE enquiries SET assistant_conversation_id = ? WHERE id = ?', c.id, id);
      run('UPDATE assistant_conversations SET enquiry_id = ? WHERE id = ?', id, c.id);
    }
  }
  const ref = get('SELECT ref FROM enquiries WHERE id = ?', id).ref;
  return getEnquiry(req, ref, { markRead: true });
}

// ───────── reply (WF-502, WF-503) ─────────
export function replyEnquiry(req, ref, { body, internal, resolve }, files = []) {
  const u = req.user; const zeus = isZeus(u);
  const e = load(req, ref);
  if (e.status === 'closed') throw conflict('This enquiry is closed. Reopen it to reply.', 'invalid_transition');
  const text = String(body || '').trim();
  if (!text && !files.length) throw badRequest('Some fields are not valid.', { body: 'Write a message.' });
  if (text.length > 5000) throw badRequest('Some fields are not valid.', { body: 'Use at most 5,000 characters.' });
  if (internal && !zeus) throw forbidden('Internal notes are for Zeus users only.');
  if (resolve && !(zeus && manage(req))) throw forbidden('You cannot resolve while replying.');
  if (files.length > 5) throw badRequest('Attach at most 5 files.');
  for (const f of files) {
    if (!ALLOWED_MIME[f.mimetype]) throw Object.assign(badRequest(`${f.originalname}: this file type is not accepted.`), { status: 415, code: 'unsupported_file_type' });
    if (f.size > 20 * 1024 * 1024) throw Object.assign(badRequest(`${f.originalname} is larger than 20 MB.`), { status: 413, code: 'file_too_large' });
  }
  const at = nowIso();
  let next = e.status;
  const changes = { updated_at: at };
  if (!internal) {
    changes.last_message_at = at;
    if (zeus) {
      next = resolve ? 'resolved' : 'awaiting_customer';
      if (!e.first_response_at) changes.first_response_at = at;
      if (resolve) changes.resolved_at = at;
    } else {
      next = 'awaiting_zeus';
      if (e.status === 'resolved') { changes.resolved_at = null; }
    }
    changes.status = next;
  }
  const msgId = tx(() => {
    const id = insert('enquiry_messages', { enquiry_id: e.id, user_id: u.id, kind: 'message', internal: internal ? 1 : 0, body: text || '(attachment)', created_at: at });
    for (const f of files) {
      const s = storeBuffer(f.buffer);
      insert('attachments', { entity: 'enquiry_message', entity_id: id, file_path: s.file_path, file_name: f.originalname, mime: f.mimetype, size: s.size, sha256: s.sha256, uploaded_by: u.id, created_at: at });
    }
    if (e.status === 'resolved' && next === 'awaiting_zeus') insert('enquiry_messages', { enquiry_id: e.id, user_id: null, kind: 'system', internal: 0, body: `Reopened by ${fullName(u)}'s reply`, created_at: at });
    if (resolve) insert('enquiry_messages', { enquiry_id: e.id, user_id: null, kind: 'system', internal: 0, body: `Marked as resolved by ${fullName(u)}`, created_at: at });
    update('enquiries', e.id, changes);
    run(`INSERT INTO enquiry_reads (enquiry_id, user_id, read_at) VALUES (?,?,?) ON CONFLICT (enquiry_id, user_id) DO UPDATE SET read_at = excluded.read_at`, e.id, u.id, at);
    if (next !== e.status) audit(req, 'transition', 'enquiry', e.ref, `Reply; status ${e.status} → ${next}`, { status: e.status }, { status: next });
    const link = `/enquiries/${e.ref}`;
    if (internal) {
      if (e.assignee_id && e.assignee_id !== u.id) notify([e.assignee_id], { type: 'enquiry_note', group: 'enquiries', priority: 'digest', title: `Internal note on ${e.ref}`, detail: e.subject, link, entity: 'enquiry', entityId: e.id, dedupeKey: `enquiry:${e.id}:note:${id}` });
    } else if (zeus) {
      const ck = all(`SELECT DISTINCT m.user_id AS id FROM enquiry_messages m JOIN users x ON x.id = m.user_id WHERE m.enquiry_id = ? AND x.org = 'circle_k'`, e.id).map(r => r.id);
      notify([e.created_by, ...ck], { type: resolve ? 'enquiry_resolved' : 'enquiry_reply', group: 'enquiries', priority: 'immediate',
        title: resolve ? `Enquiry ${e.ref} resolved` : `Zeus replied to ${e.ref}`, detail: e.subject, link, entity: 'enquiry', entityId: e.id, dedupeKey: `enquiry:${e.id}:msg:${id}`, exclude: u.id });
    } else {
      const to = e.assignee_id ? [e.assignee_id] : recipients({ roles: ['zeus_am'] });
      notify(to, { type: 'enquiry_reply', group: 'enquiries', priority: 'immediate', title: `${fullName(u)} replied to ${e.ref}`, detail: e.subject, link, entity: 'enquiry', entityId: e.id, dedupeKey: `enquiry:${e.id}:msg:${id}`, exclude: u.id });
    }
    return id;
  });
  return { messageId: msgId, enquiry: getEnquiry(req, e.ref) };
}

// ───────── manage (WF-507) ─────────
export function patchEnquiry(req, ref, body) {
  if (!manage(req)) throw forbidden();
  const e = load(req, ref);
  const at = nowIso(); const changes = {}; const lines = []; const before = {}; const after = {};
  if (body.assigneeId !== undefined && body.assigneeId !== e.assignee_id) {
    const a = body.assigneeId ? get("SELECT * FROM users WHERE id = ? AND org = 'zeus' AND status = 'active'", body.assigneeId) : null;
    if (body.assigneeId && !a) throw badRequest('Some fields are not valid.', { assigneeId: 'Choose an active Zeus user.' });
    changes.assignee_id = a?.id ?? null; before.assigneeId = e.assignee_id; after.assigneeId = changes.assignee_id;
    lines.push(a ? `Assigned to ${fullName(a)} by ${fullName(req.user)}` : `Unassigned by ${fullName(req.user)}`);
  }
  if (body.category && body.category !== e.category) {
    if (!categoryDef(body.category)) throw badRequest('Some fields are not valid.', { category: 'Unknown category.' });
    changes.category = body.category; before.category = e.category; after.category = body.category;
    lines.push(`Category changed to ${categoryLabel(body.category)}`);
  }
  if (body.priority && body.priority !== e.priority) {
    changes.priority = body.priority; before.priority = e.priority; after.priority = body.priority;
    Object.assign(changes, enquiryDue(e.created_at, body.priority, setting));
    lines.push(`Priority changed to ${body.priority === 'urgent' ? 'Urgent' : 'Normal'}`);
  }
  if (!lines.length) return getEnquiry(req, ref, { markRead: false });
  tx(() => {
    update('enquiries', e.id, { ...changes, updated_at: at });
    for (const l of lines) insert('enquiry_messages', { enquiry_id: e.id, user_id: null, kind: 'system', internal: 0, body: l, created_at: at });
    audit(req, 'update', 'enquiry', e.ref, lines.join('; '), before, after);
    if (changes.assignee_id) notify([changes.assignee_id], { type: 'enquiry_assigned', group: 'enquiries', priority: 'immediate', title: `Enquiry ${e.ref} assigned to you`, detail: e.subject, link: `/enquiries/${e.ref}`, entity: 'enquiry', entityId: e.id, dedupeKey: `enquiry:${e.id}:assigned:${changes.assignee_id}:${at}`, exclude: req.user.id });
  });
  indexOne('enquiry', e.id);
  return getEnquiry(req, ref, { markRead: false });
}

// ───────── transitions (WF-504, WF-506) ─────────
export function transitionEnquiry(req, ref, { to, comment }) {
  const e = load(req, ref);
  const allowed = allowedTransitions(e, req);
  if (!allowed.some(t => t.to === to)) throw conflict(`This enquiry cannot move from ${ENQUIRY_STATUS[e.status] || e.status} to ${ENQUIRY_STATUS[to] || to}.`, 'invalid_transition');
  const at = nowIso(); const u = req.user;
  const changes = { status: to, updated_at: at };
  let line;
  if (to === 'resolved') { changes.resolved_at = at; line = `Marked as resolved by ${fullName(u)}`; }
  if (to === 'closed') { changes.closed_at = at; line = `Closed by ${fullName(u)}`; }
  if (to === 'awaiting_zeus') { changes.resolved_at = null; changes.closed_at = null; line = `Reopened by ${fullName(u)}`; }
  if (comment) line += ` — ${String(comment).slice(0, 500)}`;
  tx(() => {
    update('enquiries', e.id, changes);
    insert('enquiry_messages', { enquiry_id: e.id, user_id: null, kind: 'system', internal: 0, body: line, created_at: at });
    audit(req, 'transition', 'enquiry', e.ref, `Status ${e.status} → ${to}`, { status: e.status }, { status: to });
    const other = isZeus(u) ? [e.created_by] : (e.assignee_id ? [e.assignee_id] : recipients({ roles: ['zeus_am'] }));
    notify(other, { type: to === 'resolved' ? 'enquiry_resolved' : 'enquiry_status', group: 'enquiries', priority: 'immediate',
      title: to === 'resolved' ? `Enquiry ${e.ref} resolved` : to === 'closed' ? `Enquiry ${e.ref} closed` : `Enquiry ${e.ref} reopened`,
      detail: e.subject, link: `/enquiries/${e.ref}`, entity: 'enquiry', entityId: e.id, dedupeKey: `enquiry:${e.id}:${to}:${at}`, exclude: u.id });
  });
  return getEnquiry(req, ref, { markRead: false });
}

// ───────── convert (WF-508) ─────────
export function convertEnquiry(req, ref, { to }) {
  if (!manage(req)) throw forbidden();
  if (!['complaint', 'npd'].includes(to)) throw badRequest('Some fields are not valid.', { to: 'Choose complaint or npd.' });
  const e = load(req, ref);
  if (e.converted_type) throw ruleViolation(`This enquiry was already converted to ${e.converted_type === 'npd' ? 'an NPD idea' : 'a complaint'}.`);
  const first = get("SELECT body FROM enquiry_messages WHERE enquiry_id = ? AND kind = 'message' AND internal = 0 ORDER BY created_at, id LIMIT 1", e.id)?.body || '';
  const ctx = resolveContext(e.context_type, e.context_id);
  const at = nowIso(); const u = req.user;
  const prefill = to === 'complaint'
    ? { fromEnquiry: e.ref, sku: e.context_type === 'product' ? ctx?.id : undefined, order: e.context_type === 'order' ? ctx?.id : undefined, market: e.market_code || undefined, description: `${e.subject}\n\n${first}`.slice(0, 2000) }
    : { fromEnquiry: e.ref, title: e.subject, problem: first.slice(0, 2000), sku: e.context_type === 'product' ? ctx?.id : undefined };
  const qs = new URLSearchParams(Object.entries(prefill).filter(([, v]) => v != null && v !== '')).toString();
  const link = `${to === 'complaint' ? '/complaints/new' : '/innovation/new'}?${qs}`;
  tx(() => {
    const changes = { converted_type: to, updated_at: at };
    if (OPEN_STATES.includes(e.status)) { changes.status = 'resolved'; changes.resolved_at = at; }
    update('enquiries', e.id, changes);
    insert('enquiry_messages', { enquiry_id: e.id, user_id: null, kind: 'system', internal: 0, body: `Converted to ${to === 'npd' ? 'an NPD idea' : 'a complaint'} by ${fullName(u)}${changes.status ? ' and marked as resolved' : ''}`, created_at: at });
    audit(req, 'convert', 'enquiry', e.ref, `Converted to ${to}`, { status: e.status }, { status: changes.status || e.status, convertedType: to });
    notify([e.created_by], { type: 'enquiry_resolved', group: 'enquiries', priority: 'immediate', title: `Enquiry ${e.ref} converted to ${to === 'npd' ? 'an NPD idea' : 'a complaint'}`, detail: e.subject, link: `/enquiries/${e.ref}`, entity: 'enquiry', entityId: e.id, dedupeKey: `enquiry:${e.id}:convert`, exclude: u.id });
  });
  return { type: to, prefill, link, enquiry: getEnquiry(req, ref, { markRead: false }) };
}

/** Link the record created from a conversion (called by the complaint / NPD module or the client after creation). */
export function linkConverted(req, ref, { type, id }) {
  if (!manage(req) && !can(req.user, 'complaints.raise') && !can(req.user, 'npd.submit')) throw forbidden();
  const e = load(req, ref);
  if (!['complaint', 'npd'].includes(type) || !id) throw badRequest('Some fields are not valid.', { id: 'Give the new record reference.' });
  const exists = type === 'complaint' ? get('SELECT 1 x FROM complaints WHERE ref = ?', id) : get('SELECT 1 x FROM npd_projects WHERE ref = ?', id);
  if (!exists) throw badRequest('Some fields are not valid.', { id: 'The record was not found.' });
  const at = nowIso();
  tx(() => {
    update('enquiries', e.id, { converted_type: type, converted_id: String(id), updated_at: at });
    insert('enquiry_messages', { enquiry_id: e.id, user_id: null, kind: 'system', internal: 0, body: `Linked to ${type === 'npd' ? 'NPD project' : 'complaint'} ${id}`, created_at: at });
    audit(req, 'update', 'enquiry', e.ref, `Linked to ${type} ${id}`, null, { convertedType: type, convertedId: id });
  });
  return getEnquiry(req, ref, { markRead: false });
}

export function attachmentFor(req, ref, attId) {
  const e = load(req, ref);
  const a = get(`SELECT a.*, m.internal FROM attachments a JOIN enquiry_messages m ON m.id = a.entity_id
    WHERE a.id = ? AND a.entity = 'enquiry_message' AND m.enquiry_id = ?`, attId, e.id);
  if (!a || (a.internal && !isZeus(req.user))) throw notFound();
  return a;
}
