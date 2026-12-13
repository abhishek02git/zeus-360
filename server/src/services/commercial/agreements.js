// Agreements (COM-020..022) and savings (COM-030..032).
import { all, get, insert, update, nowIso } from '../../db.js';
import { today, daysBetween, money, toMinor, json, notFound, conflict, badRequest, addMonths } from '../../lib/http.js';
import { eventsFor, event, audit, notify } from '../../lib/activity.js';
import { agreementStatus, AGREEMENT_KINDS, SAVING_KINDS, kindLabel, userName, setting, monthList } from './common.js';

// ───────── Agreements ─────────
function agreementRow(a) {
  const t = today();
  const doc = a.document_id ? get('SELECT d.id, d.name, v.mime FROM documents d LEFT JOIN document_versions v ON v.id = d.current_version_id WHERE d.id = ?', a.document_id) : null;
  return {
    id: a.id, title: a.title, kind: a.kind, kindLabel: kindLabel(AGREEMENT_KINDS, a.kind), scope: json(a.scope, a.scope),
    startDate: a.start_date, endDate: a.end_date, noticeDays: a.notice_days, storedStatus: a.status, status: agreementStatus(a, t),
    daysRemaining: a.end_date ? daysBetween(t, a.end_date) : null, value: money(a.value_minor, a.currency || 'EUR'),
    document: doc ? { id: doc.id, name: doc.name, mime: doc.mime } : null,
  };
}

export function listAgreements(req) {
  const rows = all('SELECT * FROM agreements ORDER BY COALESCE(end_date, \'9999\'), title').map(agreementRow);
  return req.query.status ? rows.filter(r => r.status === req.query.status) : rows;
}

export function agreementDetail(req, id) {
  const a = get('SELECT * FROM agreements WHERE id = ?', id);
  if (!a) throw notFound('Agreement not found.');
  const row = agreementRow(a);
  const terms = json(a.terms, null);
  // Renewal timeline: start, notice deadline, 180/90/30-day alerts, end (COM-021, COM-022).
  const tl = [];
  if (a.start_date) tl.push({ date: a.start_date, title: 'Agreement start' });
  if (a.end_date) {
    for (const d of [180, 90, 30]) tl.push({ date: addDaysIso(a.end_date, -d), title: `${d}-day renewal alert` });
    if (a.notice_days) tl.push({ date: addDaysIso(a.end_date, -a.notice_days), title: `Last date to give notice (${a.notice_days} days)` });
    tl.push({ date: a.end_date, title: 'Agreement end' });
  }
  tl.sort((x, y) => x.date.localeCompare(y.date));
  const t = today();
  return { ...row, terms, notes: a.notes, timeline: tl.map(e => ({ ...e, past: e.date <= t })), events: eventsFor('agreement', a.id) };
}
const addDaysIso = (d, n) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

function agreementCols(b) {
  const c = {};
  if (b.title !== undefined) c.title = b.title;
  if (b.kind !== undefined) c.kind = b.kind;
  if (b.scope !== undefined) c.scope = typeof b.scope === 'string' ? b.scope : JSON.stringify(b.scope);
  if (b.startDate !== undefined) c.start_date = b.startDate;
  if (b.endDate !== undefined) c.end_date = b.endDate;
  if (b.noticeDays !== undefined) c.notice_days = b.noticeDays;
  if (b.status !== undefined) c.status = b.status;
  if (b.value !== undefined) { c.value_minor = toMinor(b.value); c.currency = 'EUR'; }
  if (b.terms !== undefined) c.terms = typeof b.terms === 'string' ? b.terms : JSON.stringify(b.terms);
  if (b.notes !== undefined) c.notes = b.notes;
  if (b.documentId !== undefined) c.document_id = b.documentId;
  return c;
}
export function createAgreement(req, b) {
  if (!b.title?.trim()) throw badRequest('Enter a title.', { title: 'Required' });
  const id = insert('agreements', { status: 'draft', ...agreementCols(b), created_at: nowIso(), updated_at: nowIso() });
  event('agreement', id, { to: b.status || 'draft', userId: req.user.id, comment: 'Created' });
  audit(req, 'create', 'agreement', id, `Created agreement ${b.title}`);
  return agreementDetail(req, id);
}
export function updateAgreement(req, id, b) {
  const a = get('SELECT * FROM agreements WHERE id = ?', id);
  if (!a) throw notFound('Agreement not found.');
  const c = agreementCols(b);
  update('agreements', id, { ...c, updated_at: nowIso() });
  if (c.status && c.status !== a.status) event('agreement', id, { from: a.status, to: c.status, userId: req.user.id });
  else event('agreement', id, { kind: 'edit', userId: req.user.id, comment: 'Agreement updated' });
  audit(req, 'update', 'agreement', id, `Updated agreement ${a.title}`, a, c);
  return agreementDetail(req, id);
}

// ───────── Savings ─────────
function savingRow(s) {
  const ini = s.initiative_id ? get('SELECT id, title FROM initiatives WHERE id = ?', s.initiative_id) : null;
  const npd = s.npd_project_id ? get('SELECT id, ref, title FROM npd_projects WHERE id = ?', s.npd_project_id) : null;
  const products = json(s.products, null);
  return {
    id: s.id, title: s.title, kind: s.kind, kindLabel: kindLabel(SAVING_KINDS, s.kind), products: Array.isArray(products) ? products : (s.products ? String(s.products).split(',').map(x => x.trim()) : []),
    annual: money(s.annual_minor, s.currency || 'EUR'), delivered: money(s.delivered_minor ?? 0, s.currency || 'EUR'), status: s.status,
    startDate: s.start_date, owner: userName(s.owner_id), ownerId: s.owner_id,
    initiative: ini, npdProject: npd, agreedBy: userName(s.agreed_by), agreedAt: s.agreed_at,
    commentCount: get("SELECT COUNT(*) AS n FROM comments WHERE entity = 'saving' AND entity_id = ?", s.id).n,
  };
}

/** Annual savings target (minor units) from settings, or null when not set. */
export function savingsTarget() {
  const v = setting('commercial.savings_target') ?? setting('commercial.savings_target_minor');
  if (v == null) return null;
  const n = Number(v);
  return setting('commercial.savings_target') != null ? Math.round(n * 100) : n;
}

export function listSavings(req) {
  const w = []; const p = [];
  if (req.query.status) { w.push('status = ?'); p.push(req.query.status); }
  if (req.query.kind) { w.push('kind = ?'); p.push(req.query.kind); }
  const raw = all(`SELECT * FROM savings ${w.length ? 'WHERE ' + w.join(' AND ') : ''} ORDER BY CASE status WHEN 'delivered' THEN 0 WHEN 'in_progress' THEN 1 WHEN 'approved' THEN 2 WHEN 'idea' THEN 3 ELSE 4 END, annual_minor DESC`, ...p);
  const items = raw.map(savingRow);
  const counted = raw.filter(s => s.status === 'delivered');
  const target = savingsTarget();
  const totals = {
    annual: money(raw.reduce((a, s) => a + (s.annual_minor || 0), 0)),
    delivered: money(raw.reduce((a, s) => a + (s.delivered_minor || 0), 0)),
    deliveredCounted: money(counted.reduce((a, s) => a + (s.delivered_minor || 0), 0)),
    target: money(target), count: raw.length, deliveredCount: counted.length, agreedCount: raw.filter(s => s.agreed_at).length,
  };
  return { totals, items, cumulative: cumulative(counted, target), kinds: Object.entries(SAVING_KINDS).map(([value, label]) => ({ value, label })) };
}

/**
 * Cumulative delivered savings by month for the current year. Savings record a delivered-to-date total, not monthly
 * postings, so each saving's delivered amount is phased evenly from its start month (or January) to the as-at month.
 */
export function cumulative(rows, target) {
  const t = today(); const toM = t.slice(0, 7); const fromM = `${t.slice(0, 4)}-01`;
  const months = monthList(fromM, toM);
  const per = Object.fromEntries(months.map(m => [m, 0]));
  for (const s of rows) {
    if (!s.delivered_minor) continue;
    const start = s.start_date && s.start_date.slice(0, 7) > fromM ? s.start_date.slice(0, 7) : fromM;
    const span = months.filter(m => m >= start);
    if (!span.length) { per[toM] += s.delivered_minor; continue; }
    for (const m of span) per[m] += s.delivered_minor / span.length;
  }
  let run = 0;
  return months.map((m, i) => { run += per[m]; return { month: m, delivered: money(Math.round(run)), target: target == null ? null : money(Math.round(target * (i + 1) / 12)) }; });
}

function savingCols(b) {
  const c = {};
  if (b.title !== undefined) c.title = b.title;
  if (b.kind !== undefined) c.kind = b.kind;
  if (b.products !== undefined) c.products = JSON.stringify(b.products);
  if (b.annual !== undefined) { c.annual_minor = toMinor(b.annual); c.currency = 'EUR'; }
  if (b.delivered !== undefined) c.delivered_minor = toMinor(b.delivered);
  if (b.status !== undefined) c.status = b.status;
  if (b.startDate !== undefined) c.start_date = b.startDate;
  if (b.ownerId !== undefined) c.owner_id = b.ownerId;
  if (b.initiativeId !== undefined) c.initiative_id = b.initiativeId;
  if (b.npdProjectId !== undefined) c.npd_project_id = b.npdProjectId;
  return c;
}
export function getSaving(id) { const s = get('SELECT * FROM savings WHERE id = ?', id); if (!s) throw notFound('Saving not found.'); return s; }
export function savingDetail(req, id) {
  const s = getSaving(id);
  const comments = all(`SELECT c.id, c.body, c.created_at, u.first_name, u.last_name, u.org FROM comments c JOIN users u ON u.id = c.user_id
    WHERE c.entity = 'saving' AND c.entity_id = ? AND c.internal = 0 ORDER BY c.created_at`, s.id)
    .map(c => ({ id: c.id, body: c.body, createdAt: c.created_at, author: `${c.first_name} ${c.last_name}`, firstName: c.first_name, lastName: c.last_name, org: c.org }));
  return { ...savingRow(s), comments, events: eventsFor('saving', s.id) };
}
export function createSaving(req, b) {
  if (!b.title?.trim()) throw badRequest('Enter a title.', { title: 'Required' });
  const id = insert('savings', { status: 'idea', owner_id: req.user.id, ...savingCols(b), created_at: nowIso(), updated_at: nowIso() });
  event('saving', id, { to: b.status || 'idea', userId: req.user.id });
  audit(req, 'create', 'saving', id, `Created saving ${b.title}`);
  return savingDetail(req, id);
}
export function updateSaving(req, id, b) {
  const s = getSaving(id);
  const c = savingCols(b);
  update('savings', id, { ...c, updated_at: nowIso() });
  if (c.status && c.status !== s.status) event('saving', id, { from: s.status, to: c.status, userId: req.user.id });
  audit(req, 'update', 'saving', id, `Updated saving ${s.title}`, s, c);
  return savingDetail(req, id);
}
export function agreeSaving(req, id) {
  const s = getSaving(id);
  if (s.status !== 'delivered') throw conflict('Only a delivered saving can be marked as agreed.');
  if (s.agreed_at) throw conflict('This saving is already agreed.');
  update('savings', id, { agreed_by: req.user.id, agreed_at: nowIso(), updated_at: nowIso() });
  event('saving', id, { kind: 'note', userId: req.user.id, comment: 'Marked as agreed by Circle K' });
  audit(req, 'agree', 'saving', id, `Agreed saving ${s.title}`);
  notify({ roles: ['zeus_am'] }, { type: 'saving_agreed', group: 'commercial', title: `Saving agreed: ${s.title}`, link: '/commercial/savings', entity: 'saving', entityId: id, dedupeKey: `saving-agreed-${id}` });
  return savingDetail(req, id);
}
export function commentSaving(req, id, body) {
  getSaving(id);
  if (!body?.trim()) throw badRequest('Enter a comment.', { body: 'Required' });
  insert('comments', { entity: 'saving', entity_id: id, user_id: req.user.id, internal: 0, body: body.trim(), created_at: nowIso() });
  return savingDetail(req, id);
}
export { addMonths };
