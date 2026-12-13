// Complaints & CAPA (spec 4.12, lifecycle 5.3, notifications 5.9 NTF-114..116, API 6.5.10).
import { all, get, run, insert, update, tx, nextRef } from '../../db.js';
import { today, addDays, dateRange, daysBetween, notFound, badRequest, conflict, forbidden, ruleViolation, csvList, money, toMinor } from '../../lib/http.js';
import { marketSql, assertMarket, seesCommercial, marketFilter } from '../../lib/scope.js';
import { storeBuffer } from '../../lib/files.js';
import { audit as auditLog, event, eventsFor, notify, recipients, raiseAlert, resolveAlert } from '../../lib/activity.js';
import { can } from '../../auth/permissions.js';
import { kpi, where, inList, userName, productBrief, marketName, clockNow, safeJson, monthList, MONTH_LABEL } from './common.js';
import { batchAlerts } from './manufacturing.js';

// ───────── vocabulary ─────────
export const STATES = ['draft', 'new', 'acknowledged', 'investigating', 'capa_proposed', 'implementing', 'verifying', 'closed', 'not_justified', 'withdrawn'];
export const OPEN_STATES = ['new', 'acknowledged', 'investigating', 'capa_proposed', 'implementing', 'verifying'];
export const STATE_LABEL = { draft: 'Draft', new: 'New', acknowledged: 'Acknowledged', investigating: 'Under investigation', capa_proposed: 'CAPA proposed',
  implementing: 'Implementation', verifying: 'Verification', closed: 'Closed', not_justified: 'Not justified', withdrawn: 'Withdrawn' };
export const TYPES = [
  ['quality_defect', 'Quality defect'], ['damage_in_transit', 'Damage in transit'], ['short_or_late_delivery', 'Short or late delivery'],
  ['wrong_product_or_label', 'Wrong product or label'], ['print_artwork', 'Print / artwork'], ['contamination', 'Contamination / foreign matter'],
  ['food_safety', 'Food safety'], ['other', 'Other'], ['internal_quality_finding', 'Internal quality finding'],
];
export const typeLabel = t => TYPES.find(x => x[0] === t)?.[1] || (t ? String(t).replace(/_/g, ' ').replace(/^\w/, c => c.toUpperCase()) : null);
const COMMERCIAL_TYPES = ['short_or_late_delivery', 'damage_in_transit', 'wrong_product_or_label'];
export const ROOT_CAUSES = [['material', 'Material'], ['machine', 'Machine'], ['method', 'Method'], ['people', 'People'], ['measurement', 'Measurement'],
  ['transport', 'Transport / handling'], ['supplier', 'Supplier'], ['not_confirmed', 'Not confirmed']];
export const CONCLUSIONS = [['justified', 'Justified'], ['partly_justified', 'Partly justified'], ['not_justified', 'Not justified']];
export const OUTCOMES = [['replacement', 'Replacement'], ['credit', 'Credit'], ['investigation', 'Investigation and report'], ['information', 'Information only']];
const SEV_ORDER = "CASE c.severity WHEN 'critical' THEN 0 WHEN 'major' THEN 1 ELSE 2 END";
const OPEN_SQL = `c.status IN (${OPEN_STATES.map(s => `'${s}'`).join(',')})`;

// ───────── clock & service levels (5.3 table; OQ-26) ─────────
const isWeekend = d => [0, 6].includes(d.getUTCDay());
export function addWorkingDays(iso, n) {
  const d = new Date(iso); let left = n;
  while (left > 0) { d.setUTCDate(d.getUTCDate() + 1); if (!isWeekend(d)) left--; }
  return d.toISOString().replace(/\.\d{3}Z$/, 'Z');
}
function addWorkingHours(iso, h) {
  const d = new Date(iso); d.setUTCHours(d.getUTCHours() + h);
  while (isWeekend(d)) d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().replace(/\.\d{3}Z$/, 'Z');
}
const addCalDays = (iso, n) => { const d = new Date(iso); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().replace(/\.\d{3}Z$/, 'Z'); };
const SLA = {
  critical: { ack: ['h', 4, '4 working hours'], containment: ['wd', 1, '1 working day'], investigation: ['wd', 5, '5 working days'], close: ['cd', 30, '30 days'] },
  major: { ack: ['wd', 1, '1 working day'], containment: ['wd', 2, '2 working days'], investigation: ['wd', 10, '10 working days'], close: ['cd', 45, '45 days'] },
  minor: { ack: ['wd', 2, '2 working days'], containment: null, investigation: ['wd', 15, '15 working days'], close: ['cd', 60, '60 days'] },
};
const dueFrom = (iso, rule) => !rule ? null : rule[0] === 'h' ? addWorkingHours(iso, rule[1]) : rule[0] === 'wd' ? addWorkingDays(iso, rule[1]) : addCalDays(iso, rule[1]);
export function slaDues(raisedAt, severity) {
  const s = SLA[severity] || SLA.minor;
  return { due_ack: dueFrom(raisedAt, s.ack), due_investigation: dueFrom(raisedAt, s.investigation), due_close: dueFrom(raisedAt, s.close) };
}
const hoursBetween = (a, b) => (new Date(b) - new Date(a)) / 3600e3;
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const shortDate = iso => iso ? `${+iso.slice(8, 10)} ${MON[+iso.slice(5, 7) - 1]}` : '';
function workingDaysLeft(fromIso, toIso) {
  let n = 0; const d = new Date(fromIso.slice(0, 10) + 'T00:00:00Z'); const end = new Date(toIso.slice(0, 10) + 'T00:00:00Z');
  if (end < d) return -Math.max(0, daysBetween(toIso.slice(0, 10), fromIso.slice(0, 10)));
  while (d < end) { d.setUTCDate(d.getUTCDate() + 1); if (!isWeekend(d)) n++; }
  return n;
}
const duration = h => h < 1 ? `${Math.max(1, Math.round(h * 60))} min` : h < 48 ? `${Math.round(h)} h` : `${Math.round(h / 24)} days`;

/** Service-level steps for a complaint (CAP-031). */
export function slaFor(c, now = clockNow()) {
  const rules = SLA[c.severity] || SLA.minor;
  if (!c.raised_at || c.status === 'draft') return { steps: [], breached: false, summary: null };
  const stopped = ['withdrawn'].includes(c.status);
  const containmentDone = c.containment ? (c.acknowledged_at || null) : null;
  const investigationDone = c.investigation_shared_at || (c.status === 'not_justified' ? c.updated_at : null);
  const steps = [
    { key: 'ack', label: 'Acknowledge', target: rules.ack[2], due: c.due_ack, start: c.raised_at, doneAt: c.acknowledged_at },
    rules.containment && { key: 'containment', label: 'Containment stated', target: rules.containment[2], due: dueFrom(c.raised_at, rules.containment), start: c.raised_at, doneAt: containmentDone },
    { key: 'investigation', label: 'Investigation and CAPA plan shared', target: rules.investigation[2], due: c.due_investigation, start: c.raised_at, doneAt: investigationDone },
    { key: 'close', label: 'Close', target: rules.close[2], due: c.due_close, start: c.raised_at, doneAt: c.closed_at || (c.status === 'not_justified' ? investigationDone : null) },
  ].filter(Boolean).map(s => {
    let state;
    if (s.doneAt) state = s.due && s.doneAt > s.due ? 'late' : 'met';
    else if (stopped) state = 'stopped';
    else if (s.due && now > s.due) state = 'breached';
    else if (s.due && (new Date(now) - new Date(s.start)) >= 0.75 * (new Date(s.due) - new Date(s.start))) state = 'at_risk';
    else state = 'open';
    return { ...s, state, tookHours: s.doneAt ? hoursBetween(s.start, s.doneAt) : null };
  });
  const parts = [];
  for (const s of steps) {
    if (s.key === 'containment' && !s.doneAt && s.state !== 'breached') continue;
    if (s.doneAt && s.key !== 'close') parts.push({ text: `${s.key === 'ack' ? 'Acknowledged' : s.key === 'investigation' ? 'Investigation shared' : 'Containment stated'} in ${duration(s.tookHours)} (target ${s.target})`, breached: s.state === 'late' });
    else if (!s.doneAt && !stopped) {
      const left = workingDaysLeft(now, s.due);
      parts.push({ text: `${s.label} due ${shortDate(s.due)} (${left >= 0 ? `${left} working day${left === 1 ? '' : 's'} left` : `${-left} day${left === -1 ? '' : 's'} overdue`})`, breached: s.state === 'breached' });
      break;
    }
  }
  return { steps, breached: steps.some(s => s.state === 'breached' || s.state === 'late'), summary: parts };
}

// ───────── visibility ─────────
const isZeus = req => req.user.org === 'zeus';
/** WHERE fragment for complaints the user may see (alias c). */
function visibleWhere(req, w = where()) {
  const ms = marketSql(req, 'c.market_code'); w.add(ms.sql, ...ms.params);
  w.add("(c.status <> 'draft' OR c.raised_by = ?)", req.user.id);
  if (!isZeus(req)) w.add('(c.internal = 0 OR c.shared = 1)');
  return w;
}
function loadVisible(req, ref) {
  const w = visibleWhere(req).add('(c.ref = ? OR c.id = ?)', String(ref), Number(ref) || -1);
  const c = get(`SELECT c.* FROM complaints c ${w.sql}`, ...w.params);
  if (!c) throw notFound();
  return c;
}

// ───────── who may do what (API-009 allowedTransitions) ─────────
const canInvestigate = (u, c) => can(u, 'complaints.investigate') && (u.role !== 'zeus_am' || COMMERCIAL_TYPES.includes(c.ctype));
const isOwner = (u, c) => c.owner_id === u.id || u.role === 'zeus_admin' || (u.role === 'zeus_qa' && !c.owner_id);
const isRequester = (u, c) => c.raised_by === u.id;
const canAccept = (u, c) => can(u, 'complaints.accept_capa') && (u.role === 'ck_category' || isRequester(u, c));
const closedRecently = c => c.closed_at && daysBetween(c.closed_at.slice(0, 10), today()) <= 30;
const confirmWindowOpen = c => c.closed_at && !c.closure_confirmed_at && clockNow() <= addWorkingDays(c.closed_at, 10);

export function allowedTransitions(u, c) {
  const out = [];
  const add = (to, label, requires = [], extra = {}) => out.push({ to, label, requires, ...extra });
  switch (c.status) {
    case 'draft':
      if (isRequester(u, c)) { add('new', 'Submit complaint', ['description', 'type', 'severity', 'market']); add('withdrawn', 'Discard draft', ['comment'], { variant: 'danger' }); }
      break;
    case 'new':
      if (canInvestigate(u, c)) add('acknowledged', 'Acknowledge', ['ownerId', ...(c.severity !== 'minor' ? ['containment'] : [])]);
      if (isRequester(u, c)) add('withdrawn', 'Withdraw', ['comment'], { variant: 'danger' });
      break;
    case 'acknowledged':
      if (isOwner(u, c) && canInvestigate(u, c)) add('investigating', 'Start investigation');
      if (isRequester(u, c)) add('withdrawn', 'Withdraw', ['comment'], { variant: 'danger' });
      break;
    case 'investigating':
      if (isOwner(u, c) && canInvestigate(u, c)) {
        add('capa_proposed', 'Share investigation and CAPA plan', ['rootCauseCategory', 'rootCause', 'conclusion', 'actions']);
        add('not_justified', 'Close as not justified', ['conclusion', 'comment'], { variant: 'secondary' });
      }
      break;
    case 'capa_proposed':
      if (canAccept(u, c)) { add('implementing', 'Accept plan'); add('investigating', 'Request changes', ['comment'], { variant: 'secondary' }); }
      break;
    case 'implementing':
      if (isOwner(u, c) && canInvestigate(u, c)) add('verifying', 'Actions complete – start verification', ['actionsDone']);
      break;
    case 'verifying':
      if (can(u, 'complaints.close')) add('closed', 'Verify and close', ['effectiveness', 'effectivenessDate', 'closureStatement']);
      break;
    case 'closed':
    case 'not_justified': {
      const ckReopen = (isRequester(u, c) || u.role === 'ck_category') && can(u, 'complaints.raise') && u.org === 'circle_k' && (c.status === 'closed' ? closedRecently(c) : daysBetween(c.updated_at.slice(0, 10), today()) <= 30);
      if ((isRequester(u, c) || u.role === 'ck_category') && u.org === 'circle_k' && !c.closure_confirmed_at && (c.status === 'not_justified' || confirmWindowOpen(c)))
        add('confirm_closure', c.status === 'closed' ? 'Confirm closure' : 'Accept outcome');
      if (ckReopen || ['zeus_qa', 'zeus_admin'].includes(u.role)) add('investigating', 'Reopen', ['comment'], { variant: 'secondary', reopen: true });
      break;
    }
    default: break;
  }
  return out;
}

/** Who holds the ball and the next action (CAP-004). */
function nextAction(c, actions = null) {
  const d = s => shortDate(s);
  switch (c.status) {
    case 'draft': return { ball: 'circle_k', text: 'Requester: submit draft' };
    case 'new': return { ball: 'zeus', text: `Zeus: acknowledge by ${d(c.due_ack)}` };
    case 'acknowledged': case 'investigating': return { ball: 'zeus', text: `Zeus: investigation due ${d(c.due_investigation)}` };
    case 'capa_proposed': return { ball: 'circle_k', text: 'Circle K: review CAPA plan' };
    case 'implementing': {
      const acts = actions || all("SELECT due FROM capa_actions WHERE complaint_id = ? AND status IN ('open','in_progress') ORDER BY due", c.id);
      return { ball: 'zeus', text: acts[0]?.due ? `Zeus: next action due ${d(acts[0].due)}` : 'Zeus: complete actions' };
    }
    case 'verifying': return { ball: 'zeus', text: 'Zeus: verify effectiveness' };
    case 'closed': return c.closure_confirmed_at || !confirmWindowOpen(c) ? { ball: null, text: '—' } : { ball: 'circle_k', text: 'Circle K: confirm closure' };
    case 'not_justified': return c.closure_confirmed_at ? { ball: null, text: '—' } : { ball: 'circle_k', text: 'Circle K: accept outcome' };
    default: return { ball: null, text: '—' };
  }
}
const ageDays = c => c.raised_at ? daysBetween(c.raised_at.slice(0, 10), (c.closed_at || clockNow()).slice(0, 10)) : 0;

// ───────── list row & detail ─────────
function listRow(c) {
  const sla = slaFor(c);
  const na = nextAction(c);
  return {
    id: c.id, ref: c.ref, raisedAt: c.raised_at, sku: c.sku, productName: c.product_name || c.product_text, market: c.market_code, marketName: c.market_name,
    type: c.ctype, typeLabel: typeLabel(c.ctype), severity: c.severity, status: c.status, statusLabel: STATE_LABEL[c.status], owner: c.owner_name || null,
    ageDays: ageDays(c), breached: sla.breached, nextAction: na.text, ball: na.ball, internal: !!c.internal, batchCode: c.batch_code,
  };
}
const LIST_SELECT = `SELECT c.*, p.sku, p.name product_name, m.name market_name, (u.first_name || ' ' || u.last_name) owner_name
  FROM complaints c LEFT JOIN products p ON p.id = c.product_id LEFT JOIN markets m ON m.code = c.market_code LEFT JOIN users u ON u.id = c.owner_id`;

export const COMPLAINT_SORT = { ref: 'c.ref', raised: 'c.raised_at', severity: SEV_ORDER, status: 'c.status', market: 'c.market_code', type: 'c.ctype',
  age: "julianday(COALESCE(c.closed_at, c.raised_at))", sku: 'p.sku' };

function listWhere(req) {
  const q = req.query; const u = req.user;
  const w = visibleWhere(req);
  const view = q.view || (q.status ? 'all' : 'open');
  if (view === 'open') w.add(OPEN_SQL);
  if (view === 'closed') w.add("c.status IN ('closed','not_justified','withdrawn')");
  if (view === 'drafts') w.add("c.status = 'draft'");
  if (view === 'mine' || q.mine === 'true' || q.mine === '1') w.add('(c.raised_by = ? OR c.owner_id = ?)', u.id, u.id);
  if (view === 'awaiting' || q.awaitingMe === 'true' || q.awaitingMe === '1') {
    if (u.org === 'zeus') w.add(`((c.owner_id = ? AND c.status IN ('acknowledged','investigating','implementing','verifying')) OR (c.status = 'new' AND ?) OR (c.status = 'verifying' AND ?))`,
      u.id, can(u, 'complaints.investigate') ? 1 : 0, can(u, 'complaints.close') ? 1 : 0);
    else w.add(`((c.status IN ('capa_proposed','not_justified') AND c.closure_confirmed_at IS NULL AND (c.raised_by = ? OR ?)) OR (c.status = 'closed' AND c.closure_confirmed_at IS NULL AND c.raised_by = ? AND c.closed_at >= ?) OR (c.status = 'draft' AND c.raised_by = ?))`,
      u.id, u.role === 'ck_category' ? 1 : 0, u.id, addDays(today(), -14), u.id);
  }
  if (q.status) { const l = csvList(q.status); const c = inList('c.status', l); w.add(c.sql, ...c.params); }
  if (q.severity) { const l = csvList(q.severity); const c = inList('c.severity', l); w.add(c.sql, ...c.params); }
  if (q.type) { const l = csvList(q.type); const c = inList('c.ctype', l); w.add(c.sql, ...c.params); }
  if (q.category) w.add('p.category_id = ?', q.category);
  if (q.sku) w.add('p.sku = ?', q.sku);
  if (q.batch) w.add('c.batch_code = ?', q.batch);
  if (q.order) w.add('c.order_id = (SELECT id FROM orders WHERE ref = ?)', String(q.order));
  if (q.capa === 'open') w.add(`EXISTS (SELECT 1 FROM capa_actions a WHERE a.complaint_id = c.id AND (a.status IN ('open','in_progress') OR (a.kind = 'preventive' AND a.status = 'done')))`);
  if (q.capa === 'overdue') w.add(`EXISTS (SELECT 1 FROM capa_actions a WHERE a.complaint_id = c.id AND a.status IN ('open','in_progress') AND a.due < ?)`, today());
  if (q.q) w.add('(c.ref LIKE ? OR c.description LIKE ? OR p.sku LIKE ? OR p.name LIKE ? OR c.store LIKE ? OR c.batch_code LIKE ?)', ...Array(6).fill(`%${q.q}%`));
  if (q.range || q.from || q.to) { const r = dateRange(q); w.add('substr(c.raised_at, 1, 10) >= ? AND substr(c.raised_at, 1, 10) <= ?', r.dayFrom, r.dayTo); }
  return w;
}

export function listComplaints(req, pg, sortSql) {
  checkSla();
  const w = listWhere(req);
  const total = get(`SELECT COUNT(*) n FROM complaints c LEFT JOIN products p ON p.id = c.product_id ${w.sql}`, ...w.params).n;
  const order = sortSql || `CASE WHEN ${OPEN_SQL} THEN 0 ELSE 1 END, ${SEV_ORDER}, c.raised_at ASC`;
  let rows = all(`${LIST_SELECT} ${w.sql} ORDER BY ${order}, c.id DESC ${pg ? `LIMIT ${pg.limit} OFFSET ${pg.offset}` : ''}`, ...w.params).map(listRow);
  if (req.query.breached === 'true') rows = rows.filter(r => r.breached);
  return { items: rows, total };
}

function actionRow(a, c) {
  const overdue = ['open', 'in_progress'].includes(a.status) && a.due && a.due < today();
  const owner = a.owner_id ? userName(a.owner_id) : null;
  const evidence = all("SELECT id, file_name, mime, size, created_at FROM attachments WHERE entity = 'capa_action' AND entity_id = ? ORDER BY id", a.id)
    .map(f => ({ id: f.id, fileName: f.file_name, mime: f.mime, size: f.size, createdAt: f.created_at, url: `/complaints/${encodeURIComponent(c.ref)}/attachments/${f.id}` }));
  return { id: a.id, seq: a.seq, kind: a.kind, description: a.description, ownerId: a.owner_id, owner: owner ? { name: owner.name, org: owner.org } : (a.owner_text ? { name: a.owner_text, org: 'zeus' } : null),
    ownerText: a.owner_text, due: a.due, status: a.status, displayStatus: overdue ? 'overdue' : a.status, overdue, naReason: a.na_reason, doneAt: a.done_at, verifiedAt: a.verified_at, evidence };
}

export function complaintDetail(req, ref) {
  const c = loadVisible(req, ref);
  const zeus = isZeus(req); const u = req.user;
  const p = productBrief(c.product_id);
  const batch = c.batch_id ? get('SELECT b.id, b.batch, b.produced, b.result, s.display_name site FROM batches b LEFT JOIN sites s ON s.id = b.site_id WHERE b.id = ?', c.batch_id) : null;
  const order = c.order_id ? get('SELECT id, ref, status, order_date, delivered_date FROM orders WHERE id = ?', c.order_id) : null;
  const shared = !!c.investigation_shared_at;
  const investigation = (zeus || shared) ? {
    containment: c.containment, rootCauseCategory: c.root_cause_category, rootCauseLabel: ROOT_CAUSES.find(r => r[0] === c.root_cause_category)?.[1] || null,
    rootCause: c.root_cause, method: c.method, analysis: c.analysis, conclusion: c.conclusion, conclusionLabel: CONCLUSIONS.find(r => r[0] === c.conclusion)?.[1] || null,
    sharedAt: c.investigation_shared_at, shared,
  } : { containment: c.containment, shared: false };
  const actionsRaw = all('SELECT * FROM capa_actions WHERE complaint_id = ? ORDER BY seq, id', c.id);
  const actions = (zeus || shared || c.status !== 'investigating') ? actionsRaw.map(a => actionRow(a, c)) : [];
  const decider = c.capa_decided_by ? userName(c.capa_decided_by) : null;
  const capaDecision = { decision: c.capa_decision, by: decider?.name || null, at: c.capa_decided_at, comment: c.capa_comment,
    text: c.status === 'capa_proposed' ? 'Awaiting Circle K' : c.capa_decision === 'accepted' ? `Accepted by ${decider?.name}, ${shortDate(c.capa_decided_at)}`
      : c.capa_decision === 'changes_requested' ? `Changes requested by ${decider?.name}, ${shortDate(c.capa_decided_at)}: ${c.capa_comment || ''}` : null };
  const outcome = {
    effectiveness: c.effectiveness, effectivenessDate: c.effectiveness_date, replacementQty: c.replacement_qty, creditRef: c.credit_ref,
    ...(seesCommercial(req) ? { credit: money(c.credit_minor) } : {}), closureStatement: c.closure_statement, closedAt: c.closed_at, closureConfirmedAt: c.closure_confirmed_at,
  };
  const messages = all(`SELECT cm.*, us.first_name, us.last_name, us.org FROM comments cm JOIN users us ON us.id = cm.user_id
    WHERE cm.entity = 'complaint' AND cm.entity_id = ? ${zeus ? '' : 'AND cm.internal = 0'} ORDER BY cm.created_at, cm.id`, c.id)
    .map(m => ({ id: m.id, body: m.body, internal: !!m.internal, createdAt: m.created_at, author: `${m.first_name} ${m.last_name}`, firstName: m.first_name, lastName: m.last_name, org: m.org }));
  const attachments = all("SELECT id, file_name, mime, size, uploaded_by, created_at FROM attachments WHERE entity = 'complaint' AND entity_id = ? ORDER BY id", c.id)
    .map(f => ({ id: f.id, fileName: f.file_name, mime: f.mime, size: f.size, createdAt: f.created_at, url: `/complaints/${encodeURIComponent(c.ref)}/attachments/${f.id}` }));
  // related: same batch or same product in last 90 days (CAP-037)
  const rw = visibleWhere(req).add('c.id <> ?', c.id).add("c.status NOT IN ('draft','withdrawn')")
    .add('((c.batch_id IS NOT NULL AND c.batch_id = ?) OR (c.product_id = ? AND c.raised_at >= ?))', c.batch_id ?? -1, c.product_id ?? -1, addDays((c.raised_at || clockNow()).slice(0, 10), -90));
  const related = all(`${LIST_SELECT} ${rw.sql} ORDER BY c.raised_at DESC LIMIT 10`, ...rw.params).map(r => ({ ref: r.ref, raisedAt: r.raised_at, status: r.status, severity: r.severity, typeLabel: typeLabel(r.ctype), sameBatch: c.batch_id && r.batch_id === c.batch_id }));
  const events = eventsFor('complaint', c.id).map(e => ({ ...e, fromLabel: STATE_LABEL[e.from], toLabel: STATE_LABEL[e.to] }));
  const sla = slaFor(c);
  const owner = userName(c.owner_id); const raisedBy = userName(c.raised_by);
  const am = get("SELECT id FROM users WHERE role = 'zeus_am' AND status = 'active' ORDER BY id LIMIT 1");
  const keyDates = { raised: c.raised_at, acknowledged: c.acknowledged_at, investigationShared: c.investigation_shared_at,
    planAccepted: c.capa_decision === 'accepted' ? c.capa_decided_at : null, closed: c.closed_at };
  return {
    id: c.id, ref: c.ref, title: `${typeLabel(c.ctype)} – ${p ? p.name : c.product_text || 'Product not listed'}`, status: c.status, statusLabel: STATE_LABEL[c.status],
    severity: c.severity, type: c.ctype, typeLabel: typeLabel(c.ctype), internal: !!c.internal, sharedWithCircleK: !!c.shared,
    product: p, productText: c.product_text, market: c.market_code, marketName: marketName(c.market_code), store: c.store,
    batchCode: c.batch_code, batch: batch ? { id: batch.id, batch: batch.batch, produced: batch.produced, site: batch.site, result: batch.result } : null,
    order: order ? { id: order.id, ref: order.ref, status: order.status, orderDate: order.order_date, deliveredDate: order.delivered_date } : null,
    qty: c.qty, qtyUnit: c.qty_unit, noticed: c.noticed, description: c.description,
    outcomesRequested: safeJson(c.outcomes, []).filter(o => o !== 'credit' || seesCommercial(req)), stockIsolated: c.stock_isolated,
    contactName: c.contact_name, contactPhone: c.contact_phone, raisedBy, raisedAt: c.raised_at, owner, accountManager: am ? userName(am.id) : null,
    acknowledgedAt: c.acknowledged_at, investigation, capaDecision, actions, outcome, messages, attachments, related,
    relatedWarning: related.length >= 2 ? `${related.length + 1} complaints on this ${related.some(r => r.sameBatch) ? 'batch' : 'product'} in 90 days` : null,
    sla, events, keyDates, reopenCount: c.reopen_count, ageDays: ageDays(c), nextAction: nextAction(c, actionsRaw.filter(a => ['open', 'in_progress'].includes(a.status))),
    dueAck: c.due_ack, dueInvestigation: c.due_investigation, dueClose: c.due_close,
    updatedAt: c.updated_at, allowedTransitions: allowedTransitions(u, c),
    permissions: {
      editDraft: c.status === 'draft' && isRequester(u, c), investigate: canInvestigate(u, c) && !['draft', 'withdrawn'].includes(c.status),
      manageActions: canInvestigate(u, c) && ['acknowledged', 'investigating', 'capa_proposed', 'implementing', 'verifying', 'closed'].includes(c.status),
      internalNotes: isZeus(req), comment: c.status !== 'draft' || isRequester(u, c), close: can(u, 'complaints.close'),
    },
  };
}

// ───────── create ─────────
function resolveRefs(req, b, existing = {}) {
  const out = {};
  if (b.productId !== undefined || b.sku !== undefined) {
    if (b.productId || b.sku) {
      const p = b.productId ? get('SELECT id FROM products WHERE id = ?', b.productId) : get('SELECT id FROM products WHERE sku = ?', b.sku);
      if (!p) throw badRequest('Choose a product from the list, or tick "Product not listed".', { productId: 'Unknown product' });
      out.product_id = p.id; out.product_text = null;
    } else out.product_id = null;
  }
  if (b.productText !== undefined && !out.product_id) out.product_text = b.productText || null;
  if (b.market !== undefined) {
    if (!get('SELECT code FROM markets WHERE code = ?', b.market)) throw badRequest('Choose a market.', { market: 'Required' });
    assertMarket(req, b.market); out.market_code = b.market;
  }
  if (b.batchCode !== undefined) {
    const code = (b.batchCode || '').trim();
    out.batch_code = code || null; out.batch_id = null;
    if (code) { const bt = get('SELECT id, product_id FROM batches WHERE batch = ? COLLATE NOCASE', code); if (bt) { out.batch_id = bt.id; out.batch_code = get('SELECT batch FROM batches WHERE id = ?', bt.id).batch; } }
  }
  if (b.orderRef !== undefined) {
    out.order_id = null;
    if (b.orderRef) {
      const ms = marketSql(req, 'market_code');
      const o = get(`SELECT id FROM orders WHERE (ref = ? OR po_number = ?) AND ${ms.sql}`, b.orderRef, b.orderRef, ...ms.params);
      if (!o) throw badRequest('No order with this reference in your markets.', { orderRef: 'Not found' });
      out.order_id = o.id;
    }
  }
  return out;
}

function draftFields(req, b) {
  const row = resolveRefs(req, b);
  const map = { store: 'store', type: 'ctype', severity: 'severity', qty: 'qty', qtyUnit: 'qty_unit', noticed: 'noticed', description: 'description',
    stockIsolated: 'stock_isolated', contactName: 'contact_name', contactPhone: 'contact_phone' };
  for (const [k, c] of Object.entries(map)) if (b[k] !== undefined) row[c] = b[k];
  if (b.outcomes !== undefined) {
    const allowed = OUTCOMES.map(o => o[0]).filter(o => o !== 'credit' || seesCommercial(req));
    row.outcomes = JSON.stringify((b.outcomes || []).filter(o => allowed.includes(o)));
  }
  if (row.ctype === 'food_safety') row.severity = 'critical';
  if (row.ctype === 'internal_quality_finding') {
    if (!isZeus(req)) throw badRequest('Internal quality findings are raised by Zeus.', { type: 'Not allowed' });
    row.internal = 1; row.shared = b.shareWithCircleK ? 1 : 0;
  } else if (row.ctype) { row.internal = 0; }
  if (b.shareWithCircleK !== undefined && (row.ctype === 'internal_quality_finding')) row.shared = b.shareWithCircleK ? 1 : 0;
  return row;
}

function validateSubmit(c) {
  const f = {};
  if (!c.product_id && !c.product_text) f.productId = 'Choose a product or describe it';
  if (!c.market_code) f.market = 'Required';
  if (!c.ctype || !TYPES.some(t => t[0] === c.ctype)) f.type = 'Choose a type';
  if (!['critical', 'major', 'minor'].includes(c.severity)) f.severity = 'Choose a severity';
  if (!c.noticed) f.noticed = 'Required'; else if (c.noticed > today()) f.noticed = 'Cannot be in the future';
  if (!c.description || c.description.trim().length < 20) f.description = 'Describe the problem in at least 20 characters';
  if (c.description && c.description.length > 4000) f.description = 'At most 4,000 characters';
  if (c.store && c.store.length > 120) f.store = 'At most 120 characters';
  if (c.batch_code && c.batch_code.length > 40) f.batchCode = 'At most 40 characters';
  if (c.ctype === 'food_safety' && c.severity !== 'critical') f.severity = 'Food safety is always Critical';
  if (Object.keys(f).length) throw badRequest('Some fields need attention before you submit.', f);
}

export function createComplaint(req, b) {
  const at = clockNow();
  const row = draftFields(req, b);
  if (!row.market_code) throw badRequest('Choose a market.', { market: 'Required' });
  if (!row.ctype) throw badRequest('Choose a type.', { type: 'Required' });
  if (!row.severity) throw badRequest('Choose a severity.', { severity: 'Required' });
  if (!row.description) throw badRequest('Describe the problem.', { description: 'Required' });
  if (!row.noticed) row.noticed = today();
  return tx(() => {
    let ref; do { ref = nextRef('CMP', +at.slice(0, 4)); } while (get('SELECT id FROM complaints WHERE ref = ?', ref));
    const id = insert('complaints', { ref, status: 'draft', raised_by: req.user.id, ...row, created_at: at, updated_at: at });
    run('INSERT OR IGNORE INTO followers (entity, entity_id, user_id) VALUES (?, ?, ?)', 'complaint', id, req.user.id);
    auditLog(req, 'create', 'complaint', id, `Complaint ${ref} created as draft`, null, row);
    if (b.submit) submit(req, get('SELECT * FROM complaints WHERE id = ?', id), at);
    return { ref, critical: b.submit && get('SELECT severity FROM complaints WHERE id = ?', id).severity === 'critical' };
  });
}

function submit(req, c, at) {
  validateSubmit(c);
  const dues = slaDues(at, c.severity);
  update('complaints', c.id, { status: 'new', raised_at: at, ...dues, updated_at: at });
  event('complaint', c.id, { from: 'draft', to: 'new', userId: req.user.id, at });
  auditLog(req, 'transition', 'complaint', c.id, `Complaint ${c.ref} submitted`, { status: 'draft' }, { status: 'new' });
  const p = c.product_id ? get('SELECT sku, name FROM products WHERE id = ?', c.product_id) : null;
  const crit = c.severity === 'critical';
  const roles = ['zeus_qa', 'zeus_am', ...(crit ? ['zeus_admin', 'ck_category'] : [])];
  if (!c.internal || c.shared) {
    notify({ roles, market: c.market_code }, { type: 'complaint.raised', group: 'complaints', priority: crit ? 'critical' : 'immediate',
      title: `${crit ? 'Critical complaint' : 'Complaint'} raised – ${c.ref}`, detail: `${typeLabel(c.ctype)} · ${p ? `${p.sku} ${p.name}` : c.product_text || ''} · ${marketName(c.market_code)}`,
      link: `/complaints/${c.ref}`, entity: 'complaint', entityId: c.id, dedupeKey: `complaint:${c.id}:raised`, exclude: req.user.id });
  } else {
    notify({ roles: ['zeus_qa', 'zeus_am', ...(crit ? ['zeus_admin'] : [])] }, { type: 'complaint.raised', group: 'complaints', priority: crit ? 'critical' : 'immediate',
      title: `Internal quality finding – ${c.ref}`, detail: p ? `${p.sku} ${p.name}` : null, link: `/complaints/${c.ref}`, entity: 'complaint', entityId: c.id, dedupeKey: `complaint:${c.id}:raised`, exclude: req.user.id });
  }
  if (crit) {
    raiseAlert({ sourceKey: `complaint:${c.id}:critical`, level: 'danger', pillar: 'quality', title: `Critical complaint – ${c.ref}`,
      detail: `${typeLabel(c.ctype)} · ${p ? p.name : ''} · ${marketName(c.market_code)}`, link: `/complaints/${c.ref}`, market: c.market_code, ownerSide: c.internal && !c.shared ? 'zeus' : null });
    // WF-315: a Critical complaint citing a batch puts the batch on hold pending QA review
    if (c.batch_id) {
      const bt = get('SELECT id, batch, result FROM batches WHERE id = ?', c.batch_id);
      if (bt && bt.result === 'released') {
        update('batches', bt.id, { result: 'on_hold', result_reason: `Critical complaint ${c.ref}`, updated_at: at });
        event('batch', bt.id, { from: 'released', to: 'on_hold', comment: `Critical complaint ${c.ref}`, userId: req.user.id, at });
        batchAlerts(bt.id);
      }
    }
  }
}

// ───────── edit (draft fields, investigation and outcome) ─────────
export function patchComplaint(req, ref, b, { silent = false } = {}) {
  const c = loadVisible(req, ref);
  const u = req.user; const at = clockNow();
  if (b.expectedUpdatedAt && b.expectedUpdatedAt !== c.updated_at) throw conflict('This complaint was changed by someone else. Reload to see the latest version.');
  let row = {};
  const draftKeys = ['productId', 'sku', 'productText', 'market', 'store', 'batchCode', 'orderRef', 'type', 'severity', 'qty', 'qtyUnit', 'noticed', 'description', 'outcomes', 'stockIsolated', 'contactName', 'contactPhone'];
  const wantsDraft = draftKeys.some(k => b[k] !== undefined);
  if (wantsDraft) {
    if (!(c.status === 'draft' && isRequester(u, c))) throw forbidden('Only the requester can change a draft.');
    row = draftFields(req, b);
  }
  const invKeys = { ownerId: 'owner_id', containment: 'containment', rootCauseCategory: 'root_cause_category', rootCause: 'root_cause', method: 'method', analysis: 'analysis',
    conclusion: 'conclusion', effectiveness: 'effectiveness', effectivenessDate: 'effectiveness_date', replacementQty: 'replacement_qty', creditRef: 'credit_ref', closureStatement: 'closure_statement' };
  const wantsInv = Object.keys(invKeys).some(k => b[k] !== undefined) || b.credit !== undefined || b.shareWithCircleK !== undefined || b.shareInvestigation !== undefined;
  if (wantsInv) {
    if (!canInvestigate(u, c)) throw forbidden();
    for (const [k, col] of Object.entries(invKeys)) if (b[k] !== undefined) row[col] = b[k];
    if (b.ownerId !== undefined && b.ownerId) { const o = get("SELECT role FROM users WHERE id = ? AND status = 'active'", b.ownerId); if (!o || o.role !== 'zeus_qa') throw badRequest('The owner must be a Zeus QA user.', { ownerId: 'Choose a Zeus QA user' }); }
    if (b.credit !== undefined && seesCommercial(req)) row.credit_minor = toMinor(b.credit);
    if (b.shareWithCircleK !== undefined && c.internal) row.shared = b.shareWithCircleK ? 1 : 0;
    if (b.shareInvestigation === true && !c.investigation_shared_at) row.investigation_shared_at = at;
  }
  if (!Object.keys(row).length) return complaintDetail(req, c.ref);
  update('complaints', c.id, { ...row, updated_at: at });
  auditLog(req, 'update', 'complaint', c.id, `Complaint ${c.ref} updated`, null, row);
  if (wantsInv && !wantsDraft && !silent) event('complaint', c.id, { kind: 'edit', comment: editSummary(row), userId: u.id, at });
  return complaintDetail(req, c.ref);
}
const editSummary = row => {
  const names = { owner_id: 'owner', containment: 'containment', root_cause_category: 'root cause', root_cause: 'root cause', method: 'method', analysis: 'analysis',
    conclusion: 'conclusion', effectiveness: 'effectiveness check', effectiveness_date: 'effectiveness check', replacement_qty: 'commercial resolution', credit_ref: 'commercial resolution',
    credit_minor: 'commercial resolution', closure_statement: 'closure statement', shared: 'visibility', investigation_shared_at: 'investigation shared' };
  return `Updated ${[...new Set(Object.keys(row).map(k => names[k]).filter(Boolean))].join(', ')}`;
};

// ───────── transitions (5.3) ─────────
export function transition(req, ref, b) {
  const c0 = loadVisible(req, ref);
  const u = req.user; const at = clockNow();
  if (b.expectedUpdatedAt && b.expectedUpdatedAt !== c0.updated_at) throw conflict('This complaint was changed by someone else. Reload to see the latest version.');
  const allowed = allowedTransitions(u, c0).find(t => t.to === b.to);
  if (!allowed) throw conflict(`You cannot move this complaint from ${STATE_LABEL[c0.status]} to ${STATE_LABEL[b.to] || b.to}.`, 'invalid_transition');
  const comment = (b.comment || '').trim() || null;
  if (allowed.requires.includes('comment') && !comment) throw badRequest('A comment is required.', { comment: 'Required' });

  return tx(() => {
    // Apply transition data first (owner, containment, investigation, outcome) through the same rules as PATCH.
    const data = {};
    for (const k of ['ownerId', 'containment', 'rootCauseCategory', 'rootCause', 'method', 'analysis', 'conclusion', 'effectiveness', 'effectivenessDate', 'replacementQty', 'creditRef', 'credit', 'closureStatement'])
      if (b[k] !== undefined) data[k] = b[k];
    if (Object.keys(data).length && b.to !== 'confirm_closure' && canInvestigate(u, c0)) patchComplaint(req, c0.ref, data, { silent: true });
    const c = get('SELECT * FROM complaints WHERE id = ?', c0.id);
    const change = { updated_at: at };
    const p = c.product_id ? get('SELECT sku, name FROM products WHERE id = ?', c.product_id) : null;
    const title = `${c.ref} – ${typeLabel(c.ctype)}${p ? ` – ${p.sku}` : ''}`;
    const link = `/complaints/${c.ref}`;
    const requester = [c.raised_by, ...all("SELECT user_id FROM followers WHERE entity = 'complaint' AND entity_id = ?", c.id).map(r => r.user_id)];
    const n = (to, type, ttl, detail, priority = 'immediate') =>
      notify(to, { type, group: 'complaints', priority, title: ttl, detail, link, entity: 'complaint', entityId: c.id, dedupeKey: `complaint:${c.id}:${type}:${at}`, exclude: u.id });
    const ckOk = !c.internal || c.shared;  // never notify Circle K about an unshared internal finding
    const ckFilter = ids => ckOk ? ids : ids.filter(id => get('SELECT org FROM users WHERE id = ?', id)?.org === 'zeus');
    let to = b.to;

    switch (b.to) {
      case 'new': submit(req, c, at); return complaintDetail(req, c.ref);
      case 'withdrawn':
        change.status = 'withdrawn';
        if (c.owner_id) n([c.owner_id], 'complaint.withdrawn', `Complaint withdrawn – ${title}`, comment);
        else if (c.status !== 'draft') n({ roles: ['zeus_qa'], market: c.market_code }, 'complaint.withdrawn', `Complaint withdrawn – ${title}`, comment);
        resolveAlert(`complaint:${c.id}:sla`); resolveAlert(`complaint:${c.id}:critical`);
        break;
      case 'acknowledged': {
        if (!c.owner_id) throw badRequest('Choose an owner from Zeus QA.', { ownerId: 'Required' });
        if (c.severity !== 'minor' && !c.containment) throw badRequest('State the containment action for a Critical or Major complaint.', { containment: 'Required' });
        change.status = 'acknowledged'; change.acknowledged_at = at;
        n(ckFilter(requester), 'complaint.acknowledged', `Complaint acknowledged – ${title}`, `Owner: ${userName(c.owner_id)?.name}${c.containment ? ` · Containment: ${c.containment}` : ''}`);
        if (c.owner_id !== u.id) n([c.owner_id], 'complaint.assigned', `You own complaint ${c.ref}`, typeLabel(c.ctype));
        break;
      }
      case 'investigating':
        if (c.status === 'capa_proposed') {          // WF-307 Request changes
          change.status = 'investigating'; change.capa_decision = 'changes_requested'; change.capa_decided_by = u.id; change.capa_decided_at = at; change.capa_comment = comment;
          n([c.owner_id].filter(Boolean), 'complaint.changes_requested', `Changes requested on CAPA plan – ${title}`, comment);
        } else if (['closed', 'not_justified'].includes(c.status)) {   // WF-310 Reopen
          change.status = 'investigating'; change.reopen_count = (c.reopen_count || 0) + 1; change.closed_at = null; change.closure_confirmed_at = null;
          change.investigation_shared_at = null; change.capa_decision = null; change.due_close = slaDues(at, c.severity).due_close;
          change.due_investigation = slaDues(at, c.severity).due_investigation;
          n([...new Set([c.owner_id, ...recipients({ roles: ['zeus_am'], market: c.market_code })].filter(Boolean))], 'complaint.reopened', `Complaint reopened – ${title}`, comment);
          to = 'investigating';
        } else change.status = 'investigating';   // WF-303
        break;
      case 'capa_proposed': {
        const f = {};
        if (!c.root_cause_category) f.rootCauseCategory = 'Required';
        if (!c.root_cause) f.rootCause = 'Required';
        if (!['justified', 'partly_justified'].includes(c.conclusion)) f.conclusion = 'Justified or Partly justified';
        const corrective = get("SELECT COUNT(*) n FROM capa_actions WHERE complaint_id = ? AND kind = 'corrective' AND due IS NOT NULL AND (owner_id IS NOT NULL OR owner_text IS NOT NULL)", c.id).n;
        if (!corrective) f.actions = 'Add at least one corrective action with an owner and a due date';
        if (Object.keys(f).length) throw badRequest('Complete the investigation and CAPA plan before sharing it.', f);
        change.status = 'capa_proposed'; change.investigation_shared_at = at; change.capa_decision = null;
        n([...new Set([...ckFilter(requester), ...(ckOk ? recipients({ roles: ['ck_category'], market: c.market_code }) : [])])], 'complaint.capa_proposed', `CAPA plan to review – ${title}`, 'Zeus has shared the investigation and CAPA plan.');
        break;
      }
      case 'not_justified':
        if (c.conclusion !== 'not_justified') throw badRequest('Set the conclusion to Not justified and record the reasons.', { conclusion: 'Not justified' });
        change.status = 'not_justified'; change.investigation_shared_at = at;
        n(ckFilter(requester), 'complaint.not_justified', `Complaint not justified – ${title}`, comment);
        resolveAlert(`complaint:${c.id}:sla`); resolveAlert(`complaint:${c.id}:critical`);
        break;
      case 'implementing': {
        change.status = 'implementing'; change.capa_decision = 'accepted'; change.capa_decided_by = u.id; change.capa_decided_at = at; change.capa_comment = comment;
        const owners = all('SELECT DISTINCT owner_id FROM capa_actions WHERE complaint_id = ? AND owner_id IS NOT NULL', c.id).map(r => r.owner_id);
        n([...new Set([c.owner_id, ...owners].filter(Boolean))], 'complaint.capa_accepted', `CAPA plan accepted – ${title}`, comment);
        break;
      }
      case 'verifying': {
        const open = all("SELECT * FROM capa_actions WHERE complaint_id = ? AND kind IN ('correction','corrective')", c.id);
        if (!open.length) throw badRequest('Add the correction and corrective actions first.', { actions: 'Required' });
        const notDone = open.filter(a => !['done', 'verified', 'na'].includes(a.status));
        if (notDone.length) throw ruleViolation(`${notDone.length} correction or corrective action${notDone.length > 1 ? 's are' : ' is'} not done yet.`);
        const noEvidence = open.filter(a => ['done', 'verified'].includes(a.status) && !get("SELECT 1 x FROM attachments WHERE entity = 'capa_action' AND entity_id = ?", a.id));
        if (noEvidence.length) throw ruleViolation(`Attach evidence to action${noEvidence.length > 1 ? 's' : ''} ${noEvidence.map(a => a.seq).join(', ')} before verification.`);
        const naNoReason = open.filter(a => a.status === 'na' && !a.na_reason);
        if (naNoReason.length) throw ruleViolation('Give a reason for every action marked Not applicable.');
        change.status = 'verifying';
        n(ckFilter(requester), 'complaint.verifying', `Actions complete – verification started – ${title}`, null);
        break;
      }
      case 'closed': {
        const f = {};
        if (!c.effectiveness) f.effectiveness = 'Record what was checked and the result';
        if (!c.effectiveness_date) f.effectivenessDate = 'Required';
        if (!c.closure_statement) f.closureStatement = 'Required';
        if (Object.keys(f).length) throw badRequest('Record the effectiveness check and closure statement.', f);
        change.status = 'closed'; change.closed_at = at;
        n(ckFilter(requester), 'complaint.closed', `Complaint closed – ${title}`, 'Confirm closure or reopen within 10 working days.');
        resolveAlert(`complaint:${c.id}:sla`); resolveAlert(`complaint:${c.id}:critical`);
        break;
      }
      case 'confirm_closure':
        change.closure_confirmed_at = at;
        event('complaint', c.id, { kind: 'note', comment: c.status === 'closed' ? `Closure confirmed${comment ? `: ${comment}` : ''}` : `Outcome accepted${comment ? `: ${comment}` : ''}`, userId: u.id, at });
        update('complaints', c.id, change);
        auditLog(req, 'transition', 'complaint', c.id, `Complaint ${c.ref} closure confirmed`);
        if (c.owner_id) n([c.owner_id], 'complaint.closure_confirmed', `Closure confirmed – ${title}`, comment);
        return complaintDetail(req, c.ref);
      default: throw conflict('Unknown transition.', 'invalid_transition');
    }
    update('complaints', c.id, change);
    event('complaint', c.id, { from: c.status, to: change.status, comment: allowed.reopen ? `Reopened: ${comment}` : comment, userId: u.id, at });
    auditLog(req, 'transition', 'complaint', c.id, `Complaint ${c.ref}: ${STATE_LABEL[c.status]} → ${STATE_LABEL[change.status]}`, { status: c.status }, { status: change.status });
    return complaintDetail(req, c.ref);
  });
}

// ───────── CAPA actions ─────────
export function saveAction(req, ref, actionId, b) {
  const c = loadVisible(req, ref); const u = req.user;
  if (!canInvestigate(u, c)) throw forbidden();
  if (['draft', 'new', 'withdrawn', 'not_justified'].includes(c.status)) throw ruleViolation('Actions can be added once the complaint is acknowledged.');
  const at = clockNow();
  const row = {};
  if (b.kind !== undefined) row.kind = b.kind;
  if (b.description !== undefined) row.description = b.description;
  if (b.ownerId !== undefined) row.owner_id = b.ownerId || null;
  if (b.ownerText !== undefined) row.owner_text = b.ownerText || null;
  if (b.due !== undefined) row.due = b.due || null;
  if (b.naReason !== undefined) row.na_reason = b.naReason || null;
  if (b.status !== undefined) {
    row.status = b.status;
    if (b.status === 'done') row.done_at = today();
    if (b.status === 'verified') row.verified_at = today();
    if (b.status === 'na' && !(b.naReason || get('SELECT na_reason r FROM capa_actions WHERE id = ?', actionId || -1)?.r)) throw badRequest('Give a reason for Not applicable.', { naReason: 'Required' });
    if (['open', 'in_progress'].includes(b.status)) { row.done_at = null; row.verified_at = null; }
  }
  let id = actionId;
  if (actionId) {
    const before = get('SELECT * FROM capa_actions WHERE id = ? AND complaint_id = ?', actionId, c.id);
    if (!before) throw notFound();
    if (c.status === 'closed' && before.kind !== 'preventive') throw ruleViolation('After closure only preventive actions can be updated.');
    update('capa_actions', actionId, row);
    event('complaint', c.id, { kind: 'edit', comment: `Action ${before.seq} ${row.status ? `marked ${row.status.replace('_', ' ')}` : 'updated'}`, userId: u.id, at });
  } else {
    if (!row.kind || !row.description) throw badRequest('Type and description are required.', { kind: row.kind ? undefined : 'Required', description: row.description ? undefined : 'Required' });
    if (!row.due) throw badRequest('A due date is required.', { due: 'Required' });
    if (!row.owner_id && !row.owner_text) throw badRequest('An owner is required.', { ownerId: 'Required' });
    if (c.status === 'closed' && row.kind !== 'preventive') throw ruleViolation('After closure only preventive actions can be added.');
    const seq = (get('SELECT MAX(seq) m FROM capa_actions WHERE complaint_id = ?', c.id).m || 0) + 1;
    id = insert('capa_actions', { complaint_id: c.id, seq, status: 'open', ...row });
    event('complaint', c.id, { kind: 'edit', comment: `Action ${seq} added (${row.kind}): ${row.description}`, userId: u.id, at });
    if (row.owner_id && row.owner_id !== u.id) notify([row.owner_id], { type: 'complaint.action_assigned', group: 'complaints', title: `CAPA action assigned – ${c.ref}`, detail: row.description, link: `/complaints/${c.ref}`, entity: 'complaint', entityId: c.id, dedupeKey: `capa:${id}:assigned` });
  }
  update('complaints', c.id, { updated_at: at });
  auditLog(req, actionId ? 'update' : 'create', 'capa_action', id, `CAPA action on ${c.ref}`, null, row);
  return actionRow(get('SELECT * FROM capa_actions WHERE id = ?', id), c);
}

// ───────── messages & attachments ─────────
export function addMessage(req, ref, b) {
  const c = loadVisible(req, ref); const u = req.user;
  const internal = !!b.internal && isZeus(req);
  const at = clockNow();
  const id = insert('comments', { entity: 'complaint', entity_id: c.id, user_id: u.id, internal: internal ? 1 : 0, body: b.body, created_at: at });
  update('complaints', c.id, { updated_at: at });
  if (!internal) {
    const others = u.org === 'zeus'
      ? [c.raised_by, ...all("SELECT user_id FROM followers WHERE entity = 'complaint' AND entity_id = ?", c.id).map(r => r.user_id)]
      : [c.owner_id || recipients({ roles: ['zeus_qa'], market: c.market_code })].flat();
    notify(others.filter(Boolean), { type: 'complaint.message', group: 'complaints', title: `New message on ${c.ref}`, detail: b.body.slice(0, 140), link: `/complaints/${c.ref}`, entity: 'complaint', entityId: c.id, dedupeKey: `complaint:${c.id}:msg:${id}`, exclude: u.id });
  }
  const m = get('SELECT cm.*, us.first_name, us.last_name, us.org FROM comments cm JOIN users us ON us.id = cm.user_id WHERE cm.id = ?', id);
  return { id: m.id, body: m.body, internal: !!m.internal, createdAt: m.created_at, author: `${m.first_name} ${m.last_name}`, firstName: m.first_name, lastName: m.last_name, org: m.org };
}

export const ATTACH_MIME = ['image/jpeg', 'image/png', 'image/heic', 'image/heif', 'image/webp', 'application/pdf', 'video/mp4'];
export function addAttachments(req, ref, files, actionId) {
  const c = loadVisible(req, ref); const u = req.user;
  if (!files?.length) throw badRequest('Choose at least one file.', { files: 'Required' });
  let entity = 'complaint', entityId = c.id;
  if (actionId) {
    if (!canInvestigate(u, c)) throw forbidden();
    if (!get('SELECT id FROM capa_actions WHERE id = ? AND complaint_id = ?', actionId, c.id)) throw notFound();
    entity = 'capa_action'; entityId = actionId;
  } else if (c.status === 'draft' && !isRequester(u, c)) throw forbidden();
  const existing = get("SELECT COUNT(*) n FROM attachments WHERE entity = ? AND entity_id = ?", entity, entityId).n;
  if (existing + files.length > 10) throw badRequest('Up to 10 files can be attached.', { files: 'Too many files' });
  const at = clockNow();
  const out = [];
  for (const f of files) {
    if (!ATTACH_MIME.includes(f.mimetype)) { const e = badRequest(`${f.originalname}: only photos (JPEG, PNG, HEIC, WebP), PDF or MP4 video.`); e.status = 415; e.code = 'unsupported_file_type'; throw e; }
    if (f.mimetype !== 'video/mp4' && f.size > 20 * 1024 * 1024) { const e = badRequest(`${f.originalname} is larger than 20 MB.`); e.status = 413; e.code = 'file_too_large'; throw e; }
    const s = storeBuffer(f.buffer);
    const id = insert('attachments', { entity, entity_id: entityId, file_path: s.file_path, file_name: f.originalname, mime: f.mimetype, size: s.size, sha256: s.sha256, uploaded_by: u.id, created_at: at });
    out.push({ id, fileName: f.originalname, mime: f.mimetype, size: s.size, createdAt: at, url: `/complaints/${encodeURIComponent(c.ref)}/attachments/${id}` });
  }
  event('complaint', c.id, { kind: 'edit', comment: `${files.length} file${files.length > 1 ? 's' : ''} attached${actionId ? ` to action ${get('SELECT seq FROM capa_actions WHERE id = ?', actionId).seq}` : ''}`, userId: u.id, at });
  auditLog(req, 'upload', entity, entityId, `${files.length} attachment(s) on ${c.ref}`);
  return out;
}

export function attachmentFile(req, ref, id) {
  const c = loadVisible(req, ref);
  const f = get(`SELECT * FROM attachments WHERE id = ? AND ((entity = 'complaint' AND entity_id = ?) OR (entity = 'capa_action' AND entity_id IN (SELECT id FROM capa_actions WHERE complaint_id = ?)))`, Number(id), c.id, c.id);
  if (!f) throw notFound();
  return f;
}

// ───────── overview (CAP-001..003) ─────────
export function overview(req) {
  checkSla();
  const q = req.query; const r = dateRange(q);
  const span = daysBetween(r.dayFrom, r.dayTo) + 1;
  const prevTo = addDays(r.dayFrom, -1); const prevFrom = addDays(prevTo, -(span - 1));
  const base = () => { const w = visibleWhere(req); if (q.category) w.add('p.category_id = ?', q.category); if (q.severity) { const c = inList('c.severity', csvList(q.severity)); w.add(c.sql, ...c.params); } if (q.type) { const c = inList('c.ctype', csvList(q.type)); w.add(c.sql, ...c.params); } return w; };
  const FROM = 'FROM complaints c LEFT JOIN products p ON p.id = c.product_id';

  const ow = base().add(OPEN_SQL);
  const open = all(`SELECT c.status, COUNT(*) n ${FROM} ${ow.sql} GROUP BY c.status`, ...ow.params);
  const openTotal = open.reduce((a, x) => a + x.n, 0);
  const awaitingCk = open.find(x => x.status === 'capa_proposed')?.n || 0;
  const openByState = OPEN_STATES.map(s => ({ status: s, label: STATE_LABEL[s], count: open.find(x => x.status === s)?.n || 0 }));

  const raised = (from, to) => { const w = base().add("c.status NOT IN ('draft','withdrawn')").add('substr(c.raised_at,1,10) >= ? AND substr(c.raised_at,1,10) <= ?', from, to); return get(`SELECT COUNT(*) n ${FROM} ${w.sql}`, ...w.params).n; };
  const raisedNow = raised(r.dayFrom, r.dayTo); const raisedPrev = raised(prevFrom, prevTo);

  // WF-316: complaints per million units (excl. withdrawn, not justified, internal) ÷ units delivered
  const cpmuCount = (from, to) => { const w = base().add("c.status NOT IN ('draft','withdrawn','not_justified')").add('c.internal = 0').add('substr(c.raised_at,1,10) >= ? AND substr(c.raised_at,1,10) <= ?', from, to); return get(`SELECT COUNT(*) n ${FROM} ${w.sql}`, ...w.params).n; };
  const units = unitsDelivered(req, r.dayFrom, r.dayTo, q.category);
  const cpmu = units ? (cpmuCount(r.dayFrom, r.dayTo) / units) * 1e6 : null;
  const unitsPrev = unitsDelivered(req, prevFrom, prevTo, q.category);
  const cpmuPrev = unitsPrev ? (cpmuCount(prevFrom, prevTo) / unitsPrev) * 1e6 : null;

  const pw = base().add("c.status NOT IN ('draft','withdrawn')").add('substr(c.raised_at,1,10) >= ? AND substr(c.raised_at,1,10) <= ?', r.dayFrom, r.dayTo);
  const inPeriod = all(`SELECT c.* ${FROM} ${pw.sql}`, ...pw.params);
  const acked = inPeriod.filter(c => c.acknowledged_at);
  const avgResp = acked.length ? acked.reduce((a, c) => a + hoursBetween(c.raised_at, c.acknowledged_at), 0) / acked.length : null;
  const cw = base().add("c.status = 'closed'").add('substr(c.closed_at,1,10) >= ? AND substr(c.closed_at,1,10) <= ?', r.dayFrom, r.dayTo);
  const closed = all(`SELECT c.* ${FROM} ${cw.sql}`, ...cw.params);
  const avgClose = closed.length ? closed.reduce((a, c) => a + hoursBetween(c.raised_at, c.closed_at) / 24, 0) / closed.length : null;

  const aw = base();
  const acts = all(`SELECT a.* FROM capa_actions a JOIN complaints c ON c.id = a.complaint_id LEFT JOIN products p ON p.id = c.product_id ${aw.sql}
    ${aw.sql ? 'AND' : 'WHERE'} (a.status IN ('open','in_progress') OR (a.kind = 'preventive' AND a.status = 'done'))`, ...aw.params);
  const overdueActs = acts.filter(a => ['open', 'in_progress'].includes(a.status) && a.due && a.due < today()).length;

  const kpis = [
    { ...kpi({ metric: 'open', name: 'Open complaints', value: openTotal, subLabel: `${awaitingCk} awaiting Circle K` }), filter: { view: 'open' } },
    { ...kpi({ metric: 'raised', name: 'Raised in period', value: raisedNow, prior: raisedPrev, goodDirection: 'down', deltaUnit: '', subLabel: 'vs prior period' }), filter: { view: 'all' } },
    { ...kpi({ metric: 'cpmu', name: 'Complaints per million', value: cpmu == null ? null : +cpmu.toFixed(2), dp: 1, prior: cpmuPrev == null ? null : +cpmuPrev.toFixed(2), goodDirection: 'down', target: 3.0, targetOp: '<=', deltaUnit: '' }), filter: { view: 'all' } },
    { ...kpi({ metric: 'first_response', name: 'Average first response', value: avgResp == null ? null : +avgResp.toFixed(1), unit: 'h', formatted: avgResp == null ? null : duration(avgResp), target: 24, targetOp: '<=' }), targetFormatted: '≤ 1 working day' },
    { ...kpi({ metric: 'time_to_close', name: 'Average time to close', value: avgClose == null ? null : +avgClose.toFixed(1), unit: 'days', formatted: avgClose == null ? null : `${Math.round(avgClose)} days`, target: 30, targetOp: '<=' }), filter: { view: 'closed' } },
    { ...kpi({ metric: 'capa_open', name: 'Open CAPA actions', value: acts.length, subLabel: `${overdueActs} overdue` }), overdue: overdueActs, filter: { capa: overdueActs ? 'overdue' : 'open', view: 'all' } },
  ];

  // By month (CAP-002) and by type (CAP-003)
  const months = monthList(r.from, r.to);
  const mw = base().add("c.status NOT IN ('draft','withdrawn')").add('substr(c.raised_at,1,7) >= ? AND substr(c.raised_at,1,7) <= ?', r.from, r.to);
  const rows = all(`SELECT substr(c.raised_at,1,7) m, c.severity, c.internal, c.status, COUNT(*) n ${FROM} ${mw.sql} GROUP BY m, c.severity, c.internal, c.status`, ...mw.params);
  const byMonth = months.map(m => {
    const mr = rows.filter(x => x.m === m);
    const u = unitsDelivered(req, `${m}-01`, `${m}-31`, q.category);
    const countable = mr.filter(x => !x.internal && x.status !== 'not_justified').reduce((a, x) => a + x.n, 0);
    return { month: m, label: MONTH_LABEL(m), critical: sum(mr, 'critical'), major: sum(mr, 'major'), minor: sum(mr, 'minor'), cpmu: u ? +((countable / u) * 1e6).toFixed(2) : null };
  });
  const byTypeRows = all(`SELECT c.ctype t, COUNT(*) n ${FROM} ${pw.sql} GROUP BY c.ctype`, ...pw.params);
  const byType = TYPES.filter(t => t[0] !== 'internal_quality_finding' || isZeus(req)).map(([id, label]) => ({ type: id, label, count: byTypeRows.find(x => x.t === id)?.n || 0 }))
    .concat(byTypeRows.filter(x => !TYPES.some(t => t[0] === x.t)).map(x => ({ type: x.t, label: typeLabel(x.t), count: x.n })))
    .sort((a, b) => b.count - a.count);
  const bySeverity = ['critical', 'major', 'minor'].map(s => ({ severity: s, count: inPeriod.filter(c => c.severity === s).length }));

  // SLA performance in period (share of steps met on time among those completed or breached)
  const perf = { ack: [0, 0], investigation: [0, 0], close: [0, 0] };
  for (const c of inPeriod) for (const s of slaFor(c).steps) if (perf[s.key] && ['met', 'late', 'breached'].includes(s.state)) { perf[s.key][1]++; if (s.state === 'met') perf[s.key][0]++; }
  const slaPerformance = Object.entries(perf).map(([k, [ok, n]]) => ({ step: k, label: { ack: 'Acknowledged on time', investigation: 'Investigation shared on time', close: 'Closed on time' }[k], met: ok, total: n, pct: n ? (ok / n) * 100 : null }));
  const breachedOpen = all(`SELECT c.* ${FROM} ${ow.sql}`, ...ow.params).filter(c => slaFor(c).breached).length;

  return { kpis, byMonth, byType, bySeverity, openByState, slaPerformance, breachedOpen, period: { from: r.from, to: r.to, dayFrom: r.dayFrom, dayTo: r.dayTo, prevFrom, prevTo }, unitsDelivered: units };
}
const sum = (rows, sev) => rows.filter(x => x.severity === sev).reduce((a, x) => a + x.n, 0);

/** Units delivered (order lines delivered × case quantity) in the user's market scope. */
function unitsDelivered(req, from, to, category) {
  const ms = marketSql(req, 'o.market_code');
  const r = get(`SELECT SUM(COALESCE(l.cases_delivered, 0) * COALESCE(p.case_qty, 0)) u FROM orders o JOIN order_lines l ON l.order_id = o.id JOIN products p ON p.id = l.product_id
    WHERE o.delivered_date >= ? AND o.delivered_date <= ? AND ${ms.sql} ${category ? 'AND p.category_id = ?' : ''}`, from, to, ...ms.params, ...(category ? [category] : []));
  return r?.u || 0;
}

// ───────── SLA job (WF-312/313), idempotent; run lazily on list/overview ─────────
let lastCheck = 0;
export function checkSla(force = false) {
  if (!force && Date.now() - lastCheck < 60_000) return;
  lastCheck = Date.now();
  const now = clockNow();
  for (const c of all(`SELECT * FROM complaints c WHERE ${OPEN_SQL}`)) {
    const sla = slaFor(c, now);
    for (const s of sla.steps) {
      if (s.state === 'at_risk' && c.owner_id) notify([c.owner_id], { type: 'complaint.sla_warning', group: 'complaints', title: `${s.label} due soon – ${c.ref}`, detail: `Due ${shortDate(s.due)}`, link: `/complaints/${c.ref}`, entity: 'complaint', entityId: c.id, dedupeKey: `complaint:${c.id}:sla:${s.key}:75` });
      if (s.state === 'breached') {
        notify([...new Set([c.owner_id, ...recipients({ roles: ['zeus_am', 'zeus_admin'], market: c.market_code })].filter(Boolean))],
          { type: 'complaint.sla_breached', group: 'complaints', title: `Service level breached – ${c.ref}`, detail: `${s.label} was due ${shortDate(s.due)}`, link: `/complaints/${c.ref}`, entity: 'complaint', entityId: c.id, dedupeKey: `complaint:${c.id}:sla:${s.key}:breach` });
        raiseAlert({ sourceKey: `complaint:${c.id}:sla`, level: c.severity === 'critical' ? 'danger' : 'warning', pillar: 'quality', title: `Complaint overdue – ${c.ref}`,
          detail: `${s.label} was due ${shortDate(s.due)}`, link: `/complaints/${c.ref}`, market: c.market_code, ownerSide: 'zeus' });
      }
    }
    if (sla.breached !== !!c.breached) run('UPDATE complaints SET breached = ? WHERE id = ?', sla.breached ? 1 : 0, c.id);
  }
  for (const a of all(`SELECT a.*, c.ref, c.owner_id c_owner FROM capa_actions a JOIN complaints c ON c.id = a.complaint_id WHERE a.status IN ('open','in_progress') AND a.due < ?`, today())) {
    notify([...new Set([a.owner_id, a.c_owner].filter(Boolean))], { type: 'complaint.action_overdue', group: 'complaints', title: `CAPA action overdue – ${a.ref}`, detail: a.description, link: `/complaints/${a.ref}`, entity: 'complaint', entityId: a.complaint_id, dedupeKey: `capa:${a.id}:overdue:${today()}` });
  }
}

// ───────── form helpers ─────────
export function formOptions(req) {
  const ms = marketFilter(req);
  const products = all("SELECT id, sku, name, category_id FROM products WHERE status <> 'discontinued' ORDER BY sku").map(p => ({ id: p.id, sku: p.sku, name: p.name, categoryId: p.category_id }));
  const msql = marketSql(req, 'o.market_code');
  const orders = all(`SELECT o.ref, o.po_number, o.market_code, o.order_date, o.status, w.name wholesaler FROM orders o LEFT JOIN wholesalers w ON w.id = o.wholesaler_id
    WHERE ${msql.sql} ORDER BY o.order_date DESC LIMIT 200`, ...msql.params).map(o => ({ ref: o.ref, poNumber: o.po_number, market: o.market_code, orderDate: o.order_date, status: o.status, wholesaler: o.wholesaler }));
  const owners = all("SELECT id, first_name || ' ' || last_name name FROM users WHERE role = 'zeus_qa' AND status = 'active' ORDER BY first_name");
  const zeusUsers = isZeus(req) ? all("SELECT id, first_name || ' ' || last_name name, role FROM users WHERE org = 'zeus' AND status = 'active' ORDER BY first_name") : [];
  return { products, orders, markets: ms.markets.map(code => ({ code, name: marketName(code) })), types: TYPES.filter(t => t[0] !== 'internal_quality_finding' || isZeus(req)).map(([value, label]) => ({ value, label })),
    outcomes: OUTCOMES.filter(o => o[0] !== 'credit' || seesCommercial(req)).map(([value, label]) => ({ value, label })), rootCauses: ROOT_CAUSES.map(([value, label]) => ({ value, label })),
    conclusions: CONCLUSIONS.map(([value, label]) => ({ value, label })), owners, zeusUsers,
    emergencyPhone: get("SELECT value FROM settings WHERE key = 'portal.emergency_phone'")?.value || null };
}

export const EXPORT_COLUMNS = [
  { key: 'ref', label: 'Reference' }, { key: 'raisedAt', label: 'Raised' }, { key: 'sku', label: 'SKU' }, { key: 'productName', label: 'Product' },
  { key: 'marketName', label: 'Market' }, { key: 'typeLabel', label: 'Type' }, { key: 'severity', label: 'Severity' }, { key: 'statusLabel', label: 'Status' },
  { key: 'owner', label: 'Owner (Zeus)' }, { key: 'ageDays', label: 'Age (days)' }, { key: 'breached', label: 'Service level breached' }, { key: 'nextAction', label: 'Next action' },
];
