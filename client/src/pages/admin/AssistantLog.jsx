// Administration → Assistant log (spec 5, permission assistant.review): summary line, filters in the URL, table, review drawer (?id=).
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import {
  Card, Select, SearchInput, Button, DataTable, Drawer, DefList, StatusBadge, OrgBadge, Segmented, Field, TextArea, Checkbox,
  FilterEmpty, EmptyState, Skeleton, ErrorState, useToast,
} from '@/components/ui';
import { api, download } from '@/lib/api.js';
import { useApi, useListParams, useReference } from '@/lib/hooks.js';
import { num, dateTime, date } from '@/lib/format.js';
import { AdminHeader } from '@/components/platform/AdminShell.jsx';
import { AnswerBlock, REASON_LABEL } from '@/components/assistant/Answer.jsx';
import { contextText } from '@/components/assistant/shared.js';
import { Transcript } from '@/components/assistant/Transcript.jsx';
import { useAuth } from '@/lib/auth.jsx';
import { linkTo } from '@/lib/links.js';

const OUTCOMES = [
  { value: 'answered', label: 'Answered', tone: 'success' }, { value: 'no_answer', label: 'No answer', tone: 'warning' },
  { value: 'restricted', label: 'Restricted', tone: 'neutral' }, { value: 'sensitive', label: 'Sensitive', tone: 'neutral' },
  { value: 'clarify', label: 'Clarify', tone: 'neutral' }, { value: 'out_of_scope', label: 'Out of scope', tone: 'neutral' },
  { value: 'error', label: 'Error', tone: 'danger' }, { value: 'stopped', label: 'Stopped', tone: 'neutral' },
];
const OUT = Object.fromEntries(OUTCOMES.map(o => [o.value, o]));
const REVIEW = { needs_review: ['Needs review', 'pending'], correct: ['Correct', 'success'], partly_correct: ['Partly correct', 'warning'], incorrect: ['Incorrect', 'danger'] };
const CAUSES = [
  { value: 'data_wrong', label: 'Portal data is wrong or missing' }, { value: 'wrong_record', label: 'Wrong record used' },
  { value: 'misunderstood', label: 'Question misunderstood' }, { value: 'out_of_date', label: 'Out-of-date document or figure' },
  { value: 'should_handoff', label: 'Should have gone to the Zeus team' }, { value: 'overshared', label: 'Showed something it should not have' },
  { value: 'other', label: 'Other' },
];
const ENGINE = { claude: 'Claude', builtin: 'Built-in' };
const Outcome = ({ o }) => <StatusBadge status={o} label={OUT[o]?.label || o} tone={OUT[o]?.tone || 'neutral'} />;
const ReviewBadge = ({ r }) => r && REVIEW[r.status] ? <StatusBadge status={r.status} label={REVIEW[r.status][0]} tone={REVIEW[r.status][1]} /> : null;
const fbText = f => !f?.rating ? '–' : f.rating === 'up' ? 'Up' : `Down${f.reason ? ` · ${REASON_LABEL[f.reason] || f.reason}` : ''}`;
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const shortTime = d => { const x = new Date(d); return `${x.getDate()} ${MON[x.getMonth()]}, ${String(x.getHours()).padStart(2, '0')}:${String(x.getMinutes()).padStart(2, '0')}`; };
const marketsShort = m => !m?.length ? '–' : m.length > 3 ? `${m.slice(0, 2).join(' ')} +${m.length - 2}` : m.join(' ');
const DEF = { from: '', to: '', outcome: '', feedback: '', review: 'needs_review', org: '', market: '', engine: '', q: '', page: '', id: '' };

export default function AssistantLog() {
  const [p, setP] = useListParams(DEF);
  const ref = useReference(); const toast = useToast(); const { can } = useAuth();
  const userLink = u => u?.id && can('users.manage') ? <Link className="hover:text-blue-600 hover:underline" to={linkTo.user(u.id)} onClick={e => e.stopPropagation()}>{u.name}</Link> : u?.name;
  const query = { from: p.from || undefined, to: p.to || undefined, outcome: p.outcome || undefined, feedback: p.feedback || undefined, review: p.review,
    org: p.org || undefined, market: p.market || undefined, engine: p.engine || undefined, q: p.q || undefined };
  const list = useApi(['admin', 'assistant-log', 'list'], '/admin/assistant-log', { ...query, page: p.page || undefined, pageSize: 50 }, { placeholderData: prev => prev });
  const s = list.data?.meta?.summary;
  const filtered = ['from', 'to', 'outcome', 'feedback', 'org', 'market', 'engine', 'q'].some(k => p[k]) || p.review !== 'needs_review';
  const reset = () => setP({ from: '', to: '', outcome: '', feedback: '', review: 'needs_review', org: '', market: '', engine: '', q: '' });
  const sel = 'h-8 w-auto min-w-[140px] text-small';

  const columns = [
    { key: 'at', label: 'Time', width: 112, render: r => <span className="tnum text-small" title={dateTime(r.at)}>{shortTime(r.at)}</span> },
    { key: 'user', label: 'User', width: 180, render: r => <span className="block leading-tight"><span className="block whitespace-nowrap text-body text-ink-900">{userLink(r.user)}</span>
      <span className="mt-0.5 flex items-center gap-1.5 whitespace-nowrap text-caption text-ink-500">{r.user?.role}<OrgBadge org={r.user?.org} /></span></span> },
    { key: 'markets', label: 'Market', width: 72, render: r => <span className="text-small" title={(r.markets || []).join(', ')}>{marketsShort(r.markets)}</span> },
    { key: 'question', label: 'Question', wrap: true, className: 'min-w-[220px]', render: r => <span className="block">
      <span className="line-clamp-2 text-body text-ink-900">{r.question}</span>
      {r.context && <span className="block text-caption text-ink-500">{contextText(r.context)}</span>}</span> },
    { key: 'outcome', label: 'Outcome', width: 112, render: r => <Outcome o={r.outcome} /> },
    { key: 'sourceCount', label: 'Sources', width: 72, align: 'right', render: r => <span className="tnum">{r.sourceCount}</span> },
    { key: 'feedback', label: 'Feedback', width: 150, className: 'min-w-[120px]', wrap: true, render: r => <span className="text-small">{fbText(r.feedback)}</span> },
    { key: 'enquiryRef', label: 'Enquiry', width: 128, render: r => r.enquiryRef ? <Link className="link" to={linkTo.enquiry(r.enquiryRef)} onClick={e => e.stopPropagation()}>{r.enquiryRef}</Link> : '–' },
    { key: 'review', label: 'Review', width: 120, render: r => <ReviewBadge r={r.review} /> },
    { key: 'engine', label: 'Engine', width: 80, render: r => <span className="text-ink-500">{ENGINE[r.engine] || r.engine}</span> },
  ];

  return (
    <>
      <AdminHeader active="assistant" actions={<Button variant="secondary" icon={Download}
        onClick={() => download('/admin/assistant-log', { ...query, format: 'csv' }).catch(e => toast(e.message, 'error'))}>Export</Button>} />
      <Card>
        <p className="mb-4 text-small text-ink-500">
          {s ? <>{num(s.questions)} questions · {num(s.answered)} answered · {num(s.handedOff)} sent to the Zeus team · {num(s.thumbsDown)} thumbs down · <button type="button" className="link font-normal" onClick={() => setP({ review: 'needs_review' })}>{num(s.needsReview)} need review</button></> : ' '}
        </p>
        <div className="mb-4 flex flex-wrap items-center gap-2" role="group" aria-label="Filters">
          <input aria-label="From date" title="From" type="date" className="field h-8 w-36 text-small" value={p.from} onChange={e => setP({ from: e.target.value })} />
          <span className="text-small text-ink-400">to</span>
          <input aria-label="To date" title="To" type="date" className="field h-8 w-36 text-small" value={p.to} onChange={e => setP({ to: e.target.value })} />
          <Select aria-label="Outcome" className={sel} value={p.outcome} onChange={v => setP({ outcome: v })} placeholder="All outcomes" options={OUTCOMES} />
          <Select aria-label="Feedback" className={sel} value={p.feedback} onChange={v => setP({ feedback: v })} placeholder="All feedback"
            options={[{ value: 'up', label: 'Thumbs up' }, { value: 'down', label: 'Thumbs down' }, { value: 'none', label: 'None' }]} />
          <Segmented label="Review" value={p.review} onChange={v => setP({ review: v })}
            options={[{ value: 'needs_review', label: 'Needs review' }, { value: 'reviewed', label: 'Reviewed' }, { value: 'all', label: 'All' }]} />
          <Select aria-label="Organisation" className={sel} value={p.org} onChange={v => setP({ org: v })} placeholder="All organisations" options={[{ value: 'circle_k', label: 'Circle K' }, { value: 'zeus', label: 'Zeus' }]} />
          <Select aria-label="Market" className={sel} value={p.market} onChange={v => setP({ market: v })} placeholder="All markets" options={(ref?.markets || []).map(m => ({ value: m.code, label: m.name }))} />
          <Select aria-label="Engine" className={sel} value={p.engine} onChange={v => setP({ engine: v })} placeholder="All engines" options={[{ value: 'claude', label: 'Claude' }, { value: 'builtin', label: 'Built-in' }]} />
          <SearchInput key={p.q} value={p.q} onChange={v => setP({ q: v })} placeholder="Search questions and answers" className="w-64 [&_.field]:h-8 [&_.field]:text-small" />
          {filtered && <Button variant="ghost" size="sm" onClick={reset}>Reset</Button>}
        </div>
        <DataTable columns={columns} data={list.data} loading={list.isLoading} error={list.error} onRetry={list.refetch} stickyFirst={false}
          onPage={n => setP({ page: String(n) })} onRow={r => setP({ id: String(r.id), page: p.page })} selectedKey={p.id || undefined} rowKey={r => String(r.id)}
          empty={filtered ? <FilterEmpty onReset={reset} /> : <EmptyState compact title="No questions yet." />} />
      </Card>
      <LogDrawer id={p.id} onClose={() => setP({ id: '', page: p.page })} onSwap={id => setP({ id: String(id), page: p.page })} />
    </>
  );
}

function LogDrawer({ id, onClose, onSwap }) {
  const d = useQuery({ queryKey: ['admin', 'assistant-log', 'detail', id], queryFn: () => api(`/admin/assistant-log/${encodeURIComponent(id)}`), enabled: !!id });
  const x = d.data;
  const sub = x ? [x.askedAs?.user?.name || x.askedAs?.user, x.askedAs?.roleLabel || x.askedAs?.role, dateTime(x.answer?.createdAt)].filter(Boolean).join(' · ') : '';
  return (
    <Drawer open={!!id} onClose={onClose} width={640} title={x ? (x.question.length > 140 ? `${x.question.slice(0, 140)}…` : x.question) : 'Question'} subtitle={sub}>
      {d.isLoading && <div className="space-y-3"><Skeleton className="h-24" /><Skeleton className="h-40" /></div>}
      {d.isError && <ErrorState error={d.error} onRetry={d.refetch} />}
      {x && <DrawerBody key={x.id} x={x} onSwap={onSwap} />}
    </Drawer>
  );
}

const H = ({ children, right }) => <div className="mb-2 mt-6 flex items-center justify-between gap-3 first:mt-0"><h3 className="text-overline uppercase text-ink-500">{children}</h3>{right}</div>;
const params = p => !p ? '–' : typeof p === 'string' ? p : Object.entries(p).map(([k, v]) => `${k}=${Array.isArray(v) ? v.join(',') : typeof v === 'object' && v ? JSON.stringify(v) : v}`).join(', ');

function DrawerBody({ x, onSwap }) {
  const a = x.askedAs || {}; const t = x.trace || {}; const conv = x.conversation || {};
  const [whole, setWhole] = useState(false);
  const filters = a.filters && Object.keys(a.filters).length ? params(a.filters) : 'None';
  return (
    <div>
      <H>Asked as</H>
      <DefList rows={[
        ['User', a.user?.name || a.user], ['Organisation', a.org === 'zeus' ? 'Zeus' : 'Circle K'], ['Role', a.roleLabel || a.role],
        ['Markets in scope', (a.markets || []).join(', ') || 'All markets'], ['Commercial data', a.commercial ? 'Yes' : 'No'],
        ['Page asked from', a.route ? <Link className="link" to={a.route}>{a.route}</Link> : 'None'],
        ['Context record', a.context ? (a.context.to ? <Link className="link" to={a.context.to}>{contextText(a.context)}</Link> : contextText(a.context)) : 'None'],
        ['Filters in force', filters],
      ]} />

      <H right={<Outcome o={x.answer?.outcome} />}>Answer</H>
      <AnswerBlock a={{ ...x.answer, question: x.question }} readOnly canHandoff={false} />

      <H>How it was answered</H>
      <p className="text-small text-ink-700">Engine {ENGINE[t.engine] || t.engine} · Duration {t.durationMs != null ? `${(t.durationMs / 1000).toFixed(1)} s` : '–'}
        {t.matchedPattern && <> · Matched pattern <code className="text-caption">{t.matchedPattern}</code></>}</p>
      {t.lookups?.length > 0 ? (
        <table className="mt-2 w-full border-collapse text-small">
          <thead><tr className="border-b border-line text-left text-caption font-medium text-ink-500"><th scope="col" className="h-8 pr-3">Lookup</th><th scope="col" className="pr-3">Parameters</th><th scope="col" className="text-right">Rows</th></tr></thead>
          <tbody>{t.lookups.map((l, i) => (
            <tr key={i} className="border-b border-line-soft align-top">
              <td className="py-2 pr-3 font-mono text-caption text-ink-900">{l.name}</td>
              <td className="break-all py-2 pr-3 text-caption text-ink-700">{params(l.params)}{l.error && <span className="block text-danger-fg">{l.error}</span>}</td>
              <td className="py-2 text-right tabular-nums">{l.rows ?? '–'}</td>
            </tr>))}</tbody>
        </table>
      ) : <p className="mt-1 text-small text-ink-500">No lookups.</p>}

      <H>Feedback</H>
      {x.feedback?.rating
        ? <p className="text-body text-ink-900">{fbText(x.feedback)}{x.feedback.comment && <> · “{x.feedback.comment}”</>} <span className="text-small text-ink-500">· {dateTime(x.feedback.at)}</span></p>
        : <p className="text-body text-ink-500">None</p>}

      {x.enquiry && <>
        <H>Handoff</H>
        <p className="flex flex-wrap items-center gap-2 text-body"><Link className="link" to={x.enquiry.to || linkTo.enquiry(x.enquiry.ref)}>{x.enquiry.ref}</Link>
          <StatusBadge status={x.enquiry.status} inline />{x.enquiry.assignee && <span className="text-small text-ink-500">· {x.enquiry.assignee}</span>}</p>
      </>}

      <H>Conversation</H>
      <p className="flex flex-wrap items-center gap-4 text-small text-ink-700">
        <span>Turn {conv.turn} of {conv.turns}</span>
        <button type="button" className="link disabled:text-ink-400 disabled:no-underline" disabled={!conv.prevId} onClick={() => onSwap(conv.prevId)}>Previous</button>
        <button type="button" className="link disabled:text-ink-400 disabled:no-underline" disabled={!conv.nextId} onClick={() => onSwap(conv.nextId)}>Next</button>
        <button type="button" className="link" aria-expanded={whole} onClick={() => setWhole(w => !w)}>{whole ? 'Hide whole conversation' : 'Open whole conversation'}</button>
      </p>
      {whole && <WholeConversation x={x} />}

      <H>Review</H>
      {x.canCorrect === false || x.masked
        ? <p className="text-body text-ink-700">Commercial answer. Review by an account manager.</p>
        : <ReviewForm x={x} />}
    </div>
  );
}

/** Whole conversation, read-only: walks the turn chain through the detail endpoint. */
function WholeConversation({ x }) {
  const q = useQuery({
    queryKey: ['admin', 'assistant-log', 'conversation', x.conversation?.id],
    queryFn: async () => {
      const get = id => api(`/admin/assistant-log/${encodeURIComponent(id)}`);
      const turns = [x];
      for (let p = x.conversation?.prevId; p;) { const d = await get(p); turns.unshift(d); p = d.conversation?.prevId; }
      for (let n = x.conversation?.nextId; n;) { const d = await get(n); turns.push(d); n = d.conversation?.nextId; }
      return turns.flatMap(d => [{ id: `q${d.id}`, role: 'question', text: d.question, createdAt: d.answer?.createdAt }, { ...d.answer, id: d.id, role: 'answer', question: d.question }]);
    },
  });
  return (
    <div className="mt-3 rounded-md border border-line p-4">
      {q.isLoading && <Skeleton className="h-24" />}
      {q.isError && <ErrorState error={q.error} onRetry={q.refetch} compact />}
      {q.data && <Transcript messages={q.data} />}
    </div>
  );
}

const LINK_RE = /\]\((\/[^)\s]+)\)|(?:^|\s)(\/(?:catalogue\/products|documents|supply-chain\/orders|supply-chain\/shipments|manufacturing\/batches|compliance\/regulations|complaints|reports)\/[^\s)]+)/g;
// Record-path prefixes, derived from the canonical URL builders so they cannot drift from the routes.
const ENTITY_BY_PATH = ['product', 'document', 'order', 'shipment', 'batch', 'regulation', 'complaint', 'report'].map(e => [linkTo[e](''), e]);
function sourcesIn(text) {
  const out = []; let m; LINK_RE.lastIndex = 0;
  while ((m = LINK_RE.exec(text || ''))) {
    const path = m[1] || m[2]; const hit = ENTITY_BY_PATH.find(([p]) => path.startsWith(p));
    if (hit) out.push({ entity: hit[1], id: decodeURIComponent(path.slice(hit[0].length).split(/[?#/]/)[0]), to: path });
  }
  return out;
}

function ReviewForm({ x }) {
  const r = x.review; const toast = useToast(); const qc = useQueryClient();
  const firstName = String(x.askedAs?.user?.name || x.askedAs?.user || 'the user').split(' ')[0];
  const [editing, setEditing] = useState(!r?.reviewedAt);
  const [f, setF] = useState({ verdict: r?.verdict || '', cause: r?.cause || '', text: r?.correctedText || '', tell: r ? r.tellUser : false, reuse: !!r?.reuse, note: r?.note || '' });
  const [errors, setErrors] = useState({}); const [busy, setBusy] = useState(false);
  const [link, setLink] = useState(null); const textRef = useRef(null);
  const set = (k, v) => { setF(s => ({ ...s, [k]: v })); setErrors(e => ({ ...e, [k]: undefined })); };
  useEffect(() => { if (!r && f.verdict === 'incorrect') setF(s => ({ ...s, tell: true })); }, [f.verdict]); // eslint-disable-line react-hooks/exhaustive-deps
  const needText = f.verdict && f.verdict !== 'correct' && f.cause !== 'should_handoff';

  const insertLink = () => {
    const path = String(link || '').trim().replace(/^https?:\/\/[^/]+/, '');
    if (!path.startsWith('/')) return;
    const el = textRef.current; const pos = el?.selectionStart ?? f.text.length;
    set('text', `${f.text.slice(0, pos)}${pos && !/\s$/.test(f.text.slice(0, pos)) ? ' ' : ''}${path} ${f.text.slice(pos)}`.slice(0, 4000));
    setLink(null);
  };
  const save = async e => {
    e.preventDefault();
    const er = {};
    if (!f.verdict) er.verdict = 'Choose a verdict.';
    if (f.verdict && f.verdict !== 'correct' && !f.cause) er.cause = 'Choose a cause.';
    const srcs = sourcesIn(f.text);
    if (needText && !f.text.trim()) er.text = 'Write the corrected answer.';
    else if (needText && !srcs.length) er.text = 'Add at least one source.';
    setErrors(er); if (Object.keys(er).length) return;
    setBusy(true);
    try {
      await api(`/admin/assistant-log/${encodeURIComponent(x.id)}/review`, { method: 'PUT', body: {
        verdict: f.verdict, cause: f.verdict === 'correct' ? null : f.cause, correctedText: f.text.trim() || null,
        sources: srcs.map(s => ({ entity: s.entity, id: s.id })), tellUser: !!f.tell && !!f.text.trim(), reuse: x.canReuse ? f.reuse : false, note: f.note.trim() || null } });
      toast('Review saved');
      qc.invalidateQueries({ queryKey: ['admin', 'assistant-log'] });
      setEditing(false);
    } catch (err) {
      if (err.fields) setErrors({ verdict: err.fields.verdict, cause: err.fields.cause, text: err.fields.correctedText });
      else toast(err.message, 'error');
    } finally { setBusy(false); }
  };

  if (!editing && r) return (
    <div>
      <p className="text-body text-ink-900"><ReviewBadge r={{ status: r.verdict }} />{r.cause && <span className="ml-2 text-small text-ink-500">{CAUSES.find(c => c.value === r.cause)?.label}</span>}</p>
      {r.correctedText && <p className="mt-2 whitespace-pre-wrap rounded-md border border-line p-3 text-body text-ink-900">{r.correctedText}</p>}
      {r.note && <p className="mt-2 text-small text-ink-700">Internal note: {r.note}</p>}
      <p className="mt-2 text-small text-ink-500">Reviewed by {r.reviewedBy} on {date(r.reviewedAt)}. <button type="button" className="link" onClick={() => setEditing(true)}>Edit review</button></p>
    </div>
  );
  return (
    <form onSubmit={save} className="space-y-4">
      <Field label="Verdict" required error={errors.verdict}>
        <div><Segmented label="Verdict" value={f.verdict} onChange={v => set('verdict', v)}
          options={[{ value: 'correct', label: 'Correct' }, { value: 'partly_correct', label: 'Partly correct' }, { value: 'incorrect', label: 'Incorrect' }]} /></div>
      </Field>
      {f.verdict && f.verdict !== 'correct' && (
        <Field label="Cause" required htmlFor="rv-cause" error={errors.cause}>
          <Select id="rv-cause" value={f.cause} onChange={v => set('cause', v)} placeholder="Choose a cause" options={CAUSES} />
        </Field>
      )}
      {f.verdict && f.verdict !== 'correct' && (
        <div>
          <div className="flex items-baseline justify-between">
            <label htmlFor="rv-text" className="label">Corrected answer{needText && <span className="font-normal text-ink-500"> (required)</span>}</label>
            <button type="button" className="text-small font-medium text-blue-600 hover:underline" onClick={() => setLink(l => l === null ? '' : null)}>Insert link</button>
          </div>
          {link !== null && (
            <div className="mb-2 flex gap-2">
              <input className="field h-8 flex-1 text-small" autoFocus value={link} onChange={e => setLink(e.target.value)} placeholder="Portal link, for example /documents/212" aria-label="Portal link"
                onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); insertLink(); } if (e.key === 'Escape') { e.stopPropagation(); setLink(null); } }} />
              <Button size="sm" variant="secondary" onClick={insertLink}>Insert</Button>
            </div>
          )}
          <TextArea id="rv-text" ref={textRef} rows={6} maxLength={4000} value={f.text} onChange={e => set('text', e.target.value)} invalid={!!errors.text} />
          {errors.text ? <p className="mt-1 text-small text-danger-fg" role="alert">{errors.text}</p>
            : <p className="mt-1 text-small text-ink-500">Portal links in the text become the corrected answer's sources.</p>}
        </div>
      )}
      {f.verdict && f.verdict !== 'correct' && f.text.trim() && (
        <Checkbox checked={f.tell} onChange={v => set('tell', v)} label={`Show the correction to ${firstName} in their chat and notify them`} />
      )}
      {x.canReuse && (
        <div>
          <Checkbox checked={f.reuse} onChange={v => set('reuse', v)} label="Use this answer when the same question is asked again" />
          <p className="ml-7 text-small text-ink-500">Applies to users with the same access. Review again if the data changes.</p>
        </div>
      )}
      <Field label="Internal note" htmlFor="rv-note">
        <TextArea id="rv-note" rows={2} className="!min-h-[60px]" maxLength={1000} value={f.note} onChange={e => set('note', e.target.value)} />
      </Field>
      <div className="flex items-center justify-end gap-4 border-t border-line pt-4">
        {r && <Button variant="tertiary" onClick={() => setEditing(false)}>Cancel</Button>}
        <Button type="submit" loading={busy}>Save review</Button>
      </div>
    </form>
  );
}
