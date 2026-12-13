// Administration (spec 4.19, lifecycle 5.13, API 6.5.14, audit 7.3).
import crypto from 'node:crypto';
import { all, get, run, insert, update, tx, nowIso } from '../../db.js';
import { badRequest, forbidden, notFound, conflict, ruleViolation, paging, list, json } from '../../lib/http.js';
import { userMarkets } from '../../lib/scope.js';
import { audit, notify } from '../../lib/activity.js';
import { publicUser } from '../../auth/auth.js';
import { ROLES, ROLE_LABELS } from '../../auth/permissions.js';
import { ENQUIRY_CATEGORIES, fullName } from './common.js';

const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const isSuper = u => u.role === 'zeus_admin';
const ROLE_ORG = r => r.startsWith('ck_') ? 'circle_k' : 'zeus';
const allMarketCodes = () => all('SELECT code FROM markets WHERE active = 1 ORDER BY sort').map(r => r.code);

// ───────── users ─────────
function effectiveStatus(u) {
  if (u.status === 'active' && u.locked_until && u.locked_until > nowIso()) return 'locked';
  return u.status;
}
function adminUser(u) {
  const p = publicUser(u);
  return { ...p, name: `${u.first_name} ${u.last_name}`, status: effectiveStatus(u), createdAt: u.created_at, updatedAt: u.updated_at,
    invitedBy: u.invited_by ? fullName(get('SELECT first_name, last_name FROM users WHERE id = ?', u.invited_by)) : null,
    failedLogins: u.failed_logins, lockedUntil: u.locked_until, passwordChangedAt: u.password_changed_at };
}

/** AUTH-003: zeus_admin manages everyone; an org_admin manages users of their own organisation only. */
function assertCanManage(req, target) {
  if (isSuper(req.user)) return;
  if (!req.user.org_admin || target.org !== req.user.org) throw notFound('User not found.');
}

export function userMeta(req) {
  const me = req.user;
  const roles = ROLES.filter(r => isSuper(me) || (ROLE_ORG(r) === me.org && r !== 'zeus_admin')).map(r => ({ id: r, label: ROLE_LABELS[r], org: ROLE_ORG(r) }));
  const markets = all('SELECT code, name FROM markets WHERE active = 1 ORDER BY sort');
  const scope = userMarkets(me);
  return {
    roles, orgs: isSuper(me) ? ['circle_k', 'zeus'] : [me.org],
    markets: isSuper(me) || me.all_markets ? markets : markets.filter(m => scope.includes(m.code)),
    canGrantAllMarkets: isSuper(me) || !!me.all_markets, superAdmin: isSuper(me), selfId: me.id,
  };
}

export function listUsers(req, { all: everything = false } = {}) {
  const q = req.query; const pg = paging(q);
  const where = ['u.erased_at IS NULL']; const params = [];
  if (!isSuper(req.user)) { where.push('u.org = ?'); params.push(req.user.org); }
  if (q.org) { where.push('u.org = ?'); params.push(q.org); }
  if (q.role) { where.push('u.role = ?'); params.push(q.role); }
  if (q.status === 'locked') { where.push("u.status = 'active' AND u.locked_until > ?"); params.push(nowIso()); }
  else if (q.status) { where.push('u.status = ?'); params.push(q.status); }
  if (q.market) { where.push('(u.all_markets = 1 OR EXISTS (SELECT 1 FROM user_markets um WHERE um.user_id = u.id AND um.market_code = ?))'); params.push(q.market); }
  if (q.q) { where.push("(u.first_name || ' ' || u.last_name LIKE ? OR u.email LIKE ? OR COALESCE(u.job_title,'') LIKE ?)"); params.push(`%${q.q}%`, `%${q.q}%`, `%${q.q}%`); }
  const SORT = { name: 'u.last_name, u.first_name', email: 'u.email', role: 'u.role', status: 'u.status', lastLoginAt: 'u.last_login_at', createdAt: 'u.created_at', org: 'u.org' };
  const [sf, sd] = String(q.sort || '').split(':');
  const order = SORT[sf] ? `${SORT[sf]} ${sd === 'desc' ? 'DESC' : 'ASC'}` : 'u.org DESC, u.last_name, u.first_name';
  const W = where.join(' AND ');
  const total = get(`SELECT COUNT(*) n FROM users u WHERE ${W}`, ...params).n;
  const rows = all(`SELECT u.* FROM users u WHERE ${W} ORDER BY ${order}${everything ? '' : ' LIMIT ? OFFSET ?'}`, ...params, ...(everything ? [] : [pg.limit, pg.offset]));
  return list(rows.map(adminUser), total, pg);
}

export function getUser(req, id) {
  const u = get('SELECT * FROM users WHERE id = ?', id);
  if (!u) throw notFound('User not found.');
  assertCanManage(req, u);
  const history = all(`SELECT id, created_at AS at, user_email AS byEmail, action, summary, before_json, after_json FROM audit_log
    WHERE entity = 'user' AND entity_id = ? AND action NOT IN ('login') ORDER BY created_at DESC, id DESC LIMIT 100`, String(id))
    .map(h => ({ id: h.id, at: h.at, by: h.byEmail, action: h.action, summary: h.summary, before: json(h.before_json), after: json(h.after_json) }));
  const invite = get("SELECT expires_at, created_at FROM auth_tokens WHERE user_id = ? AND kind = 'invite' AND used_at IS NULL ORDER BY id DESC LIMIT 1", id);
  return { ...adminUser(u), history, invite: invite ? { sentAt: invite.created_at, expiresAt: invite.expires_at, expired: invite.expires_at < nowIso() } : null,
    isSelf: u.id === req.user.id, allowedActions: allowedActions(req, u) };
}

function allowedActions(req, u) {
  const self = u.id === req.user.id; const s = effectiveStatus(u); const out = [];
  if (s === 'invited') out.push('resend_invite');
  if (s === 'locked') out.push('unlock');
  if (['active', 'locked'].includes(s)) out.push('send_reset');
  if (!self && ['active', 'locked', 'invited'].includes(s)) out.push('deactivate');
  if (s === 'deactivated') out.push('reactivate');
  return out;
}

function activeSuperAdmins() { return get("SELECT COUNT(*) n FROM users WHERE role = 'zeus_admin' AND status = 'active'").n; }

function validateGrant(req, { org, role, allMarkets, markets, orgAdmin }) {
  const me = req.user;
  if (!ROLES.includes(role)) throw badRequest('Some fields are not valid.', { role: 'Choose a role.' });
  if (ROLE_ORG(role) !== org) throw badRequest('Some fields are not valid.', { role: `This role belongs to ${ROLE_ORG(role) === 'zeus' ? 'Zeus' : 'Circle K'}.` });
  if (!isSuper(me)) {
    if (org !== me.org) throw forbidden('You can only manage users of your own organisation.');
    if (role === 'zeus_admin') throw forbidden('Only a Zeus administrator can grant the administrator role.');
    if (allMarkets && !me.all_markets) throw forbidden('You cannot grant all markets.');
    const scope = userMarkets(me);
    const outside = (markets || []).filter(m => !scope.includes(m));
    if (outside.length) throw forbidden(`You cannot grant markets outside your own scope (${outside.join(', ')}).`);
  }
  if (!allMarkets && !(markets || []).length) throw badRequest('Some fields are not valid.', { markets: 'Choose at least one market or All markets.' });
  const valid = allMarketCodes();
  const bad = (markets || []).filter(m => !valid.includes(m));
  if (bad.length) throw badRequest('Some fields are not valid.', { markets: `Unknown market ${bad.join(', ')}.` });
  if (orgAdmin && org === 'zeus' && !isSuper(me)) throw forbidden('Only a Zeus administrator can make a Zeus user an organisation admin.');
}

function issueToken(userId, kind, hours) {
  const raw = crypto.randomBytes(32).toString('base64url');
  const at = nowIso();
  if (kind === 'invite') run("UPDATE auth_tokens SET used_at = ? WHERE user_id = ? AND kind = 'invite' AND used_at IS NULL", at, userId);
  insert('auth_tokens', { user_id: userId, kind, token_hash: sha(raw), expires_at: new Date(Date.now() + hours * 3600e3).toISOString(), created_at: at });
  return raw;
}

function queueInvite(u, raw, inviter) {
  const url = `/accept-invite/${raw}`;
  insert('email_outbox', { to_email: u.email, subject: 'You are invited to Zeus 360° — Circle K Packaging Management Portal',
    body_text: `Hello ${u.first_name},\n\n${inviter} has invited you to Zeus 360°, the Circle K packaging portal run by Zeus Packaging.\n\nAccept the invitation and choose a password within 7 days: ${url}\n\nZeus 360°`,
    kind: 'invite', status: 'queued', created_at: nowIso() });
  return url;
}

export function inviteUser(req, b) {
  const org = isSuper(req.user) ? b.org : req.user.org;
  validateGrant(req, { ...b, org });
  const email = b.email.trim().toLowerCase();
  const existing = get('SELECT id, status FROM users WHERE email = ?', email);
  if (existing) throw conflict(existing.status === 'deactivated' ? 'This e-mail address belongs to a deactivated user; reactivate that user instead (addresses are not reused).' : 'A user with this e-mail address already exists.', 'duplicate');
  const at = nowIso();
  const out = tx(() => {
    const id = insert('users', { email, first_name: b.firstName.trim(), last_name: b.lastName.trim(), job_title: b.jobTitle?.trim() || null, org, role: b.role,
      org_admin: b.orgAdmin ? 1 : 0, all_markets: b.allMarkets ? 1 : 0, status: 'invited', invited_by: req.user.id, prefs: '{}', notify_prefs: '{}', created_at: at, updated_at: at });
    if (!b.allMarkets) for (const m of b.markets) insert('user_markets', { user_id: id, market_code: m });
    const raw = issueToken(id, 'invite', 7 * 24);
    const u = get('SELECT * FROM users WHERE id = ?', id);
    const inviteUrl = queueInvite(u, raw, fullName(req.user));
    audit(req, 'invite', 'user', id, `Invited ${email} as ${ROLE_LABELS[b.role]}`, null, { email, org, role: b.role, allMarkets: !!b.allMarkets, markets: b.allMarkets ? [] : b.markets, orgAdmin: !!b.orgAdmin });
    return { id, inviteUrl };
  });
  return { ...getUser(req, out.id), inviteUrl: out.inviteUrl };
}

export function editUser(req, id, b) {
  const u = get('SELECT * FROM users WHERE id = ?', id);
  if (!u) throw notFound('User not found.');
  assertCanManage(req, u);
  const self = u.id === req.user.id;
  const curMarkets = u.all_markets ? [] : userMarkets(u);
  const next = {
    role: b.role ?? u.role, allMarkets: b.allMarkets ?? !!u.all_markets, markets: b.markets ?? curMarkets, orgAdmin: b.orgAdmin ?? !!u.org_admin,
  };
  if (self && next.role !== u.role) throw ruleViolation('You cannot change your own role.');
  if (self && next.orgAdmin !== !!u.org_admin) throw ruleViolation('You cannot change your own administrator flag.');
  const scopeChanged = next.allMarkets !== !!u.all_markets || (!next.allMarkets && [...next.markets].sort().join() !== [...curMarkets].sort().join());
  if (next.role !== u.role || scopeChanged || next.orgAdmin !== !!u.org_admin) validateGrant(req, { org: u.org, ...next });
  if (u.role === 'zeus_admin' && next.role !== 'zeus_admin' && u.status === 'active' && activeSuperAdmins() <= 1) throw ruleViolation('This is the last active Zeus administrator.');

  const changes = {}; const before = {}; const after = {};
  const set = (col, key, val) => { if (val !== undefined && val !== u[col]) { changes[col] = val; before[key] = u[col]; after[key] = val; } };
  set('first_name', 'firstName', b.firstName?.trim()); set('last_name', 'lastName', b.lastName?.trim());
  if (b.jobTitle !== undefined) set('job_title', 'jobTitle', b.jobTitle?.trim() || null);
  if (b.phone !== undefined) set('phone', 'phone', b.phone?.trim() || null);
  set('role', 'role', next.role); set('org_admin', 'orgAdmin', next.orgAdmin ? 1 : 0); set('all_markets', 'allMarkets', next.allMarkets ? 1 : 0);
  if (scopeChanged) { before.markets = u.all_markets ? 'ALL' : curMarkets; after.markets = next.allMarkets ? 'ALL' : next.markets; }
  if (!Object.keys(after).length) return getUser(req, id);

  // 5.13: reduced access ends sessions at once.
  const roleRank = r => ({ zeus_admin: 3, zeus_am: 2, zeus_qa: 2, ck_category: 2, ck_compliance: 1, ck_ops: 1, ck_viewer: 0 }[r]);
  const reduced = (next.role !== u.role && roleRank(next.role) <= roleRank(u.role)) || (u.all_markets && !next.allMarkets)
    || (!u.all_markets && !next.allMarkets && curMarkets.some(m => !next.markets.includes(m))) || (!!u.org_admin && !next.orgAdmin);
  const at = nowIso();
  tx(() => {
    update('users', u.id, { ...changes, updated_at: at });
    if (scopeChanged) {
      run('DELETE FROM user_markets WHERE user_id = ?', u.id);
      if (!next.allMarkets) for (const m of next.markets) insert('user_markets', { user_id: u.id, market_code: m });
    }
    if (reduced) run('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL', at, u.id);
    const access = 'role' in after || scopeChanged || 'orgAdmin' in after;
    audit(req, access ? 'role_change' : 'update', 'user', u.id, `Edited ${u.email}: ${Object.keys(after).join(', ')}${reduced ? '; sessions ended' : ''}`, before, after);
    if (access && !self) notify([u.id], { type: 'role_changed', group: 'account', priority: 'critical', title: 'Your access to Zeus 360° changed',
      detail: `${'role' in after ? `Role: ${ROLE_LABELS[next.role]}. ` : ''}${scopeChanged ? `Markets: ${next.allMarkets ? 'All markets' : next.markets.join(', ')}.` : ''}`.trim() || 'Your permissions were updated.',
      link: '/profile', entity: 'user', entityId: u.id, dedupeKey: `account:${u.id}:access:${at}` });
  });
  return getUser(req, id);
}

export function userAction(req, id, action) {
  const u = get('SELECT * FROM users WHERE id = ?', id);
  if (!u) throw notFound('User not found.');
  assertCanManage(req, u);
  if (!allowedActions(req, u).includes(action)) throw conflict(`This action is not available for a user who is ${effectiveStatus(u)}.`, 'invalid_transition');
  const at = nowIso(); let extra = {};
  tx(() => {
    if (action === 'resend_invite') {
      const raw = issueToken(u.id, 'invite', 7 * 24);
      extra.inviteUrl = queueInvite(u, raw, fullName(req.user));
      audit(req, 'invite_resent', 'user', u.id, `Invitation resent to ${u.email}`);
    }
    if (action === 'deactivate') {
      if (u.role === 'zeus_admin' && u.status === 'active' && activeSuperAdmins() <= 1) throw ruleViolation('This is the last active Zeus administrator.');
      update('users', u.id, { status: 'deactivated', updated_at: at });
      run('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL', at, u.id);
      run("UPDATE auth_tokens SET used_at = ? WHERE user_id = ? AND used_at IS NULL", at, u.id);
      audit(req, 'deactivate', 'user', u.id, `Deactivated ${u.email}; sessions ended`, { status: u.status }, { status: 'deactivated' });
    }
    if (action === 'reactivate') {
      const to = u.password_hash ? 'active' : 'invited';
      update('users', u.id, { status: to, failed_logins: 0, locked_until: null, updated_at: at });
      if (to === 'invited') extra.inviteUrl = queueInvite(u, issueToken(u.id, 'invite', 7 * 24), fullName(req.user));
      audit(req, 'reactivate', 'user', u.id, `Reactivated ${u.email}`, { status: 'deactivated' }, { status: to });
    }
    if (action === 'unlock') {
      update('users', u.id, { failed_logins: 0, locked_until: null, status: u.status === 'locked' ? 'active' : u.status, updated_at: at });
      audit(req, 'unlock', 'user', u.id, `Unlocked ${u.email}`);
    }
    if (action === 'send_reset') {
      const raw = issueToken(u.id, 'reset', 1);
      insert('email_outbox', { to_email: u.email, subject: 'Reset your Zeus 360° password', body_text: `An administrator asked for a password reset for your account. Use this link within 1 hour: /reset-password/${raw}`, kind: 'reset', status: 'queued', created_at: at });
      extra.resetUrl = `/reset-password/${raw}`;
      audit(req, 'password_reset_sent', 'user', u.id, `Password reset sent to ${u.email}`);
    }
  });
  return { ...getUser(req, id), ...extra };
}

// ───────── audit log (ADM-010) ─────────
export function auditLog(req, { everything = false } = {}) {
  const q = req.query; const pg = paging(q);
  const where = ['1 = 1']; const params = [];
  if (q.from) { where.push('a.created_at >= ?'); params.push(`${q.from}T00:00:00`); }
  if (q.to) { where.push('a.created_at <= ?'); params.push(`${q.to}T23:59:59Z`); }
  if (q.user) { if (/^\d+$/.test(q.user)) { where.push('a.user_id = ?'); params.push(Number(q.user)); } else { where.push('a.user_email LIKE ?'); params.push(`%${q.user}%`); } }
  if (q.action) { where.push('a.action = ?'); params.push(q.action); }
  if (q.entity) { where.push('a.entity = ?'); params.push(q.entity); }
  if (q.org) { where.push('a.org = ?'); params.push(q.org); }
  if (q.q) { where.push("(a.summary LIKE ? OR a.entity_id LIKE ? OR a.user_email LIKE ? OR a.ip LIKE ?)"); params.push(...Array(4).fill(`%${q.q}%`)); }
  const W = where.join(' AND ');
  const total = get(`SELECT COUNT(*) n FROM audit_log a WHERE ${W}`, ...params).n;
  const rows = all(`SELECT a.*, u.first_name || ' ' || u.last_name AS user_name FROM audit_log a LEFT JOIN users u ON u.id = a.user_id
    WHERE ${W} ORDER BY a.created_at DESC, a.id DESC${everything ? ' LIMIT 50000' : ' LIMIT ? OFFSET ?'}`, ...params, ...(everything ? [] : [pg.limit, pg.offset]));
  const items = rows.map(a => ({ id: a.id, at: a.created_at, userId: a.user_id, user: a.user_name || a.user_email || 'System', userEmail: a.user_email, org: a.org,
    action: a.action, entity: a.entity, entityId: a.entity_id, summary: a.summary, ip: a.ip, userAgent: a.user_agent, requestId: a.request_id,
    before: json(a.before_json), after: json(a.after_json) }));
  return list(items, total, pg);
}

export function auditFacets() {
  return {
    actions: all('SELECT DISTINCT action FROM audit_log ORDER BY action').map(r => r.action),
    entities: all('SELECT DISTINCT entity FROM audit_log WHERE entity IS NOT NULL ORDER BY entity').map(r => r.entity),
    users: all("SELECT id, first_name || ' ' || last_name AS name, email FROM users ORDER BY last_name").map(r => ({ id: r.id, name: r.name, email: r.email })),
  };
}

// ───────── settings (ADM-020..025) ─────────
const T = (key, label, type = 'text', def = '', extra = {}) => ({ key, label, type, default: def, ...extra });
export const SETTINGS = [
  { id: 'portal', label: 'Portal', items: [
    T('portal.customer_name', 'Customer name', 'text', 'Circle K'),
    T('portal.title', 'Portal title', 'text', 'Circle K Packaging Management Portal'),
    T('portal.support_email', 'Support e-mail', 'email', 'circlek.support@zeus.example'),
    T('portal.emergency_phone', 'Emergency phone', 'text', '+353 1 555 0360'),
    T('portal.announcement_text', 'Announcement text', 'textarea', '', { help: 'Shown in a banner on Home when set.' }),
    T('portal.announcement_link', 'Announcement link', 'text', ''),
    T('qbr.next_date', 'Next QBR date', 'date', ''),
    T('portal.featured_family', 'Featured family on Home', 'family', 'coffee-cups-lids'),
    T('portal.seed_notices', 'Show demonstration-data notes', 'bool', 'true'),
    T('portal.as_at', 'Portal as-at date', 'date', '', { readOnly: true, help: 'Set by the seed (demonstration data).' }),
  ] },
  { id: 'contacts', label: 'Zeus contacts (Help page)', items: [
    T('contact.am.name', 'Key account manager', 'text', 'Conor Walsh'), T('contact.am.email', 'Key account manager e-mail', 'email', 'conor.walsh@zeus.example'),
    T('contact.am.phone', 'Key account manager phone', 'text', '+353 1 555 0142'),
    T('contact.qa.name', 'QA & regulatory contact', 'text', 'Marta Nowak'), T('contact.qa.email', 'QA contact e-mail', 'email', 'marta.nowak@zeus.example'),
    T('contact.qa.phone', 'QA contact phone', 'text', '+48 22 555 0187'),
    T('contact.cs.name', 'Customer service', 'text', 'Zeus Customer Service — Circle K desk'), T('contact.cs.email', 'Customer service e-mail', 'email', 'circlek.orders@zeus.example'),
    T('contact.cs.phone', 'Customer service phone', 'text', '+353 1 555 0100'),
  ] },
  { id: 'thresholds', label: 'Thresholds', items: [
    T('kpi.low_cover_days', 'Stock low (days of cover)', 'number', '7'), T('kpi.watch_cover_days', 'Stock watch (days of cover)', 'number', '14'),
    T('kpi.expiry_warning_days', 'Document expiring (days)', 'number', '90'), T('docs.action_days', 'Document action required (days)', 'number', '30'),
    T('alerts.audit_lead_days', 'Audit due alert (days ahead)', 'number', '60'), T('alerts.agreement_lead_days', 'Agreement ending alert (days ahead)', 'number', '180'),
    T('alerts.epr_lead_days', 'EPR deadline alert (days ahead)', 'number', '30'),
  ] },
  { id: 'service_levels', label: 'Service levels', items: [
    T('sla.enquiry.first_response_days', 'Enquiry first response (working days)', 'number', '1'),
    T('sla.enquiry.first_response_hours_urgent', 'Urgent enquiry first response (working hours)', 'number', '4'),
    T('sla.enquiry.resolution_days', 'Enquiry resolution (working days)', 'number', '5'),
    T('sla.enquiry.resolution_days_urgent', 'Urgent enquiry resolution (working days)', 'number', '2'),
    T('sla.complaint.ack_days', 'Complaint acknowledgement (working days)', 'number', '1'),
    T('sla.complaint.investigation_days', 'Complaint investigation (working days)', 'number', '10'),
    T('sla.complaint.close_days', 'Complaint closure (working days)', 'number', '30'),
    ...ENQUIRY_CATEGORIES.map(c => T(`enquiries.assignee.${c.id}`, `Default assignee — ${c.label}`, 'zeus_user', '', { help: `Empty = first ${c.assignee === 'zeus_qa' ? 'QA' : c.assignee === 'zeus_am' ? 'account manager' : 'administrator'} user` })),
  ] },
  { id: 'sustainability', label: 'Sustainability goal', items: [
    T('sustainability.goal_text', 'Goal text', 'textarea', 'Reduce packaging CO₂e per store by 25% against 2024'),
    T('sustainability.target_pct', 'Target reduction (%)', 'number', '25'), T('sustainability.target_year', 'Target year', 'number', '2030'),
    T('sustainability.baseline_year', 'Baseline year', 'number', '2024'),
  ] },
  { id: 'email', label: 'E-mail', items: [
    T('email.sender_name', 'Sender name', 'text', 'Zeus 360°'), T('email.sender_address', 'Sender address', 'email', 'no-reply@zeus360.example'),
    T('email.enabled', 'E-mail delivery configured', 'bool', 'false', { readOnly: true, help: 'Phase 1 queues e-mail in the outbox only (no SMTP).' }),
  ] },
];
const DEF = Object.fromEntries(SETTINGS.flatMap(g => g.items.map(i => [i.key, i])));

export function getSettings() {
  const values = Object.fromEntries(all('SELECT key, value FROM settings').map(r => [r.key, r.value]));
  const meta = Object.fromEntries(all('SELECT s.key, s.updated_at, u.first_name || \' \' || u.last_name AS by FROM settings s LEFT JOIN users u ON u.id = s.updated_by').map(r => [r.key, { updatedAt: r.updated_at, updatedBy: r.by }]));
  return {
    groups: SETTINGS.map(g => ({ ...g, items: g.items.map(i => ({ ...i, value: values[i.key] ?? null, ...(meta[i.key] || {}) })) })),
    other: Object.keys(values).filter(k => !DEF[k]).sort().map(k => ({ key: k, value: values[k], ...(meta[k] || {}) })),
    families: all('SELECT id, name FROM families ORDER BY sort'),
    zeusUsers: all("SELECT id, first_name || ' ' || last_name AS name, role FROM users WHERE org = 'zeus' AND status = 'active' ORDER BY last_name").map(u => ({ ...u, roleLabel: ROLE_LABELS[u.role] })),
  };
}

export function putSettings(req, body) {
  const at = nowIso(); const before = {}; const after = {};
  tx(() => {
    for (const [key, raw] of Object.entries(body || {})) {
      const d = DEF[key]; const exists = get('SELECT value FROM settings WHERE key = ?', key);
      if (!d && !exists) throw badRequest('Some fields are not valid.', { [key]: 'Unknown setting.' });
      if (d?.readOnly) throw badRequest('Some fields are not valid.', { [key]: 'This setting is read-only.' });
      let v = raw == null ? '' : String(raw).trim();
      if (d?.type === 'number' && v !== '' && !Number.isFinite(Number(v))) throw badRequest('Some fields are not valid.', { [key]: 'Enter a number.' });
      if (d?.type === 'number' && v !== '' && Number(v) < 0) throw badRequest('Some fields are not valid.', { [key]: 'Enter zero or more.' });
      if (d?.type === 'email' && v && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) throw badRequest('Some fields are not valid.', { [key]: 'Enter an e-mail address.' });
      if (d?.type === 'date' && v && !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw badRequest('Some fields are not valid.', { [key]: 'Enter a date.' });
      if (d?.type === 'bool') v = v === 'true' || v === '1' ? 'true' : 'false';
      if (d?.type === 'zeus_user' && v && !get("SELECT 1 x FROM users WHERE id = ? AND org = 'zeus'", Number(v))) throw badRequest('Some fields are not valid.', { [key]: 'Choose a Zeus user.' });
      if ((exists?.value ?? null) === v) continue;
      before[key] = exists?.value ?? null; after[key] = v;
      run('INSERT INTO settings (key, value, updated_by, updated_at) VALUES (?,?,?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = excluded.updated_at', key, v, req.user.id, at);
    }
    if (Object.keys(after).length) audit(req, 'update', 'settings', null, `Changed ${Object.keys(after).join(', ')}`, before, after);
  });
  return { changed: Object.keys(after) };
}

export const kpiDefinitions = () => all('SELECT * FROM kpi_definitions ORDER BY pillar, metric').map(k => ({
  metric: k.metric, name: k.name, unit: k.unit, pillar: k.pillar, goodDirection: k.good_direction, target: k.target, targetOp: k.target_op,
  amberMargin: k.amber_margin, aggregation: k.aggregation, mode: k.mode, definition: k.definition, method: k.method, commercial: !!k.commercial }));

export function putKpi(req, metric, b) {
  const k = get('SELECT * FROM kpi_definitions WHERE metric = ?', metric);
  if (!k) throw notFound('KPI not found.');
  const changes = {}; const before = {}; const after = {};
  const set = (col, key, v) => { if (v !== undefined && v !== k[col]) { changes[col] = v; before[key] = k[col]; after[key] = v; } };
  set('target', 'target', b.target); set('target_op', 'targetOp', b.targetOp); set('amber_margin', 'amberMargin', b.amberMargin);
  set('good_direction', 'goodDirection', b.goodDirection); set('mode', 'mode', b.mode);
  if (Object.keys(changes).length) { update('kpi_definitions', metric, changes, 'metric'); audit(req, 'update', 'kpi_definition', metric, `KPI ${k.name}: ${Object.keys(after).join(', ')}`, before, after); }
  return kpiDefinitions().find(x => x.metric === metric);
}

// ───────── reference data (ADM-030) ─────────
// Each table: primary key, whether the key is entered on create, fields (camel → column + type), deactivation column.
const REF = {
  markets: { table: 'markets', pk: 'code', manualPk: true, active: 'active', order: 'sort, code', fields: {
    code: ['code', 'code'], name: ['name', 'text', true], countries: ['countries', 'list', true], sites: ['sites', 'int'], currency: ['currency', 'text'], timezone: ['timezone', 'text'], sort: ['sort', 'int'], active: ['active', 'bool'] } },
  wholesalers: { table: 'wholesalers', pk: 'id', active: 'active', order: 'name', fields: {
    name: ['name', 'text', true], address: ['address', 'text'], contact: ['contact', 'text'], active: ['active', 'bool'], externalId: ['external_id', 'text'] },
    links: { markets: { table: 'wholesaler_markets', fk: 'wholesaler_id', col: 'market_code' } } },
  zones: { table: 'zones', pk: 'id', manualPk: true, order: 'sort', fields: {
    id: ['id', 'code'], name: ['name', 'text', true], color: ['color', 'colour', true], tint: ['tint', 'colour', true], icon: ['icon', 'text', true],
    hotspotX: ['hotspot_x', 'real'], hotspotY: ['hotspot_y', 'real'], sort: ['sort', 'int'] } },
  sites: { table: 'sites', pk: 'id', active: 'status', inactiveValue: 'suspended', order: 'kind DESC, code', fields: {
    code: ['code', 'text', true], name: ['name', 'text', true], displayName: ['display_name', 'text', true], kind: ['kind', 'enum:manufacturing,warehouse', true],
    city: ['city', 'text'], country: ['country', 'text'], description: ['description', 'text'], status: ['status', 'enum:approved,conditional,suspended'], approvedYear: ['approved_year', 'int'] } },
  categories: { table: 'product_categories', pk: 'id', manualPk: true, order: 'sort', fields: {
    id: ['id', 'code'], name: ['name', 'text', true], shapeClass: ['shape_class', 'enum:round,flat,box,bag,stick,other', true], sort: ['sort', 'int'] } },
  families: { table: 'families', pk: 'id', manualPk: true, order: 'sort', fields: {
    id: ['id', 'code'], name: ['name', 'text', true], icon: ['icon', 'text'], quickAccess: ['quick_access', 'int'], sort: ['sort', 'int'] } },
};
export const REFERENCE_TABLES = Object.keys(REF);

function refRow(cfg, r) {
  const o = {};
  for (const [k, [col, type]] of Object.entries(cfg.fields)) o[k] = type === 'list' ? json(r[col], []) : type === 'bool' ? !!r[col] : r[col];
  o.key = r[cfg.pk];
  if (cfg.links) for (const [k, l] of Object.entries(cfg.links)) o[k] = all(`SELECT ${l.col} AS v FROM ${l.table} WHERE ${l.fk} = ?`, r[cfg.pk]).map(x => x.v);
  return o;
}

export function referenceList(table) {
  const cfg = REF[table]; if (!cfg) throw notFound('Unknown reference table.');
  return { table, fields: Object.entries(cfg.fields).map(([k, [, type, required]]) => ({ key: k, type, required: !!required, pk: k === cfg.pk || cfg.fields[k][0] === cfg.pk })),
    items: all(`SELECT * FROM ${cfg.table} ORDER BY ${cfg.order}`).map(r => refRow(cfg, r)), canDeactivate: !!cfg.active, manualPk: !!cfg.manualPk };
}

function coerce(field, type, v) {
  if (v === undefined) return undefined;
  if (type === 'list') { const a = Array.isArray(v) ? v : String(v || '').split(',').map(s => s.trim()).filter(Boolean); return JSON.stringify(a); }
  if (type === 'bool') return v === true || v === 'true' || v === 1 ? 1 : 0;
  if (type === 'int') { if (v === '' || v == null) return null; const n = Number(v); if (!Number.isInteger(n)) throw badRequest('Some fields are not valid.', { [field]: 'Enter a whole number.' }); return n; }
  if (type === 'real') { if (v === '' || v == null) return null; const n = Number(v); if (!Number.isFinite(n)) throw badRequest('Some fields are not valid.', { [field]: 'Enter a number.' }); return n; }
  if (type === 'colour') { if (!/^#[0-9A-Fa-f]{6}$/.test(String(v))) throw badRequest('Some fields are not valid.', { [field]: 'Use a hex colour such as #1070C8.' }); return String(v).toUpperCase(); }
  if (type === 'code') { if (!/^[A-Za-z0-9_-]{2,40}$/.test(String(v))) throw badRequest('Some fields are not valid.', { [field]: 'Use 2–40 letters, digits, - or _.' }); return String(v); }
  if (type.startsWith('enum:')) { const opts = type.slice(5).split(','); if (!opts.includes(v)) throw badRequest('Some fields are not valid.', { [field]: `Choose one of ${opts.join(', ')}.` }); return v; }
  return v === '' ? null : String(v).trim();
}

function refWrite(req, table, id, body) {
  const cfg = REF[table]; if (!cfg) throw notFound('Unknown reference table.');
  const creating = id == null;
  const cur = creating ? null : get(`SELECT * FROM ${cfg.table} WHERE ${cfg.pk} = ?`, id);
  if (!creating && !cur) throw notFound('Row not found.');
  const row = {};
  for (const [k, [col, type, required]] of Object.entries(cfg.fields)) {
    if (!creating && col === cfg.pk) continue;
    const v = coerce(k, type, body[k]);
    if (v !== undefined) row[col] = v;
    if (creating && required && (row[col] == null || row[col] === '')) throw badRequest('Some fields are not valid.', { [k]: 'Required.' });
  }
  if (creating && cfg.manualPk && !row[cfg.pk]) throw badRequest('Some fields are not valid.', { [Object.keys(cfg.fields).find(k => cfg.fields[k][0] === cfg.pk)]: 'Required.' });
  if (creating && cfg.manualPk && get(`SELECT 1 x FROM ${cfg.table} WHERE ${cfg.pk} = ?`, row[cfg.pk])) throw conflict('A row with this code already exists.', 'duplicate');
  const links = {};
  if (cfg.links) for (const [k, l] of Object.entries(cfg.links)) if (body[k] !== undefined) {
    const vals = Array.isArray(body[k]) ? body[k] : String(body[k]).split(',').map(s => s.trim()).filter(Boolean);
    const valid = allMarketCodes(); const bad = vals.filter(v => !valid.includes(v));
    if (bad.length) throw badRequest('Some fields are not valid.', { [k]: `Unknown ${bad.join(', ')}.` });
    links[k] = vals;
  }
  if (cfg.table === 'sites' || cfg.table === 'products') row.updated_at = nowIso();
  const before = cur ? Object.fromEntries(Object.keys(row).map(k => [k, cur[k]])) : null;
  return tx(() => {
    let key = id;
    if (creating) {
      if (cfg.table === 'sites') row.created_at = nowIso();
      const newId = insert(cfg.table, row); key = cfg.manualPk ? row[cfg.pk] : newId;
    } else if (Object.keys(row).length) update(cfg.table, id, row, cfg.pk);
    for (const [k, vals] of Object.entries(links)) {
      const l = cfg.links[k];
      run(`DELETE FROM ${l.table} WHERE ${l.fk} = ?`, key);
      for (const v of vals) run(`INSERT INTO ${l.table} (${l.fk}, ${l.col}) VALUES (?, ?)`, key, v);
    }
    audit(req, creating ? 'create' : 'update', `reference.${table}`, key, `${creating ? 'Added' : 'Edited'} ${table} ${row.name || key}`, before, { ...row, ...links });
    return refRow(cfg, get(`SELECT * FROM ${cfg.table} WHERE ${cfg.pk} = ?`, key));
  });
}
export const referenceCreate = (req, table, body) => refWrite(req, table, null, body);
export const referenceUpdate = (req, table, id, body) => {
  const cfg = REF[table]; if (!cfg) throw notFound('Unknown reference table.');
  const key = cfg.manualPk ? id : Number(id);
  return refWrite(req, table, key, body);
};

// ───────── e-mail outbox, sync runs ─────────
export function emailOutbox(req) {
  const pg = paging(req.query, { defaultSize: 50 });
  const where = []; const params = [];
  if (req.query.status) { where.push('status = ?'); params.push(req.query.status); }
  if (req.query.kind) { where.push('kind = ?'); params.push(req.query.kind); }
  const W = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const total = get(`SELECT COUNT(*) n FROM email_outbox ${W}`, ...params).n;
  const items = all(`SELECT * FROM email_outbox ${W} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`, ...params, pg.limit, pg.offset)
    .map(m => ({ id: m.id, to: m.to_email, subject: m.subject, body: m.body_text, kind: m.kind, status: m.status, attempts: m.attempts, error: m.error, createdAt: m.created_at, sentAt: m.sent_at }));
  return list(items, total, pg);
}

export function emailTest(req, to) {
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(to || ''))) throw badRequest('Some fields are not valid.', { to: 'Enter an e-mail address.' });
  insert('email_outbox', { to_email: to, subject: 'Zeus 360° test e-mail', body_text: `This is a test message sent by ${fullName(req.user)} from Administration → Settings.`, kind: 'test', status: 'queued', created_at: nowIso() });
  audit(req, 'email_test', 'settings', null, `Queued a test e-mail to ${to}`);
}

export function syncRuns(req) {
  const pg = paging(req.query);
  const total = get('SELECT COUNT(*) n FROM sync_runs').n;
  const items = all('SELECT * FROM sync_runs ORDER BY started_at DESC LIMIT ? OFFSET ?', pg.limit, pg.offset)
    .map(s => ({ id: s.id, provider: s.provider, domain: s.domain, startedAt: s.started_at, finishedAt: s.finished_at, status: s.status, rowsRead: s.rows_read, rowsUpserted: s.rows_upserted, error: s.error }));
  return list(items, total, pg);
}
