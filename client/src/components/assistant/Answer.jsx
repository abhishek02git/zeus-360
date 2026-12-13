// Answer block (spec 3.6–3.12): status line, blocks, sources, action row, follow-ups and the non-answer states.
// Shared by the panel, the full page, the Enquiries ask box and the admin drawer (readOnly).
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ThumbsUp, ThumbsDown, Copy } from 'lucide-react';
import { cx, Button, IconButton, StatusBadge, TextLink, useToast } from '@/components/ui';
import { api } from '@/lib/api.js';
import { date, num, dateTime } from '@/lib/format.js';
import { Markdown } from './markdown.jsx';
import { AiAvatar } from './Mark.jsx';
import { COPY, answerToText, marketList, hhmm, cellText } from './shared.js';
import { linkTo } from '@/lib/links.js';

const NON_ANSWER = ['no_answer', 'restricted', 'sensitive', 'out_of_scope', 'error'];

/**
 * a: answer object (or streaming state). opts: { latest, readOnly, wide, canHandoff, isZeus, enquiryRef,
 * onFollowUp(text), onHandoff(answer), onRephrase(question), onRetry(question), onFeedback(answerId, feedback) }
 */
export function AnswerBlock({ a, latest, readOnly, wide, canHandoff = true, isZeus, enquiryRef, onFollowUp, onHandoff, onRephrase, onRetry, onFeedback }) {
  const [hl, setHl] = useState(null);
  const cite = n => { setHl({ n, t: Date.now() }); };
  const sources = a.sources || [];
  const outcome = a.outcome;
  const handoffBtn = (variant = 'secondary') => canHandoff && !readOnly && onHandoff && (
    <Button variant={variant} size={variant === 'tertiary' ? undefined : 'sm'} onClick={() => onHandoff(a)}>Send to the Zeus team</Button>);

  return (
    <div className="flex gap-3" tabIndex={-1} data-answer={a.id || a.key}>
    <AiAvatar size={24} className="mt-0.5" />
    <div className="min-w-0 flex-1 space-y-3 text-body text-ink-900">
      <h3 className="sr-only">Answer to: {a.question}</h3>
      {a.pending && !a.blocks?.length && <StatusLine text={a.statusText} />}

      {(outcome === 'answered' || outcome === 'stopped' || outcome === 'clarify' || (a.pending && a.blocks?.length > 0)) && (
        <Blocks blocks={outcome === 'clarify' ? (a.blocks || []).slice(0, 1) : a.blocks} sources={sources} onCite={outcome === 'answered' ? cite : null} wide={wide}
          className={outcome === 'stopped' ? 'text-ink-500' : undefined} />
      )}

      {outcome === 'no_answer' && <>
        <p>{COPY.noAnswer}</p>
        {sources.length > 0 && <><p>{COPY.related}</p><SourceList sources={sources.slice(0, 3)} heading={false} /></>}
        {!readOnly && <div className="flex flex-wrap items-center gap-4">{handoffBtn()}{onRephrase && <Button variant="tertiary" onClick={() => onRephrase(a.question)}>Rephrase</Button>}</div>}
      </>}
      {outcome === 'restricted' && <>
        <p>{a.restriction === 'market' || a.restriction?.type === 'market' ? COPY.market(marketList(a.markets || a.restriction?.markets)) : COPY.commercial}</p>
        {!readOnly && handoffBtn()}
      </>}
      {outcome === 'sensitive' && <><p>{COPY.sensitive}</p>{!readOnly && handoffBtn()}</>}
      {outcome === 'out_of_scope' && <p>{COPY.outOfScope}</p>}
      {outcome === 'error' && <ErrorState a={a} readOnly={readOnly} handoffBtn={handoffBtn} onRetry={onRetry} />}

      {outcome === 'stopped' && !readOnly && (
        <p className="text-center text-caption text-ink-500">Stopped. {onRetry && <button type="button" className="link" onClick={() => onRetry(a.question)}>Ask again</button>}</p>
      )}

      {outcome === 'answered' && sources.length > 0 && <SourceList sources={sources} highlight={hl} />}

      {!a.pending && !readOnly && (outcome === 'answered' || outcome === 'out_of_scope' || outcome === 'clarify') && (
        <ActionRow a={a} feedback={outcome === 'answered'} canHandoff={canHandoff} isZeus={isZeus} enquiryRef={enquiryRef} onHandoff={onHandoff} onFeedback={onFeedback} />
      )}

      {a.correction && <Correction c={a.correction} />}

      {latest && !a.pending && !readOnly && (outcome === 'answered' || outcome === 'clarify') && a.followUps?.length > 0 && onFollowUp && (
        <div className="flex flex-wrap gap-2">
          {a.followUps.slice(0, 3).map(f => (
            <button key={f} type="button" onClick={() => onFollowUp(f)}
              className="h-8 max-w-full truncate rounded-pill border border-ai-100 bg-surface px-3 text-small text-ink-700 hover:border-ai-purple hover:bg-ai-50 hover:text-ai-fg">{f}</button>
          ))}
        </div>
      )}
    </div>
    </div>
  );
}

export const isNonAnswer = o => NON_ANSWER.includes(o);

function StatusLine({ text }) {
  return (
    <p className="flex items-center gap-2 text-small text-ink-500">
      <span className="ai-text font-medium motion-safe:animate-pulse">{text || 'Checking portal data…'}</span>
    </p>
  );
}

function ErrorState({ a, readOnly, handoffBtn, onRetry }) {
  const e = a.error || {};
  if (e.code === 'rate_limited') return <><p>{COPY.rate(e.retryAt ? hhmm(e.retryAt) : 'an hour')}</p>{!readOnly && handoffBtn()}</>;
  return (
    <div role="alert" className="space-y-1">
      <p className="text-danger-fg">{COPY.error}</p>
      {(e.requestId || a.requestId) && <p className="text-caption text-ink-500">Reference: {e.requestId || a.requestId}</p>}
      {!readOnly && (
        <div className="flex flex-wrap items-center gap-4 pt-2">
          {onRetry && <Button variant="secondary" size="sm" onClick={() => onRetry(a.question)}>Try again</Button>}
          {handoffBtn('tertiary')}
        </div>
      )}
    </div>
  );
}

export function Blocks({ blocks = [], sources, onCite, wide, className }) {
  return (
    <div className={cx('space-y-3', className)}>
      {blocks.filter(Boolean).map((b, i) => {
        if (b.type === 'text') return <Markdown key={i} text={b.markdown} sources={sources} onCite={onCite} />;
        if (b.type === 'notice') return <p key={i} className="rounded-md bg-canvas px-3 py-2 text-small text-ink-700">{b.text}</p>;
        if (b.type === 'figures') return <Figures key={i} items={(b.items || []).slice(0, wide ? 4 : 3)} />;
        if (b.type === 'table') return <AnswerTable key={i} t={b} wide={wide} />;
        return null;
      })}
    </div>
  );
}

function Figures({ items }) {
  return (
    <div className={cx('grid gap-3 rounded-md border border-line p-3', items.length >= 4 ? 'grid-cols-2 md:grid-cols-4' : items.length === 3 ? 'grid-cols-3' : items.length === 2 ? 'grid-cols-2' : 'grid-cols-1')}>
      {items.map((f, i) => (
        <div key={i} className="min-w-0" aria-label={`${f.label}: ${f.value}${f.sub ? `, ${f.sub}` : ''}`} role="group">
          <p className="truncate text-caption text-ink-500" aria-hidden>{f.label}</p>
          <p className="text-kpi-sm tabular-nums text-ink-900" aria-hidden>{f.value}</p>
          {f.sub && <p className="text-caption text-ink-500" aria-hidden>{f.sub}</p>}
          {f.status && <StatusBadge status={f.status.key} label={f.status.label} tone={f.status.tone} inline className="mt-1" />}
        </div>
      ))}
    </div>
  );
}

function Cell({ v, c }) {
  if (v == null || v === '') return <span className="text-ink-500">–</span>;
  if (typeof v === 'object') {
    if (v.tone || (c.format === 'status' && v.label)) return <StatusBadge status={v.key} label={v.label} tone={v.tone} inline />;
    if (v.to) return <Link to={v.to} className="link font-normal">{v.text}</Link>;
    return <>{cellText(v, c)}</>;
  }
  if (c.format === 'date') return <>{date(v) || v}</>;
  if (c.format === 'number' && typeof v === 'number') return <>{num(v, Number.isInteger(v) ? 0 : 1)}</>;
  if (c.format === 'status') return <StatusBadge status={v} inline />;
  return <>{String(v)}</>;
}

function AnswerTable({ t, wide }) {
  const maxCols = wide ? 6 : 4;
  let cols = t.columns || [];
  for (const pr of [3, 2]) { while (cols.length > maxCols && cols.some(c => (c.priority || 1) === pr)) { const i = cols.map(c => c.priority || 1).lastIndexOf(pr); cols = cols.filter((_, j) => j !== i); } }
  cols = cols.slice(0, maxCols);
  const rows = (t.rows || []).slice(0, wide ? 12 : 6);
  const shown = rows.length;
  const right = c => c.align === 'right' || c.format === 'number' || c.format === 'money';
  return (
    <div>
      <table className="w-full border-collapse text-small">
        <caption className="sr-only">{t.caption}</caption>
        <thead>
          <tr className="border-b border-line">
            {cols.map(c => <th key={c.key} scope="col" className={cx('h-8 whitespace-nowrap pr-3 text-caption font-medium text-ink-500 last:pr-0', right(c) ? 'text-right' : 'text-left')}>{c.label}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="h-9 border-b border-line-soft">
              {cols.map(c => <td key={c.key} className={cx('pr-3 align-middle text-ink-900 last:pr-0', right(c) && 'text-right tabular-nums')}><Cell v={r[c.key]} c={c} /></td>)}
            </tr>
          ))}
        </tbody>
      </table>
      {(t.total ?? t.rows?.length ?? 0) > shown && (
        <p className="mt-2 text-small text-ink-500">Showing {num(shown)} of {num(t.total ?? t.rows.length)}.{t.more?.to && <> <TextLink to={t.more.to}>{t.more.label || `Open all ${num(t.total)}`}</TextLink></>}</p>
      )}
    </div>
  );
}

const ENTITY_TYPE = { product: 'Product', document: 'Document', order: 'Order', shipment: 'Shipment', batch: 'Batch', regulation: 'Regulation', report: 'Report', complaint: 'Complaint', kpi: 'KPI' };
const ENTITY_PATH = { product: linkTo.product, document: linkTo.document, order: linkTo.order, shipment: linkTo.shipment, batch: linkTo.batch,
  regulation: linkTo.regulation, complaint: linkTo.complaint, report: linkTo.report };
/** Accepts answer sources and correction sources ({ type|entity, id, title, link|to, subtitle|meta }). */
const normSources = list => (list || []).map((s, i) => ({ ...s, n: s.n ?? i + 1, typeLabel: s.typeLabel || ENTITY_TYPE[s.entity || s.type] || null,
  title: s.title || `${ENTITY_TYPE[s.entity || s.type] || 'Record'} ${s.ref || s.id}`, to: s.to || s.link || ENTITY_PATH[s.entity || s.type]?.(s.ref || s.id) || null, meta: s.meta ?? s.subtitle ?? null }));

export function SourceList({ sources: raw, highlight, heading = true }) {
  const sources = normSources(raw);
  const [all, setAll] = useState(false); const refs = useRef({});
  const [flash, setFlash] = useState(null);
  useEffect(() => {
    if (!highlight) return;
    if (sources.findIndex(s => s.n === highlight.n) >= 3) setAll(true);
    setFlash(highlight.n);
    setTimeout(() => refs.current[highlight.n]?.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }), 0);
    const t = setTimeout(() => setFlash(null), 1500);
    return () => clearTimeout(t);
  }, [highlight]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = all ? sources : sources.slice(0, 3);
  return (
    <div>
      {heading && <p className="mb-1 text-overline uppercase text-ink-500">Sources</p>}
      <ul className="divide-y divide-line-soft rounded-md border border-line">
        {shown.map(s => {
          const body = <>
            <span className="w-4 shrink-0 pt-px text-caption tabular-nums text-ink-500">{s.n}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-small font-medium text-ink-900">{s.title}</span>
              <span className="block truncate text-caption text-ink-500">{[s.typeLabel, s.available === false ? 'No longer available to you' : (s.meta !== s.typeLabel ? s.meta : null)].filter(Boolean).join(' · ')}</span>
            </span>
            {s.status && s.available !== false && <StatusBadge status={s.status.key} label={s.status.label} tone={s.status.tone} inline className="shrink-0 self-center" />}
          </>;
          const cls = cx('flex min-h-12 gap-3 px-3 py-2 transition-shadow', flash === s.n && 'rounded-md shadow-focus');
          return (
            <li key={s.n} ref={el => { refs.current[s.n] = el; }}>
              {s.to && s.available !== false ? <Link to={s.to} className={cx(cls, 'hover:bg-canvas')}>{body}</Link> : <div className={cls}>{body}</div>}
            </li>
          );
        })}
        {!all && sources.length > 3 && (
          <li><button type="button" onClick={() => setAll(true)} className="h-9 w-full px-3 text-left text-small text-ai-fg hover:bg-ai-50">Show {sources.length - 3} more</button></li>
        )}
      </ul>
    </div>
  );
}

function Correction({ c }) {
  return (
    <div className="rounded-md border border-line p-3">
      <p className="mb-1 text-overline uppercase text-ink-500">Corrected by Zeus · {date(c.at)}</p>
      <Markdown text={c.text} sources={c.sources} />
      {c.sources?.length > 0 && <div className="mt-3"><SourceList sources={c.sources} /></div>}
    </div>
  );
}

const REASONS = [
  { value: 'wrong_fact', label: 'Wrong figure or fact' }, { value: 'out_of_date', label: 'Out of date' },
  { value: 'not_answered', label: 'Did not answer the question' }, { value: 'wrong_source', label: 'Wrong or missing source' },
  { value: 'other', label: 'Something else' },
];
export const REASON_LABEL = Object.fromEntries(REASONS.map(r => [r.value, r.label]));

function ActionRow({ a, feedback, canHandoff, isZeus, enquiryRef, onHandoff, onFeedback }) {
  const toast = useToast();
  const [fb, setFb] = useState(a.feedback || null);
  const [flagged, setFlagged] = useState(!!a.flagged);
  const [menu, setMenu] = useState(false); const [other, setOther] = useState(null); const [thanks, setThanks] = useState(false);
  const menuRef = useRef(null);
  useEffect(() => {
    if (!menu) return;
    const close = e => { if (!menuRef.current?.contains(e.target)) setMenu(false); };
    document.addEventListener('mousedown', close); return () => document.removeEventListener('mousedown', close);
  }, [menu]);
  useEffect(() => { if (menu) menuRef.current?.querySelector('[role=menuitem]')?.focus(); }, [menu]);
  const id = a.id;
  const send = async body => {
    const prev = fb; setFb(body.rating ? body : null);
    try { const r = await api(`/assistant/messages/${encodeURIComponent(id)}/feedback`, { method: 'PUT', body }); onFeedback?.(id, r || body); }
    catch (e) { setFb(prev); toast(e.message, 'error'); }
  };
  const choose = reason => {
    setMenu(false);
    if (reason === 'other') { setOther(''); return; }
    send({ rating: 'down', reason, comment: null }); setThanks(true);
  };
  const flag = async () => {
    try { await api(`/assistant/messages/${encodeURIComponent(id)}/flag`, { method: 'POST' }); setFlagged(true); toast('Flagged for review'); }
    catch (e) { toast(e.message, 'error'); }
  };
  const copy = async () => { try { await navigator.clipboard.writeText(answerToText(a)); toast('Answer copied'); } catch { toast('The answer could not be copied.', 'error'); } };
  const menuKeys = e => {
    const items = [...menuRef.current.querySelectorAll('[role=menuitem]')]; const i = items.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); items[(i + 1) % items.length]?.focus(); }
    if (e.key === 'ArrowUp') { e.preventDefault(); items[(i - 1 + items.length) % items.length]?.focus(); }
    if (e.key === 'Escape') { e.stopPropagation(); setMenu(false); }
  };
  const talk = canHandoff && onHandoff && (
    <Button variant="tertiary" className="text-small" onClick={() => onHandoff(a)}>{enquiryRef ? `Add to ${enquiryRef}` : 'Talk to a person'}</Button>);
  const up = fb?.rating === 'up'; const down = fb?.rating === 'down';
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-1">
        {feedback && id && <>
          <IconButton icon={ThumbsUp} label="Good answer" size={32} aria-pressed={up} className={up ? '!bg-ai-50 !text-ai-fg' : ''}
            onClick={() => { setThanks(false); send(up ? { rating: null } : { rating: 'up' }); }} />
          <div ref={menuRef} className="relative" onKeyDown={menuKeys}>
            <IconButton icon={ThumbsDown} label="Bad answer" size={32} aria-pressed={down} aria-haspopup="menu" aria-expanded={menu}
              className={down ? '!bg-ai-50 !text-ai-fg' : ''} onClick={() => down ? (send({ rating: null }), setThanks(false)) : setMenu(m => !m)} />
            {menu && (
              <div role="menu" aria-label="What was wrong?" className="absolute bottom-full left-0 z-30 mb-1 w-64 rounded-md border border-line bg-surface py-1 shadow-raised">
                <p className="px-3 pb-1 pt-1.5 text-caption font-medium text-ink-500">What was wrong?</p>
                {REASONS.map(r => (
                  <button key={r.value} type="button" role="menuitem" onClick={() => choose(r.value)}
                    className="flex h-9 w-full items-center px-3 text-left text-body text-ink-900 hover:bg-ai-50 focus:bg-ai-50 focus:outline-none">{r.label}</button>
                ))}
              </div>
            )}
          </div>
          <IconButton icon={Copy} label="Copy answer" size={32} onClick={copy} />
        </>}
        <span className="ml-auto">
          {isZeus ? (id && (flagged ? <span className="text-small text-ink-500">Flagged for review</span> : <Button variant="tertiary" className="text-small" onClick={flag}>Flag for review</Button>)) : talk}
        </span>
      </div>
      {other !== null && (
        <form className="flex gap-2" onSubmit={e => { e.preventDefault(); send({ rating: 'down', reason: 'other', comment: other.trim() || null }); setOther(null); setThanks(true); }}>
          <input className="field h-8 flex-1 text-small" autoFocus maxLength={500} value={other} onChange={e => setOther(e.target.value)}
            placeholder="Tell us more (optional)" aria-label="Tell us more (optional)" onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); setOther(null); } }} />
          <Button size="sm" variant="secondary" type="submit">Send</Button>
        </form>
      )}
      {thanks && down && (
        <p className="text-small text-ink-500" role="status">Thanks. Zeus will review this answer.{canHandoff && !isZeus && onHandoff && <> <button type="button" className="link" onClick={() => onHandoff(a)}>Talk to a person</button></>}</p>
      )}
    </div>
  );
}

/** Centred system line (DS-128): handoff confirmation, appended turns, stopped. */
export function SystemLine({ m }) {
  const e = m.enquiry;
  if (!e) return null;
  return (
    <div className="space-y-1 text-center text-caption text-ink-500">
      {m.kind === 'appended'
        ? <p>Added to <Link className="link" to={e.to || linkTo.enquiry(e.ref)}>{e.ref}</Link>.</p>
        : <p>Sent to the Zeus team as <Link className="link" to={e.to || linkTo.enquiry(e.ref)}>{e.ref}</Link>. First response target: {m.urgent || e.priority === 'urgent' ? '4 working hours' : '1 working day'}.</p>}
      {e.unreadReply && <p>The Zeus team has replied. <Link className="link" to={e.to || linkTo.enquiry(e.ref)}>Open enquiry</Link></p>}
    </div>
  );
}

export function QuestionBubble({ m }) {
  return (
    <div data-q={m.key}>
      <h3 className="sr-only">You asked</h3>
      <p title={m.createdAt ? dateTime(m.createdAt) : undefined}
        className="ml-auto w-fit max-w-[85%] whitespace-pre-wrap break-words rounded-lg rounded-br-sm bg-ai-50 px-3 py-2 text-body text-ink-900 ring-1 ring-ai-100">{m.text}</p>
    </div>
  );
}
