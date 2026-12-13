// Document Centre access rules (spec 1.6, 1.7, 4.14.6, plan OQ-28): category access, visibility, approver by type.
import { all, get } from '../../db.js';
import { can, ROLES } from '../../auth/permissions.js';
import { userMarkets } from '../../lib/scope.js';

export const CK_ROLES = ['ck_category', 'ck_ops', 'ck_compliance', 'ck_viewer'];
export const isZeus = user => user?.org === 'zeus';

/** Circle K uploaders may upload to these categories only (plan OQ-28). */
const CK_UPLOAD_CATEGORIES = ['other', 'technical-artwork'];

/** Default level for a role and category (before category_access overrides). */
export function defaultLevel(role, category) {
  const u = { role };
  if (category.commercial && !can(u, 'commercial.view')) return 'none';
  if (!can(u, 'documents.upload')) return 'view';
  if (CK_ROLES.includes(role)) return CK_UPLOAD_CATEGORIES.includes(category.id) ? 'upload' : 'view';
  return 'upload';
}

/** Effective level per category for a role: { [categoryId]: 'none'|'view'|'upload' } */
export function levelsForRole(role) {
  const cats = all('SELECT id, commercial FROM doc_categories');
  const overrides = Object.fromEntries(all('SELECT category_id, level FROM category_access WHERE role = ?', role).map(r => [r.category_id, r.level]));
  const out = {};
  for (const c of cats) {
    let lvl = overrides[c.id] ?? defaultLevel(role, c);
    // Commercial documents never go to roles without commercial.view, whatever the override says (AUTH-004).
    if (c.commercial && !can({ role }, 'commercial.view')) lvl = 'none';
    if (lvl === 'upload' && !can({ role }, 'documents.upload')) lvl = 'view';
    out[c.id] = lvl;
  }
  return out;
}

export function visibleCategories(user) {
  return Object.entries(levelsForRole(user.role)).filter(([, l]) => l !== 'none').map(([c]) => c);
}
export function canUploadTo(user, categoryId) { return levelsForRole(user.role)[categoryId] === 'upload'; }

/** Approver rule by document type (doc_types.approver; zeus_admin approves all). */
export function canApproveType(user, type) {
  if (!can(user, 'documents.approve')) return false;
  if (user.role === 'zeus_admin') return true;
  return type?.approver === user.role;
}
export function fourEyes() {
  const s = get("SELECT value FROM settings WHERE key = 'documents.four_eyes'");
  return s ? s.value !== '0' && s.value !== 'false' : true;
}

export function thresholds() {
  const v = k => +(get('SELECT value FROM settings WHERE key = ?', k)?.value || 0);
  return { expiring: v('documents.expiring_days') || 90, action: v('documents.action_days') || 30 };
}

/**
 * WHERE fragment (on alias d) for documents the user may see. Options: includeArchived.
 * Rules: category access; visibility (commercial / zeus_internal); market restriction; lifecycle (non-approved
 * documents only for Zeus roles and their uploader; archived only for Zeus roles).
 */
export function visibilitySql(req, { includeArchived = false, market = null } = {}) {
  const u = req.user;
  const cats = visibleCategories(u);
  const parts = []; const params = [];
  parts.push(cats.length ? `d.category_id IN (${cats.map(() => '?').join(',')})` : '1 = 0'); params.push(...cats);
  if (!can(u, 'commercial.view')) parts.push("d.visibility <> 'commercial'");
  if (!isZeus(u)) parts.push("d.visibility <> 'zeus_internal'");
  if (!isZeus(u)) { parts.push("(d.status = 'approved' OR d.created_by = ?)"); params.push(u.id); }
  if (!includeArchived || !isZeus(u)) parts.push("d.status <> 'archived'");
  // Market restriction: documents.markets is NULL (all markets) or a JSON array of codes.
  const scope = req.scope || (req.scope = userMarkets(u));
  const wanted = market && market !== 'ALL' ? (scope.includes(market) ? [market] : []) : scope;
  if (!wanted.length) parts.push('1 = 0');
  else {
    parts.push(`(d.markets IS NULL OR d.markets = '' OR d.markets = '[]' OR EXISTS (SELECT 1 FROM json_each(d.markets) jm WHERE jm.value IN (${wanted.map(() => '?').join(',')})))`);
    params.push(...wanted);
  }
  return { sql: parts.join(' AND '), params };
}

/** Can the user see this one document row (direct link)? Archived documents are visible to Zeus, and to others with a banner. */
export function canSeeDocument(req, d) {
  const u = req.user;
  if (!d) return false;
  if (!visibleCategories(u).includes(d.category_id)) return false;
  if (d.visibility === 'commercial' && !can(u, 'commercial.view')) return false;
  if (d.visibility === 'zeus_internal' && !isZeus(u)) return false;
  if (!isZeus(u) && !['approved', 'archived'].includes(d.status) && d.created_by !== u.id) return false;
  const scope = req.scope || (req.scope = userMarkets(u));
  let mk = []; try { mk = d.markets ? JSON.parse(d.markets) : []; } catch { mk = []; }
  if (mk.length && !mk.some(m => scope.includes(m))) return false;
  return true;
}

export const ALL_ROLES = ROLES;
