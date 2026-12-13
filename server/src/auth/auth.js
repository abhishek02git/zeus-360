// Authentication (spec 6.5.2): JWT access token (15 min) + rotating refresh token in an httpOnly cookie.
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { Router } from 'express';
import { z } from 'zod';
import { get, run, insert, nowIso } from '../db.js';
import { ApiError, h, parse } from '../lib/http.js';
import { permissionsFor, can, ROLE_LABELS } from './permissions.js';
import { userMarkets } from '../lib/scope.js';
import { audit } from '../lib/activity.js';
import { BASE_PATH } from '../lib/base-path.js';

const SECRET = process.env.JWT_SECRET || (process.env.NODE_ENV === 'production' ? null : 'dev-only-zeus360-secret');
if (!SECRET) throw new Error('JWT_SECRET must be set in production');
const ACCESS_TTL = 15 * 60;
const REFRESH_DAYS = 14;
const COOKIE = 'z360_rt';
// Secure cookies need HTTPS. Set COOKIE_SECURE=false only when the portal is served over plain HTTP (e.g. a test box without TLS).
const COOKIE_SECURE = process.env.COOKIE_SECURE ? process.env.COOKIE_SECURE !== 'false' : process.env.NODE_ENV === 'production';
const MAX_FAILS = 5;

const sha = s => crypto.createHash('sha256').update(s).digest('hex');

export function publicUser(u) {
  return {
    id: u.id, email: u.email, firstName: u.first_name, lastName: u.last_name, jobTitle: u.job_title, phone: u.phone,
    org: u.org, role: u.role, roleLabel: ROLE_LABELS[u.role], orgAdmin: !!u.org_admin, allMarkets: !!u.all_markets,
    markets: userMarkets(u), status: u.status, lastLoginAt: u.last_login_at, timezone: u.timezone,
  };
}

function issue(res, user, family = crypto.randomUUID(), req) {
  const accessToken = jwt.sign({ sub: user.id, role: user.role }, SECRET, { expiresIn: ACCESS_TTL });
  const raw = crypto.randomBytes(32).toString('base64url');
  const exp = new Date(Date.now() + REFRESH_DAYS * 864e5).toISOString();
  insert('sessions', { user_id: user.id, token_hash: sha(raw), family, user_agent: req.get('user-agent') || null, ip: req.ip, created_at: nowIso(), last_used_at: nowIso(), expires_at: exp });
  res.cookie(COOKIE, raw, { httpOnly: true, sameSite: 'strict', secure: COOKIE_SECURE, path: `${BASE_PATH}/api/v1/auth`, maxAge: REFRESH_DAYS * 864e5 });
  return { accessToken, expiresIn: ACCESS_TTL };
}

/** Express middleware: requires a valid access token; loads req.user. */
export function authenticate(req, _res, next) {
  const m = /^Bearer (.+)$/.exec(req.get('authorization') || '');
  if (!m) return next(new ApiError(401, 'unauthenticated', 'Please sign in.'));
  try {
    const { sub } = jwt.verify(m[1], SECRET);
    const user = get('SELECT * FROM users WHERE id = ?', sub);
    if (!user || user.status !== 'active') return next(new ApiError(401, 'unauthenticated', 'Please sign in.'));
    req.user = user;
    next();
  } catch (e) {
    next(new ApiError(401, e.name === 'TokenExpiredError' ? 'token_expired' : 'unauthenticated', 'Your session has expired.'));
  }
}

/** Middleware factory: requirePermission('orders.request') or requirePermission('section.commercial'). */
export const requirePermission = (...perms) => (req, _res, next) =>
  perms.some(p => can(req.user, p)) ? next() : next(new ApiError(403, 'forbidden', 'You do not have permission to do this.'));

export const authRouter = Router();

authRouter.post('/login', h(async (req, res) => {
  const { email, password } = parse(z.object({ email: z.string().email(), password: z.string().min(1) }), req.body);
  const user = get('SELECT * FROM users WHERE email = ?', email);
  const fail = () => new ApiError(401, 'unauthenticated', 'The e-mail address or password is not correct.');
  if (!user || !user.password_hash || user.status === 'deactivated' || user.status === 'invited') throw fail();
  if (user.locked_until && user.locked_until > nowIso()) throw new ApiError(423, 'account_locked', 'Too many attempts. Try again in 15 minutes or reset your password.');
  if (!bcrypt.compareSync(password, user.password_hash)) {
    const fails = user.failed_logins + 1;
    run('UPDATE users SET failed_logins = ?, locked_until = ? WHERE id = ?', fails, fails >= MAX_FAILS ? new Date(Date.now() + 15 * 60e3).toISOString() : null, user.id);
    throw fail();
  }
  run('UPDATE users SET failed_logins = 0, locked_until = NULL, last_login_at = ?, status = ? WHERE id = ?', nowIso(), 'active', user.id);
  req.user = user;
  audit(req, 'login', 'user', user.id, 'Signed in');
  const tokens = issue(res, user, undefined, req);
  res.json({ ...tokens, user: publicUser(user), permissions: permissionsFor(user), mustChangePassword: !!user.must_change_password });
}));

authRouter.post('/refresh', h(async (req, res) => {
  const raw = req.cookies?.[COOKIE];
  if (!raw) throw new ApiError(401, 'unauthenticated', 'Please sign in.');
  const s = get('SELECT * FROM sessions WHERE token_hash = ?', sha(raw));
  if (!s || s.expires_at < nowIso()) throw new ApiError(401, 'unauthenticated', 'Please sign in.');
  if (s.revoked_at) { // reuse of a rotated token: revoke the family
    run('UPDATE sessions SET revoked_at = ? WHERE family = ? AND revoked_at IS NULL', nowIso(), s.family);
    throw new ApiError(401, 'unauthenticated', 'Please sign in.');
  }
  const user = get('SELECT * FROM users WHERE id = ?', s.user_id);
  if (!user || user.status !== 'active') throw new ApiError(401, 'unauthenticated', 'Please sign in.');
  run('UPDATE sessions SET revoked_at = ?, last_used_at = ? WHERE id = ?', nowIso(), nowIso(), s.id);
  res.json(issue(res, user, s.family, req));
}));

authRouter.post('/logout', h(async (req, res) => {
  const raw = req.cookies?.[COOKIE];
  if (raw) run('UPDATE sessions SET revoked_at = ? WHERE token_hash = ?', nowIso(), sha(raw));
  res.clearCookie(COOKIE, { path: `${BASE_PATH}/api/v1/auth` });
  res.status(204).end();
}));

authRouter.post('/forgot', h(async (req, res) => {
  // Phase 1: queue an e-mail in the outbox; always 204 so addresses cannot be probed.
  const email = String(req.body?.email || '');
  const user = get("SELECT * FROM users WHERE email = ? AND status = 'active'", email);
  if (user) {
    const raw = crypto.randomBytes(24).toString('base64url');
    insert('auth_tokens', { user_id: user.id, kind: 'reset', token_hash: sha(raw), expires_at: new Date(Date.now() + 3600e3).toISOString(), created_at: nowIso() });
    insert('email_outbox', { to_email: user.email, subject: 'Reset your Zeus 360 password', body_text: `Use this link within 1 hour: /reset-password/${raw}`, kind: 'reset', created_at: nowIso() });
  }
  res.status(204).end();
}));

authRouter.post('/reset', h(async (req, res) => {
  const { token, password } = parse(z.object({ token: z.string(), password: z.string().min(12, 'Use at least 12 characters.') }), req.body);
  const t = get("SELECT * FROM auth_tokens WHERE token_hash = ? AND kind = 'reset' AND used_at IS NULL", sha(token));
  if (!t || t.expires_at < nowIso()) throw new ApiError(404, 'not_found', 'This link has expired. Request a new one.');
  run('UPDATE users SET password_hash = ?, password_changed_at = ?, must_change_password = 0, failed_logins = 0, locked_until = NULL WHERE id = ?', bcrypt.hashSync(password, 10), nowIso(), t.user_id);
  run('UPDATE auth_tokens SET used_at = ? WHERE id = ?', nowIso(), t.id);
  run('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL', nowIso(), t.user_id);
  res.status(204).end();
}));

// Invitations (spec 5.13): validate token, then set password and accept terms.
function inviteToken(raw) {
  const t = get("SELECT * FROM auth_tokens WHERE token_hash = ? AND kind = 'invite' AND used_at IS NULL", sha(String(raw || '')));
  if (!t || t.expires_at < nowIso()) throw new ApiError(404, 'not_found', 'This invitation has expired or was already used. Ask your administrator for a new one.');
  return t;
}
authRouter.get('/invite/:token', h(async (req, res) => {
  const t = inviteToken(req.params.token);
  const u = get('SELECT first_name, last_name, email, org, role FROM users WHERE id = ?', t.user_id);
  res.json({ firstName: u.first_name, lastName: u.last_name, email: u.email, org: u.org, role: u.role, roleLabel: ROLE_LABELS[u.role] });
}));
authRouter.post('/accept-invite', h(async (req, res) => {
  const { token, password } = parse(z.object({ token: z.string(), password: z.string().min(12, 'Use at least 12 characters.'), acceptTerms: z.literal(true, { errorMap: () => ({ message: 'Accept the terms to continue.' }) }) }), req.body);
  const t = inviteToken(token);
  run(`UPDATE users SET password_hash = ?, password_changed_at = ?, status = 'active', must_change_password = 0, terms_accepted_at = ?, last_login_at = ? WHERE id = ?`,
    bcrypt.hashSync(password, 10), nowIso(), nowIso(), nowIso(), t.user_id);
  run('UPDATE auth_tokens SET used_at = ? WHERE id = ?', nowIso(), t.id);
  const user = get('SELECT * FROM users WHERE id = ?', t.user_id);
  req.user = user;
  audit(req, 'accept_invite', 'user', user.id, 'Accepted invitation');
  const tokens = issue(res, user, undefined, req);
  res.json({ ...tokens, user: publicUser(user), permissions: permissionsFor(user), mustChangePassword: false });
}));

authRouter.get('/me', authenticate, h(async (req, res) => {
  const u = req.user;
  const c = {
    notifications: get('SELECT COUNT(*) n FROM notifications WHERE user_id = ? AND read_at IS NULL', u.id).n,
    enquiries: get(`SELECT COUNT(*) n FROM enquiries e WHERE e.status <> 'closed' AND (e.created_by = ? OR e.assignee_id = ?)
      AND e.last_message_at > COALESCE((SELECT read_at FROM enquiry_reads r WHERE r.enquiry_id = e.id AND r.user_id = ?), '')`, u.id, u.id, u.id).n,
    complaints: u.org === 'zeus'
      ? get("SELECT COUNT(*) n FROM complaints WHERE status IN ('new','acknowledged','investigating','implementing','verifying')").n
      : get("SELECT COUNT(*) n FROM complaints WHERE raised_by = ? AND (status = 'capa_proposed' OR (status IN ('not_justified','closed') AND closure_confirmed_at IS NULL))", u.id).n,
    approvals: can(u, 'documents.approve') ? get("SELECT COUNT(*) n FROM document_versions WHERE status = 'pending'").n : 0,
    gates: can(u, 'npd.decide') ? get("SELECT COUNT(*) n FROM npd_gates WHERE status = 'submitted'").n : 0,
  };
  res.json({ user: publicUser(u), permissions: permissionsFor(u), prefs: JSON.parse(u.prefs || '{}'), notifyPrefs: JSON.parse(u.notify_prefs || '{}'), counts: c });
}));

export const hashPassword = pw => bcrypt.hashSync(pw, 10);
