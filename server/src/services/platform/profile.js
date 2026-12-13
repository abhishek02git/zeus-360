// Profile (spec 4.18 PRF-001..006, API 6.5.2).
import bcrypt from 'bcryptjs';
import { all, get, run, update, nowIso } from '../../db.js';
import { badRequest, notFound } from '../../lib/http.js';
import { audit, notify } from '../../lib/activity.js';
import { publicUser, hashPassword } from '../../auth/auth.js';
import { userMarkets, seesCommercial } from '../../lib/scope.js';
import { can, permissionsFor } from '../../auth/permissions.js';
import { NOTIFY_GROUPS, notifyPrefsFor } from './common.js';

const PREF_KEYS = ['default_market', 'default_range', 'landing', 'nav_collapsed', 'timezone'];
export const TIMEZONES = ['Europe/Dublin', 'Europe/London', 'Europe/Oslo', 'Europe/Stockholm', 'Europe/Copenhagen', 'Europe/Warsaw',
  'Europe/Vilnius', 'Europe/Riga', 'Europe/Tallinn', 'Europe/Helsinki', 'Europe/Lisbon', 'Europe/Brussels', 'UTC'];

export function profile(req) {
  const u = get('SELECT * FROM users WHERE id = ?', req.user.id);
  let prefs = {}; try { prefs = JSON.parse(u.prefs || '{}'); } catch { /* ignore */ }
  return {
    user: publicUser(u), prefs, notifyPrefs: notifyPrefsFor(u),
    notifyGroups: NOTIFY_GROUPS.filter(g => !g.commercial || seesCommercial(req)),
    passwordChangedAt: u.password_changed_at, createdAt: u.created_at, timezones: TIMEZONES,
    canExecutive: can(u, 'section.executive'), markets: userMarkets(u),
  };
}

export function updateProfile(req, b) {
  const u = get('SELECT * FROM users WHERE id = ?', req.user.id);
  const changes = {}; const before = {}; const after = {};
  const set = (col, val) => { if (val !== undefined && val !== u[col]) { changes[col] = val; before[col] = u[col]; after[col] = val; } };
  set('first_name', b.firstName?.trim()); set('last_name', b.lastName?.trim());
  if (b.jobTitle !== undefined) set('job_title', b.jobTitle?.trim() || null);
  if (b.phone !== undefined) set('phone', b.phone?.trim() || null);
  if (b.timezone !== undefined) { if (!TIMEZONES.includes(b.timezone)) throw badRequest('Some fields are not valid.', { timezone: 'Choose a time zone from the list.' }); set('timezone', b.timezone); }
  if (b.prefs) {
    let cur = {}; try { cur = JSON.parse(u.prefs || '{}'); } catch { /* ignore */ }
    const next = { ...cur };
    for (const k of PREF_KEYS) if (k in b.prefs) next[k] = b.prefs[k];
    if (next.default_market && !userMarkets(u).includes(next.default_market)) throw badRequest('Some fields are not valid.', { 'prefs.default_market': 'Choose one of your markets.' });
    if (next.landing === 'executive' && !can(u, 'section.executive')) next.landing = 'home';
    set('prefs', JSON.stringify(next));
  }
  if (Object.keys(changes).length) {
    update('users', u.id, { ...changes, updated_at: nowIso() });
    audit(req, 'update', 'user', u.id, 'Updated own profile', before, after);
  }
  return profile(req);
}

export function savePrefs(req, body) {
  const u = get('SELECT * FROM users WHERE id = ?', req.user.id);
  const cur = notifyPrefsFor(u);
  for (const g of NOTIFY_GROUPS) {
    const v = body?.[g.id];
    if (v === undefined || g.locked) continue;
    if (!['immediate', 'digest', 'off'].includes(v)) throw badRequest('Some fields are not valid.', { [g.id]: 'Choose immediately, daily digest or off.' });
    cur[g.id] = v;
  }
  run('UPDATE users SET notify_prefs = ?, updated_at = ? WHERE id = ?', JSON.stringify(cur), nowIso(), u.id);
  audit(req, 'update', 'user', u.id, 'Changed notification preferences', null, cur);
  return cur;
}

const COMMON = ['password123', 'password1234', 'qwertyuiop12', '123456789012', 'letmein12345', 'welcome12345', 'zeus360zeus360', 'circlek12345', 'iloveyou1234', 'changeme1234'];
export function checkPolicy(pw, email) {
  if (!pw || pw.length < 12) return 'Use at least 12 characters.';
  if (pw.length > 200) return 'Use at most 200 characters.';
  const local = String(email || '').split('@')[0].toLowerCase();
  if (local && local.length >= 3 && pw.toLowerCase().includes(local)) return 'Do not include your e-mail name in the password.';
  if (COMMON.includes(pw.toLowerCase())) return 'This password is too common.';
  return null;
}

/** The caller's session: the refresh cookie is scoped to /api/v1/auth, so we take the most recently used live session for this browser. */
function currentSessionId(req) {
  return get(`SELECT id FROM sessions WHERE user_id = ? AND revoked_at IS NULL AND expires_at > ? AND COALESCE(user_agent,'') = ?
    ORDER BY COALESCE(last_used_at, created_at) DESC, id DESC LIMIT 1`, req.user.id, nowIso(), req.get('user-agent') || '')?.id ?? null;
}

export function changePassword(req, { currentPassword, newPassword }) {
  const u = get('SELECT * FROM users WHERE id = ?', req.user.id);
  if (!u.password_hash || !bcrypt.compareSync(String(currentPassword || ''), u.password_hash)) throw badRequest('Some fields are not valid.', { currentPassword: 'This is not your current password.' });
  const err = checkPolicy(newPassword, u.email);
  if (err) throw badRequest('Some fields are not valid.', { newPassword: err });
  if (bcrypt.compareSync(newPassword, u.password_hash)) throw badRequest('Some fields are not valid.', { newPassword: 'Choose a password you have not used just now.' });
  const at = nowIso();
  run('UPDATE users SET password_hash = ?, password_changed_at = ?, must_change_password = 0, updated_at = ? WHERE id = ?', hashPassword(newPassword), at, at, u.id);
  const keep = currentSessionId(req);
  run('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL AND id IS NOT ?', at, u.id, keep);
  audit(req, 'password_change', 'user', u.id, 'Changed own password; other sessions signed out');
  notify([u.id], { type: 'password_changed', group: 'account', priority: 'critical', title: 'Your password was changed',
    detail: 'If this was not you, contact your administrator at once.', link: '/profile?tab=security', entity: 'user', entityId: u.id, dedupeKey: `account:${u.id}:password:${at}` });
}

function deviceOf(ua = '') {
  const browser = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : /curl/i.test(ua) ? 'curl' : ua ? 'Other browser' : 'Unknown';
  const os = /Windows/.test(ua) ? 'Windows' : /Mac OS X/.test(ua) ? 'macOS' : /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Linux/.test(ua) ? 'Linux' : '';
  return { browser, os };
}

export function sessions(req) {
  const cur = currentSessionId(req);
  // Rotation creates one row per refresh; show one entry per session family (its newest live token).
  const rows = all(`SELECT s.* FROM sessions s WHERE s.user_id = ? AND s.revoked_at IS NULL AND s.expires_at > ?
    ORDER BY COALESCE(s.last_used_at, s.created_at) DESC`, req.user.id, nowIso());
  const seen = new Set(); const out = [];
  for (const s of rows) {
    if (seen.has(s.family)) continue; seen.add(s.family);
    const first = get('SELECT MIN(created_at) t FROM sessions WHERE family = ?', s.family)?.t;
    out.push({ id: s.id, ...deviceOf(s.user_agent || ''), userAgent: s.user_agent, ip: s.ip, startedAt: first || s.created_at, lastUsedAt: s.last_used_at || s.created_at, current: s.id === cur });
  }
  return { items: out, lastLoginAt: req.user.last_login_at };
}

export function revokeSession(req, id) {
  const at = nowIso();
  if (id === 'others') {
    const cur = currentSessionId(req);
    const fam = cur ? get('SELECT family FROM sessions WHERE id = ?', cur)?.family : null;
    const n = run('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL AND family IS NOT ?', at, req.user.id, fam).changes;
    audit(req, 'logout_others', 'user', req.user.id, `Signed out ${n} other session(s)`);
    return;
  }
  const s = get('SELECT * FROM sessions WHERE id = ? AND user_id = ?', Number(id), req.user.id);
  if (!s) throw notFound('Session not found.');
  run('UPDATE sessions SET revoked_at = ? WHERE family = ? AND revoked_at IS NULL', at, s.family);
  audit(req, 'logout_session', 'user', req.user.id, 'Signed out a session');
}

/** PRF-006 "Download my data": profile, preferences, favourites, records created (reference and date only). */
export function exportData(req) {
  const u = get('SELECT * FROM users WHERE id = ?', req.user.id);
  const safe = (sql, ...p) => { try { return all(sql, ...p); } catch { return []; } };
  const data = {
    exportedAt: nowIso(),
    profile: publicUser(u),
    preferences: JSON.parse(u.prefs || '{}'), notificationPreferences: notifyPrefsFor(u),
    permissions: permissionsFor(u),
    favourites: safe('SELECT p.sku, f.created_at AS addedAt FROM favourites f JOIN products p ON p.id = f.product_id WHERE f.user_id = ? ORDER BY f.created_at', u.id),
    records: {
      enquiries: safe('SELECT ref, created_at AS createdAt FROM enquiries WHERE created_by = ? ORDER BY created_at', u.id),
      orders: safe('SELECT ref, created_at AS createdAt FROM orders WHERE created_by = ? ORDER BY created_at', u.id),
      complaints: safe('SELECT ref, raised_at AS createdAt FROM complaints WHERE raised_by = ? ORDER BY raised_at', u.id),
      sampleRequests: safe('SELECT ref, created_at AS createdAt FROM sample_requests WHERE user_id = ? ORDER BY created_at', u.id),
      npdIdeas: safe('SELECT ref, created_at AS createdAt FROM npd_projects WHERE created_by = ? ORDER BY created_at', u.id),
      documentsUploaded: safe('SELECT d.id, d.name, d.created_at AS createdAt FROM documents d WHERE d.created_by = ? ORDER BY d.created_at', u.id),
    },
    signIns: safe("SELECT created_at AS at, ip FROM audit_log WHERE user_id = ? AND action = 'login' ORDER BY created_at DESC LIMIT 100", u.id),
  };
  audit(req, 'export', 'user', u.id, 'Downloaded own data (PRF-006)');
  return data;
}


