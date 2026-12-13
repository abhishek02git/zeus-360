// Ask Zeus assistant service (docs/ASK-ZEUS-ASSISTANT-DESIGN.md §7): ask (SSE), conversations, feedback,
// handoff to an enquiry, suggestions, and the Zeus review log.
import { all, get, run, insert, update, tx } from '../../db.js';
import { today, clockNow, notFound, badRequest, forbidden } from '../../lib/http.js';
import { userMarkets, seesCommercial } from '../../lib/scope.js';
import { can, ROLE_LABELS } from '../../auth/permissions.js';
import { audit, notify, recipients } from '../../lib/activity.js';
import { isZeus, setting } from '../platform/common.js';
import { createEnquiry, resolveContext } from '../platform/enquiries.js';
import { localAnswer } from './local-engine.js';
import { claudeAnswer, claudeAvailable } from './claude-engine.js';

const RATE_PER_HOUR = 30;
const MAX_CHARS = 1000;
const MARKET_NAMES = { IE: 'Ireland', NO: 'Norway', SE: 'Sweden', DK: 'Denmark', PL: 'Poland', BALT: 'Baltics', OTHER: 'Other' };
const ENTITY_LABEL = { product: 'Product', document: 'Document', order: 'Order', shipment: 'Shipment', batch: 'Batch', regulation: 'Regulation', report: 'Report', kpi: 'KPI', complaint: 'Complaint', stock: 'Stock', price_notice: 'Price notice', trace: 'Trace' };
const STATUS_BY_TOOL = {
  get_kpis: ['kpis', 'Checking KPIs…'], search_portal: ['search', 'Checking portal data…'], find_products: ['products', 'Checking compliance records…'],
  get_product: ['products', 'Checking compliance records…'], get_stock: ['stock', 'Checking stock…'], list_documents: ['documents', 'Checking certificates and expiry dates…'],
  list_shipments: ['shipments', 'Checking orders and shipments…'], list_orders: ['orders', 'Checking orders and shipments…'], trace: ['trace', 'Checking batch trace…'],
  get_regulations: ['compliance', 'Checking compliance records…'], list_price_notices: ['commercial', 'Checking prices and spend…'], list_complaints: ['complaints', 'Checking portal data…'],
  get_sustainability: ['sustainability', 'Checking portal data…'],
};

export const enabled = () => setting('assistant.enabled', '1') !== '0';
const sid = v => (v == null ? null : String(v));
const parseJson = (v, fb = null) => { try { return v == null ? fb : JSON.parse(v); } catch { return fb; } };
const normQ = q => q.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
const accessKey = req => `${req.user.role}|${(req.scope || (req.scope = userMarkets(req.user))).slice().sort().join(',')}|${seesCommercial(req) ? 'c' : ''}`;

// ───────── config, privacy, suggestions ─────────
export function config(req) {
  const st = get('SELECT privacy_seen_at FROM assistant_user_state WHERE user_id = ?', req.user.id);
  return { enabled: enabled(), maxChars: MAX_CHARS, canHandoff: !isZeus(req.user), canReview: can(req.user, 'assistant.review'),
    rateLimit: { perHour: RATE_PER_HOUR }, privacyNoteSeen: !!st?.privacy_seen_at };
}
export function privacySeen(req) {
  run('INSERT INTO assistant_user_state (user_id, privacy_seen_at) VALUES (?, ?) ON CONFLICT(user_id) DO UPDATE SET privacy_seen_at = excluded.privacy_seen_at', req.user.id, clockNow());
}

const PROMPTS = {
  home: ["What's our OTIF this year?", 'Show delayed shipments', 'Which certificates expire in the next 90 days?', 'When is the next price change?'],
  supply: ['Show delayed shipments', 'Stock cover for CK-CUP-12 in Ireland', 'Which products are low on stock?', "What's our OTIF this year?"],
  product: ['Is this product PPWR compliant?', 'What is the stock cover by market?', 'Which documents expire soon for this product?'],
  batch: ['Where did this batch go?', 'Are there complaints against this batch?'],
  document: ['When does this document expire?', 'Which certificates expire in the next 90 days?'],
  order: ['Which batches were in this order?', 'Show delayed shipments'],
  shipment: ['Which batches are in this shipment?', 'Show delayed shipments'],
  complaint: ['Which batch is this complaint about?', 'How many complaints are open?'],
  compliance: ['Is the 12oz hot cup PPWR compliant?', 'Which certificates expire in the next 90 days?', 'What does PPWR require?'],
  commercial: ['What did we spend on cups last quarter?', 'When is the next price change?', 'What did we spend in the last 12 months?'],
  complaints: ['How many complaints are open?', 'Where did batch B26-1165 go?', 'Show batches needing attention'],
};
const COMMERCIAL_PROMPT = /spend|price/i;

export function resolveCtx(req, entity, ref) {
  if (!entity || !ref) return null;
  const c = resolveContext(entity, ref);
  if (!c?.link) return null;
  return { entity, id: c.id, ref: c.id, label: c.label, to: c.link };
}

export function suggestions(req, q) {
  const route = String(q.route || '/');
  const ctx = resolveCtx(req, q.entity, q.ref);
  let set = ctx ? PROMPTS[ctx.entity] : null;
  if (!set) set = /^\/(supply-chain|traceability)/.test(route) ? PROMPTS.supply : /^\/(compliance|sustainability|documents)/.test(route) ? PROMPTS.compliance
    : /^\/commercial/.test(route) ? PROMPTS.commercial : /^\/(complaints|manufacturing|testing)/.test(route) ? PROMPTS.complaints : PROMPTS.home;
  let prompts = set.filter(p => seesCommercial(req) || !COMMERCIAL_PROMPT.test(p));
  const scope = req.scope || (req.scope = userMarkets(req.user));
  if (!scope.includes('IE') && scope.length) prompts = prompts.map(p => p.replace('in Ireland', `in ${MARKET_NAMES[scope[0]]}`));
  return { prompts: prompts.slice(0, 4).map(text => ({ text })), context: ctx };
}

// ───────── answer shaping ─────────
/** Split engine Markdown into blocks: text segments and Markdown tables (→ table blocks). */
export function toBlocks(md) {
  const lines = String(md || '').split('\n'); const blocks = []; let buf = [];
  const flush = () => { const t = buf.join('\n').trim(); if (t) blocks.push({ type: 'text', markdown: t }); buf = []; };
  for (let i = 0; i < lines.length; i++) {
    if (/^\s*\|.*\|\s*$/.test(lines[i]) && /^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1] || '')) {
      flush();
      const cells = l => l.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim());
      const head = cells(lines[i]); i += 2; const rows = [];
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) { rows.push(cells(lines[i])); i++; }
      i--;
      const columns = head.map((label, k) => ({ key: `c${k}`, label, priority: k === 0 ? 1 : k < 3 ? 2 : 3,
        align: rows.length && rows.every(r => /^[−+-]?[€£]?[\d.,]+\s*(%|d|cases)?$|^–$/.test(r[k] || '')) ? 'right' : undefined }));
      const cell = v => { const m = /^\[([^\]]+)\]\((\/[^)\s]*)\)$/.exec(v || ''); return m ? { text: m[1], to: m[2] } : (v ?? ''); };
      blocks.push({ type: 'table', caption: head.join(', '), columns, rows: rows.slice(0, 12).map(r => Object.fromEntries(columns.map((c, k) => [c.key, cell(r[k])]))), total: rows.length, shown: Math.min(rows.length, 12), more: null });
    } else buf.push(lines[i]);
  }
  flush();
  return blocks;
}

function shapeSources(list) {
  return (list || []).slice(0, 8).map((s, i) => ({ n: i + 1, entity: s.type, id: s.id, ref: s.id, title: s.title, typeLabel: ENTITY_LABEL[s.type] || 'Record',
    meta: s.subtitle || null, status: null, to: s.link, available: !!s.link }));
}

function categoryFor(lookups, context, commercial) {
  const names = (lookups || []).map(l => l.name);
  if (names.some(n => n === 'list_price_notices') || (names.includes('get_kpis') && commercial)) return commercial ? 'pricing_commercial' : 'order_delivery';
  if (names.some(n => ['list_documents', 'get_regulations', 'get_product'].includes(n))) return 'compliance_regulatory';
  if (names.some(n => ['trace', 'list_complaints'].includes(n))) return 'quality_testing';
  if (names.includes('get_sustainability')) return 'sustainability';
  if (names.some(n => ['get_stock', 'list_shipments', 'list_orders'].includes(n))) return 'order_delivery';
  if (context?.entity === 'product') return 'product_spec';
  if (context?.entity === 'document') return 'document_request';
  return 'order_delivery';
}

function answerObject(row, conv) {
  const a = parseJson(row.answer_json, {});
  const fb = get('SELECT rating, reason, comment FROM assistant_feedback WHERE message_id = ?', row.id);
  const rv = get('SELECT r.*, u.first_name, u.last_name FROM assistant_reviews r LEFT JOIN users u ON u.id = r.reviewed_by WHERE r.message_id = ?', row.id);
  const enq = conv?.enquiry_id ? get('SELECT ref, status FROM enquiries WHERE id = ?', conv.enquiry_id) : null;
  return {
    id: sid(row.id), conversationId: sid(row.conversation_id), role: 'answer', outcome: row.outcome, restriction: a.restriction || null,
    createdAt: row.created_at, asAt: a.asAt || null, blocks: a.blocks || [], sources: a.sources || [], followUps: a.followUps || [],
    handoffDraft: a.handoffDraft || null, flagged: !!row.flagged,
    feedback: fb ? { rating: fb.rating, reason: fb.reason, comment: fb.comment } : null,
    correction: rv?.tell_user && rv.corrected_text ? { text: rv.corrected_text, sources: parseJson(rv.sources_json, []).map(enrichSource).filter(Boolean), by: `${rv.first_name} ${rv.last_name}`, at: rv.reviewed_at } : null,
    enquiry: enq ? { ref: enq.ref, status: enq.status, unreadReply: false, to: `/enquiries/${enq.ref}` } : null,
  };
}

// ───────── ask (SSE) ─────────
export async function ask(req, res) {
  if (!enabled()) throw forbidden('Ask Zeus is switched off.');
  const body = req.body || {};
  const text = String(body.text || '').trim();
  if (!text) throw badRequest('Ask a question.', { text: 'Required' });
  if (text.length > MAX_CHARS) throw badRequest(`Questions are limited to ${MAX_CHARS} characters.`, { text: 'Too long' });

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();
  const send = (event, data) => { if (!res.writableEnded) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`); };

  // Rate limit (AST-209)
  const hourAgo = new Date(Date.parse(clockNow()) - 3600e3).toISOString();
  const recent = get(`SELECT COUNT(*) n, MIN(m.created_at) first FROM assistant_messages m JOIN assistant_conversations c ON c.id = m.conversation_id
    WHERE c.user_id = ? AND m.role = 'question' AND m.created_at >= ?`, req.user.id, hourAgo);
  if (recent.n >= RATE_PER_HOUR) {
    send('error', { code: 'rate_limited', requestId: req.id, retryable: true, retryAt: new Date(Date.parse(recent.first) + 3600e3).toISOString() });
    return res.end();
  }

  // Conversation
  const now = clockNow();
  let conv = body.conversationId ? get('SELECT * FROM assistant_conversations WHERE id = ? AND user_id = ? AND deleted_at IS NULL', Number(body.conversationId), req.user.id) : null;
  if (body.conversationId && !conv) { send('error', { code: 'not_found', requestId: req.id, retryable: false }); return res.end(); }
  const context = conv?.context_entity ? { entity: conv.context_entity, ref: conv.context_ref, label: conv.context_label, to: conv.context_to }
    : resolveCtx(req, body.context?.entity, body.context?.ref);
  if (!conv) {
    const id = insert('assistant_conversations', { user_id: req.user.id, title: text.slice(0, 120), context_entity: context?.entity || null, context_ref: context?.ref || null,
      context_label: context?.label || null, context_to: context?.to || null, created_at: now, last_activity_at: now });
    conv = get('SELECT * FROM assistant_conversations WHERE id = ?', id);
  }
  const scope = req.scope || (req.scope = userMarkets(req.user));
  const askedAs = { user: `${req.user.first_name} ${req.user.last_name}`, role: req.user.role, roleLabel: ROLE_LABELS[req.user.role], org: req.user.org, markets: scope,
    commercial: seesCommercial(req), route: body.page?.route || null, filters: body.page?.filters || null, context };
  const qId = insert('assistant_messages', { conversation_id: conv.id, role: 'question', text, created_at: now });
  const aId = insert('assistant_messages', { conversation_id: conv.id, role: 'answer', outcome: 'stopped', answer_json: '{}', asked_as_json: JSON.stringify(askedAs), created_at: now });
  send('start', { conversationId: sid(conv.id), questionId: sid(qId), answerId: sid(aId), title: conv.title });

  const ctrl = new AbortController();
  let finished = false;
  res.on('close', () => { if (!finished) ctrl.abort(); });

  const ctx = { token: (req.headers.authorization || '').replace(/^Bearer\s+/i, ''), today: today(), lookups: [], matchedPattern: null };
  const t0 = Date.now();
  let engine = 'builtin'; let result; let streamed = ''; let sentProse = 0; let proseSent = '';
  const status = (key, t) => send('status', { key, text: t });
  try {
    // Approved answers first (AST §5.3 "use for similar questions")
    const approved = get('SELECT * FROM assistant_approved_answers WHERE question_norm = ? AND access_key = ?', normQ(text), accessKey(req));
    const pageCtx = context ? `${ENTITY_LABEL[context.entity] || context.entity} ${context.ref} (${context.label})` : null;
    if (approved) {
      engine = 'approved'; ctx.matchedPattern = 'approved answer';
      result = { outcome: 'answered', text: approved.text, sources: parseJson(approved.sources_json, []), followUps: [] };
    } else if (claudeAvailable()) {
      engine = 'claude';
      const history = all(`SELECT role, text, answer_json FROM assistant_messages WHERE conversation_id = ? AND id < ? ORDER BY id`, conv.id, qId)
        .map(m => ({ role: m.role === 'question' ? 'user' : 'assistant', content: m.role === 'question' ? m.text : ((parseJson(m.answer_json, {}).blocks || []).map(b => b.markdown || '').join('\n') || '(no answer)') }))
        .filter((m, i, arr) => !(m.role === 'assistant' && i === 0));
      result = await claudeAnswer(ctx, text, history, ev => {
        if (ev.type === 'status') status('lookup', ev.text.endsWith('…') ? ev.text : `${ev.text}…`);
        if (ev.type === 'delta') {
          streamed += ev.text;
          // stream prose only; tables arrive whole in `done`. Hold back the unfinished last line.
          const ls = streamed.split('\n'); const done = ls.slice(0, -1); const last = ls[ls.length - 1];
          const prose = [...done.filter(l => !/^\s*\|/.test(l)), ...(/^\s*\|/.test(last) || last === '' ? [] : [last])].join('\n');
          if (prose.length > sentProse && prose.startsWith(proseSent)) { send('text', { block: 0, delta: prose.slice(sentProse) }); sentProse = prose.length; proseSent = prose; }
        }
      }, { signal: ctrl.signal, pageContext: pageCtx });
    } else {
      // Built-in engine: resolve "this product / batch …" to the context record.
      let q = text;
      if (context && /\b(this|it)\b/i.test(q)) q = `${q} ${context.ref}`;
      if (context?.entity === 'product' && /\bthis product\b|\bit\b/i.test(text)) q = q.replace(/\bthis product\b/i, context.ref);
      status('lookup', 'Checking portal data…');
      const origPush = ctx.lookups.push.bind(ctx.lookups);
      ctx.lookups.push = (...items) => { for (const l of items) { const s = STATUS_BY_TOOL[l.name]; if (s) status(s[0], s[1]); } return origPush(...items); };
      result = await localAnswer(ctx, q);
      await new Promise(r => setTimeout(r, 300));
    }
  } catch (e) {
    if (ctrl.signal.aborted) result = { outcome: 'stopped', text: streamed, sources: [] };
    else {
      console.error('[assistant]', e?.message || e);
      finished = true;
      update('assistant_messages', aId, { outcome: 'error', engine, lookups_json: JSON.stringify(ctx.lookups), duration_ms: Date.now() - t0, answer_json: JSON.stringify({ blocks: [], sources: [] }), review_status: 'needs_review' });
      send('error', { code: 'engine_unavailable', requestId: req.id, retryable: true });
      return res.end();
    }
  }
  if (ctrl.signal.aborted && result.outcome !== 'stopped') result = { ...result, outcome: 'stopped' };

  const sources = shapeSources(result.sources);
  let outcome = result.outcome || 'answered';
  if (outcome === 'answered' && !sources.length) outcome = 'no_answer';   // AST-002
  const blocks = outcome === 'answered' || outcome === 'stopped' ? toBlocks(result.text) : [];
  if (outcome === 'answered' && ctx.lookups.some(l => ['get_kpis', 'get_stock', 'list_shipments', 'list_orders', 'get_sustainability'].includes(l.name))) {
    blocks.push({ type: 'notice', text: `Figures as at ${new Date(`${ctx.today}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })}${scope.length < 7 ? `, for ${scope.map(m => MARKET_NAMES[m]).join(', ')}` : ''}.` });
  }
  const answer = {
    blocks, sources, followUps: outcome === 'answered' ? (result.followUps || []).slice(0, 3) : [],
    restriction: result.restriction ? { type: result.restriction, markets: scope } : null, asAt: ctx.today,
    handoffDraft: { subject: text.length > 150 ? `${text.slice(0, 147).replace(/\s+\S*$/, '')}…` : text, category: categoryFor(ctx.lookups, context, seesCommercial(req)), related: context },
  };
  const needsReview = ['no_answer', 'sensitive', 'error'].includes(outcome);
  update('assistant_messages', aId, { outcome, engine, answer_json: JSON.stringify(answer), lookups_json: JSON.stringify(ctx.lookups), matched_pattern: ctx.matchedPattern,
    duration_ms: Date.now() - t0, review_status: needsReview ? 'needs_review' : null });
  run('UPDATE assistant_conversations SET last_activity_at = ? WHERE id = ?', clockNow(), conv.id);
  finished = true;
  if (outcome !== 'stopped' && engine !== 'claude' && blocks[0]?.type === 'text') send('text', { block: 0, delta: blocks[0].markdown });
  send('done', answerObject(get('SELECT * FROM assistant_messages WHERE id = ?', aId), get('SELECT * FROM assistant_conversations WHERE id = ?', conv.id)));
  res.end();
}

// ───────── conversations ─────────
function ownConv(req, id) {
  const c = get('SELECT * FROM assistant_conversations WHERE id = ? AND user_id = ? AND deleted_at IS NULL', Number(id), req.user.id);
  if (!c) throw notFound();
  return c;
}
const convContext = c => c.context_entity ? { entity: c.context_entity, ref: c.context_ref, label: c.context_label, to: c.context_to } : null;

export function listConversations(req) {
  const page = Math.max(1, +req.query.page || 1); const pageSize = Math.min(100, +req.query.pageSize || 30);
  const q = String(req.query.q || '').trim();
  const where = `c.user_id = ? AND c.deleted_at IS NULL ${q ? `AND (c.title LIKE ? OR EXISTS (SELECT 1 FROM assistant_messages m WHERE m.conversation_id = c.id AND m.role = 'question' AND m.text LIKE ?))` : ''}`;
  const params = [req.user.id, ...(q ? [`%${q}%`, `%${q}%`] : [])];
  const total = get(`SELECT COUNT(*) n FROM assistant_conversations c WHERE ${where}`, ...params).n;
  const items = all(`SELECT c.*, (SELECT COUNT(*) FROM assistant_messages m WHERE m.conversation_id = c.id AND m.role = 'question') turns, e.ref enquiry_ref
    FROM assistant_conversations c LEFT JOIN enquiries e ON e.id = c.enquiry_id WHERE ${where} ORDER BY c.last_activity_at DESC LIMIT ? OFFSET ?`, ...params, pageSize, (page - 1) * pageSize)
    .map(c => ({ id: sid(c.id), title: c.title, context: convContext(c), lastActivityAt: c.last_activity_at, turns: c.turns, enquiryRef: c.enquiry_ref || null }));
  return { items, total, page, pageSize };
}

export function getConversation(req, id) {
  const c = ownConv(req, id);
  return conversationOut(c);
}
function conversationOut(c) {
  const enq = c.enquiry_id ? get('SELECT ref, status FROM enquiries WHERE id = ?', c.enquiry_id) : null;
  const messages = all('SELECT * FROM assistant_messages WHERE conversation_id = ? ORDER BY id', c.id)
    .map(m => m.role === 'question' ? { id: sid(m.id), role: 'question', text: m.text, createdAt: m.created_at } : answerObject(m, c));
  return { id: sid(c.id), title: c.title, context: convContext(c), createdAt: c.created_at,
    enquiry: enq ? { ref: enq.ref, status: enq.status, unreadReply: false, to: `/enquiries/${enq.ref}` } : null, messages };
}

export function deleteConversation(req, id) {
  const c = ownConv(req, id);
  run('UPDATE assistant_conversations SET deleted_at = ? WHERE id = ?', clockNow(), c.id);
}
export function patchConversation(req, id, body) {
  const c = ownConv(req, id);
  if (body.context === null) run('UPDATE assistant_conversations SET context_entity = NULL, context_ref = NULL, context_label = NULL, context_to = NULL WHERE id = ?', c.id);
  return conversationOut(get('SELECT * FROM assistant_conversations WHERE id = ?', c.id));
}

// ───────── feedback, flag ─────────
function ownAnswer(req, id) {
  const m = get(`SELECT m.* FROM assistant_messages m JOIN assistant_conversations c ON c.id = m.conversation_id WHERE m.id = ? AND m.role = 'answer' AND c.user_id = ?`, Number(id), req.user.id);
  if (!m) throw notFound();
  return m;
}
export function setFeedback(req, id, { rating, reason, comment }) {
  const m = ownAnswer(req, id);
  if (rating == null) { run('DELETE FROM assistant_feedback WHERE message_id = ?', m.id); return null; }
  if (rating === 'down' && !reason) throw badRequest('Choose what was wrong.', { reason: 'Required' });
  run(`INSERT INTO assistant_feedback (message_id, user_id, rating, reason, comment, created_at) VALUES (?,?,?,?,?,?)
       ON CONFLICT(message_id) DO UPDATE SET rating = excluded.rating, reason = excluded.reason, comment = excluded.comment, created_at = excluded.created_at`,
  m.id, req.user.id, rating, rating === 'down' ? reason : null, comment ? String(comment).slice(0, 500) : null, clockNow());
  if (rating === 'down' && !get('SELECT 1 x FROM assistant_reviews WHERE message_id = ?', m.id)) run("UPDATE assistant_messages SET review_status = 'needs_review' WHERE id = ?", m.id);
  return { rating, reason: rating === 'down' ? reason : null, comment: comment || null };
}
export function flag(req, id) {
  const m = ownAnswer(req, id);
  run("UPDATE assistant_messages SET flagged = 1, review_status = 'needs_review' WHERE id = ?", m.id);
}

// ───────── handoff (AST-180..191) ─────────
function transcript(c, upTo) {
  const ms = all('SELECT * FROM assistant_messages WHERE conversation_id = ? AND id <= ? ORDER BY id', c.id, upTo || 1e12);
  return ms.map(m => {
    if (m.role === 'question') return `Q: ${m.text}`;
    const a = parseJson(m.answer_json, {});
    const body = (a.blocks || []).filter(b => b.type === 'text').map(b => b.markdown).join('\n').replace(/\*\*/g, '') || `(${m.outcome?.replace('_', ' ')})`;
    const src = (a.sources || []).map(s => `  - ${s.title}: ${s.to}`).join('\n');
    return `A: ${body}${src ? `\n  Sources:\n${src}` : ''}`;
  }).join('\n\n');
}

export function handoff(req, id, body) {
  const c = ownConv(req, id);
  if (isZeus(req.user)) throw forbidden('Zeus users flag answers for review instead.');
  const upTo = body.upToMessageId ? Number(body.upToMessageId) : null;
  if (c.enquiry_id) {
    const e = get('SELECT * FROM enquiries WHERE id = ?', c.enquiry_id);
    const at = clockNow();
    insert('enquiry_messages', { enquiry_id: e.id, user_id: req.user.id, kind: 'message', internal: 0,
      body: `${body.note ? `${String(body.note).trim()}\n\n` : ''}Further questions in Ask Zeus:\n\n${transcript(c, upTo)}`.slice(0, 5000), created_at: at });
    run("UPDATE enquiries SET last_message_at = ?, updated_at = ?, status = CASE WHEN status IN ('resolved','awaiting_customer') THEN 'awaiting_zeus' ELSE status END WHERE id = ?", at, at, e.id);
    return { enquiry: { ref: e.ref, status: e.status, firstResponseDueAt: e.due_first_response, to: `/enquiries/${e.ref}` } };
  }
  const subject = String(body.subject || '').trim();
  const errors = {};
  if (subject.length < 5 || subject.length > 150) errors.subject = 'Enter 5 to 150 characters.';
  if (!body.category) errors.category = 'Choose a category.';
  if (Object.keys(errors).length) throw badRequest('Some fields are not valid.', errors);
  const lastQ = get("SELECT text FROM assistant_messages WHERE conversation_id = ? AND role = 'question' ORDER BY id DESC LIMIT 1", c.id)?.text || subject;
  const related = body.related?.entity ? body.related : null;
  const message = `${body.note ? `${String(body.note).trim()}\n\n` : ''}${lastQ}\n\n— Ask Zeus conversation attached —\n\n${transcript(c, upTo)}`.slice(0, 5000);
  const e = createEnquiry(req, { subject, category: body.category, priority: body.priority === 'urgent' ? 'urgent' : 'normal', shared: body.shareWithColleagues !== false,
    message, contextType: related?.entity || null, contextId: related?.ref || null, market: body.market || undefined });
  const row = get('SELECT id, ref, status, due_first_response FROM enquiries WHERE ref = ?', e.ref);
  tx(() => {
    run('UPDATE enquiries SET assistant_conversation_id = ? WHERE id = ?', c.id, row.id);
    run('UPDATE assistant_conversations SET enquiry_id = ? WHERE id = ?', row.id, c.id);
    run("UPDATE assistant_messages SET review_status = COALESCE(review_status, 'needs_review') WHERE conversation_id = ? AND role = 'answer'", c.id);
  });
  return { enquiry: { ref: row.ref, status: row.status, firstResponseDueAt: row.due_first_response, to: `/enquiries/${row.ref}` } };
}

// ───────── admin log (§5, assistant.review) ─────────
const COMMERCIAL_LOOKUP = l => l.name === 'list_price_notices' || (l.name === 'get_kpis');
function isCommercialAnswer(m) {
  const asked = parseJson(m.asked_as_json, {});
  const a = parseJson(m.answer_json, {});
  return !!asked.commercial && (parseJson(m.lookups_json, []).some(COMMERCIAL_LOOKUP) && /€/.test(JSON.stringify(a.blocks || [])));
}
function reviewOut(r) {
  if (!r) return null;
  return { status: r.verdict, verdict: r.verdict, cause: r.cause, correctedText: r.corrected_text, sources: parseJson(r.sources_json, []), tellUser: !!r.tell_user, reuse: !!r.reuse,
    note: r.note, reviewedBy: r.first_name ? `${r.first_name} ${r.last_name}` : null, reviewedAt: r.reviewed_at };
}

function logWhere(req) {
  const q = req.query; const parts = ["m.role = 'answer'"]; const params = [];
  const from = q.from || new Date(Date.parse(`${today()}T00:00:00Z`) - 30 * 864e5).toISOString().slice(0, 10);
  parts.push('m.created_at >= ?'); params.push(from);
  if (q.to) { parts.push('m.created_at < ?'); params.push(`${q.to}T23:59:59.999Z`); }
  if (q.outcome) { parts.push('m.outcome = ?'); params.push(q.outcome); }
  if (q.feedback === 'up' || q.feedback === 'down') { parts.push('f.rating = ?'); params.push(q.feedback); }
  if (q.feedback === 'none') parts.push('f.rating IS NULL');
  if (q.review === 'needs_review' || !q.review) parts.push("m.review_status = 'needs_review' AND r.verdict IS NULL");
  if (q.review === 'reviewed') parts.push('r.verdict IS NOT NULL');
  if (q.org === 'circle_k' || q.org === 'circlek') parts.push("u.org <> 'zeus'");
  if (q.org === 'zeus') parts.push("u.org = 'zeus'");
  if (q.market) { parts.push('m.asked_as_json LIKE ?'); params.push(`%"${q.market}"%`); }
  if (q.engine) { parts.push('m.engine = ?'); params.push(q.engine === 'builtin' ? 'builtin' : q.engine); }
  if (q.q) { parts.push('(qm.text LIKE ? OR m.answer_json LIKE ?)'); params.push(`%${q.q}%`, `%${q.q}%`); }
  return { sql: parts.join(' AND '), params };
}
const LOG_FROM = `FROM assistant_messages m JOIN assistant_conversations c ON c.id = m.conversation_id JOIN users u ON u.id = c.user_id
  LEFT JOIN assistant_messages qm ON qm.id = (SELECT MAX(id) FROM assistant_messages WHERE conversation_id = m.conversation_id AND role = 'question' AND id < m.id)
  LEFT JOIN assistant_feedback f ON f.message_id = m.id LEFT JOIN assistant_reviews r ON r.message_id = m.id LEFT JOIN enquiries e ON e.id = c.enquiry_id`;

export function logList(req) {
  const w = logWhere(req);
  const page = Math.max(1, +req.query.page || 1); const pageSize = Math.min(200, +req.query.pageSize || 50);
  const total = get(`SELECT COUNT(*) n ${LOG_FROM} WHERE ${w.sql}`, ...w.params).n;
  const items = all(`SELECT m.*, qm.text question, u.id user_id, u.first_name, u.last_name, u.role user_role, u.org user_org, f.rating, f.reason, r.verdict, e.ref enquiry_ref, c.context_entity, c.context_ref
    ${LOG_FROM} WHERE ${w.sql} ORDER BY m.created_at ${req.query.sort === 'at:asc' ? 'ASC' : 'DESC'}, m.id DESC LIMIT ? OFFSET ?`, ...w.params, pageSize, (page - 1) * pageSize)
    .map(m => ({ id: sid(m.id), at: m.created_at, user: { id: m.user_id, name: `${m.first_name} ${m.last_name}`, role: ROLE_LABELS[m.user_role] || m.user_role, org: m.user_org },
      markets: parseJson(m.asked_as_json, {}).markets || [], question: m.question, context: m.context_entity ? { entity: m.context_entity, ref: m.context_ref } : null,
      outcome: m.outcome, sourceCount: (parseJson(m.answer_json, {}).sources || []).length, feedback: m.rating ? { rating: m.rating, reason: m.reason } : null,
      enquiryRef: m.enquiry_ref || null, review: m.verdict ? { status: m.verdict, verdict: m.verdict } : m.review_status === 'needs_review' ? { status: 'needs_review', verdict: null } : null,
      engine: m.engine === 'claude' ? 'claude' : 'builtin' }));
  // summary over the same period, ignoring the review/outcome/feedback filters
  const sw = logWhere({ query: { from: req.query.from, to: req.query.to, org: req.query.org, market: req.query.market, engine: req.query.engine, q: req.query.q, review: 'all' } });
  const s = get(`SELECT COUNT(*) questions, SUM(m.outcome = 'answered') answered, COUNT(DISTINCT CASE WHEN c.enquiry_id IS NOT NULL THEN m.id END) handed,
      SUM(f.rating = 'down') down, SUM(m.review_status = 'needs_review' AND r.verdict IS NULL) needs ${LOG_FROM} WHERE ${sw.sql}`, ...sw.params);
  return { items, total, page, pageSize, meta: { summary: { questions: s.questions || 0, answered: s.answered || 0, handedOff: s.handed || 0, thumbsDown: s.down || 0, needsReview: s.needs || 0 } } };
}

function maskBlocks(blocks) {
  return JSON.parse(JSON.stringify(blocks).replace(/€\s?[\d.,]+\s?[MK]?/g, 'Hidden'));
}

export function logDetail(req, id) {
  const m = get("SELECT * FROM assistant_messages WHERE id = ? AND role = 'answer'", Number(id));
  if (!m) throw notFound();
  const c = get('SELECT * FROM assistant_conversations WHERE id = ?', m.conversation_id);
  const q = get("SELECT * FROM assistant_messages WHERE conversation_id = ? AND role = 'question' AND id < ? ORDER BY id DESC LIMIT 1", c.id, m.id);
  const turns = all("SELECT id FROM assistant_messages WHERE conversation_id = ? AND role = 'answer' ORDER BY id", c.id).map(x => x.id);
  const idx = turns.indexOf(m.id);
  const commercialAnswer = isCommercialAnswer(m);
  const masked = commercialAnswer && !seesCommercial(req);
  const answer = answerObject(m, c);
  if (masked) answer.blocks = maskBlocks(answer.blocks);
  const fb = get('SELECT * FROM assistant_feedback WHERE message_id = ?', m.id);
  const enq = c.enquiry_id ? get('SELECT e.ref, e.status, u.first_name, u.last_name FROM enquiries e LEFT JOIN users u ON u.id = e.assignee_id WHERE e.id = ?', c.enquiry_id) : null;
  const rv = get('SELECT r.*, u.first_name, u.last_name FROM assistant_reviews r LEFT JOIN users u ON u.id = r.reviewed_by WHERE r.message_id = ?', m.id);
  const lookups = parseJson(m.lookups_json, []);
  const timeVarying = lookups.some(l => TIME_VARYING.includes(l.name));
  return {
    id: sid(m.id), question: q?.text || '', answer, askedAs: parseJson(m.asked_as_json, {}),
    trace: { engine: m.engine === 'claude' ? 'claude' : 'builtin', durationMs: m.duration_ms, lookups: lookups.map(l => ({ name: l.name, params: l.params, rows: l.rows, error: l.error || null })), matchedPattern: m.matched_pattern },
    feedback: fb ? { rating: fb.rating, reason: fb.reason, comment: fb.comment, at: fb.created_at } : null,
    enquiry: enq ? { ref: enq.ref, status: enq.status, assignee: enq.first_name ? `${enq.first_name} ${enq.last_name}` : null, to: `/enquiries/${enq.ref}` } : null,
    conversation: { id: sid(c.id), turn: idx + 1, turns: turns.length, prevId: idx > 0 ? sid(turns[idx - 1]) : null, nextId: idx < turns.length - 1 ? sid(turns[idx + 1]) : null },
    review: reviewOut(rv), canCorrect: !masked, masked, canReuse: !timeVarying,
  };
}

/** Turn a { entity, id } (or { type, link }) reference into a full source row with title and link. */
function enrichSource(x) {
  const entity = x?.entity || x?.type; const id = x?.id ?? x?.ref;
  if (!entity || id == null) return null;
  const c = resolveContext(entity, id);
  return { entity, id: String(c?.id ?? id), ref: String(c?.id ?? id), title: x.title || c?.label || `${ENTITY_LABEL[entity] || entity} ${id}`, typeLabel: ENTITY_LABEL[entity] || 'Record', meta: x.meta || null, to: x.to || x.link || c?.link || null, available: !!(x.to || x.link || c?.link) };
}

/** Reviewer view of a whole conversation (read-only). */
export function logConversation(req, convId) {
  const c = get('SELECT * FROM assistant_conversations WHERE id = ?', Number(convId));
  if (!c) throw notFound();
  const out = conversationOut(c);
  if (!seesCommercial(req)) out.messages = out.messages.map(m => m.role === 'answer' && isCommercialAnswer(get('SELECT * FROM assistant_messages WHERE id = ?', Number(m.id))) ? { ...m, blocks: maskBlocks(m.blocks) } : m);
  const u = get('SELECT id, first_name, last_name, role FROM users WHERE id = ?', c.user_id);
  return { ...out, user: { id: u.id, name: `${u.first_name} ${u.last_name}`, role: ROLE_LABELS[u.role] || u.role } };
}

const TIME_VARYING = ['get_kpis', 'get_stock', 'list_shipments', 'list_orders', 'list_documents', 'list_complaints', 'trace', 'list_price_notices'];
const CAUSES = ['data_wrong', 'wrong_record', 'misunderstood', 'out_of_date', 'should_handoff', 'overshared', 'other'];
export function saveReview(req, id, b) {
  const m = get("SELECT * FROM assistant_messages WHERE id = ? AND role = 'answer'", Number(id));
  if (!m) throw notFound();
  if (isCommercialAnswer(m) && !seesCommercial(req)) throw forbidden('Commercial answer. Review by an account manager.');
  const errors = {};
  if (!['correct', 'partly_correct', 'incorrect'].includes(b.verdict)) errors.verdict = 'Choose a verdict.';
  if (b.verdict !== 'correct' && !CAUSES.includes(b.cause)) errors.cause = 'Choose a cause.';
  const needText = b.verdict !== 'correct' && b.cause !== 'should_handoff';
  if (needText && !String(b.correctedText || '').trim()) errors.correctedText = 'Write the corrected answer.';
  const srcs = (Array.isArray(b.sources) ? b.sources : []).map(enrichSource).filter(Boolean);
  const linkInText = /\]\((\/[^)]+)\)|(^|\s)\/(catalogue|documents|supply-chain|manufacturing|compliance|commercial|complaints|reports)\//.test(b.correctedText || '');
  if (needText && !srcs.length && !linkInText) errors.correctedText = 'Add at least one source.';
  if (Object.keys(errors).length) throw badRequest('Some fields are not valid.', errors);
  if (b.reuse && parseJson(m.lookups_json, []).some(l => TIME_VARYING.includes(l.name))) b = { ...b, reuse: false };
  const at = clockNow();
  const c = get('SELECT * FROM assistant_conversations WHERE id = ?', m.conversation_id);
  const before = get('SELECT * FROM assistant_reviews WHERE message_id = ?', m.id);
  const row = { verdict: b.verdict, cause: b.verdict === 'correct' ? null : b.cause, corrected_text: b.correctedText ? String(b.correctedText).slice(0, 4000) : null,
    sources_json: JSON.stringify(srcs), tell_user: b.tellUser ? 1 : 0, reuse: b.reuse ? 1 : 0, note: b.note ? String(b.note).slice(0, 1000) : null, reviewed_by: req.user.id, reviewed_at: at };
  tx(() => {
    if (before) run(`UPDATE assistant_reviews SET ${Object.keys(row).map(k => `${k} = ?`).join(', ')} WHERE message_id = ?`, ...Object.values(row), m.id);
    else insert('assistant_reviews', { message_id: m.id, ...row });
    run('UPDATE assistant_messages SET review_status = ? WHERE id = ?', b.verdict, m.id);
    if (b.reuse) {
      const q = get("SELECT text FROM assistant_messages WHERE conversation_id = ? AND role = 'question' AND id < ? ORDER BY id DESC LIMIT 1", c.id, m.id);
      const asked = parseJson(m.asked_as_json, {});
      const key = `${get('SELECT role FROM users WHERE id = ?', c.user_id).role}|${(asked.markets || []).slice().sort().join(',')}|${asked.commercial ? 'c' : ''}`;
      const text = b.verdict === 'correct' ? (parseJson(m.answer_json, {}).blocks || []).filter(x => x.type === 'text').map(x => x.markdown).join('\n\n') : row.corrected_text;
      const sources = b.verdict === 'correct' ? (parseJson(m.answer_json, {}).sources || []).map(s => ({ type: s.entity, id: s.id, title: s.title, link: s.to, subtitle: s.meta })) : srcs;
      if (q && text) run(`INSERT INTO assistant_approved_answers (question_norm, access_key, text, sources_json, source_message_id, created_by, created_at) VALUES (?,?,?,?,?,?,?)
        ON CONFLICT(question_norm, access_key) DO UPDATE SET text = excluded.text, sources_json = excluded.sources_json, source_message_id = excluded.source_message_id, created_by = excluded.created_by, created_at = excluded.created_at`,
      normQ(q.text), key, text, JSON.stringify(sources), m.id, req.user.id, at);
    }
  });
  audit(req, before ? 'update' : 'create', 'assistant_review', m.id, `Assistant answer ${m.id} reviewed: ${b.verdict}`, before, row);
  if (b.tellUser && row.corrected_text) {
    const q = get("SELECT text FROM assistant_messages WHERE conversation_id = ? AND role = 'question' AND id < ? ORDER BY id DESC LIMIT 1", c.id, m.id);
    notify([c.user_id], { type: 'assistant_correction', group: 'general', title: 'Zeus corrected an answer you were given', detail: (q?.text || '').slice(0, 80), link: `/assistant/${c.id}`, entity: 'assistant_message', entityId: m.id, dedupeKey: `assistant:${m.id}:correction:${at}` });
  }
  if (b.cause === 'overshared') notify(recipients({ roles: ['zeus_admin'] }), { type: 'assistant_overshare', group: 'general', title: 'Ask Zeus showed something it should not have', detail: `Answer ${m.id} marked by a reviewer`, link: `/admin/assistant-log?id=${m.id}`, entity: 'assistant_message', entityId: m.id, dedupeKey: `assistant:${m.id}:overshare` });
  return reviewOut(get('SELECT r.*, u.first_name, u.last_name FROM assistant_reviews r LEFT JOIN users u ON u.id = r.reviewed_by WHERE r.message_id = ?', m.id));
}
