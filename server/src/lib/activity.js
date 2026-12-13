// Shared write-side helpers: audit log (spec 7.3), workflow events (DS-126 timelines), notifications (5.9), alerts.
import { insert, run, all, get } from '../db.js';
import { clockNow as nowIso } from './http.js';

/** Audit log row for every create/update/transition/download of business data. */
export function audit(req, action, entity, entityId, summary, before, after) {
  const u = req?.user;
  insert('audit_log', {
    user_id: u?.id ?? null, user_email: u?.email ?? null, org: u?.org ?? null, action, entity,
    entity_id: entityId == null ? null : String(entityId), summary: summary ?? null,
    before_json: before ? JSON.stringify(before) : null, after_json: after ? JSON.stringify(after) : null,
    ip: req?.ip ?? null, user_agent: req?.get?.('user-agent') ?? null, request_id: req?.id ?? null, created_at: nowIso(),
  });
}

/** Status/edit/note event on a workflow entity (orders, complaints, documents, npd, …). */
export function event(entity, entityId, { kind = 'status', from = null, to = null, comment = null, userId = null, at = null } = {}) {
  insert('events', { entity, entity_id: entityId, kind, from_status: from, to_status: to, comment, user_id: userId, created_at: at || nowIso() });
}

export function eventsFor(entity, entityId) {
  return all(`SELECT e.created_at AS at, e.kind, e.from_status AS "from", e.to_status AS "to", e.comment,
      CASE WHEN u.id IS NULL THEN 'System' ELSE u.first_name || ' ' || u.last_name END AS user, u.org AS org
    FROM events e LEFT JOIN users u ON u.id = e.user_id WHERE e.entity = ? AND e.entity_id = ? ORDER BY e.created_at, e.id`, entity, entityId);
}

/**
 * Notify users. `to` = array of user ids, or { roles: [...], org?, market? } to resolve recipients.
 * dedupeKey prevents duplicates per user (UNIQUE(user_id, dedupe_key)).
 */
export function notify(to, { type, group = 'general', priority = 'immediate', title, detail = null, link = null, entity = null, entityId = null, dedupeKey = null, exclude = null }) {
  const ids = Array.isArray(to) ? to : recipients(to);
  const at = nowIso();
  for (const userId of new Set(ids)) {
    if (!userId || userId === exclude) continue;
    run(`INSERT OR IGNORE INTO notifications (user_id, type, type_group, priority, title, detail, link, entity, entity_id, dedupe_key, created_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?)`, userId, type, group, priority, title, detail, link, entity, entityId == null ? null : String(entityId), dedupeKey, at);
  }
}

export function recipients({ roles = [], org = null, market = null }) {
  const rows = all(`SELECT id, role, org, all_markets FROM users WHERE status = 'active'`);
  return rows.filter(u => (!roles.length || roles.includes(u.role)) && (!org || u.org === org) &&
    (!market || u.all_markets || get('SELECT 1 AS x FROM user_markets WHERE user_id = ? AND market_code = ?', u.id, market)))
    .map(u => u.id);
}

/** Raise (or refresh) a rule-sourced programme alert identified by sourceKey. */
export function raiseAlert({ sourceKey, level, pillar, title, detail = null, link = null, market = null, commercial = 0, ownerSide = null }) {
  const existing = get('SELECT id FROM alerts WHERE source_key = ?', sourceKey);
  if (existing) run('UPDATE alerts SET level=?, title=?, detail=?, link=?, resolved_at=NULL WHERE id=?', level, title, detail, link, existing.id);
  else insert('alerts', { source_key: sourceKey, level, pillar, title, detail, link, market_code: market, commercial, owner_side: ownerSide, created_at: nowIso() });
}
export function resolveAlert(sourceKey, userId = null) {
  run('UPDATE alerts SET resolved_at = ?, resolved_by = ? WHERE source_key = ? AND resolved_at IS NULL', nowIso(), userId, sourceKey);
}
