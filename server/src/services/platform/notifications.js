// Notifications (spec 4.17 NTF-001..006, triggers 5.9, API 6.5.13) and the programme-alerts tab (NTF-002).
import { all, get, run, nowIso } from '../../db.js';
import { paging, list, csvList } from '../../lib/http.js';
import { marketFilter, seesCommercial } from '../../lib/scope.js';
import { NOTIFY_GROUPS, notifyPrefsFor } from './common.js';

const row = n => ({
  id: n.id, type: n.type, typeGroup: n.type_group, priority: n.priority, title: n.title, detail: n.detail, link: n.link,
  entity: n.entity, entityId: n.entity_id, createdAt: n.created_at, readAt: n.read_at,
});

function retention(userId) {
  // NTF-006: read > 180 days and unread > 365 days are removed.
  const now = Date.now();
  run('DELETE FROM notifications WHERE user_id = ? AND ((read_at IS NOT NULL AND created_at < ?) OR created_at < ?)', userId,
    new Date(now - 180 * 864e5).toISOString(), new Date(now - 365 * 864e5).toISOString());
}

export function listNotifications(req) {
  const u = req.user; const q = req.query; const pg = paging(q);
  retention(u.id);
  const where = ['user_id = ?']; const params = [u.id];
  if (q.unread === '1' || q.unread === 'true') where.push('read_at IS NULL');
  const groups = csvList(q.type || q.group);
  if (groups.length) { where.push(`type_group IN (${groups.map(() => '?').join(',')})`); params.push(...groups); }
  if (q.priority) { where.push('priority = ?'); params.push(q.priority); }
  const W = where.join(' AND ');
  const total = get(`SELECT COUNT(*) n FROM notifications WHERE ${W}`, ...params).n;
  const items = all(`SELECT * FROM notifications WHERE ${W} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`, ...params, pg.limit, pg.offset).map(row);
  const unread = get('SELECT COUNT(*) n FROM notifications WHERE user_id = ? AND read_at IS NULL', u.id).n;
  const byGroup = Object.fromEntries(all('SELECT type_group g, COUNT(*) n, SUM(read_at IS NULL) u FROM notifications WHERE user_id = ? GROUP BY type_group', u.id).map(r => [r.g, { total: r.n, unread: r.u }]));
  return list(items, total, pg, { unread, groups: NOTIFY_GROUPS.map(g => ({ id: g.id, label: g.label, ...(byGroup[g.id] || { total: 0, unread: 0 }) })).concat(
    Object.keys(byGroup).filter(k => !NOTIFY_GROUPS.some(g => g.id === k)).map(k => ({ id: k, label: k.replace(/_/g, ' ').replace(/^\w/, c => c.toUpperCase()), ...byGroup[k] }))) });
}

export const unreadCount = req => ({ unread: get('SELECT COUNT(*) n FROM notifications WHERE user_id = ? AND read_at IS NULL', req.user.id).n });

export function markRead(req, { ids, all: everything }) {
  const at = nowIso();
  if (everything) return run('UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL', at, req.user.id).changes;
  const list = (ids || []).map(Number).filter(Number.isFinite);
  if (!list.length) return 0;
  return run(`UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL AND id IN (${list.map(() => '?').join(',')})`, at, req.user.id, ...list).changes;
}

export function markUnread(req, id) {
  return run('UPDATE notifications SET read_at = NULL WHERE user_id = ? AND id = ?', req.user.id, Number(id)).changes;
}

export function preferences(req) {
  return { groups: NOTIFY_GROUPS.filter(g => !g.commercial || seesCommercial(req)), prefs: notifyPrefsFor(req.user) };
}

/** NTF-002 "Programme alerts": the alerts table, market-scoped, commercial alerts only for commercial roles. */
export function listAlerts(req) {
  const q = req.query; const pg = paging(q);
  const { markets } = marketFilter(req);
  const where = [`(a.market_code IS NULL OR a.market_code IN (${markets.map(() => '?').join(',') || 'NULL'}))`]; const params = [...markets];
  if (!seesCommercial(req)) where.push('a.commercial = 0');
  const state = q.state || 'open';
  if (state === 'open') where.push('a.resolved_at IS NULL');
  if (state === 'resolved') where.push('a.resolved_at IS NOT NULL');
  if (q.level) { where.push('a.level = ?'); params.push(q.level); }
  if (q.pillar) { where.push('a.pillar = ?'); params.push(q.pillar); }
  const W = where.join(' AND ');
  const total = get(`SELECT COUNT(*) n FROM alerts a WHERE ${W}`, ...params).n;
  const items = all(`SELECT a.*, u.first_name || ' ' || u.last_name AS resolved_by_name FROM alerts a LEFT JOIN users u ON u.id = a.resolved_by
    WHERE ${W} ORDER BY a.resolved_at IS NOT NULL, CASE a.level WHEN 'danger' THEN 0 WHEN 'warning' THEN 1 ELSE 2 END, a.created_at DESC LIMIT ? OFFSET ?`, ...params, pg.limit, pg.offset)
    .map(a => ({ id: a.id, level: a.level, pillar: a.pillar, title: a.title, detail: a.detail, link: a.link, market: a.market_code,
      ownerSide: a.owner_side, manual: !!a.manual, createdAt: a.created_at, resolvedAt: a.resolved_at, resolvedBy: a.resolved_by_name }));
  const counts = get(`SELECT SUM(a.resolved_at IS NULL) open, SUM(a.resolved_at IS NOT NULL) resolved FROM alerts a WHERE ${where.filter(w => !/resolved_at|a\.level|a\.pillar/.test(w)).join(' AND ')}`, ...markets) || {};
  return list(items, total, pg, { counts: { open: counts.open || 0, resolved: counts.resolved || 0 } });
}
