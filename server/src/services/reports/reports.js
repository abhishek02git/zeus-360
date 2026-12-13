// Reports & QBR service (spec 4.13, 5.7, 6.5.11): library, viewer data, builder, workflow, acknowledgement, actions, comments.
import ExcelJS from 'exceljs';
import { all, get, run, insert, update, tx, nowIso } from '../../db.js';
import { ApiError, dateRange, today, addDays, json, notFound, forbidden, conflict, ruleViolation, badRequest, list, paging, sortClause } from '../../lib/http.js';
import { userMarkets, seesCommercial } from '../../lib/scope.js';
import { can, isZeus } from '../../auth/permissions.js';
import { audit, event, eventsFor, notify } from '../../lib/activity.js';
import {
  RTYPES, SECTION_TITLES, COMMERCIAL_SECTIONS, NO_COMMENTARY_NEEDED, computeSection, redactSection, sectionHasData,
  marketNames, parseMarkets, allMarkets,
} from './compute.js';

export const STATUS_LABEL = { draft: 'Draft', in_review: 'In review', published: 'Published', archived: 'Archived' };
const name = u => (u ? `${u.first_name} ${u.last_name}` : null);
const userById = id => (id ? get('SELECT id, first_name, last_name, org FROM users WHERE id = ?', id) : null);

// ───────── visibility ─────────
function scopeOf(req) { return req.scope || (req.scope = userMarkets(req.user)); }
function fullScope(req) { return scopeOf(req).length >= allMarkets().length; }

/** May this user see this report at all? (status by role; market scope: report markets must intersect the user's markets) */
export function canSee(req, r) {
  if (!r) return false;
  if (['draft', 'in_review'].includes(r.status) && !can(req.user, 'reports.build')) return false;
  const mk = parseMarkets(r.markets);
  if (mk && !mk.some(m => scopeOf(req).includes(m))) return false;
  return true;
}
function load(req, id) {
  const r = get('SELECT * FROM reports WHERE id = ?', id);
  if (!r || !canSee(req, r)) throw notFound();
  return r;
}

// ───────── serialisation ─────────
export function allowedTransitions(req, r) {
  const u = req.user; const out = [];
  if (r.uploaded_document_id) {
    if (r.status === 'published' && can(u, 'reports.publish')) out.push({ to: 'archived', label: 'Archive' });
    if (r.status === 'archived' && can(u, 'reports.publish')) out.push({ to: 'published', label: 'Restore' });
    return out;
  }
  if (r.status === 'draft') {
    if (can(u, 'reports.build')) out.push({ to: 'in_review', label: 'Submit for review' });
    if (can(u, 'reports.publish')) out.push({ to: 'published', label: 'Publish' });
  } else if (r.status === 'in_review') {
    if (can(u, 'reports.publish')) out.push({ to: 'published', label: 'Publish' }, { to: 'draft', label: 'Return for changes', requiresComment: true });
  } else if (r.status === 'published') {
    if (can(u, 'reports.publish')) out.push({ to: 'archived', label: 'Archive' });
    if (u.role === 'zeus_admin') out.push({ to: 'draft', label: 'Withdraw to draft', requiresComment: true });
  } else if (r.status === 'archived') {
    if (can(u, 'reports.publish')) out.push({ to: 'published', label: 'Restore' });
  }
  return out;
}

export function summary(req, r) {
  const mk = parseMarkets(r.markets);
  const ack = userById(r.acknowledged_by); const pub = userById(r.published_by); const by = userById(r.created_by);
  const isNew = r.status === 'published' && r.published_at && r.published_at.slice(0, 10) >= addDays(today(), -21);
  return {
    id: r.id, title: r.title, rtype: r.rtype, rtypeLabel: RTYPES[r.rtype]?.label || r.rtype, periodFrom: r.period_from, periodTo: r.period_to,
    periodLabel: r.period_label, markets: mk, marketsLabel: mk ? marketNames(mk).join(', ') : 'All markets', comparison: r.comparison,
    status: r.status, statusLabel: STATUS_LABEL[r.status] || r.status, uploaded: !!r.uploaded_document_id, uploadedDocumentId: r.uploaded_document_id,
    createdBy: name(by), publishedBy: name(pub), publishedAt: r.published_at, reissuedAt: r.reissued_at,
    acknowledgedBy: name(ack), acknowledgedByOrg: ack?.org || null, acknowledgedAt: r.acknowledged_at, ackNote: r.ack_note,
    isNew: !!isNew, createdAt: r.created_at, updatedAt: r.updated_at,
  };
}

const periodOf = r => ({ from: r.period_from, to: r.period_to, markets: parseMarkets(r.markets), comparison: r.comparison || 'previous', periodLabel: r.period_label });

function sectionOut(req, r, s, { live = false } = {}) {
  let data = s.data_json ? json(s.data_json) : null;
  const frozen = r.status === 'published' || r.status === 'archived';
  if (!frozen || live || !data) {
    if (!frozen || !data) data = s.kind === 'custom' ? {} : computeSection(s.kind, periodOf(r));
  }
  const scope = fullScope(req) ? null : scopeOf(req);
  data = redactSection(s.kind, data, { commercial: seesCommercial(req), scope });
  const comments = get("SELECT COUNT(*) AS n FROM comments WHERE entity = 'report_section' AND entity_id = ?", s.id).n;
  return {
    id: s.id, kind: s.kind, title: s.title, sort: s.sort, included: !!s.included, commercial: !!s.commercial,
    highlights: json(s.highlights, []), commentary: s.commentary, noCommentary: !!s.no_commentary,
    needsCommentary: !NO_COMMENTARY_NEEDED.has(s.kind), snapshot: frozen && !!s.data_json, hasData: sectionHasData(s.kind, data),
    data, commentCount: comments,
  };
}

function visibleSections(req, r) {
  const rows = all('SELECT * FROM report_sections WHERE report_id = ? ORDER BY sort, id', r.id);
  return rows.filter(s => !(s.commercial && !seesCommercial(req)));   // WF-709: removed by the API
}

export function detail(req, id) {
  const r = load(req, id);
  const builder = can(req.user, 'reports.build');
  const sections = visibleSections(req, r).filter(s => builder && ['draft', 'in_review'].includes(r.status) ? true : s.included).map(s => sectionOut(req, r, s));
  return {
    ...summary(req, r), sections, actions: actionsFor(req, { reportId: r.id }),
    events: eventsFor('report', r.id), allowedTransitions: allowedTransitions(req, r),
    canEdit: builder && ['draft', 'in_review'].includes(r.status) && !r.uploaded_document_id,
    canAcknowledge: r.status === 'published' && req.user.org === 'circle_k' && can(req.user, 'reports.acknowledge'),
    canAddAction: ['published', 'in_review', 'draft'].includes(r.status) && can(req.user, 'reports.acknowledge'),
    pdfAvailable: !!pdfProbe,
  };
}
let pdfProbe = null;
/** Probe once for the shared document renderer (server/src/docs). */
export async function loadRenderer() {
  try {
    const mod = await import('../../docs/index.js');
    pdfProbe = typeof mod.renderDocument === 'function';
    return pdfProbe ? mod.renderDocument : null;
  } catch { pdfProbe = false; return null; }
}
loadRenderer();

// ───────── library ─────────
export function library(req) {
  const q = req.query; const pg = paging(q);
  const where = ['1 = 1']; const params = [];
  if (!can(req.user, 'reports.build')) where.push("status IN ('published','archived')");
  const statuses = String(q.status || '').split(',').filter(Boolean);
  if (statuses.length) { where.push(`status IN (${statuses.map(() => '?').join(',')})`); params.push(...statuses); }
  else where.push("status <> 'archived'");
  if (q.type) { const t = String(q.type).split(','); where.push(`rtype IN (${t.map(() => '?').join(',')})`); params.push(...t); }
  if (q.q) { where.push('(title LIKE ? OR period_label LIKE ?)'); params.push(`%${q.q}%`, `%${q.q}%`); }
  if (q.range || q.from || q.to) {                         // period overlaps the global date range
    const dr = dateRange(q);
    where.push('COALESCE(period_to, substr(created_at, 1, 10)) >= ? AND COALESCE(period_from, substr(created_at, 1, 10)) <= ?'); params.push(dr.dayFrom, dr.dayTo);
  }
  const order = sortClause(q, { title: 'title', type: 'rtype', period: 'period_from', status: 'status', publishedAt: 'published_at' },
    "COALESCE(published_at, updated_at) DESC");
  let rows = all(`SELECT * FROM reports WHERE ${where.join(' AND ')} ORDER BY ${order}, id DESC`, ...params).filter(r => canSee(req, r));
  if (q.market && q.market !== 'ALL') rows = rows.filter(r => { const mk = parseMarkets(r.markets); return !mk || mk.includes(q.market); });
  const total = rows.length;
  const items = (q.format ? rows : rows.slice(pg.offset, pg.offset + pg.limit)).map(r => summary(req, r));
  return { ...list(items, total, pg, { nextQbr: nextQbr(req) }), _all: q.format ? items : null };
}

export function latestPublished(req, n = 3) {
  return all("SELECT * FROM reports WHERE status = 'published' ORDER BY published_at DESC").filter(r => canSee(req, r)).slice(0, n).map(r => summary(req, r));
}

/** RPT-001: next QBR from setting qbr.next_date; the pack is the QBR for the quarter that ended before that date. */
export function nextQbr(req) {
  const date = get("SELECT value FROM settings WHERE key = 'qbr.next_date'")?.value || '2027-01-21';
  const [y, m] = date.split('-').map(Number);
  const qEnd = new Date(Date.UTC(y, Math.floor((m - 1) / 3) * 3, 0));            // last day of previous quarter
  const qy = qEnd.getUTCFullYear(); const qn = Math.floor(qEnd.getUTCMonth() / 3) + 1;
  const from = `${qy}-${String((qn - 1) * 3 + 1).padStart(2, '0')}-01`;
  const r = get("SELECT * FROM reports WHERE rtype = 'qbr' AND period_from = ? AND status <> 'archived' ORDER BY id DESC LIMIT 1", from);
  const visible = r && canSee(req, r);
  // Pack owner: whoever started this quarter's pack, else whoever published the last QBR pack.
  const prev = get("SELECT published_by FROM reports WHERE rtype = 'qbr' AND status = 'published' ORDER BY published_at DESC LIMIT 1");
  const owner = name(userById(visible ? r.created_by : prev?.published_by));
  return { date, quarter: `Q${qn} ${qy}`, periodFrom: from, periodTo: qEnd.toISOString().slice(0, 10),
    packDue: addDays(date, -7), owner,
    status: visible ? r.status : 'not_started', reportId: visible ? r.id : null };
}

// ───────── builder ─────────
function quarterLabel(from, to) {
  const [y, m] = from.split('-').map(Number);
  const months = (+to.slice(0, 4) - y) * 12 + (+to.slice(5, 7) - m) + 1;
  if (months === 3 && (m - 1) % 3 === 0) return `Q${(m - 1) / 3 + 1} ${y}`;
  const MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  if (months === 1) return `${MON[m - 1]} ${y}`;
  return `${from} – ${to}`;
}

export function create(req, body) {
  const t = RTYPES[body.rtype]; if (!t) throw badRequest('Choose a report type.', { rtype: 'Unknown report type' });
  if (!body.periodFrom || !body.periodTo || body.periodTo < body.periodFrom) throw badRequest('Choose a valid period.', { periodTo: 'Must be after the start' });
  const label = body.periodLabel || quarterLabel(body.periodFrom, body.periodTo);
  const at = nowIso();
  const id = tx(() => {
    const rid = insert('reports', {
      title: body.title || `${t.label} – ${label}`, rtype: body.rtype, period_from: body.periodFrom, period_to: body.periodTo, period_label: label,
      markets: body.markets?.length ? JSON.stringify(body.markets) : null, comparison: body.comparison || 'previous', status: 'draft',
      created_by: req.user.id, created_at: at, updated_at: at,
    });
    const secs = body.sections?.length ? body.sections : t.sections.map((kind, i) => ({ kind, included: true, sort: i + 1 }));
    secs.forEach((s, i) => insert('report_sections', {
      report_id: rid, kind: s.kind, title: s.title || SECTION_TITLES[s.kind] || 'Section', sort: s.sort ?? i + 1,
      included: s.included === false ? 0 : 1, commercial: COMMERCIAL_SECTIONS.has(s.kind) ? 1 : 0,
      commentary: s.commentary || null, highlights: s.highlights ? JSON.stringify(s.highlights) : null,
      no_commentary: NO_COMMENTARY_NEEDED.has(s.kind) ? 1 : 0,
    }));
    event('report', rid, { to: 'draft', userId: req.user.id, comment: 'Report created' });
    audit(req, 'create', 'report', rid, `Created report "${body.title || label}"`);
    return rid;
  });
  return detail(req, id);
}

function assertEditable(req, r) {
  if (!can(req.user, 'reports.build')) throw forbidden();
  if (!['draft', 'in_review'].includes(r.status)) throw conflict('Only a Draft or In review report can be edited.', 'invalid_transition');
}

export function patch(req, id, body) {
  const r = load(req, id); assertEditable(req, r);
  if (r.status !== 'draft') throw conflict('Set-up fields can only change while the report is a Draft.', 'invalid_transition');
  const ch = {};
  if (body.title != null) ch.title = String(body.title).slice(0, 200);
  if (body.periodFrom) ch.period_from = body.periodFrom;
  if (body.periodTo) ch.period_to = body.periodTo;
  if (body.periodFrom || body.periodTo || body.periodLabel) ch.period_label = body.periodLabel || quarterLabel(ch.period_from || r.period_from, ch.period_to || r.period_to);
  if ('markets' in body) ch.markets = body.markets?.length ? JSON.stringify(body.markets) : null;
  if (body.comparison) ch.comparison = body.comparison;
  if (body.expectedUpdatedAt && body.expectedUpdatedAt !== r.updated_at) throw conflict('This report was changed by someone else. Reload to see the latest version.');
  ch.updated_at = nowIso();
  tx(() => {
    update('reports', r.id, ch);
    if (Array.isArray(body.sections)) {                      // reorder / include / add custom sections (RPT-021)
      const existing = new Map(all('SELECT * FROM report_sections WHERE report_id = ?', r.id).map(s => [s.id, s]));
      body.sections.forEach((s, i) => {
        if (s.id && existing.has(s.id)) { update('report_sections', s.id, { sort: i + 1, included: s.included === false ? 0 : 1, ...(s.title ? { title: s.title } : {}) }); existing.delete(s.id); }
        else if (!s.id) insert('report_sections', { report_id: r.id, kind: s.kind || 'custom', title: s.title || SECTION_TITLES[s.kind] || 'Custom section', sort: i + 1,
          included: s.included === false ? 0 : 1, commercial: COMMERCIAL_SECTIONS.has(s.kind) ? 1 : 0, commentary: s.commentary || null, no_commentary: 0 });
      });
      for (const s of existing.values()) if (s.kind === 'custom') run('DELETE FROM report_sections WHERE id = ?', s.id);
    }
  });
  audit(req, 'update', 'report', r.id, 'Report set-up changed', null, ch);
  return detail(req, r.id);
}

export function patchSection(req, id, sid, body) {
  const r = load(req, id); assertEditable(req, r);
  const s = get('SELECT * FROM report_sections WHERE id = ? AND report_id = ?', sid, r.id);
  if (!s) throw notFound();
  if (s.commercial && !seesCommercial(req)) throw notFound();
  const ch = {};
  if ('included' in body) ch.included = body.included ? 1 : 0;
  if ('sort' in body) ch.sort = +body.sort;
  if (body.title) ch.title = String(body.title).slice(0, 120);
  if ('commentary' in body) { if (body.commentary && body.commentary.length > 5000) throw badRequest('Commentary is limited to 5,000 characters.', { commentary: 'Too long' }); ch.commentary = body.commentary || null; }
  if ('highlights' in body) { const h = (body.highlights || []).filter(Boolean).slice(0, 5); ch.highlights = JSON.stringify(h); }
  if ('noCommentary' in body) ch.no_commentary = body.noCommentary ? 1 : 0;
  update('report_sections', s.id, ch);
  run('UPDATE reports SET updated_at = ? WHERE id = ?', nowIso(), r.id);
  return sectionOut(req, r, { ...s, ...ch });
}

export function previewSection(req, id, sid) {
  const r = load(req, id);
  if (!can(req.user, 'reports.build')) throw forbidden();
  const s = get('SELECT * FROM report_sections WHERE id = ? AND report_id = ?', sid, r.id);
  if (!s || (s.commercial && !seesCommercial(req))) throw notFound();
  return sectionOut(req, r, s, { live: true });
}

// ───────── workflow (5.7) ─────────
export function transition(req, id, { to, comment }) {
  const r = load(req, id);
  const allowed = allowedTransitions(req, r).find(t => t.to === to);
  if (!allowed) throw conflict(`This report cannot move from ${STATUS_LABEL[r.status]} to ${STATUS_LABEL[to] || to}.`, 'invalid_transition');
  if (allowed.requiresComment && !comment?.trim()) throw badRequest('A reason is required.', { comment: 'Required' });
  const at = nowIso();
  const sections = all('SELECT * FROM report_sections WHERE report_id = ? AND included = 1', r.id);
  tx(() => {
    if (to === 'in_review') {
      const missing = sections.filter(s => !NO_COMMENTARY_NEEDED.has(s.kind) && !s.no_commentary && !s.commentary?.trim());
      if (missing.length) throw ruleViolation(`Add commentary (or mark "No commentary needed") for: ${missing.map(s => s.title).join(', ')}.`);
      update('reports', r.id, { status: 'in_review', updated_at: at });
      notify({ roles: ['zeus_am', 'zeus_admin'] }, { type: 'report_review', group: 'reports', title: `Report for review – ${r.title}`, link: `/reports/builder/${r.id}`, entity: 'report', entityId: r.id, exclude: req.user.id, dedupeKey: `report-review-${r.id}-${at}` });
    } else if (to === 'published') {
      if (!r.uploaded_document_id) {
        const missing = sections.filter(s => !NO_COMMENTARY_NEEDED.has(s.kind) && !s.no_commentary && !s.commentary?.trim());
        if (missing.length && r.status === 'draft') throw ruleViolation(`Add commentary (or mark "No commentary needed") for: ${missing.map(s => s.title).join(', ')}.`);
        // WF-704: recompute every section for the period and freeze the snapshot.
        for (const s of all('SELECT * FROM report_sections WHERE report_id = ?', r.id)) {
          const data = s.kind === 'custom' ? {} : computeSection(s.kind, periodOf(r));
          run('UPDATE report_sections SET data_json = ? WHERE id = ?', JSON.stringify(data), s.id);
        }
      }
      const reissue = r.status !== 'archived' && !!r.published_at;
      const ch = { status: 'published', published_at: r.status === 'archived' ? r.published_at : at, published_by: r.status === 'archived' ? r.published_by : req.user.id, updated_at: at };
      if (reissue) { ch.reissued_at = at; if (!/\(reissued /.test(r.title)) ch.title = `${r.title} (reissued ${today()})`; }
      update('reports', r.id, ch);
      if (r.status !== 'archived') notify({ roles: ['ck_category', 'ck_compliance', 'ck_viewer', 'ck_ops', 'zeus_am', 'zeus_qa'] },
        { type: 'report_published', group: 'reports', title: `${reissue ? 'Reissued' : 'Published'}: ${ch.title || r.title}`, link: `/reports/${r.id}`, entity: 'report', entityId: r.id, exclude: req.user.id, dedupeKey: `report-pub-${r.id}-${at}` });
    } else if (to === 'draft') {
      update('reports', r.id, { status: 'draft', updated_at: at });
      if (r.status === 'in_review' && r.created_by) notify([r.created_by], { type: 'report_returned', group: 'reports', title: `Returned for changes – ${r.title}`, detail: comment, link: `/reports/builder/${r.id}`, entity: 'report', entityId: r.id, exclude: req.user.id });
      if (r.status === 'published') notify({ roles: ['ck_category', 'ck_compliance', 'ck_viewer', 'ck_ops'] }, { type: 'report_withdrawn', group: 'reports', title: `Withdrawn for reissue – ${r.title}`, detail: comment, link: '/reports', entity: 'report', entityId: r.id });
    } else if (to === 'archived') {
      update('reports', r.id, { status: 'archived', updated_at: at });
    }
    event('report', r.id, { from: r.status, to, comment: comment || null, userId: req.user.id });
    audit(req, 'transition', 'report', r.id, `${STATUS_LABEL[r.status]} → ${STATUS_LABEL[to]}`, { status: r.status }, { status: to, comment });
  });
  return detail(req, r.id);
}

export function acknowledge(req, id, { note }) {
  const r = load(req, id);
  if (r.status !== 'published') throw conflict('Only a published report can be acknowledged.', 'invalid_transition');
  if (req.user.org !== 'circle_k') throw forbidden('Acknowledgement is recorded by Circle K.');
  const at = nowIso();
  update('reports', r.id, { acknowledged_by: req.user.id, acknowledged_at: at, ack_note: note?.trim() || null, updated_at: at });
  event('report', r.id, { kind: 'note', comment: `Acknowledged${note ? `: ${note}` : ''}`, userId: req.user.id });
  audit(req, 'acknowledge', 'report', r.id, 'Report acknowledged');
  notify({ roles: ['zeus_am'] }, { type: 'report_acknowledged', group: 'reports', title: `Acknowledged by Circle K – ${r.title}`, detail: note || null, link: `/reports/${r.id}`, entity: 'report', entityId: r.id });
  return detail(req, r.id);
}

// ───────── comments per section (RPT-013) ─────────
export function sectionComments(req, id, sid) {
  const r = load(req, id);
  const s = get('SELECT * FROM report_sections WHERE id = ? AND report_id = ?', sid, r.id);
  if (!s || (s.commercial && !seesCommercial(req))) throw notFound();
  return all(`SELECT c.id, c.body, c.created_at AS createdAt, u.first_name AS firstName, u.last_name AS lastName, u.first_name || ' ' || u.last_name AS author, u.org
    FROM comments c JOIN users u ON u.id = c.user_id WHERE c.entity = 'report_section' AND c.entity_id = ? ORDER BY c.created_at`, s.id);
}
export function addComment(req, id, sid, body) {
  const r = load(req, id);
  if (!body?.trim()) throw badRequest('Write a comment.', { body: 'Required' });
  const s = get('SELECT * FROM report_sections WHERE id = ? AND report_id = ?', sid, r.id);
  if (!s || (s.commercial && !seesCommercial(req))) throw notFound();
  insert('comments', { entity: 'report_section', entity_id: s.id, user_id: req.user.id, body: body.trim().slice(0, 5000), created_at: nowIso() });
  audit(req, 'comment', 'report', r.id, `Comment on section "${s.title}"`);
  const other = req.user.org === 'zeus' ? { roles: ['ck_category', 'ck_compliance'] } : { roles: ['zeus_am'] };
  notify(other, { type: 'report_comment', group: 'reports', title: `New comment on ${r.title} – ${s.title}`, link: `/reports/${r.id}#s-${s.id}`, entity: 'report', entityId: r.id, exclude: req.user.id });
  return sectionComments(req, id, sid);
}

// ───────── actions (RPT-004, WF-710) ─────────
export function actionsFor(req, { reportId = null, status = null } = {}) {
  const where = ['1 = 1']; const params = [];
  if (reportId) { where.push('a.report_id = ?'); params.push(reportId); }
  const rows = all(`SELECT a.*, r.title AS report_title, r.status AS report_status, r.markets AS report_markets, r.created_by AS report_created_by,
      u.first_name, u.last_name, u.org AS owner_org FROM report_actions a JOIN reports r ON r.id = a.report_id LEFT JOIN users u ON u.id = a.owner_id
    WHERE ${where.join(' AND ')} ORDER BY COALESCE(a.due, '9999'), a.id`, ...params)
    .filter(a => canSee(req, { status: a.report_status, markets: a.report_markets }));
  const t = today();
  return rows.map(a => {
    const displayStatus = a.status !== 'done' && a.due && a.due < t ? 'overdue' : a.status;
    return { id: a.id, reportId: a.report_id, reportTitle: a.report_title, action: a.action, ownerId: a.owner_id,
      owner: a.owner_id ? `${a.first_name} ${a.last_name}` : a.owner_text, ownerOrg: a.owner_id ? a.owner_org : null, ownerText: a.owner_text,
      due: a.due, status: a.status, displayStatus, doneAt: a.done_at,
      canUpdate: can(req.user, 'reports.acknowledge') && (a.owner_id === req.user.id || req.user.role === 'zeus_am' || req.user.role === 'zeus_admin' || a.created_by === req.user.id || !a.owner_id) };
  }).filter(a => !status || String(status).split(',').includes(a.displayStatus) || (status === 'not_done' && a.status !== 'done'));
}

const ACTION_STATUSES = ['open', 'in_progress', 'done'];
export function addAction(req, id, body) {
  const r = load(req, id);
  if (!body.action?.trim()) throw badRequest('Describe the action.', { action: 'Required' });
  if (!body.due) throw badRequest('Set a due date.', { due: 'Required' });
  if (body.ownerId && !get('SELECT id FROM users WHERE id = ?', body.ownerId)) throw badRequest('Unknown owner.', { ownerId: 'Unknown user' });
  const status = ACTION_STATUSES.includes(body.status) ? body.status : 'open';
  const aid = insert('report_actions', { report_id: r.id, action: body.action.trim().slice(0, 500), owner_id: body.ownerId || null, owner_text: body.ownerText || null,
    due: body.due, status, done_at: status === 'done' ? nowIso() : null, created_by: req.user.id });
  audit(req, 'create', 'report_action', aid, `Action added to "${r.title}"`);
  if (body.ownerId && body.ownerId !== req.user.id) notify([body.ownerId], { type: 'report_action', group: 'reports', title: `Action assigned – ${body.action.slice(0, 80)}`, link: `/reports/${r.id}`, entity: 'report', entityId: r.id });
  return actionsFor(req, { reportId: r.id }).find(a => a.id === aid);
}

export function patchAction(req, aid, body) {
  const a = get('SELECT * FROM report_actions WHERE id = ?', aid);
  if (!a) throw notFound();
  const r = load(req, a.report_id);
  const mine = actionsFor(req, { reportId: r.id }).find(x => x.id === a.id);
  if (!mine?.canUpdate) throw forbidden('Only the owner or the Zeus account manager can update this action.');
  const ch = {};
  if (body.status) { if (!ACTION_STATUSES.includes(body.status)) throw badRequest('Unknown status.', { status: 'Open, In progress or Done' }); ch.status = body.status; ch.done_at = body.status === 'done' ? nowIso() : null; }
  if (body.due) ch.due = body.due;
  if (body.action) ch.action = String(body.action).slice(0, 500);
  if ('ownerId' in body) ch.owner_id = body.ownerId || null;
  if ('ownerText' in body) ch.owner_text = body.ownerText || null;
  update('report_actions', a.id, ch);
  audit(req, 'update', 'report_action', a.id, 'Action updated', { status: a.status }, ch);
  return actionsFor(req, { reportId: r.id }).find(x => x.id === a.id);
}

// ───────── uploaded report (RPT-025) ─────────
export function createUploaded(req, { rtype, title, periodFrom, periodTo, file, stored }) {
  if (!RTYPES[rtype]) throw badRequest('Choose a report type.', { rtype: 'Unknown' });
  if (!title?.trim()) throw badRequest('Enter a title.', { title: 'Required' });
  const at = nowIso();
  return tx(() => {
    const docId = insert('documents', { name: title.trim(), category_id: 'other', type_id: 'qbr', visibility: 'all', status: 'approved', owner_org: 'zeus',
      created_by: req.user.id, created_at: at, updated_at: at, source: 'portal', tags: JSON.stringify(['report']) });
    const vid = insert('document_versions', { document_id: docId, version: 'v1.0', issue_date: today(), status: 'approved', file_path: stored.file_path,
      file_name: file.originalname, mime: file.mimetype, size: stored.size, sha256: stored.sha256, uploaded_by: req.user.id, uploaded_at: at, approved_by: req.user.id, approved_at: at });
    run('UPDATE documents SET current_version_id = ? WHERE id = ?', vid, docId);
    const label = periodFrom && periodTo ? quarterLabel(periodFrom, periodTo) : null;
    const rid = insert('reports', { title: title.trim(), rtype, period_from: periodFrom || null, period_to: periodTo || null, period_label: label, status: 'published',
      uploaded_document_id: docId, created_by: req.user.id, published_by: req.user.id, published_at: at, created_at: at, updated_at: at });
    event('report', rid, { to: 'published', userId: req.user.id, comment: 'Uploaded finished report' });
    audit(req, 'create', 'report', rid, `Uploaded report "${title}"`);
    return detail(req, rid);
  });
}
export function uploadedFile(req, id) {
  const r = load(req, id);
  if (!r.uploaded_document_id) throw notFound();
  const v = get('SELECT v.* FROM documents d JOIN document_versions v ON v.id = d.current_version_id WHERE d.id = ?', r.uploaded_document_id);
  if (!v) throw notFound();
  return v;
}

// ───────── exports ─────────
/** Flatten a section's data into rows for a worksheet. */
function sheetRows(data) {
  const blocks = [];
  const scalars = Object.entries(data || {}).filter(([k, v]) => v == null || typeof v !== 'object').filter(([k]) => !['computedAt'].includes(k));
  const kpis = data?.kpis && typeof data.kpis === 'object' ? Object.entries(data.kpis).filter(([, v]) => v == null || typeof v !== 'object') : [];
  if (scalars.length || kpis.length) blocks.push({ title: 'Summary', columns: ['Measure', 'Value'], rows: [...scalars, ...kpis] });
  for (const [k, v] of Object.entries(data || {})) {
    if (Array.isArray(v) && v.length && typeof v[0] === 'object') {
      const cols = [...new Set(v.flatMap(o => Object.keys(o)))].filter(c => typeof v[0][c] !== 'object' || v[0][c] === null);
      blocks.push({ title: k, columns: cols, rows: v.map(o => cols.map(c => o[c])) });
    }
  }
  return blocks;
}

export async function dataWorkbook(req, id, res) {
  const d = detail(req, id);
  const wb = new ExcelJS.Workbook(); wb.creator = 'Zeus 360';
  const info = wb.addWorksheet('Report');
  [['Title', d.title], ['Type', d.rtypeLabel], ['Period', d.periodLabel], ['Markets', d.marketsLabel], ['Status', d.statusLabel], ['Published', d.publishedAt],
    ['Data', d.status === 'published' ? 'Snapshot frozen at publication' : 'Live data (report not published)']].forEach(r => info.addRow(r));
  info.getColumn(1).width = 18; info.getColumn(2).width = 60;
  const used = new Set();
  d.sections.filter(s => s.included).forEach((s, i) => {
    let nm = `${i + 1} ${s.title}`.replace(/[\\/?*[\]:]/g, '').slice(0, 31);
    while (used.has(nm)) nm = nm.slice(0, 29) + i; used.add(nm);
    const ws = wb.addWorksheet(nm);
    for (const b of sheetRows(s.data)) {
      const h = ws.addRow([b.title]); h.font = { bold: true, size: 12 };
      const hr = ws.addRow(b.columns); hr.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      hr.eachCell(c => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF082868' } }; });
      b.rows.forEach(r => ws.addRow(r)); ws.addRow([]);
    }
    if (s.commentary) { ws.addRow(['Zeus commentary']).font = { bold: true }; ws.addRow([s.commentary]); }
    ws.columns.forEach(c => { c.width = 22; });
  });
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${d.title.replace(/[^\w\- ]+/g, '').trim() || 'report'} - data.xlsx"`);
  audit(req, 'export', 'report', d.id, 'Report data downloaded');
  await wb.xlsx.write(res); res.end();
}

export async function pdf(req, id, res) {
  const d = detail(req, id);
  const render = await loadRenderer();
  if (!render) throw new ApiError(501, 'not_implemented', 'PDF rendering is not available on this server; use the print layout.');
  const out = await render('qbr', d);
  const fname = `${d.title.replace(/[^\w\- ]+/g, '').trim() || 'report'}.pdf`;
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${fname}"`);
  audit(req, 'export', 'report', d.id, 'Report PDF downloaded');
  if (out && typeof out.pipe === 'function') { out.pipe(res); if (typeof out.end === 'function' && !out.readableEnded && out.constructor?.name === 'PDFDocument') out.end(); return; }
  const buf = out?.buffer && !(out instanceof Uint8Array) ? out.buffer : out;
  res.end(Buffer.from(buf));
}

export { isZeus };
