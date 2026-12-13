// Innovation & NPD (spec 4.11, 5.6 stage-gate, 6.5.9). All SQL and workflow rules for the /npd routes.
import { all, get, run, insert, update, tx, nowIso, nextRef } from '../../db.js';
import { badRequest, forbidden, notFound, ruleViolation, today, addDays, daysBetween, json, money } from '../../lib/http.js';
import { userMarkets, seesCommercial } from '../../lib/scope.js';
import { can } from '../../auth/permissions.js';
import { audit, event, eventsFor, notify } from '../../lib/activity.js';
import { storeBuffer } from '../../lib/files.js';

export const STAGES = ['idea', 'feasibility', 'development', 'trial', 'approval', 'launch', 'launched'];
export const SIDE_STATES = ['on_hold', 'rejected'];
export const STAGE_LABELS = { idea: 'Idea', feasibility: 'Feasibility', development: 'Development', trial: 'Sampling & Trial', approval: 'Approval',
  launch: 'Launch', launched: 'Launched', on_hold: 'On hold', rejected: 'Rejected' };
/** Gate that must be passed to LEAVE a stage. */
export const STAGE_GATE = { idea: 'G1', feasibility: 'G2', development: 'G3', trial: 'G4', approval: 'G5' };
export const GATE_LABELS = { G1: 'G1 Idea screen', G2: 'G2 Feasibility', G3: 'G3 Development', G4: 'G4 Trial', G5: 'G5 Approval' };
/** Who decides each gate (5.6). */
export const GATE_DECIDERS = { G1: ['zeus'], G2: ['zeus', 'circle_k'], G3: ['zeus'], G4: ['circle_k'], G5: ['zeus', 'circle_k'] };
export const BENEFITS = ['cost', 'sustainability', 'performance', 'regulatory', 'range'];

/** Built-in checklist (5.6) used when npd_gate_templates is empty. [gate, item, side, commercial] */
const DEFAULT_TEMPLATES = [
  ['G1', 'Problem and opportunity stated', 'both', 0], ['G1', 'Fit with range and strategy', 'zeus', 0],
  ['G1', 'Rough benefit estimated', 'zeus', 0], ['G1', 'No regulatory barrier known (Zeus QA)', 'zeus', 0],
  ['G2', 'Technical feasibility confirmed (Zeus QA)', 'zeus', 0], ['G2', 'Candidate materials and supplier or site identified', 'zeus', 0],
  ['G2', 'Indicative cost and price impact', 'zeus', 1], ['G2', 'Regulatory and food-contact assessment (Zeus QA)', 'zeus', 0],
  ['G2', 'Sustainability impact estimated', 'zeus', 0], ['G2', 'Circle K sponsor named', 'circle_k', 0],
  ['G3', 'Specification drafted', 'zeus', 0], ['G3', 'Prototype or pre-production sample available', 'zeus', 0],
  ['G3', 'Artwork brief received', 'circle_k', 0], ['G3', 'Artwork drafted', 'zeus', 0], ['G3', 'Test plan agreed', 'zeus', 0],
  ['G3', 'Trial plan agreed (stores, market, dates, success measures)', 'circle_k', 0],
  ['G4', 'Samples delivered (linked sample request Delivered)', 'zeus', 0], ['G4', 'Laboratory tests passed', 'zeus', 0],
  ['G4', 'Store trial completed with result recorded', 'circle_k', 0], ['G4', 'Feedback outcome "Approved for use"', 'circle_k', 0],
  ['G4', 'Final cost confirmed', 'zeus', 1],
  ['G5', 'Final specification approved', 'both', 0], ['G5', 'Artwork approved', 'circle_k', 0],
  ['G5', 'Compliance documents ready (DoC, PPWR assessment)', 'zeus', 0], ['G5', 'Price agreed or price notice issued', 'zeus', 1],
  ['G5', 'Launch plan: first production date, stock run-down, markets and dates', 'both', 0],
];

const userName = id => { const u = id && get('SELECT first_name, last_name, org FROM users WHERE id = ?', id); return u ? { id, name: `${u.first_name} ${u.last_name}`, firstName: u.first_name, lastName: u.last_name, org: u.org } : null; };
const isCk = user => user.org === 'circle_k';
const zeusDecider = user => ['zeus_am', 'zeus_admin'].includes(user.role);

// ───────── visibility ─────────
function visible(req, p) {
  const m = json(p.markets, []);
  if (!m?.length) return true;
  const scope = req.scope || (req.scope = userMarkets(req.user));
  return m.some(x => scope.includes(x));
}
function load(req, ref) {
  const p = get('SELECT * FROM npd_projects WHERE ref = ?', ref);
  if (!p || !visible(req, p)) throw notFound('Project not found.');
  return p;
}

// ───────── gates ─────────
function templates(gate) {
  const t = all('SELECT item, owner_side, commercial, sort FROM npd_gate_templates WHERE gate = ? ORDER BY sort, id', gate);
  if (t.length) return t;
  return DEFAULT_TEMPLATES.filter(r => r[0] === gate).map((r, i) => ({ item: r[1], owner_side: r[2], commercial: r[3], sort: i + 1 }));
}
/** WF-608: copy the gate checklist when a project enters a stage (kept if it already exists). */
export function ensureGate(projectId, stage) {
  const gate = STAGE_GATE[stage];
  if (!gate) return null;
  const g = get('SELECT * FROM npd_gates WHERE project_id = ? AND gate = ?', projectId, gate);
  if (g) return g.id;
  const id = insert('npd_gates', { project_id: projectId, gate, status: 'open' });
  for (const t of templates(gate)) insert('npd_gate_items', { gate_id: id, item: t.item, owner_side: t.owner_side, commercial: t.commercial, status: 'open', sort: t.sort });
  return id;
}

function gateItems(gateId) { return all('SELECT * FROM npd_gate_items WHERE gate_id = ? ORDER BY sort, id', gateId); }
/** Decisions made since the gate was last submitted (older rows are history). */
function liveDecisions(g) {
  if (!g.submitted_at) return [];
  return all('SELECT * FROM npd_gate_decisions WHERE gate_id = ? AND created_at >= ? ORDER BY created_at, id', g.id, g.submitted_at);
}
function approvedSides(g) {
  const latest = {};
  for (const d of liveDecisions(g)) latest[d.side] = d.decision;
  return Object.entries(latest).filter(([, v]) => v === 'approve').map(([k]) => k);
}
const itemsComplete = items => items.every(i => i.status === 'done' || i.status === 'na');

function gateView(req, g) {
  const commercial = seesCommercial(req);
  const items = gateItems(g.id).filter(i => commercial || !i.commercial);
  const decisions = all(`SELECT d.*, u.first_name || ' ' || u.last_name AS user_name FROM npd_gate_decisions d JOIN users u ON u.id = d.user_id
    WHERE d.gate_id = ? ORDER BY d.created_at, d.id`, g.id);
  const deciders = GATE_DECIDERS[g.gate];
  const approved = approvedSides(g);
  const u = req.user;
  const mySide = isCk(u) && can(u, 'npd.decide') ? 'circle_k' : zeusDecider(u) ? 'zeus' : null;
  const zeusOpen = gateItems(g.id).filter(i => i.owner_side === 'zeus' && i.status === 'open').length;
  return {
    id: g.id, gate: g.gate, label: GATE_LABELS[g.gate], status: g.status, submittedAt: g.submitted_at, deciders, approvedSides: approved,
    awaiting: g.status === 'submitted' ? deciders.filter(s => !approved.includes(s)) : [],
    progress: { done: items.filter(i => i.status !== 'open').length, total: items.length },
    canSubmit: can(u, 'npd.manage') && ['open', 'changes_requested'].includes(g.status),
    submitBlocked: zeusOpen ? `${zeusOpen} Zeus checklist item${zeusOpen > 1 ? 's are' : ' is'} still open.` : null,
    canDecide: g.status === 'submitted' && !!mySide && deciders.includes(mySide) && !approved.includes(mySide),
    mySide,
    items: items.map(i => ({
      id: i.id, item: i.item, ownerSide: i.owner_side, commercial: !!i.commercial, status: i.status, naReason: i.na_reason,
      evidenceDocumentId: i.evidence_document_id, evidenceNote: i.evidence_note, doneBy: userName(i.done_by), doneAt: i.done_at,
      canEdit: canEditItem(u, i),
    })),
    decisions: decisions.map(d => ({ id: d.id, side: d.side, decision: d.decision, comment: d.comment, user: d.user_name, at: d.created_at })),
  };
}
function canEditItem(user, item) {
  if (item.owner_side === 'zeus' || item.owner_side === 'both') {
    if (can(user, 'npd.manage') && (user.role !== 'zeus_qa' || !item.commercial)) return true;
  }
  if (item.owner_side === 'circle_k' || item.owner_side === 'both') return isCk(user) && can(user, 'npd.submit');
  return false;
}

// ───────── list ─────────
function stageHistory(projectId, createdAt) {
  const ev = all("SELECT to_status, created_at FROM events WHERE entity = 'npd' AND entity_id = ? AND kind = 'status' ORDER BY created_at, id", projectId);
  if (!ev.length || ev[0].to_status !== 'idea') ev.unshift({ to_status: 'idea', created_at: createdAt });
  return ev.map(e => ({ stage: e.to_status, at: e.created_at }));
}

function summary(req, p) {
  const commercial = seesCommercial(req);
  const gateCode = STAGE_GATE[p.stage === 'on_hold' || p.stage === 'rejected' ? p.prior_stage : p.stage];
  const g = gateCode && get('SELECT * FROM npd_gates WHERE project_id = ? AND gate = ?', p.id, gateCode);
  const items = g ? gateItems(g.id).filter(i => commercial || !i.commercial) : [];
  const owner = userName(p.owner_id);
  const t = today();
  const entered = (p.stage_entered || p.created_at || t).slice(0, 10);
  const o = {
    id: p.id, ref: p.ref, title: p.title, zoneId: p.zone_id, categoryId: p.category_id, stage: p.stage, stageLabel: STAGE_LABELS[p.stage],
    priorStage: p.prior_stage, benefits: json(p.benefits, []), markets: json(p.markets, []), owner,
    sponsor: userName(p.sponsor_id), submittedBy: userName(p.created_by),
    started: (p.created_at || '').slice(0, 10), targetDate: p.target_date, launched: p.launched,
    daysInStage: Math.max(0, daysBetween(entered, t)), stageEntered: p.stage_entered,
    gate: gateCode || null, gateStatus: g ? g.status : null, awaitingDecision: g?.status === 'submitted',
    checklistProgress: items.length ? Math.round(100 * items.filter(i => i.status !== 'open').length / items.length) : (p.stage === 'launched' ? 100 : 0),
    awaitingReview: p.stage === 'idea' && (!g || g.status !== 'passed'),
    impact: { tonnesPa: p.tonnes_pa, tco2ePa: p.tco2e_pa, ...(commercial ? { savingPa: money(p.saving_minor_pa) } : {}) },
    holdReason: p.hold_reason, holdReview: p.hold_review, rejectReason: p.reject_reason,
    history: stageHistory(p.id, p.created_at),
  };
  return o;
}

export function listProjects(req) {
  const q = req.query;
  let rows = all('SELECT * FROM npd_projects ORDER BY ref').filter(p => visible(req, p));
  const all_ = rows.map(p => summary(req, p));
  const t = today();
  const active = all_.filter(p => !['launched', 'rejected', 'on_hold'].includes(p.stage));
  const launched = all_.filter(p => p.stage === 'launched' && p.launched);
  const launched12 = launched.filter(p => p.launched >= addDays(t, -365));
  const ttl = launched.map(p => daysBetween(p.started, p.launched) / 30.44).filter(v => v > 0);
  const kpis = {
    active: active.length,
    inTrial: all_.filter(p => p.stage === 'trial').length,
    launched12m: launched12.length,
    awaitingReview: all_.filter(p => p.awaitingReview).length,
    avgMonthsToLaunch: ttl.length ? Math.round(10 * ttl.reduce((a, b) => a + b, 0) / ttl.length) / 10 : null,
    projectedTonnes: Math.round(10 * active.reduce((a, p) => a + (p.impact.tonnesPa || 0), 0)) / 10,
    awaitingDecision: all_.filter(p => p.awaitingDecision).length,
  };
  let items = all_;
  const stages = q.stage ? String(q.stage).split(',') : null;
  if (stages) items = items.filter(p => stages.includes(p.stage));
  if (q.owner) items = items.filter(p => String(p.owner?.id) === String(q.owner));
  if (q.benefit) items = items.filter(p => p.benefits.includes(q.benefit));
  if (q.category) items = items.filter(p => p.categoryId === q.category || p.zoneId === q.category);
  if (q.awaiting === '1') items = items.filter(p => p.awaitingDecision);
  if (q.review === '1') items = items.filter(p => p.awaitingReview);
  if (q.q) { const s = String(q.q).toLowerCase(); items = items.filter(p => `${p.ref} ${p.title}`.toLowerCase().includes(s)); }
  const [sf, sd] = String(q.sort || 'ref:asc').split(':');
  const key = { ref: p => p.ref, title: p => p.title, stage: p => STAGES.concat(SIDE_STATES).indexOf(p.stage), owner: p => p.owner?.name || '',
    started: p => p.started || '', targetDate: p => p.targetDate || '', daysInStage: p => p.daysInStage, impact: p => p.impact.tonnesPa || 0 }[sf] || (p => p.ref);
  items.sort((a, b) => { const x = key(a), y = key(b); return (x > y ? 1 : x < y ? -1 : 0) * (sd === 'desc' ? -1 : 1); });
  const owners = [...new Map(all_.filter(p => p.owner).map(p => [p.owner.id, p.owner])).values()];
  return { kpis, projects: items, owners, total: items.length, meta: { asAt: `${t}T06:00:00Z`, today: t } };
}

// ───────── detail ─────────
export function projectDetail(req, ref) {
  const p = load(req, ref);
  const s = summary(req, p);
  const gates = all('SELECT * FROM npd_gates WHERE project_id = ? ORDER BY gate', p.id).map(g => gateView(req, g));
  const products = all(`SELECT pr.sku, pr.name FROM npd_project_products pp JOIN products pr ON pr.id = pp.product_id WHERE pp.project_id = ? ORDER BY pr.sku`, p.id);
  const launchedProduct = p.product_id ? get('SELECT sku, name FROM products WHERE id = ?', p.product_id) : null;
  const trials = all(`SELECT t.*, m.name AS market_name FROM npd_trials t LEFT JOIN markets m ON m.code = t.market_code WHERE project_id = ? ORDER BY start_date`, p.id)
    .map(t => ({ id: t.id, market: t.market_code, marketName: t.market_name, stores: t.stores, startDate: t.start_date, endDate: t.end_date, result: t.result, documentId: t.document_id }));
  const samples = all(`SELECT id, ref, status, feedback_outcome, created_at, market_code FROM sample_requests WHERE npd_project_id = ? ORDER BY created_at`, p.id)
    .map(x => ({ id: x.id, ref: x.ref, status: x.status, feedbackOutcome: x.feedback_outcome, createdAt: x.created_at, market: x.market_code }));
  const comments = all(`SELECT c.id, c.body, c.created_at, c.internal, u.first_name, u.last_name, u.org FROM comments c JOIN users u ON u.id = c.user_id
    WHERE c.entity = 'npd' AND c.entity_id = ? ${isCk(req.user) ? 'AND c.internal = 0' : ''} ORDER BY c.created_at, c.id`, p.id)
    .map(c => ({ id: c.id, body: c.body, createdAt: c.created_at, internal: !!c.internal, firstName: c.first_name, lastName: c.last_name, author: `${c.first_name} ${c.last_name}`, org: c.org }));
  const attachments = all("SELECT id, file_name, mime, size, created_at FROM attachments WHERE entity = 'npd' AND entity_id = ? ORDER BY id", p.id)
    .map(a => ({ id: a.id, fileName: a.file_name, mime: a.mime, size: a.size, createdAt: a.created_at }));
  const docIds = new Set([...trials.map(t => t.documentId), ...all(`SELECT i.evidence_document_id AS d FROM npd_gate_items i JOIN npd_gates g ON g.id = i.gate_id
    WHERE g.project_id = ? AND i.evidence_document_id IS NOT NULL`, p.id).map(r => r.d)].filter(Boolean));
  const documents = [...docIds].map(id => get('SELECT id, name, visibility FROM documents WHERE id = ?', id)).filter(Boolean)
    .filter(d => d.visibility === 'all' || (d.visibility === 'commercial' && seesCommercial(req)) || (d.visibility === 'zeus_internal' && req.user.org === 'zeus'))
    .map(d => ({ id: d.id, name: d.name }));
  const following = !!get("SELECT 1 AS x FROM followers WHERE entity = 'npd' AND entity_id = ? AND user_id = ?", p.id, req.user.id);
  return {
    ...s, problem: p.problem, proposal: p.proposal, benefitTable: json(p.benefit_table, []), products, launchedProduct,
    updatedAt: p.updated_at, gates, trials, samples, comments, attachments, documents, following,
    events: eventsFor('npd', p.id), allowedTransitions: allowedTransitions(req, p),
  };
}

function allowedTransitions(req, p) {
  if (!can(req.user, 'npd.manage')) return [];
  const out = [];
  const i = STAGES.indexOf(p.stage);
  if (i >= 0 && p.stage !== 'launched') {
    const next = STAGES[i + 1];
    const gate = STAGE_GATE[p.stage];
    const g = gate && get('SELECT status FROM npd_gates WHERE project_id = ? AND gate = ?', p.id, gate);
    if (p.stage === 'launch') out.push({ to: 'launched', label: 'Mark as launched', requires: ['productSku', 'launched'] });
    else out.push({ to: next, label: `Move to ${STAGE_LABELS[next]}`, enabled: g?.status === 'passed', reason: g?.status === 'passed' ? null : `${GATE_LABELS[gate]} not passed` });
    if (i > 0) out.push({ to: STAGES[i - 1], label: `Back to ${STAGE_LABELS[STAGES[i - 1]]}`, requires: ['reason'] });
    out.push({ to: 'on_hold', label: 'Put on hold', requires: ['reason', 'holdReview'] });
    out.push({ to: 'rejected', label: 'Reject', requires: ['reason'], danger: true });
  }
  if (p.stage === 'on_hold') out.push({ to: p.prior_stage || 'idea', label: 'Resume', resume: true });
  if (p.stage === 'rejected') out.push({ to: p.prior_stage || 'idea', label: 'Reopen', requires: ['reason'], reopen: true });
  return out;
}

// ───────── create & edit ─────────
function productIds(skus = []) {
  return skus.map(s => { const r = get('SELECT id FROM products WHERE sku = ?', s); if (!r) throw badRequest(`Unknown product ${s}.`, { products: `Unknown product ${s}` }); return r.id; });
}
function newRef() {
  const year = +today().slice(0, 4);
  for (;;) { const r = nextRef('NPD', year, 3); if (!get('SELECT 1 AS x FROM npd_projects WHERE ref = ?', r)) return r; }
}
const follow = (id, userId) => userId && run("INSERT OR IGNORE INTO followers (entity, entity_id, user_id) VALUES ('npd', ?, ?)", id, userId);
function followerIds(id) { return all("SELECT user_id FROM followers WHERE entity = 'npd' AND entity_id = ?", id).map(r => r.user_id); }

export function createProject(req, body, files = []) {
  const u = req.user; const at = nowIso();
  const scope = userMarkets(u);
  const markets = (body.markets?.length ? body.markets : scope).filter(m => scope.includes(m));
  const ref = tx(() => {
    const am = get("SELECT id FROM users WHERE role = 'zeus_am' AND status = 'active' ORDER BY id LIMIT 1");
    const ref = newRef();
    const id = insert('npd_projects', {
      ref, title: body.title, problem: body.problem, proposal: body.proposal || null, zone_id: body.zoneId || null, category_id: body.categoryId || null,
      benefits: JSON.stringify(body.benefits), benefit_table: '[]', markets: JSON.stringify(markets), stage: 'idea', stage_entered: at,
      owner_id: u.org === 'zeus' ? u.id : am?.id ?? null, sponsor_id: isCk(u) ? u.id : null, created_by: u.id, created_at: at, updated_at: at,
    });
    for (const pid of productIds(body.products || [])) insert('npd_project_products', { project_id: id, product_id: pid });
    ensureGate(id, 'idea');
    // The submitter has stated the problem: tick G1 item 1.
    run(`UPDATE npd_gate_items SET status = 'done', done_by = ?, done_at = ? WHERE gate_id = (SELECT id FROM npd_gates WHERE project_id = ? AND gate = 'G1') AND sort = 1`, u.id, at, id);
    for (const f of files) {
      const s = storeBuffer(f.buffer);
      insert('attachments', { entity: 'npd', entity_id: id, file_path: s.file_path, file_name: f.originalname, mime: f.mimetype, size: s.size, sha256: s.sha256, uploaded_by: u.id, created_at: at });
    }
    event('npd', id, { to: 'idea', comment: 'Idea submitted', userId: u.id, at });
    follow(id, u.id); follow(id, am?.id);
    audit(req, 'create', 'npd', id, `Submitted idea ${ref}: ${body.title}`);
    notify({ roles: ['zeus_am'] }, { type: 'npd_idea', group: 'innovation', title: `New idea ${ref}: ${body.title}`, detail: `Submitted by ${u.first_name} ${u.last_name}. Review within 10 working days.`,
      link: `/innovation/${ref}`, entity: 'npd', entityId: id, exclude: u.id });
    return ref;
  });
  return projectDetail(req, ref);
}

export function patchProject(req, ref, b) {
  const p = load(req, ref);
  const ch = {};
  const map = { title: 'title', problem: 'problem', proposal: 'proposal', zoneId: 'zone_id', categoryId: 'category_id', ownerId: 'owner_id', sponsorId: 'sponsor_id',
    targetDate: 'target_date', tonnesPa: 'tonnes_pa', tco2ePa: 'tco2e_pa' };
  for (const [k, c] of Object.entries(map)) if (k in b) ch[c] = b[k] === '' ? null : b[k];
  if ('benefits' in b) ch.benefits = JSON.stringify(b.benefits);
  if ('benefitTable' in b) ch.benefit_table = JSON.stringify(b.benefitTable);
  if ('markets' in b) ch.markets = JSON.stringify(b.markets);
  if ('savingPa' in b) { if (!seesCommercial(req)) throw forbidden(); ch.saving_minor_pa = b.savingPa == null ? null : Math.round(Number(b.savingPa.amount ?? b.savingPa) * 100); }
  if (b.expectedUpdatedAt && p.updated_at && b.expectedUpdatedAt !== p.updated_at) { const e = badRequest('This project changed since you opened it. Reload and try again.'); e.status = 409; e.code = 'conflict'; throw e; }
  tx(() => {
    if (Object.keys(ch).length) update('npd_projects', p.id, { ...ch, updated_at: nowIso() });
    if (b.products) {
      run('DELETE FROM npd_project_products WHERE project_id = ?', p.id);
      for (const pid of productIds(b.products)) insert('npd_project_products', { project_id: p.id, product_id: pid });
    }
    if (ch.sponsor_id) follow(p.id, ch.sponsor_id);
    if (ch.owner_id) follow(p.id, ch.owner_id);
    event('npd', p.id, { kind: 'edit', comment: `Edited: ${Object.keys(b).filter(k => k !== 'expectedUpdatedAt').join(', ')}`, userId: req.user.id });
    audit(req, 'update', 'npd', p.id, `Edited ${ref}`, p, ch);
  });
  return projectDetail(req, ref);
}

// ───────── gate workflow ─────────
function loadGate(p, gate) {
  const g = get('SELECT * FROM npd_gates WHERE project_id = ? AND gate = ?', p.id, gate);
  if (!g) throw notFound('Gate not found.');
  return g;
}
function currentGate(p) { return STAGE_GATE[p.stage]; }

export function patchGateItem(req, ref, gate, itemId, b) {
  const p = load(req, ref);
  const g = loadGate(p, gate);
  const item = get('SELECT * FROM npd_gate_items WHERE id = ? AND gate_id = ?', itemId, g.id);
  if (!item) throw notFound('Checklist item not found.');
  if (!canEditItem(req.user, item)) throw forbidden(item.owner_side === 'circle_k' ? 'This item is completed by Circle K.' : 'This item is completed by Zeus.');
  if (gate !== currentGate(p)) throw ruleViolation('Only the current stage’s checklist can be changed.');
  if (g.status === 'passed') throw ruleViolation('This gate has been passed; its checklist is closed.');
  if (b.status === 'na' && !b.naReason?.trim()) throw badRequest('Give a reason for "Not applicable".', { naReason: 'Required' });
  const at = nowIso();
  tx(() => {
    update('npd_gate_items', item.id, {
      status: b.status, na_reason: b.status === 'na' ? b.naReason : null,
      evidence_document_id: b.evidenceDocumentId ?? item.evidence_document_id, evidence_note: b.evidenceNote ?? item.evidence_note,
      done_by: b.status === 'open' ? null : req.user.id, done_at: b.status === 'open' ? null : at,
    });
    run('UPDATE npd_projects SET updated_at = ? WHERE id = ?', at, p.id);
    audit(req, 'update', 'npd_gate_item', item.id, `${ref} ${gate}: "${item.item}" → ${b.status}`);
  });
  return gateView(req, get('SELECT * FROM npd_gates WHERE id = ?', g.id));
}

export function submitGate(req, ref, gate) {
  const p = load(req, ref);
  if (gate !== currentGate(p)) throw ruleViolation('Only the current stage’s gate can be submitted.');
  const g = loadGate(p, gate);
  if (!['open', 'changes_requested'].includes(g.status)) throw ruleViolation(`The gate is already ${g.status.replace('_', ' ')}.`);
  const open = gateItems(g.id).filter(i => i.owner_side === 'zeus' && i.status === 'open');
  if (open.length) throw ruleViolation(`Complete the Zeus checklist items first: ${open.map(i => i.item).join('; ')}.`);
  const at = nowIso();
  tx(() => {
    update('npd_gates', g.id, { status: 'submitted', submitted_at: at });
    event('npd', p.id, { kind: 'note', comment: `${GATE_LABELS[gate]} submitted for decision`, userId: req.user.id, at });
    audit(req, 'transition', 'npd_gate', g.id, `${ref} ${gate} submitted`);
    const deciders = GATE_DECIDERS[gate];
    const roles = [...(deciders.includes('circle_k') ? ['ck_category'] : []), ...(deciders.includes('zeus') ? ['zeus_am'] : [])];
    notify({ roles }, { type: 'npd_gate_submitted', group: 'innovation', title: `${ref}: ${GATE_LABELS[gate]} awaits your decision`, detail: p.title,
      link: `/innovation/${ref}`, entity: 'npd', entityId: p.id, exclude: req.user.id });
  });
  return projectDetail(req, ref);
}

export function decideGate(req, ref, gate, { decision, comment }) {
  const p = load(req, ref);
  const u = req.user;
  const side = isCk(u) && can(u, 'npd.decide') ? 'circle_k' : zeusDecider(u) ? 'zeus' : null;
  if (!side) throw forbidden('You cannot record gate decisions.');
  if (gate !== currentGate(p)) throw ruleViolation('Only the current stage’s gate can be decided.');
  const g = loadGate(p, gate);
  if (g.status !== 'submitted') throw ruleViolation('The gate has not been submitted for a decision.');
  if (!GATE_DECIDERS[gate].includes(side)) throw ruleViolation(`${GATE_LABELS[gate]} is decided by ${GATE_DECIDERS[gate].map(s => s === 'zeus' ? 'Zeus' : 'Circle K').join(' and ')}.`);
  if (decision !== 'approve' && !comment?.trim()) throw badRequest('A comment is required.', { comment: 'Required' });
  if (decision === 'approve') {
    const commercial = seesCommercial(req);
    const open = gateItems(g.id).filter(i => i.status === 'open');
    if (open.length) throw ruleViolation(`Every checklist item must be Done or Not applicable before approval. Open: ${open.map(i => (!commercial && i.commercial) ? 'commercial item' : i.item).join('; ')}.`);
  }
  const at = nowIso();
  tx(() => {
    insert('npd_gate_decisions', { gate_id: g.id, side, decision, comment: comment || null, user_id: u.id, created_at: at });
    const who = side === 'zeus' ? 'Zeus' : 'Circle K';
    const label = { approve: 'approved', changes: 'requested changes to', reject: 'rejected' }[decision];
    event('npd', p.id, { kind: 'note', comment: `${who} ${label} ${GATE_LABELS[gate]}${comment ? `: ${comment}` : ''}`, userId: u.id, at });
    audit(req, 'decision', 'npd_gate', g.id, `${ref} ${gate} ${decision} (${side})`);
    if (decision === 'changes') update('npd_gates', g.id, { status: 'changes_requested' });
    if (decision === 'reject') {
      update('npd_gates', g.id, { status: 'open' });
      update('npd_projects', p.id, { stage: 'rejected', prior_stage: p.stage, reject_reason: comment, stage_entered: at, updated_at: at });
      event('npd', p.id, { from: p.stage, to: 'rejected', comment, userId: u.id, at });
    }
    if (decision === 'approve') {
      const g2 = get('SELECT * FROM npd_gates WHERE id = ?', g.id);
      const approved = approvedSides(g2);
      if (GATE_DECIDERS[gate].every(s => approved.includes(s)) && itemsComplete(gateItems(g.id))) {
        update('npd_gates', g.id, { status: 'passed' });
        moveTo(req, p, STAGES[STAGES.indexOf(p.stage) + 1], `${GATE_LABELS[gate]} passed`, at);
      }
    }
    notify([p.owner_id, ...followerIds(p.id)], { type: 'npd_decision', group: 'innovation', title: `${ref}: ${who} ${label} ${GATE_LABELS[gate]}`, detail: comment || p.title,
      link: `/innovation/${ref}`, entity: 'npd', entityId: p.id, exclude: u.id });
  });
  return projectDetail(req, ref);
}

function moveTo(req, p, to, comment, at = nowIso()) {
  update('npd_projects', p.id, { stage: to, stage_entered: at, updated_at: at });
  ensureGate(p.id, to);
  event('npd', p.id, { from: p.stage, to, comment, userId: req.user.id, at });
  notify(followerIds(p.id), { type: 'npd_stage', group: 'innovation', title: `${p.ref} moved to ${STAGE_LABELS[to]}`, detail: p.title,
    link: `/innovation/${p.ref}`, entity: 'npd', entityId: p.id, exclude: req.user.id });
}

export function transition(req, ref, b) {
  const p = load(req, ref);
  const { to } = b;
  const reason = b.reason?.trim() || b.comment?.trim() || null;
  const at = nowIso();
  const i = STAGES.indexOf(p.stage);
  tx(() => {
    if (p.stage === 'on_hold' || p.stage === 'rejected') {
      const back = p.prior_stage || 'idea';
      if (to !== back) throw ruleViolation(`${p.ref} is ${STAGE_LABELS[p.stage].toLowerCase()}; it can only return to ${STAGE_LABELS[back]}.`);
      if (p.stage === 'rejected' && !reason) throw badRequest('A reason is required to reopen.', { reason: 'Required' });
      update('npd_projects', p.id, { stage: back, prior_stage: null, hold_reason: null, hold_review: null, reject_reason: null, stage_entered: at, updated_at: at });
      ensureGate(p.id, back);
      event('npd', p.id, { from: p.stage, to: back, comment: reason || (p.stage === 'on_hold' ? 'Resumed' : 'Reopened'), userId: req.user.id, at });
    } else if (to === 'on_hold') {
      if (!reason || !b.holdReview) throw badRequest('A reason and a review date are required.', { reason: reason ? undefined : 'Required', holdReview: b.holdReview ? undefined : 'Required' });
      update('npd_projects', p.id, { stage: 'on_hold', prior_stage: p.stage, hold_reason: reason, hold_review: b.holdReview, stage_entered: at, updated_at: at });
      event('npd', p.id, { from: p.stage, to: 'on_hold', comment: `${reason} (review ${b.holdReview})`, userId: req.user.id, at });
    } else if (to === 'rejected') {
      if (!reason) throw badRequest('A reason is required.', { reason: 'Required' });
      update('npd_projects', p.id, { stage: 'rejected', prior_stage: p.stage, reject_reason: reason, stage_entered: at, updated_at: at });
      event('npd', p.id, { from: p.stage, to: 'rejected', comment: reason, userId: req.user.id, at });
    } else if (p.stage === 'launched') {
      throw ruleViolation('A launched project cannot change stage.');
    } else if (to === 'launched') {
      if (p.stage !== 'launch') throw ruleViolation('Only a project in Launch can be marked as launched.');
      const prod = b.productSku && get('SELECT id FROM products WHERE sku = ?', b.productSku);
      if (!prod) throw ruleViolation('Link a catalogue product before marking the project as launched (NPD-017).');
      const launched = b.launched || today();
      update('npd_projects', p.id, { stage: 'launched', product_id: prod.id, launched, stage_entered: at, updated_at: at });
      run('INSERT OR IGNORE INTO npd_project_products (project_id, product_id) VALUES (?, ?)', p.id, prod.id);
      event('npd', p.id, { from: 'launch', to: 'launched', comment: `Launched ${launched} as ${b.productSku}`, userId: req.user.id, at });
      notify(followerIds(p.id), { type: 'npd_launched', group: 'innovation', title: `${p.ref} launched`, detail: p.title, link: `/innovation/${p.ref}`, entity: 'npd', entityId: p.id, exclude: req.user.id });
    } else {
      const j = STAGES.indexOf(to);
      if (j < 0) throw badRequest('Unknown stage.', { to: 'Unknown stage' });
      if (j === i + 1) {
        const gate = STAGE_GATE[p.stage];
        const g = get('SELECT * FROM npd_gates WHERE project_id = ? AND gate = ?', p.id, gate);
        if (g?.status !== 'passed') {
          const open = g ? gateItems(g.id).filter(x => x.status === 'open').length : 0;
          const missing = [g?.status === 'submitted' ? `awaiting decision by ${GATE_DECIDERS[gate].filter(s => !approvedSides(g).includes(s)).map(s => s === 'zeus' ? 'Zeus' : 'Circle K').join(' and ')}`
            : 'not submitted for decision', open ? `${open} checklist item${open > 1 ? 's' : ''} open` : null].filter(Boolean);
          throw ruleViolation(`${GATE_LABELS[gate]} is not passed (${missing.join('; ')}).`);
        }
        moveTo(req, p, to, reason, at);
      } else if (j === i - 1) {
        if (!reason) throw badRequest('A reason is required to move back a stage.', { reason: 'Required' });
        const gate = STAGE_GATE[to];
        run("UPDATE npd_gates SET status = 'open', submitted_at = NULL WHERE project_id = ? AND gate = ?", p.id, gate);
        moveTo(req, p, to, `Moved back: ${reason}`, at);
      } else if (j === i) {
        throw ruleViolation(`${p.ref} is already in ${STAGE_LABELS[to]}.`);
      } else {
        throw ruleViolation('Projects move one stage at a time: forward through the gate, or back one stage with a reason.');
      }
    }
    audit(req, 'transition', 'npd', p.id, `${ref}: ${p.stage} → ${to}`);
  });
  return projectDetail(req, ref);
}

// ───────── trials, comments, follow ─────────
export function addTrial(req, ref, b) {
  const p = load(req, ref);
  const id = insert('npd_trials', { project_id: p.id, market_code: b.market || null, stores: b.stores || null, start_date: b.startDate || null, end_date: b.endDate || null, result: b.result || null, document_id: b.documentId || null });
  event('npd', p.id, { kind: 'note', comment: `Trial recorded${b.market ? ` (${b.market})` : ''}`, userId: req.user.id });
  audit(req, 'create', 'npd_trial', id, `${ref} trial`);
  return get('SELECT * FROM npd_trials WHERE id = ?', id);
}

export function addComment(req, ref, body, files = [], internal = false) {
  const p = load(req, ref);
  if (!body?.trim()) throw badRequest('Write a message.', { body: 'Required' });
  const at = nowIso();
  const id = tx(() => {
    const id = insert('comments', { entity: 'npd', entity_id: p.id, user_id: req.user.id, internal: internal && req.user.org === 'zeus' ? 1 : 0, body: body.trim(), created_at: at });
    for (const f of files) {
      const s = storeBuffer(f.buffer);
      insert('attachments', { entity: 'npd', entity_id: p.id, file_path: s.file_path, file_name: f.originalname, mime: f.mimetype, size: s.size, sha256: s.sha256, uploaded_by: req.user.id, created_at: at });
    }
    notify(followerIds(p.id), { type: 'npd_comment', group: 'innovation', priority: 'digest', title: `New comment on ${ref}`, detail: body.slice(0, 140),
      link: `/innovation/${ref}`, entity: 'npd', entityId: p.id, exclude: req.user.id });
    return id;
  });
  const u = req.user;
  return { id, body: body.trim(), createdAt: at, firstName: u.first_name, lastName: u.last_name, author: `${u.first_name} ${u.last_name}`, org: u.org };
}

export function setFollow(req, ref, on) {
  const p = load(req, ref);
  if (on) follow(p.id, req.user.id);
  else run("DELETE FROM followers WHERE entity = 'npd' AND entity_id = ? AND user_id = ?", p.id, req.user.id);
}

export function attachment(req, ref, id) {
  const p = load(req, ref);
  const a = get("SELECT * FROM attachments WHERE id = ? AND entity = 'npd' AND entity_id = ?", id, p.id);
  if (!a) throw notFound();
  return a;
}
