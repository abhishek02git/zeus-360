// Ask Zeus panel (spec 3.1–3.16), top-bar entry button, contextual button (2.4) and the shared chat view.
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { SquarePen, History, Maximize2, X, ArrowLeft } from 'lucide-react';
import { AiMark, AiAvatar } from './Mark.jsx';
import { cx, Button, IconButton, Chip, Skeleton } from '@/components/ui';
import { date } from '@/lib/format.js';
import { useAssistant } from './AssistantProvider.jsx';
import { BASE } from '@/lib/base.js';
import { AnswerBlock, QuestionBubble, SystemLine } from './Answer.jsx';
import { Composer } from './Composer.jsx';
import { HandoffForm, AppendConfirm } from './Handoff.jsx';
import { ConversationList } from './History.jsx';
import { COPY, ENTITY_LABEL, contextText, sameContext } from './shared.js';

function useMobile() {
  const [m, setM] = useState(() => typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches);
  useEffect(() => { const mq = window.matchMedia('(max-width: 767px)'); const f = () => setM(mq.matches); mq.addEventListener('change', f); return () => mq.removeEventListener('change', f); }, []);
  return m;
}

/** Middle-truncated context label, never the reference (AST-115). */
function ContextChip({ ctx, onRemove }) {
  const text = contextText(ctx);
  const inner = <span className="min-w-0 truncate" title={ctx.label ? `${text} · ${ctx.label}` : text}>{text}</span>;
  return (
    <span className="inline-flex h-6 min-w-0 max-w-full items-center gap-1 rounded-md border border-ai-100 bg-ai-50 px-2 text-caption font-medium text-ink-700">
      {ctx.to ? <Link to={ctx.to} className="min-w-0 truncate hover:text-ai-fg">{inner}</Link> : inner}
      {onRemove && <button type="button" onClick={onRemove} aria-label="Remove context" className="-mr-1 shrink-0 rounded-pill p-0.5 text-ink-500 hover:bg-canvas-alt hover:text-ink-900"><X size={12} /></button>}
    </span>
  );
}

/** The chat body: context row, messages, footer (composer or handoff). Used by the panel and the full page. */
export function Chat({ wide = false, onEscapeEmpty, mobile }) {
  const A = useAssistant();
  const { conv, context, running } = A;
  const scroller = useRef(null); const [follow, setFollow] = useState(true);
  const [append, setAppend] = useState(null);
  const empty = conv.messages.length === 0;
  const answers = conv.messages.filter(m => m.role === 'answer');
  const lastAnswer = answers[answers.length - 1];
  const lastQuestion = [...conv.messages].reverse().find(m => m.role === 'question')?.text;
  const lastAt = conv.messages.length ? conv.messages[conv.messages.length - 1].createdAt : null;
  const old = !running && lastAt && Date.now() - new Date(lastAt).getTime() > 86400_000;
  const changed = !empty && conv.context && A.routeCtx && !sameContext(conv.context, A.routeCtx) ? A.routeCtx : null;

  // Scroll the new question to the top; follow the stream while near the bottom (AST-130, 131).
  const qCount = conv.messages.filter(m => m.role === 'question').length;
  const lastQKey = [...conv.messages].reverse().find(m => m.role === 'question')?.key;
  useLayoutEffect(() => {
    const el = scroller.current; if (!el || !lastQKey) return;
    const q = el.querySelector(`[data-q="${lastQKey}"]`);
    if (q && running) el.scrollTop = q.offsetTop - 16; else el.scrollTop = el.scrollHeight;
    setFollow(true);
  }, [qCount, conv.key]); // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    const el = scroller.current; if (!el || !follow || !running) return;
    const q = el.querySelector(`[data-q="${lastQKey}"]`);
    const qTop = q ? q.offsetTop - 16 : Infinity;
    el.scrollTop = Math.min(el.scrollHeight - el.clientHeight, qTop);
  });
  // A system line (handoff, append) scrolls into view.
  const lastRole = conv.messages[conv.messages.length - 1]?.role;
  useEffect(() => { if (lastRole === 'system' && scroller.current) scroller.current.scrollTop = scroller.current.scrollHeight; }, [conv.messages.length, lastRole]);
  const onScroll = () => { const el = scroller.current; setFollow(el.scrollHeight - el.clientHeight - el.scrollTop < 80); };

  const handoffFor = a => {
    if (!conv.id) { window.location.assign(`${BASE}/enquiries/new?subject=${encodeURIComponent((a?.question || '').slice(0, 150))}`); return; }
    if (conv.enquiry?.ref) { setAppend(a?.id ? a : lastAnswer); return; }
    A.setHandoff({ answer: a || lastAnswer });
  };
  const rephrase = text => { A.setDraft(text || ''); setTimeout(() => A.composerRef.current?.focus(), 0); };

  let lastDay = null;
  return (
    <>
      {context && (
        <div className={cx('flex h-9 shrink-0 items-center gap-2 border-b border-line bg-canvas', wide ? 'px-6' : 'px-4')}>
          <span className="text-caption text-ink-500">About</span>
          <ContextChip ctx={context} onRemove={A.removeContext} />
        </div>
      )}
      <div ref={scroller} onScroll={onScroll} role="log" aria-live="off" aria-label="Conversation"
        className={cx('relative min-h-0 flex-1 overflow-y-auto py-4', wide ? 'px-6' : 'px-4')}>
        <div className={cx(wide && 'mx-auto max-w-[760px]')}>
          {A.showPrivacy && (
            <div className="mb-4 rounded-md bg-canvas px-3 py-2 text-small text-ink-700">
              <p>{COPY.privacy}</p>
              <Button variant="secondary" size="sm" className="mt-2" onClick={A.dismissPrivacy}>OK</Button>
            </div>
          )}
          {conv.loading && <div className="space-y-3"><Skeleton className="ml-auto h-10 w-2/3" /><Skeleton className="h-24" /></div>}
          {conv.loadError && <p className="text-small text-ink-500">This conversation could not be loaded.</p>}
          {empty && !conv.loading && <Greeting />}
          <div className="space-y-5">
            {conv.messages.map(m => {
              const day = m.role === 'question' && m.createdAt ? date(m.createdAt) : null;
              const dayLine = day && lastDay && day !== lastDay ? <p className="text-center text-caption text-ink-500">{day}</p> : null;
              if (day) lastDay = day;
              return (
                <Fragment key={m.key}>
                  {dayLine}
                  {m.role === 'question' && <QuestionBubble m={m} />}
                  {m.role === 'system' && <SystemLine m={m} />}
                  {m.role === 'answer' && (
                    <AnswerBlock a={m} latest={m === lastAnswer} wide={wide} canHandoff={A.canHandoff} isZeus={A.isZeus} enquiryRef={conv.enquiry?.ref}
                      onFollowUp={A.ask} onHandoff={handoffFor} onRephrase={rephrase} onRetry={A.ask}
                      onFeedback={(id, fb) => A.updateAnswer(id, { feedback: fb })} />
                  )}
                </Fragment>
              );
            })}
          </div>
        </div>
      </div>
      <div className="relative shrink-0">
        {!follow && running && (
          <button type="button" onClick={() => { const el = scroller.current; el.scrollTop = el.scrollHeight; setFollow(true); }}
            className="absolute -top-12 left-1/2 h-8 -translate-x-1/2 rounded-pill border border-line bg-surface px-3 text-small text-ink-700 shadow-raised">Jump to latest</button>
        )}
        {(changed || old) && !A.handoff && (
          <div className={cx('border-t border-line px-4 py-2 text-small text-ink-500', wide && 'px-6')}>
            {changed
              ? <>You are now on {changed.ref}. <button type="button" className="link" onClick={() => A.newChat(changed)}>Ask about this instead</button></>
              : COPY.old}
          </div>
        )}
      </div>
      {A.handoff
        ? <div className={cx('flex max-h-[70%] min-h-0 shrink-0 flex-col', wide && 'mx-auto w-full max-w-[760px]')}><HandoffForm conv={conv} answer={A.handoff.answer} onDone={A.handedOff} onCancel={() => A.setHandoff(null)} /></div>
        : (
          <div className={cx('shrink-0', wide && 'mx-auto w-full max-w-[808px]')}>
            <Composer value={A.draft} onChange={A.setDraft} onSend={A.ask} onStop={A.stop} running={!!running} inputRef={A.composerRef}
              lastQuestion={lastQuestion} onEscapeEmpty={onEscapeEmpty} isZeus={A.isZeus || !A.canHandoff} mobile={mobile}
              onTalk={() => handoffFor(lastAnswer)} />
          </div>
        )}
      <AppendConfirm conv={conv} answer={append} onClose={() => setAppend(null)} onDone={A.handedOff} />
    </>
  );
}

function Greeting() {
  const A = useAssistant(); const s = A.suggestions;
  const prompts = (s.data?.prompts || []).slice(0, 4);
  return (
    <div className="mb-2">
      <div className="-mx-1 mb-4 rounded-lg bg-ai-soft px-4 py-4">
        <AiAvatar size={32} />
        <h2 className="mt-3 text-section text-ink-900">Ask about your packaging programme</h2>
        <p className="mt-1 text-small text-ink-700">Answers come from portal data you have access to, with links to the records used.</p>
      </div>
      {(s.isLoading || prompts.length > 0) && <p className="mb-1 mt-5 text-overline uppercase text-ink-500">Try asking</p>}
      {s.isLoading && <div className="space-y-1">{[0, 1, 2, 3].map(i => <Skeleton key={i} className="h-10" />)}</div>}
      {prompts.length > 0 && (
        <ul>
          {prompts.map(p => (
            <li key={p.text} className="border-b border-line-soft last:border-0">
              <button type="button" onClick={() => A.ask(p.text)} className="group flex min-h-10 w-full items-center gap-2 rounded-md px-3 py-2 text-left text-body text-ink-900 hover:bg-ai-50 hover:text-ai-fg"><AiMark size={14} className="shrink-0 opacity-70 group-hover:opacity-100" />{p.text}</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Docked side panel (desktop) or full-screen sheet (below md). */
/** Mobile sheet (AST-240..243): scroll lock, focus trap, keep above the on-screen keyboard. */
function useSheet(active, ref) {
  const [vv, setVv] = useState(null);
  useEffect(() => {
    if (!active) return;
    const prev = document.body.style.overflow; document.body.style.overflow = 'hidden';
    const trap = e => {
      if (e.key !== 'Tab' || !ref.current) return;
      const f = [...ref.current.querySelectorAll('button:not([disabled]), [href], input:not([disabled]), select, textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')].filter(x => x.offsetParent !== null);
      if (!f.length) return;
      if (!ref.current.contains(document.activeElement)) { e.preventDefault(); f[0].focus(); return; }
      if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    };
    document.addEventListener('keydown', trap);
    const v = window.visualViewport;
    const onVv = () => setVv(v ? { h: v.height, top: v.offsetTop } : null);
    v?.addEventListener('resize', onVv); v?.addEventListener('scroll', onVv); onVv();
    return () => { document.body.style.overflow = prev; document.removeEventListener('keydown', trap); v?.removeEventListener('resize', onVv); v?.removeEventListener('scroll', onVv); setVv(null); };
  }, [active, ref]);
  return vv;
}

export function AssistantPanel() {
  const A = useAssistant(); const navigate = useNavigate(); const mobile = useMobile();
  const ref = useRef(null);
  const vv = useSheet(mobile && A.enabled && A.open && !A.fullPage, ref);
  if (!A.enabled || !A.open || A.fullPage) return null;
  const history = A.view === 'history';
  const close = () => A.setOpen(false);
  const onKeyDown = e => {
    if (e.key !== 'Escape') return;
    if (A.handoff) { A.setHandoff(null); return; }
    if (history) { A.setView('chat'); return; }
    if (e.target.id === 'ask-zeus-input' && e.target.value) return;
    close();
  };
  return (
    <aside id="ask-zeus-panel" ref={ref} onKeyDown={onKeyDown}
      onClick={mobile ? e => { if (e.target.closest?.('a[href]')) close(); } : undefined}
      style={mobile && vv ? { top: vv.top, height: vv.h, bottom: 'auto' } : undefined}
      {...(mobile ? { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Ask Zeus' } : { role: 'complementary', 'aria-label': 'Ask Zeus' })}
      className={cx('no-print fixed flex flex-col bg-surface',
        mobile ? 'inset-0 z-50 h-[100dvh]' : 'bottom-0 right-0 top-14 z-30 w-[400px] border-l border-line shadow-overlay motion-safe:animate-slide-in xl:shadow-none')}>
      <div className="h-[3px] shrink-0 bg-ai" aria-hidden />
      <div className={cx('flex shrink-0 items-center gap-1 border-b border-line px-3', mobile ? 'h-14' : 'h-12')}>
        {history && <IconButton icon={ArrowLeft} label="Back to chat" size={32} onClick={() => A.setView('chat')} />}
        {mobile && !history && <IconButton icon={ArrowLeft} label="Close" size={44} onClick={close} />}
        <h2 className="ml-1 flex flex-1 items-center gap-2 text-section text-ink-900">{!history && <AiMark size={18} />}{history ? 'History' : 'Ask Zeus'}</h2>
        {!history && <IconButton icon={SquarePen} label="New chat" size={mobile ? 44 : 32} disabled={!A.conv.messages.length} className="disabled:opacity-40 disabled:hover:bg-transparent" onClick={() => A.newChat()} />}
        <IconButton icon={History} label="History" size={mobile ? 44 : 32} aria-pressed={history} className={history ? 'bg-canvas-alt text-ink-900' : ''} onClick={() => A.setView(history ? 'chat' : 'history')} />
        {!mobile && <IconButton icon={Maximize2} label="Open full page" size={32} onClick={() => { A.setOpen(false); navigate(`/assistant${A.conv.id ? `/${A.conv.id}` : ''}`); }} />}
        {!mobile && <IconButton icon={X} label="Close" size={32} onClick={close} />}
      </div>
      {history
        ? <ConversationList className="flex-1" currentId={A.conv.id} onOpen={id => A.openConversation(id)} onDeleted={id => { if (String(id) === String(A.conv.id)) A.newChat(); }} />
        : <Chat onEscapeEmpty={close} mobile={mobile} />}
      <p className="sr-only" role="status" aria-live="polite">{A.announce}</p>
    </aside>
  );
}

/** Top-bar entry (design change: primary entry beside global search; replaces the floating launcher). */
export function TopBarAskButton() {
  const A = useAssistant();
  if (!A?.enabled || A.fullPage) return null;
  return (
    <button id="ask-zeus-topbar" type="button" aria-pressed={A.open} onClick={e => A.setOpen(o => !o, e.currentTarget)}
      aria-label={A.dot ? 'Ask Zeus, new answer' : 'Ask Zeus'} title="Ask Zeus (Ctrl + .)"
      className={cx('relative inline-flex h-9 shrink-0 items-center rounded-md bg-ai p-px text-small font-medium text-ink-900 transition-shadow hover:shadow-focus-ai',
        A.open && 'shadow-focus-ai')}>
      <span className={cx('inline-flex h-full items-center gap-1.5 rounded-[7px] px-3', A.open ? 'bg-ai-soft' : 'bg-surface hover:bg-ai-soft')}>
        <AiMark size={16} /><span className="hidden sm:inline">Ask Zeus</span>
      </span>
      {A.dot && <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-pill bg-ai-orange ring-2 ring-surface" aria-hidden />}
    </button>
  );
}

/** "Ask about this <type>" tertiary page-header action (AST-041, 042). */
export function AskAboutButton({ entity, refId, label, to, noun }) {
  const A = useAssistant(); const loc = useLocation();
  if (!A?.enabled) return null;
  return (
    <Button variant="tertiary" onClick={e => A.askAbout({ entity, ref: String(refId), label, to: to || loc.pathname }, e.currentTarget)}>
      Ask about this {noun || (ENTITY_LABEL[entity] || 'record').toLowerCase()}
    </Button>
  );
}
