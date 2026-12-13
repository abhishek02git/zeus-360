// Regulatory updates (REG-040..043, WF-1004): list, detail, author/publish, Circle K review, comments.
import { all, get, run, insert, update, tx, nowIso } from '../../db.js';
import { today, daysBetween, notFound, forbidden, badRequest, paging } from '../../lib/http.js';
import { marketFilter } from '../../lib/scope.js';
import { can, isZeus } from '../../auth/permissions.js';
import { audit, event, eventsFor, notify, raiseAlert, resolveAlert } from '../../lib/activity.js';
import { regulations, regulationByCode, updateMarkets, userName } from './common.js';

const NEW_DAYS = 30;

function visible(req, u) {
  if (u.status === 'draft' && !can(req.user, 'regulations.edit')) return false;
  const mk = updateMarkets(u);
  if (!mk.length) return true;
  const { markets } = marketFilter(req);
  return mk.some(m => markets.includes(m));
}

function shape(u, regs, extra = {}) {
  const reg = regs.find(r => r.id === u.regulation_id) || {};
  return {
    id: u.id, regulationId: u.regulation_id, regulation: reg.code, regulationName: reg.short_name || reg.name,
    title: u.title, periodLabel: u.period_label, published: u.published, effective: u.effective, impact: u.impact,
    markets: updateMarkets(u), summary: u.summary, status: u.status,
    isNew: u.status === 'published' && !!u.published && daysBetween(u.published, today()) <= NEW_DAYS && daysBetween(u.published, today()) >= 0,
    review: u.status !== 'published' ? null : u.reviewed_at ? 'reviewed' : 'to_review',
    reviewedBy: userName(u.reviewed_by), reviewedAt: u.reviewed_at, reviewNote: u.review_note,
    updatedAt: u.updated_at, edited: !!(u.published && u.updated_at && u.updated_at.slice(0, 10) > u.published),
    productCount: get('SELECT COUNT(*) AS n FROM reg_update_products WHERE update_id = ?', u.id).n,
    ...extra,
  };
}

export function listUpdates(req, q) {
  const regs = regulations();
  let rows = all('SELECT * FROM reg_updates ORDER BY COALESCE(published, created_at) DESC, id DESC').filter(u => visible(req, u));
  if (q.regulation) { const r = regulationByCode(q.regulation); rows = rows.filter(u => r && u.regulation_id === r.id); }
  if (q.impact) rows = rows.filter(u => u.impact === q.impact);
  if (q.market) rows = rows.filter(u => { const m = updateMarkets(u); return !m.length || m.includes(q.market); });
  if (q.status) rows = rows.filter(u => u.status === q.status);
  if (q.review === 'to_review') rows = rows.filter(u => u.status === 'published' && !u.reviewed_at);
  if (q.review === 'reviewed') rows = rows.filter(u => u.status === 'published' && u.reviewed_at);
  if (q.q) { const s = String(q.q).toLowerCase(); rows = rows.filter(u => `${u.title} ${u.summary || ''}`.toLowerCase().includes(s)); }
  const pg = paging(q, { defaultSize: 25 });
  const total = rows.length;
  const toReview = rows.filter(u => u.status === 'published' && !u.reviewed_at).length;
  return { items: rows.slice(pg.offset, pg.offset + pg.limit).map(u => shape(u, regs)), total, pg, toReview };
}

export function getUpdate(req, id) {
  const u = get('SELECT * FROM reg_updates WHERE id = ?', Number(id));
  if (!u || !visible(req, u)) throw notFound();
  const regs = regulations();
  const products = all(`SELECT p.sku, p.name, p.tile_label, p.art, p.zone_id FROM reg_update_products rp JOIN products p ON p.id = rp.product_id
    WHERE rp.update_id = ? ORDER BY p.sku`, u.id);
  const attachments = all(`SELECT id, file_name, mime, size, created_at FROM attachments WHERE entity = 'reg_update' AND entity_id = ? ORDER BY id`, u.id)
    .map(a => ({ id: a.id, fileName: a.file_name, mime: a.mime, size: a.size, createdAt: a.created_at }));
  const comments = all(`SELECT c.id, c.body, c.created_at, u.first_name, u.last_name, u.org FROM comments c JOIN users u ON u.id = c.user_id
    WHERE c.entity = 'reg_update' AND c.entity_id = ? AND (c.internal = 0 OR ?) ORDER BY c.created_at, c.id`, u.id, isZeus(req.user) ? 1 : 0)
    .map(c => ({ id: c.id, body: c.body, createdAt: c.created_at, author: `${c.first_name} ${c.last_name}`, firstName: c.first_name, lastName: c.last_name, org: c.org }));
  return shape(u, regs, {
    whatChanged: u.what_changed, whoAffected: u.who_affected, zeusAssessment: u.zeus_assessment, customerAction: u.customer_action,
    zeusAction: u.zeus_action, sourceUrl: u.source_url, createdBy: userName(u.created_by), createdAt: u.created_at,
    products, attachments, comments, history: eventsFor('reg_update', u.id),
    canEdit: can(req.user, 'regulations.edit'), canReview: can(req.user, 'regulations.acknowledge') && u.status === 'published' && !u.reviewed_at,
  });
}

const FIELDS = { title: 'title', periodLabel: 'period_label', published: 'published', effective: 'effective', impact: 'impact', summary: 'summary',
  whatChanged: 'what_changed', whoAffected: 'who_affected', zeusAssessment: 'zeus_assessment', customerAction: 'customer_action',
  zeusAction: 'zeus_action', sourceUrl: 'source_url' };

function columns(body) {
  const row = {};
  for (const [k, c] of Object.entries(FIELDS)) if (k in body) row[c] = body[k] === '' ? null : body[k];
  if ('markets' in body) row.markets = body.markets?.length ? JSON.stringify(body.markets) : null;
  if ('regulation' in body) {
    const r = regulationByCode(body.regulation);
    if (!r) throw badRequest('Some fields are not valid.', { regulation: 'Unknown regulation.' });
    row.regulation_id = r.id;
  }
  return row;
}

function setProducts(id, skus) {
  if (!Array.isArray(skus)) return;
  run('DELETE FROM reg_update_products WHERE update_id = ?', id);
  for (const sku of skus) {
    const p = get('SELECT id FROM products WHERE sku = ?', sku);
    if (p) insert('reg_update_products', { update_id: id, product_id: p.id });
  }
}

function announce(req, u) {
  const reg = regulations().find(r => r.id === u.regulation_id);
  const code = reg?.code || 'Regulation';
  const markets = updateMarkets(u);
  const link = `/compliance/updates?id=${u.id}`;
  const notifyAll = market => notify({ roles: ['ck_compliance', 'ck_category', 'ck_viewer'], org: 'circle_k', market }, {
    type: 'reg_update', group: 'compliance', priority: u.impact === 'high' ? 'critical' : 'immediate',
    title: `Regulatory update – ${code}`, detail: u.title, link, entity: 'reg_update', entityId: u.id, dedupeKey: `reg_update:${u.id}:${u.updated_at}`,
  });
  if (markets.length) markets.forEach(m => notifyAll(m)); else notifyAll(null);
  if (u.impact === 'high' || u.impact === 'medium') {
    raiseAlert({ sourceKey: `reg_update:${u.id}`, level: 'warning', pillar: 'compliance', title: `Regulatory update – ${code}`,
      detail: 'New guidance published – Review impacts', link, market: markets.length === 1 ? markets[0] : null, ownerSide: 'circle_k' });
  }
}

export function createUpdate(req, body) {
  if (!body.title?.trim()) throw badRequest('Some fields are not valid.', { title: 'Enter a title.' });
  if (!body.regulation) throw badRequest('Some fields are not valid.', { regulation: 'Choose a regulation.' });
  if (body.impact && !['high', 'medium', 'low', 'info'].includes(body.impact)) throw badRequest('Some fields are not valid.', { impact: 'Choose an impact.' });
  const at = nowIso();
  const id = tx(() => {
    const row = columns(body);
    const publish = !!body.publish;
    const nid = insert('reg_updates', { ...row, status: publish ? 'published' : 'draft', published: publish ? (row.published || today()) : row.published || null,
      created_by: req.user.id, created_at: at, updated_at: at });
    setProducts(nid, body.products);
    event('reg_update', nid, { to: publish ? 'published' : 'draft', userId: req.user.id });
    audit(req, 'create', 'reg_update', nid, row.title);
    if (publish && body.notify !== false) announce(req, get('SELECT * FROM reg_updates WHERE id = ?', nid));
    return nid;
  });
  return getUpdate(req, id);
}

export function patchUpdate(req, id, body) {
  const u = get('SELECT * FROM reg_updates WHERE id = ?', Number(id));
  if (!u) throw notFound();
  const at = nowIso();
  tx(() => {
    const row = { ...columns(body), updated_at: at };
    const publishing = body.publish && u.status === 'draft';
    if (publishing) { row.status = 'published'; row.published = row.published || u.published || today(); }
    const material = u.status === 'published' && body.material;
    if (material) { row.reviewed_by = null; row.reviewed_at = null; row.review_note = null; }
    update('reg_updates', u.id, row);
    setProducts(u.id, body.products);
    if (publishing) event('reg_update', u.id, { from: 'draft', to: 'published', userId: req.user.id });
    else event('reg_update', u.id, { kind: 'edit', comment: material ? 'Material update – review reset' : 'Updated', userId: req.user.id });
    audit(req, publishing ? 'publish' : 'update', 'reg_update', u.id, u.title, u, row);
    if ((publishing || material) && body.notify !== false) announce(req, get('SELECT * FROM reg_updates WHERE id = ?', u.id));
  });
  return getUpdate(req, id);
}

export function reviewUpdate(req, id, note) {
  const u = get('SELECT * FROM reg_updates WHERE id = ?', Number(id));
  if (!u || !visible(req, u)) throw notFound();
  if (u.status !== 'published') throw forbidden('Only published updates can be reviewed.');
  if (!u.reviewed_at) tx(() => {
    const at = nowIso();
    update('reg_updates', u.id, { reviewed_by: req.user.id, reviewed_at: at, review_note: note || null });
    event('reg_update', u.id, { kind: 'note', to: 'reviewed', comment: note || 'Marked as reviewed', userId: req.user.id });
    audit(req, 'acknowledge', 'reg_update', u.id, u.title);
    resolveAlert(`reg_update:${u.id}`, req.user.id);
    notify({ roles: ['zeus_qa'], org: 'zeus' }, { type: 'reg_update_reviewed', group: 'compliance', title: `Update reviewed by Circle K`, detail: u.title,
      link: `/compliance/updates?id=${u.id}`, entity: 'reg_update', entityId: u.id, dedupeKey: `reg_update_reviewed:${u.id}` });
  });
  return getUpdate(req, id);
}

export function addComment(req, id, body) {
  const u = get('SELECT * FROM reg_updates WHERE id = ?', Number(id));
  if (!u || !visible(req, u)) throw notFound();
  if (!body?.trim()) throw badRequest('Some fields are not valid.', { body: 'Enter a comment.' });
  const cid = insert('comments', { entity: 'reg_update', entity_id: u.id, user_id: req.user.id, internal: 0, body: body.trim(), created_at: nowIso() });
  audit(req, 'comment', 'reg_update', u.id, null);
  const other = isZeus(req.user) ? { roles: ['ck_compliance', 'ck_category'], org: 'circle_k' } : { roles: ['zeus_qa'], org: 'zeus' };
  notify(other, { type: 'reg_update_comment', group: 'compliance', title: `New comment on a regulatory update`, detail: u.title,
    link: `/compliance/updates?id=${u.id}`, entity: 'reg_update', entityId: u.id, exclude: req.user.id });
  const c = get(`SELECT c.id, c.body, c.created_at, u.first_name, u.last_name, u.org FROM comments c JOIN users u ON u.id = c.user_id WHERE c.id = ?`, cid);
  return { id: c.id, body: c.body, createdAt: c.created_at, author: `${c.first_name} ${c.last_name}`, firstName: c.first_name, lastName: c.last_name, org: c.org };
}

