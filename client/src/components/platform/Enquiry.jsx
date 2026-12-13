// Enquiries / Ask Zeus building blocks (spec 4.15): thread list, thread view, composer, ask box with suggested answers.
import { Fragment, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Paperclip, X, Download, ArrowLeft } from 'lucide-react';
import {
  Card, Button, Segmented, Select, SearchInput, TextArea, Checkbox, ThreadMessage, Menu, Modal, ConfirmDialog, EmptyState, Skeleton,
  ErrorState, useToast, cx, FileTypeIcon, Input, Avatar,
} from '@/components/ui';
import { api, download } from '@/lib/api.js';
import { ago, date, dateTime, bytes } from '@/lib/format.js';
import { EnquiryStatus, CategoryChip, UrgentFlag, ResultRow } from './common.jsx';
import { useAssistant } from '../assistant/AssistantProvider.jsx';
import { AnswerBlock } from '../assistant/Answer.jsx';
import { ConversationBlock } from '../assistant/Transcript.jsx';

// ───────── thread list (ENQ-002) ─────────
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** Relative time only for the last 24 h; otherwise (or for a seeded time ahead of the clock) the date and time. */
function when(d) {
  if (!d) return '';
  const x = new Date(d); const s = (Date.now() - x.getTime()) / 1000;
  if (s >= 60 && s < 86400) return ago(d);
  const hm = `${String(x.getHours()).padStart(2, '0')}:${String(x.getMinutes()).padStart(2, '0')}`;
  return `${x.getDate()} ${MON[x.getMonth()]}${x.getFullYear() !== new Date().getFullYear() ? ` ${x.getFullYear()}` : ''}, ${hm}`;
}
const CHIPS = [{ value: 'open', label: 'Open' }, { value: 'awaiting_me', label: 'Awaiting me' }, { value: 'resolved', label: 'Resolved' }, { value: 'all', label: 'All' }];

export function ThreadList({ params, setParams, data, loading, error, onRetry, selected, categories, linkFor }) {
  const counts = data?.meta?.counts || {};
  const items = data?.items || [];
  const total = data?.total || 0; const page = data?.page || 1; const pages = Math.max(1, Math.ceil(total / (data?.pageSize || 25)));
  return (
    <Card padded={false} className="flex h-[calc(100vh-220px)] min-h-[560px] flex-col">
      <div className="space-y-3 border-b border-line p-4">
        <Segmented label="Status" value={params.status} onChange={v => setParams({ status: v })}
          options={CHIPS.map(c => ({ value: c.value, label: <span className="whitespace-nowrap">{c.label}{counts[c.value] != null && <span className="tnum ml-1.5 font-normal text-ink-400">{counts[c.value]}</span>}</span> }))} />
        <div className="flex items-center gap-2">
          <SearchInput key={params.q || ''} className="min-w-0 flex-1" value={params.q || ''} onChange={v => setParams({ q: v })} placeholder="Search" aria-label="Search subject, reference or message" />
          <div className="w-36 shrink-0"><Select aria-label="Category" value={params.category || ''} onChange={v => setParams({ category: v })} placeholder="All categories"
            options={(categories || []).map(c => ({ value: c.id, label: c.label }))} className="h-9 w-full text-small" /></div>
          <div className="w-28 shrink-0"><Select aria-label="Whose enquiries" value={params.mine === '1' ? '1' : ''} onChange={v => setParams({ mine: v === '1' ? '1' : '' })}
            options={[{ value: '', label: 'Everyone' }, { value: '1', label: 'Mine' }]} className="h-9 w-full text-small" /></div>
        </div>
      </div>
      <div className="flex-1 overflow-y-auto scrollbar-thin" aria-busy={loading || undefined}>
        {loading && Array.from({ length: 6 }).map((_, i) => <div key={i} className="space-y-2 border-b border-line-soft p-4"><Skeleton className="h-4 w-3/4" /><Skeleton className="h-3 w-1/2" /></div>)}
        {error && <ErrorState error={error} onRetry={onRetry} compact />}
        {!loading && !error && !items.length && (
          <EmptyState compact title={params.status === 'open' && !params.q && !params.category ? 'No open enquiries' : 'No enquiries match'}>
            {total === 0 && params.status === 'all' && !params.q ? 'No enquiries yet.' : 'Try another status or clear the search.'}
          </EmptyState>
        )}
        <ul>
          {items.map(e => (
            <li key={e.ref}>
              <Link to={linkFor(e.ref)} aria-current={selected === e.ref ? 'page' : undefined}
                className={cx('block border-b border-line-soft px-4 py-3 transition-colors',
                  selected === e.ref ? 'bg-blue-50' : 'hover:bg-canvas')}>
                <div className="flex items-start gap-2">
                  {e.unread ? <span className="mt-1.5 h-2 w-2 shrink-0 rounded-pill bg-blue-600" title="Unread"><span className="sr-only">Unread</span></span> : <span className="h-2 w-2 shrink-0" aria-hidden />}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-body font-medium text-ink-900">{e.subject}</p>
                      <span className="shrink-0 whitespace-nowrap text-caption text-ink-500" title={dateTime(e.lastMessageAt)}>{when(e.lastMessageAt)}</span>
                    </div>
                    <p className="mt-0.5 line-clamp-2 text-small text-ink-500">{e.snippet || '—'}</p>
                    <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="whitespace-nowrap text-caption text-ink-500">{e.ref}</span>
                      <CategoryChip>· {e.categoryLabel}</CategoryChip>
                      {e.priority === 'urgent' && <UrgentFlag />}
                      <EnquiryStatus status={e.status} className="ml-auto" />
                    </div>
                  </div>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      </div>
      {pages > 1 && (
        <div className="flex items-center justify-between border-t border-line px-4 py-2 text-small text-ink-700">
          <Button variant="ghost" size="sm" disabled={page <= 1} onClick={() => setParams({ page: String(page - 1) })}>Previous</Button>
          <span>Page {page} of {pages}</span>
          <Button variant="ghost" size="sm" disabled={page >= pages} onClick={() => setParams({ page: String(page + 1) })}>Next</Button>
        </div>
      )}
    </Card>
  );
}

// ───────── suggestions (ENQ-001) ─────────
export function useSuggestions(text, min = 3) {
  const [d, setD] = useState('');
  useEffect(() => { const t = setTimeout(() => setD(text.trim()), 300); return () => clearTimeout(t); }, [text]);
  return useQuery({ queryKey: ['enquiries', 'suggest', d], queryFn: () => api('/enquiries/suggest', { query: { q: d } }), enabled: d.length >= min, staleTime: 60_000 });
}

export function Suggestions({ q, text, compact }) {
  const groups = q.data ? [['product', 'Products', q.data.products], ['document', 'Documents', q.data.documents], ['regulation', 'Regulations', q.data.regulations], ['report', 'Reports', q.data.reports]].filter(g => g[2]?.length) : [];
  if (!q.data || !groups.length) return null;
  return (
    <section aria-live="polite" className={cx('border-t border-line', compact ? 'mt-3 pt-3' : 'mt-5 pt-4')}>
      <h3 className="mb-2 text-subtitle text-ink-900">Already in the portal</h3>
      <div className="grid gap-x-6 gap-y-2 md:grid-cols-2">
        {groups.map(([type, label, items]) => (
          <div key={type}>
            <p className="text-caption font-medium text-ink-500">{label}</p>
            {items.map(it => <ResultRow key={it.id} type={type} item={it} q={text} compact />)}
          </div>
        ))}
      </div>
    </section>
  );
}

export function AskBox() {
  const [text, setText] = useState(''); const navigate = useNavigate();
  const A = useAssistant();
  const [asked, setAsked] = useState(null); // conversation key of the in-place answer (AST-031)
  const q = useSuggestions(asked ? '' : text);
  const on = A?.enabled;
  const fallback = () => navigate(`/enquiries/new${text.trim() ? `?subject=${encodeURIComponent(text.trim().slice(0, 150))}` : ''}`);
  const ask = () => {
    if (!on) return fallback();
    const t = text.trim(); if (!t || A.running) return;
    A.newChat(null); setAsked(t);
    setTimeout(() => A.ask(t), 0);
  };
  const answer = asked && A.conv.messages.find(m => m.role === 'answer');
  const sameConv = answer && A.conv.messages.find(m => m.role === 'question')?.text === asked;
  return (
    <Card>
      <h2 className="text-section text-ink-900">Ask a question</h2>
      <p className="mb-3 text-small text-ink-500">{on ? 'Get an answer from portal data, or send your question to the Zeus team.' : 'Matching portal content is shown as you type. Otherwise the question goes to the Zeus team.'}</p>
      <form className="flex gap-2" onSubmit={e => { e.preventDefault(); ask(); }}>
        <label htmlFor="ask-zeus" className="sr-only">What would you like to know?</label>
        <input id="ask-zeus" value={text} onChange={e => { setText(e.target.value); setAsked(null); }} maxLength={on ? 1000 : 150} placeholder="What would you like to know?"
          className="field flex-1" autoComplete="off" />
        <Button type="submit" disabled={on && !!A.running}>Ask</Button>
      </form>
      {!asked && <>
        {q.isFetching && !q.data && <p className="mt-3 text-small text-ink-500">Looking for answers…</p>}
        <Suggestions q={q} text={text} />
        {text.trim().length >= 3 && q.data && !Object.values(q.data).some(a => a.length) && (
          <p className="mt-4 text-small text-ink-700">Nothing in the portal matches yet. Select <strong>Ask</strong> to {on ? 'get an answer, or send your question to the Zeus team' : 'send your question to the Zeus team'}.</p>
        )}
      </>}
      {asked && sameConv && (
        <div className="mt-5 border-t border-line pt-4">
          <AnswerBlock a={answer} canHandoff={false} isZeus={A.isZeus} latest={false} />
          {!answer.pending && (
            <div className="mt-4 flex flex-wrap items-center gap-4">
              {A.canHandoff && A.conv.id && <Button variant="secondary" onClick={() => navigate(`/enquiries/new?fromAssistant=${encodeURIComponent(A.conv.id)}`)}>Send to the Zeus team</Button>}
              <Button variant="tertiary" onClick={() => A.setOpen(true)}>Continue in Ask Zeus</Button>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}

// ───────── thread (ENQ-003..006) ─────────
const URL_RE = /(https?:\/\/[^\s]+|\/(?:catalogue|documents|reports|compliance|supply-chain|complaints|innovation|enquiries|manufacturing|testing|sustainability|commercial)\/[^\s]*)/g;
function linkify(text) {
  const parts = String(text).split(URL_RE);
  return parts.map((p, i) => i % 2
    ? (p.startsWith('/') ? <Link key={i} to={p} className="link font-normal">{p}</Link> : <a key={i} href={p} target="_blank" rel="noreferrer noopener" className="link font-normal break-all">{p}</a>)
    : <Fragment key={i}>{p}</Fragment>);
}

export function Thread({ data, onChanged, onBack }) {
  const e = data; const toast = useToast(); const navigate = useNavigate();
  const [confirm, setConfirm] = useState(null);
  const scroller = useRef(null);
  useEffect(() => {
    const el = scroller.current; if (!el) return;
    const target = e.firstUnreadId && el.querySelector(`[data-msg="${e.firstUnreadId}"]`);
    if (target) el.scrollTop = target.offsetTop - el.offsetTop - 12; else el.scrollTop = el.scrollHeight;
  }, [e.ref, e.messages.length, e.firstUnreadId]);

  const act = async (fn, okMsg) => {
    try { const r = await fn(); onChanged(r?.enquiry || r); if (okMsg) toast(okMsg); return r; } catch (err) { toast(err.message, 'error'); throw err; }
  };
  const transition = t => act(() => api(`/enquiries/${e.ref}/transitions`, { method: 'POST', body: { to: t.to } }), t.to === 'resolved' ? 'Marked as resolved' : t.to === 'closed' ? 'Enquiry closed' : 'Enquiry reopened');
  const patch = body => act(() => api(`/enquiries/${e.ref}`, { method: 'PATCH', body }), 'Enquiry updated');
  const convert = async to => {
    const r = await act(() => api(`/enquiries/${e.ref}/convert`, { method: 'POST', body: { to } }));
    if (r?.link) navigate(r.link);
  };

  const manageMenu = e.canManage ? [
    { label: 'Change priority to ' + (e.priority === 'urgent' ? 'normal' : 'urgent'), onClick: () => patch({ priority: e.priority === 'urgent' ? 'normal' : 'urgent' }) },
    { divider: true },
    !e.converted && { label: 'Convert to complaint', onClick: () => setConfirm('complaint') },
    !e.converted && { label: 'Convert to NPD idea', onClick: () => setConfirm('npd') },
  ] : null;

  return (
    <Card padded={false} className="flex h-[calc(100vh-220px)] min-h-[560px] flex-col">
      <header className="border-b border-line px-5 py-4">
        {onBack && <button type="button" onClick={onBack} className="mb-2 inline-flex items-center gap-1 text-small font-medium text-blue-600 lg:hidden"><ArrowLeft size={16} />All enquiries</button>}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-[18px] font-semibold leading-6 text-ink-900">{e.subject}</h2>
            <p className="mt-1 text-small text-ink-500"><span className="whitespace-nowrap">{e.ref}</span>{e.priority === 'urgent' && <> · <UrgentFlag /></>}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {e.allowedTransitions.map(t => (
              <Button key={t.to} size="sm" variant={t.to === 'resolved' ? 'secondary' : 'ghost'} onClick={() => transition(t)}>{t.label}</Button>
            ))}
            {manageMenu && <Menu items={manageMenu} label="Manage enquiry" />}
          </div>
        </div>
        <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-2.5 text-small sm:grid-cols-3">
          <Meta label="Status"><EnquiryStatus status={e.status} className="text-small text-ink-900" /></Meta>
          {!e.canManage && <Meta label="Category">{e.categoryLabel}</Meta>}
          <Meta label="Visible to">{e.shared ? 'Circle K colleagues' : 'Requester and Zeus'}</Meta>
          <Meta label="Opened">{e.createdBy?.name}, {date(e.createdAt)}{e.market ? ` · ${e.market}` : ''}</Meta>
          <div className="min-w-0"><dt className="text-caption text-ink-500">Assignee</dt>
            <dd className="min-w-0 text-ink-900">
              {e.canManage ? (
                <select aria-label="Assignee" className="field mt-0.5 h-7 w-full max-w-[14rem] py-0 text-small" value={e.assignee?.id || ''} onChange={ev => patch({ assigneeId: ev.target.value ? Number(ev.target.value) : null })}>
                  <option value="">Unassigned</option>
                  {(e.assignees || []).map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
              ) : e.assignee ? <span title={e.assignee.roleLabel}>{e.assignee.name}</span> : 'Not yet assigned'}
            </dd>
          </div>
          {e.canManage && (
            <div className="min-w-0"><dt className="text-caption text-ink-500">Category</dt>
              <dd><select aria-label="Category" className="field mt-0.5 h-7 w-full max-w-[14rem] py-0 text-small" value={e.category} onChange={ev => patch({ category: ev.target.value })}>
                {(e.categories || []).map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
              </select></dd>
            </div>
          )}
          {e.context && (
            <div className="min-w-0"><dt className="text-caption text-ink-500">Related to</dt>
              <dd>{e.context.link ? <Link to={e.context.link} className="text-blue-600 hover:text-blue-700">{e.context.label}</Link> : <span className="text-ink-700">{e.context.label}</span>}</dd>
            </div>
          )}
          {e.converted && (
            <div className="min-w-0"><dt className="text-caption text-ink-500">Converted</dt>
              <dd className="text-ink-900">{e.converted.type === 'npd' ? 'NPD idea' : 'Complaint'}{e.converted.id ? <> · {e.converted.link ? <Link to={e.converted.link} className="link">{e.converted.id}</Link> : e.converted.id}</> : ' (form opened)'}</dd>
            </div>
          )}
        </dl>
      </header>
      <SlaStrip e={e} />
      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto px-5 py-2 scrollbar-thin" aria-label="Messages" role="log">
        {e.assistantConversation && <ConversationBlock conversation={e.assistantConversation} />}
        {e.messages.map(m => (
          <div key={m.id} data-msg={m.id}>
            <ThreadMessage m={{ ...m, body: m.kind === 'message' ? linkify(m.body) : m.body }} />
            {m.attachments?.length > 0 && (
              <ul className={cx('mb-2 ml-11 flex flex-wrap gap-2', m.internal && 'px-3')}>
                {m.attachments.map(a => (
                  <li key={a.id}><button type="button" onClick={() => download(`/enquiries/${e.ref}/attachments/${a.id}`)}
                    className="inline-flex items-center gap-2 rounded-md border border-line bg-surface px-2.5 py-1.5 text-small hover:bg-canvas">
                    <FileTypeIcon mime={a.mime} size={16} />{a.name}<span className="text-caption text-ink-500">{bytes(a.size)}</span><Download size={14} className="text-ink-500" aria-hidden /></button></li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </div>
      {e.canReply ? <Composer e={e} onSent={onChanged} /> : (
        <div className="border-t border-line bg-canvas px-5 py-4 text-small text-ink-700">This enquiry is closed.{e.allowedTransitions.some(t => t.to === 'awaiting_zeus') && ' Reopen it to continue the conversation.'}</div>
      )}
      <ConfirmDialog open={!!confirm} onClose={() => setConfirm(null)} title={confirm === 'npd' ? 'Convert to NPD idea' : 'Convert to complaint'}
        message={`The ${confirm === 'npd' ? 'NPD idea' : 'complaint'} form opens pre-filled from this enquiry. The enquiry gets a system line and is marked as resolved.`}
        confirmLabel="Convert and open form" onConfirm={() => convert(confirm)} />
    </Card>
  );
}

function Meta({ label, children }) {
  return <div className="min-w-0"><dt className="text-caption text-ink-500">{label}</dt><dd className="text-ink-900">{children}</dd></div>;
}

function SlaStrip({ e }) {
  const s = e.sla || {};
  if (!s.firstResponseDue && !s.firstResponseAt) return null;
  let text, breached = false;
  if (s.firstResponseAt) {
    const h = s.respondedInHours;
    text = `Responded in ${h < 1 ? 'under 1 h' : h < 48 ? `${Math.round(h)} h` : `${Math.round(h / 24)} days`}`;
    breached = s.firstResponseBreached;
    if (['open', 'awaiting_zeus', 'awaiting_customer'].includes(e.status) && s.resolutionDue) {
      text += ` · Resolution due ${dateTime(s.resolutionDue)}`; breached = breached || s.resolutionBreached;
    }
  } else {
    text = `First response due ${dateTime(s.firstResponseDue)}`; breached = s.firstResponseBreached;
  }
  return (
    <div className="flex items-center gap-2 border-b border-line bg-canvas px-5 py-2 text-small text-ink-700">
      {breached && <span className="h-1.5 w-1.5 shrink-0 rounded-pill bg-danger-solid" aria-hidden />}{text}{breached && <span className="font-medium text-danger-fg">· Service level breached</span>}
    </div>
  );
}

function Composer({ e, onSent }) {
  const key = `z360.enquiry.draft.${e.ref}`;
  const [body, setBody] = useState(() => { try { return localStorage.getItem(key) || ''; } catch { return ''; } });
  const [internal, setInternal] = useState(false);
  const [files, setFiles] = useState([]);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(null);
  const [linkOpen, setLinkOpen] = useState(false);
  const fileRef = useRef(null); const ta = useRef(null); const toast = useToast();
  useEffect(() => { try { body ? localStorage.setItem(key, body) : localStorage.removeItem(key); } catch { /* ignore */ } }, [body, key]);

  const send = async (resolve = false) => {
    if (!body.trim() && !files.length) { setErr('Write a message.'); return; }
    setBusy(true); setErr(null);
    try {
      const fd = new FormData();
      fd.set('body', body.trim()); if (internal) fd.set('internal', 'true'); if (resolve) fd.set('resolve', 'true');
      files.forEach(f => fd.append('files', f));
      const r = await api(`/enquiries/${e.ref}/messages`, { method: 'POST', body: fd });
      setBody(''); setFiles([]); setInternal(false);
      onSent(r.enquiry);
      if (resolve) toast('Reply sent and enquiry marked as resolved');
    } catch (ex) { setErr(ex.fields?.body || ex.message); } finally { setBusy(false); }
  };
  const addFiles = list => {
    const next = [...files, ...list].slice(0, 5);
    const big = next.find(f => f.size > 20 * 1024 * 1024);
    if (big) { setErr(`${big.name} is larger than 20 MB.`); return; }
    setErr(null); setFiles(next);
  };
  const insertText = t => {
    const el = ta.current; const s = el?.selectionStart ?? body.length;
    setBody(b => `${b.slice(0, s)}${s && !/\s$/.test(b.slice(0, s)) ? ' ' : ''}${t} ${b.slice(s)}`);
  };

  return (
    <div className={cx('mt-auto shrink-0 border-t border-line px-5 py-3', internal ? 'bg-canvas' : 'bg-surface')}>
      <label htmlFor="composer" className="sr-only">{internal ? 'Internal note' : 'Reply'}</label>
      <TextArea id="composer" ref={ta} rows={3} maxLength={5000} value={body} onChange={ev => setBody(ev.target.value)}
        onKeyDown={ev => { if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); send(false); } }}
        placeholder={internal ? 'Internal note — visible to Zeus only' : 'Write a reply… (Ctrl+Enter to send)'} invalid={!!err} />
      {files.length > 0 && (
        <ul className="mt-2 flex flex-wrap gap-2">{files.map((f, i) => (
          <li key={i} className="inline-flex items-center gap-1.5 rounded-pill bg-canvas-alt px-2.5 py-1 text-caption"><FileTypeIcon mime={f.type} name={f.name} size={14} />{f.name} · {bytes(f.size)}
            <button type="button" aria-label={`Remove ${f.name}`} onClick={() => setFiles(files.filter((_, j) => j !== i))} className="rounded-pill p-0.5 hover:bg-white"><X size={12} /></button></li>))}
        </ul>
      )}
      {err && <p className="mt-1 text-small text-danger-fg" role="alert">{err}</p>}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <input ref={fileRef} type="file" multiple className="hidden" accept=".pdf,.xlsx,.docx,.png,.jpg,.jpeg,.webp,.csv" onChange={ev => { addFiles([...ev.target.files]); ev.target.value = ''; }} />
        <Button size="sm" variant="ghost" icon={Paperclip} onClick={() => fileRef.current?.click()} disabled={files.length >= 5}>Attach</Button>
        {e.canInternal && <Button size="sm" variant="ghost" onClick={() => setLinkOpen(true)}>Insert link</Button>}
        {e.canInternal && <Checkbox checked={internal} onChange={setInternal} label={<span className="text-small">Internal note</span>} />}
        <span className="ml-auto text-caption text-ink-500">{body.length.toLocaleString('en-GB')} / 5,000</span>
        {e.canManage && !internal && <Button size="sm" variant="secondary" loading={busy} onClick={() => send(true)}>Send and mark resolved</Button>}
        <Button size="sm" loading={busy} onClick={() => send(false)}>{internal ? 'Add note' : 'Send'}</Button>
      </div>
      <InsertLinkModal open={linkOpen} onClose={() => setLinkOpen(false)} onPick={link => { insertText(link); setLinkOpen(false); }} />
    </div>
  );
}

function InsertLinkModal({ open, onClose, onPick }) {
  const [q, setQ] = useState(''); const [d, setD] = useState('');
  useEffect(() => { const t = setTimeout(() => setD(q.trim()), 250); return () => clearTimeout(t); }, [q]);
  useEffect(() => { if (open) setQ(''); }, [open]);
  const res = useQuery({ queryKey: ['search', 'insert', d], queryFn: () => api('/search', { query: { q: d, limit: 5 } }), enabled: open && d.length >= 2 });
  const groups = (res.data?.groups || []).filter(g => ['product', 'document', 'report', 'regulation'].includes(g.type));
  return (
    <Modal open={open} onClose={onClose} title="Insert a portal link" width={560}>
      <Input data-autofocus value={q} onChange={e => setQ(e.target.value)} placeholder="Search a product, document, report or regulation" aria-label="Search" />
      <div className="mt-3 max-h-[50vh] overflow-y-auto">
        {groups.map(g => (
          <div key={g.type} className="mb-2">
            <p className="px-2 text-caption font-medium text-ink-500">{g.label}</p>
            {g.items.map(it => (
              <button key={it.id} type="button" onClick={() => onPick(it.link)} className="flex w-full items-center justify-between gap-3 rounded px-2 py-1.5 text-left hover:bg-canvas">
                <span className="min-w-0"><span className="block truncate text-body text-ink-900">{it.title}</span><span className="block truncate text-caption text-ink-500">{it.subtitle}</span></span>
                <span className="shrink-0 text-caption text-ink-500">{it.link}</span>
              </button>
            ))}
          </div>
        ))}
        {d.length >= 2 && res.data && !groups.length && <p className="p-2 text-small text-ink-500">No matching products, documents, reports or regulations.</p>}
      </div>
    </Modal>
  );
}

export function ThreadSkeleton() {
  return <Card className="min-h-[560px] space-y-4 p-6"><Skeleton className="h-6 w-2/3" /><Skeleton className="h-4 w-1/3" />{[1, 2, 3].map(i => <div key={i} className="flex gap-3"><Avatar first="" last="" /><div className="flex-1 space-y-2"><Skeleton className="h-4 w-1/4" /><Skeleton className="h-12 w-full" /></div></div>)}</Card>;
}


