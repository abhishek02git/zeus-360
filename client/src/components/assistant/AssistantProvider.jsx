// Ask Zeus state (spec 2.1, 3, 7): panel open state, the active conversation, the stream reader, handoff and history view.
// Kept in AppShell so it survives navigation; open state and conversation ID persist in localStorage (AST-015).
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api.js';
import { useAuth } from '@/lib/auth.jsx';
import { askStream, routeContext, pageFilters, sameContext, STATUS_DEFAULT } from './shared.js';

const Ctx = createContext(null);
export const useAssistant = () => useContext(Ctx);

const STORE = 'zeus360.assistant';
const readStore = () => { try { return JSON.parse(localStorage.getItem(STORE) || '{}'); } catch { return {}; } };
let seq = 0;
const key = p => `${p}${Date.now().toString(36)}${(seq++).toString(36)}`;
const emptyConv = (context = null) => ({ key: key('c'), id: null, title: null, context, contextSet: !!context, createdAt: null, enquiry: null, messages: [], loading: false });
const sleep = ms => new Promise(r => setTimeout(r, ms));

/** Turn a loaded conversation into local state, adding handoff system lines (AST-190). */
function fromServer(c) {
  const messages = []; const seen = new Set();
  for (const m of c.messages || []) {
    messages.push({ ...m, key: m.id });
    if (m.role === 'answer' && m.enquiry?.ref && !seen.has(m.enquiry.ref)) { seen.add(m.enquiry.ref); messages.push({ role: 'system', key: `s-${m.id}`, kind: 'handoff', enquiry: m.enquiry }); }
  }
  if (c.enquiry?.ref && !seen.has(c.enquiry.ref)) messages.push({ role: 'system', key: `s-${c.id}`, kind: 'handoff', enquiry: c.enquiry });
  return { key: c.id, id: c.id, title: c.title, context: c.context || null, contextSet: true, createdAt: c.createdAt, enquiry: c.enquiry || null, messages, loading: false };
}

export function AssistantProvider({ children }) {
  const { user, status } = useAuth();
  const loc = useLocation(); const qc = useQueryClient();
  const stored = useRef(readStore()).current;
  const [open, setOpenState] = useState(!!stored.open);
  const [conv, setConv] = useState(() => ({ ...emptyConv(), id: stored.conversationId || null, loading: !!stored.conversationId }));
  const [running, setRunning] = useState(null); // { convKey, answerKey }
  const [dot, setDot] = useState(false);
  const [view, setView] = useState('chat');
  const [handoff, setHandoff] = useState(null); // { upToMessageId, draft }
  const [announce, setAnnounce] = useState('');
  const [drafts, setDrafts] = useState({});
  const [privacyDismissed, setPrivacyDismissed] = useState(false);
  const abortRef = useRef(null); const openRef = useRef(open); const composerRef = useRef(null); const openerRef = useRef(null);
  openRef.current = open;

  const fullPage = loc.pathname === '/assistant' || loc.pathname.startsWith('/assistant/');
  const config = useQuery({ queryKey: ['assistant', 'config'], queryFn: () => api('/assistant/config'), staleTime: 300_000, enabled: status === 'in', retry: 1 });
  const cfg = config.data || {};
  const enabled = status === 'in' && cfg.enabled !== false && !config.isLoading;
  const isZeus = user?.org === 'zeus';
  const canHandoff = cfg.canHandoff ?? !isZeus;

  useEffect(() => { try { localStorage.setItem(STORE, JSON.stringify({ open, conversationId: conv.id })); } catch { /* ignore */ } }, [open, conv.id]);

  // Restore the stored conversation once.
  useEffect(() => {
    if (status !== 'in' || !stored.conversationId) return;
    api(`/assistant/conversations/${encodeURIComponent(stored.conversationId)}`)
      .then(c => setConv(fromServer(c)))
      .catch(() => setConv(emptyConv()));
  }, [status]); // eslint-disable-line react-hooks/exhaustive-deps

  // Automatic context for an empty conversation (AST-043).
  const routeCtx = useMemo(() => routeContext(loc.pathname), [loc.pathname]);
  const filters = useMemo(() => pageFilters(loc.search), [loc.search]);
  const empty = conv.messages.length === 0;
  const hintCtx = empty ? (conv.contextSet ? conv.context : routeCtx) : conv.context;
  const sugg = useQuery({
    queryKey: ['assistant', 'suggestions', loc.pathname, hintCtx?.entity, hintCtx?.ref, filters.market],
    queryFn: () => api('/assistant/suggestions', { query: { route: loc.pathname, entity: hintCtx?.entity, ref: hintCtx?.ref, market: filters.market } }),
    enabled: enabled && (open || fullPage) && empty && !conv.loading, staleTime: 60_000, retry: false,
  });
  const context = useMemo(() => {
    if (!empty) return conv.context;
    if (conv.contextSet) return conv.context && { ...conv.context, ...(sameContext(sugg.data?.context, conv.context) ? { label: conv.context.label || sugg.data.context.label, id: sugg.data.context.id } : {}) };
    if (!routeCtx) return null;
    const s = sugg.data?.context;
    if (sugg.isSuccess && !s) return null; // route has no record the user can open
    return sameContext(s, routeCtx) ? { ...routeCtx, ...s } : routeCtx;
  }, [empty, conv.context, conv.contextSet, routeCtx, sugg.data, sugg.isSuccess]);

  const convRef = useRef(conv); convRef.current = conv;
  const ctxRef = useRef(null); ctxRef.current = context;
  const setOpen = useCallback((v, opener) => {
    setOpenState(prev => {
      const next = typeof v === 'function' ? v(prev) : v;
      if (next && !prev) { openerRef.current = opener || document.activeElement; setDot(false); setTimeout(() => composerRef.current?.focus(), 30); }
      if (!next && prev) setTimeout(() => {
        const o = openerRef.current;
        (o && document.body.contains(o) ? o : document.getElementById('ask-zeus-topbar'))?.focus?.();
      }, 0);
      return next;
    });
  }, []);

  // Ctrl + . / Cmd + . toggles from anywhere (AST-013, AST-502).
  useEffect(() => {
    if (!enabled || fullPage) return;
    const onKey = e => {
      if ((e.ctrlKey || e.metaKey) && e.key === '.') {
        e.preventDefault();
        if (openRef.current && !document.getElementById('ask-zeus-panel')?.contains(document.activeElement)) composerRef.current?.focus();
        else setOpen(o => !o);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [enabled, fullPage, setOpen]);

  const patchAnswer = useCallback((convKey, answerKey, fn) => setConv(c => c.key !== convKey ? c : { ...c, messages: c.messages.map(m => m.key === answerKey ? fn(m) : m) }), []);

  const ask = useCallback(async (raw) => {
    const text = String(raw || '').trim();
    if (!text || running) return;
    const c = convRef.current; const ctx = c.messages.length ? c.context : ctxRef.current;
    const qKey = key('q'); const aKey = key('a'); const now = new Date().toISOString();
    setView('chat'); setHandoff(null);
    setDrafts(d => ({ ...d, [c.key]: '' }));
    setConv(x => x.key !== c.key ? x : { ...x, context: ctx, contextSet: true, messages: [...x.messages,
      { role: 'question', key: qKey, text, createdAt: now },
      { role: 'answer', key: aKey, pending: true, statusText: STATUS_DEFAULT, blocks: [], outcome: null, question: text, createdAt: now }] });
    setAnnounce(STATUS_DEFAULT);
    const ctrl = new AbortController(); abortRef.current = ctrl;
    setRunning({ convKey: c.key, answerKey: aKey });
    let statusAt = Date.now(); let firstContent = true;
    const hold = async () => { if (firstContent) { firstContent = false; const w = 400 - (Date.now() - statusAt); if (w > 0) await sleep(w); } };
    const fail = err => patchAnswer(c.key, aKey, m => ({ ...m, pending: false, outcome: 'error', error: err }));
    let ended = false;
    try {
      await askStream({ conversationId: c.id, text, context: ctx ? { entity: ctx.entity, ref: ctx.ref } : null, page: { route: loc.pathname, filters } }, {
        signal: ctrl.signal,
        onEvent: async (name, d) => {
          if (name === 'start') {
            setConv(x => x.key !== c.key ? x : { ...x, id: d.conversationId || x.id, title: x.title || d.title,
              messages: x.messages.map(m => m.key === qKey ? { ...m, id: d.questionId } : m.key === aKey ? { ...m, id: d.answerId } : m) });
            qc.invalidateQueries({ queryKey: ['assistant', 'conversations'] });
          } else if (name === 'status') {
            statusAt = Date.now();
            patchAnswer(c.key, aKey, m => ({ ...m, statusText: d.text || STATUS_DEFAULT }));
            setAnnounce(d.text || STATUS_DEFAULT);
          } else if (name === 'text') {
            await hold();
            patchAnswer(c.key, aKey, m => {
              const blocks = [...m.blocks]; const i = d.block ?? 0;
              blocks[i] = blocks[i]?.type === 'text' ? { ...blocks[i], markdown: blocks[i].markdown + (d.delta || '') } : { type: 'text', markdown: d.delta || '' };
              return { ...m, blocks, streaming: true };
            });
          } else if (name === 'block') {
            await hold();
            patchAnswer(c.key, aKey, m => { const blocks = [...m.blocks]; blocks[d.block ?? blocks.length] = d.value; return { ...m, blocks, streaming: true }; });
          } else if (name === 'done') {
            await hold(); ended = true;
            let a = { ...d, key: aKey, question: text, pending: false };
            if (a.outcome === 'answered' && !(a.sources || []).length) a = { ...a, outcome: 'no_answer', blocks: [] }; // AST-002
            patchAnswer(c.key, aKey, () => a);
            if (d.conversationId) setConv(x => x.key !== c.key ? x : { ...x, id: x.id || d.conversationId });
            setAnnounce(a.outcome === 'answered' ? `Answer ready, ${a.sources.length} ${a.sources.length === 1 ? 'source' : 'sources'}.` : 'Answer ready.');
            if (!openRef.current && !/^\/(assistant|enquiries)\/?$/.test(window.location.pathname) && !window.location.pathname.startsWith('/assistant/')) setDot(true);
            qc.invalidateQueries({ queryKey: ['assistant', 'conversations'] });
          } else if (name === 'error') {
            ended = true;
            fail({ code: d.code, requestId: d.requestId, retryable: d.retryable, retryAt: d.retryAt });
          }
        },
      });
      if (!ended) fail({ code: 'stream_ended' });
    } catch (e) {
      if (e.name === 'AbortError') {
        patchAnswer(c.key, aKey, m => ({ ...m, pending: false, outcome: 'stopped' }));
        setAnnounce('Stopped.');
      } else {
        fail({ code: e.code || (e.http === 429 ? 'rate_limited' : 'network'), requestId: e.requestId, retryAt: e.retryAt });
      }
    } finally {
      abortRef.current = null; setRunning(null);
    }
  }, [running, loc.pathname, filters, patchAnswer, qc]);

  const stop = useCallback(() => abortRef.current?.abort(), []);

  const newChat = useCallback((ctx = null) => {
    const c = emptyConv(ctx); convRef.current = c; ctxRef.current = ctx; setConv(c); setView('chat'); setHandoff(null);
  }, []);

  /** Contextual "Ask about this" (AST-042). */
  const askAbout = useCallback((ctx, opener) => { newChat(ctx); setOpen(true, opener); setTimeout(() => composerRef.current?.focus(), 60); }, [newChat, setOpen]);

  const openConversation = useCallback(async id => {
    setView('chat'); setHandoff(null);
    setConv({ ...emptyConv(), id, key: id, loading: true });
    try { const c = await api(`/assistant/conversations/${encodeURIComponent(id)}`); setConv(fromServer(c)); }
    catch (e) { setConv({ ...emptyConv(), loadError: e }); }
  }, []);

  const removeContext = useCallback(async () => {
    setConv(c => ({ ...c, context: null, contextSet: true }));
    if (conv.id && conv.messages.length) api(`/assistant/conversations/${encodeURIComponent(conv.id)}`, { method: 'PATCH', body: { context: null } }).catch(() => {});
  }, [conv.id, conv.messages.length]);

  const updateAnswer = useCallback((answerId, patch) => setConv(c => ({ ...c, messages: c.messages.map(m => m.role === 'answer' && (m.id === answerId || m.key === answerId) ? { ...m, ...patch } : m) })), []);

  const handedOff = useCallback(({ enquiry, urgent, upToMessageId, appended }) => {
    setConv(c => {
      const messages = c.messages.map(m => m.id === upToMessageId ? { ...m, enquiry } : m);
      return { ...c, enquiry, messages: [...messages, { role: 'system', key: key('s'), kind: appended ? 'appended' : 'handoff', enquiry, urgent }] };
    });
    setHandoff(null);
    qc.invalidateQueries({ queryKey: ['assistant', 'conversations'] });
    qc.invalidateQueries({ queryKey: ['enquiries'] });
  }, [qc]);

  const dismissPrivacy = useCallback(() => {
    setPrivacyDismissed(true);
    api('/assistant/privacy-note/seen', { method: 'POST' }).then(() => qc.setQueryData(['assistant', 'config'], x => x && { ...x, privacyNoteSeen: true })).catch(() => {});
  }, [qc]);

  const value = {
    enabled, cfg, isZeus, canHandoff, open, setOpen, fullPage, conv, context, routeCtx, suggestions: sugg, running, ask, stop, newChat, askAbout,
    openConversation, removeContext, updateAnswer, dot, view, setView, handoff, setHandoff, handedOff, announce,
    draft: drafts[conv.key] || '', setDraft: v => setDrafts(d => ({ ...d, [conv.key]: v })), composerRef,
    showPrivacy: enabled && cfg.privacyNoteSeen === false && !privacyDismissed, dismissPrivacy,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
