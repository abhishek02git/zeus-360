// New enquiry (spec 4.15 ENQ-010..018). Pre-filled from the query string (ENQ-020):
// ?subject=&category=&contextType=&contextId=&market=&priority=&message= — or shorthand ?sku= ?order= ?document= ?regulation= ?complaint= ?report= ?shipment= ?batch=
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { PageHeader, Card, Field, Input, TextArea, Select, Checkbox, Button, Segmented, useToast, FileTypeIcon, Chip, useLeaveGuard } from '@/components/ui';
import { useReturnTo } from '@/lib/nav.js';
import { api } from '@/lib/api.js';
import { useApi, useReference } from '@/lib/hooks.js';
import { useAuth } from '@/lib/auth.jsx';
import { bytes } from '@/lib/format.js';
import { useSuggestions, Suggestions } from '@/components/platform/Enquiry.jsx';
import { linkTo } from '@/lib/links.js';

const CONTEXTS = [
  { value: 'product', label: 'Product', search: true }, { value: 'order', label: 'Order', search: true }, { value: 'shipment', label: 'Shipment' },
  { value: 'document', label: 'Document', search: true }, { value: 'regulation', label: 'Regulation', search: true },
  { value: 'complaint', label: 'Complaint', search: true }, { value: 'report', label: 'Report', search: true }, { value: 'batch', label: 'Batch' },
];
const CONTEXT_URL = {
  product: linkTo.product, order: linkTo.order, shipment: linkTo.shipment, document: linkTo.document,
  regulation: linkTo.regulation, complaint: linkTo.complaint, report: linkTo.report, batch: linkTo.batch,
};
const SHORT = { sku: 'product', order: 'order', shipment: 'shipment', document: 'document', regulation: 'regulation', complaint: 'complaint', report: 'report', batch: 'batch' };

export default function NewEnquiry() {
  const [sp] = useSearchParams(); const navigate = useNavigate(); const toast = useToast(); const qc = useQueryClient();
  const { user } = useAuth(); const ref = useReference();
  const meta = useApi(['enquiries', 'meta'], '/enquiries/meta', undefined, { staleTime: 300_000 });
  const pre = useMemo(() => {
    let contextType = sp.get('contextType') || ''; let contextId = sp.get('contextId') || '';
    for (const [k, t] of Object.entries(SHORT)) if (!contextType && sp.get(k)) { contextType = t; contextId = sp.get(k); }
    return { subject: sp.get('subject') || '', category: sp.get('category') || '', contextType, contextId, market: sp.get('market') || '', priority: sp.get('priority') === 'urgent' ? 'urgent' : 'normal', message: sp.get('message') || '' };
  }, [sp]);
  const [f, setF] = useState({ ...pre, shared: true });
  // AST-032: ?fromAssistant=<conversationId> pre-fills from the Ask Zeus conversation and attaches it.
  const fromAssistant = sp.get('fromAssistant') || '';
  const conv = useQuery({ queryKey: ['assistant', 'conversation', fromAssistant], queryFn: () => api(`/assistant/conversations/${encodeURIComponent(fromAssistant)}`), enabled: !!fromAssistant });
  const [base, setBase] = useState(pre);
  useEffect(() => {
    const c = conv.data; if (!c) return;
    const qs = (c.messages || []).filter(m => m.role === 'question'); const as = (c.messages || []).filter(m => m.role === 'answer');
    const d = as[as.length - 1]?.handoffDraft || {};
    const rel = d.related || c.context || null;
    const next = { subject: (d.subject || qs[0]?.text || '').slice(0, 150), category: d.category || '', contextType: rel?.entity || '', contextId: rel?.ref ? String(rel.ref) : '',
      message: qs[qs.length - 1]?.text || '' };
    setF(x => ({ ...x, ...next })); setBase(b => ({ ...b, ...next }));
    if (rel?.label) setContextLabel(`${rel.label} · ${rel.ref}`);
  }, [conv.data]); // eslint-disable-line react-hooks/exhaustive-deps
  const convCounts = conv.data ? { q: conv.data.messages.filter(m => m.role === 'question').length, a: conv.data.messages.filter(m => m.role === 'answer').length } : null;
  const [files, setFiles] = useState([]); const [errors, setErrors] = useState({}); const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);
  const [contextLabel, setContextLabel] = useState('');
  const guard = useLeaveGuard(f.subject !== base.subject || f.message !== base.message || f.category !== base.category || files.length > 0);
  const returnTo = useReturnTo('/enquiries');
  const set = (k, v) => { setF(x => ({ ...x, [k]: v })); setErrors(e => ({ ...e, [k]: undefined })); };
  const markets = ref?.markets || [];
  useEffect(() => { if (!f.market && markets.length === 1) set('market', markets[0].code); }, [markets.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const sugg = useSuggestions(f.subject);

  const validate = () => {
    const e = {};
    if (f.subject.trim().length < 5) e.subject = 'Use at least 5 characters.';
    if (f.subject.trim().length > 150) e.subject = 'Use at most 150 characters.';
    if (!f.category) e.category = 'Choose a category.';
    if (f.message.trim().length < 10) e.message = 'Use at least 10 characters.';
    if (f.contextType && !f.contextId) e.contextId = 'Choose the related record, or clear the type.';
    setErrors(e); return !Object.keys(e).length;
  };
  const submit = async ev => {
    ev.preventDefault();
    if (!validate()) return;
    setBusy(true);
    try {
      const r = await api('/enquiries', { method: 'POST', body: {
        subject: f.subject.trim(), category: f.category, contextType: f.contextType || null, contextId: f.contextType ? f.contextId : null,
        market: f.market || null, priority: f.priority, message: f.message.trim(), shared: f.shared,
        ...(conv.data ? { assistantConversationId: conv.data.id } : {}) } });
      if (files.length) {
        const fd = new FormData(); fd.set('body', `Attached ${files.length === 1 ? 'file' : `${files.length} files`}`); files.forEach(x => fd.append('files', x));
        await api(`/enquiries/${r.ref}/messages`, { method: 'POST', body: fd }).catch(e => toast(`Enquiry sent, but the attachments failed: ${e.message}`, 'warning'));
      }
      qc.invalidateQueries({ queryKey: ['enquiries'] });
      toast(`Enquiry ${r.ref} sent to Zeus`);
      guard.release();
      navigate(linkTo.enquiry(r.ref), { replace: true });
    } catch (e) {
      setErrors(e.fields || {}); toast(e.message, 'error');
    } finally { setBusy(false); }
  };
  const addFiles = list => {
    const next = [...files, ...list].slice(0, 5);
    const big = next.find(x => x.size > 20 * 1024 * 1024);
    if (big) { setErrors(e => ({ ...e, files: `${big.name} is larger than 20 MB.` })); return; }
    setErrors(e => ({ ...e, files: undefined })); setFiles(next);
  };

  return (
    <>
      <PageHeader section="enquiries" title="New enquiry" trail={[{ label: 'New enquiry' }]} />
      {pre.contextType && pre.contextId && CONTEXT_URL[pre.contextType] && (
        <p className="-mt-3 mb-4 text-small text-ink-500">About {CONTEXTS.find(c => c.value === pre.contextType)?.label.toLowerCase()} <Link className="font-medium text-blue-600 hover:underline" to={CONTEXT_URL[pre.contextType](pre.contextId)}>{pre.contextId}</Link>
          {pre.contextType === 'product' && sp.get('regulation') && <>, regulation <Link className="font-medium text-blue-600 hover:underline" to={CONTEXT_URL.regulation(sp.get('regulation'))}>{sp.get('regulation')}</Link></>}</p>
      )}
      <Card className="max-w-[720px]">
        <form onSubmit={submit} noValidate className="space-y-5">
          <Field label="Subject" required htmlFor="enq-subject" error={errors.subject} help="5 to 150 characters.">
            <Input id="enq-subject" value={f.subject} maxLength={150} onChange={e => set('subject', e.target.value)} invalid={!!errors.subject} autoFocus />
          </Field>
          <Suggestions q={sugg} text={f.subject} compact />
          <div className="grid gap-5 md:grid-cols-2">
            <Field label="Category" required htmlFor="enq-cat" error={errors.category}>
              <Select id="enq-cat" value={f.category} onChange={v => set('category', v)} placeholder="Choose a category" options={(meta.data?.categories || []).map(c => ({ value: c.id, label: c.label }))} />
            </Field>
            <Field label="Market" htmlFor="enq-market" help={user?.allMarkets ? 'Optional — leave empty for all markets.' : undefined}>
              <Select id="enq-market" value={f.market} onChange={v => set('market', v)} placeholder={markets.length === 1 ? undefined : 'All markets / not market-specific'} options={markets.map(m => ({ value: m.code, label: m.name }))} disabled={markets.length === 1} />
            </Field>
          </div>
          <ContextPicker f={f} set={set} error={errors.contextId} label={contextLabel} setLabel={setContextLabel} />
          <Field label="Priority">
            <Segmented label="Priority" value={f.priority} onChange={v => set('priority', v)} options={[{ value: 'normal', label: 'Normal' }, { value: 'urgent', label: 'Urgent' }]} />
            {f.priority === 'urgent' && <p className="mt-1 text-small text-warning-fg">Use Urgent only when supply or safety is at risk.</p>}
          </Field>
          <Field label="Message" required htmlFor="enq-msg" error={errors.message}>
            <TextArea id="enq-msg" rows={7} maxLength={5000} value={f.message} onChange={e => set('message', e.target.value)} invalid={!!errors.message}
              placeholder="Describe your question. Include SKUs, order numbers, batch codes or store names where relevant." />
            <p className="mt-1 text-right text-caption text-ink-500">{f.message.length.toLocaleString('en-GB')} / 5,000</p>
          </Field>
          {convCounts && (
            <p className="text-small text-ink-700"><span className="text-ink-500">Conversation attached</span> · {convCounts.q} {convCounts.q === 1 ? 'question' : 'questions'}, {convCounts.a} {convCounts.a === 1 ? 'answer' : 'answers'}</p>
          )}
          {fromAssistant && conv.isError && <p className="text-small text-ink-500">The Ask Zeus conversation could not be loaded, so it is not attached.</p>}
          <Field label="Attachments" error={errors.files} help="Up to 5 files, 20 MB each (PDF, Excel, Word, CSV or images).">
            <input ref={fileRef} type="file" multiple className="hidden" accept=".pdf,.xlsx,.docx,.png,.jpg,.jpeg,.webp,.csv" onChange={e => { addFiles([...e.target.files]); e.target.value = ''; }} />
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="secondary" size="sm" onClick={() => fileRef.current?.click()} disabled={files.length >= 5}>Add files</Button>
              {files.map((x, i) => <Chip key={i} onRemove={() => setFiles(files.filter((_, j) => j !== i))}><FileTypeIcon mime={x.type} name={x.name} size={14} />{x.name} · {bytes(x.size)}</Chip>)}
            </div>
          </Field>
          {user?.org === 'circle_k' && (
            <Checkbox checked={f.shared} onChange={v => set('shared', v)} label="Visible to my Circle K colleagues" />
          )}
          {user?.org === 'circle_k' && !f.shared && <p className="-mt-3 text-small text-ink-500">Only you and the Zeus team will see this enquiry.</p>}
          <div className="flex justify-end gap-3 border-t border-line pt-5">
            <Button variant="tertiary" onClick={() => guard.confirm(returnTo)}>Cancel</Button>
            <Button type="submit" loading={busy}>Send enquiry</Button>
          </div>
        </form>
      </Card>
      {guard.dialog}
      <p className="mt-3 max-w-[720px] text-caption text-ink-500">Answered by the Zeus account and QA teams. First response within 1 working day; urgent within 4 working hours.</p>
    </>
  );
}

function ContextPicker({ f, set, error, label, setLabel }) {
  const ctx = CONTEXTS.find(c => c.value === f.contextType);
  const [q, setQ] = useState(''); const [d, setD] = useState(''); const [open, setOpen] = useState(false);
  useEffect(() => { const t = setTimeout(() => setD(q.trim()), 250); return () => clearTimeout(t); }, [q]);
  const res = useQuery({ queryKey: ['search', 'ctx', f.contextType, d], queryFn: () => api('/search', { query: { q: d, type: f.contextType, pageSize: 8 } }), enabled: !!ctx?.search && d.length >= 2 });
  const items = res.data?.groups?.[0]?.items || [];
  const idFor = it => f.contextType === 'product' ? it.sku : ['order', 'complaint'].includes(f.contextType) ? it.title : f.contextType === 'regulation' ? decodeURIComponent(it.link.split('/').pop()) : String(it.id);
  return (
    <Field label="Related to" error={error} help="Optional: the product, order, document or other record your question is about.">
      <div className="grid gap-3 md:grid-cols-[180px_1fr]">
        <Select aria-label="Record type" value={f.contextType} onChange={v => { set('contextType', v); set('contextId', ''); setLabel(''); setQ(''); }} placeholder="Nothing specific" options={CONTEXTS.map(c => ({ value: c.value, label: c.label }))} />
        {ctx && !ctx.search && <Input aria-label={`${ctx.label} reference`} value={f.contextId} onChange={e => set('contextId', e.target.value)} placeholder={`${ctx.label} reference`} />}
        {ctx && ctx.search && (f.contextId ? (
          <div className="flex h-9 items-center"><Chip onRemove={() => { set('contextId', ''); setLabel(''); }}>{label || `${ctx.label} ${decodeURIComponent(f.contextId)}`}</Chip></div>
        ) : (
          <div className="relative">
            <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-500" aria-hidden />
            <input className="field pl-9" value={q} onChange={e => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)}
              placeholder={`Search ${ctx.label.toLowerCase()}s…`} aria-label={`Search ${ctx.label.toLowerCase()}s`} />
            {open && d.length >= 2 && (
              <ul role="listbox" className="absolute left-0 right-0 top-10 z-20 max-h-64 overflow-y-auto rounded-md border border-line bg-surface py-1 shadow-raised">
                {items.map(it => (
                  <li key={it.id}><button type="button" role="option" aria-selected={false} className="block w-full px-3 py-1.5 text-left hover:bg-canvas"
                    onMouseDown={e => e.preventDefault()} onClick={() => { set('contextId', idFor(it)); setLabel(`${it.title}${it.subtitle ? ` · ${it.subtitle.split(' · ')[0]}` : ''}`); setOpen(false); }}>
                    <span className="block truncate text-body text-ink-900">{it.title}</span><span className="block truncate text-caption text-ink-500">{it.subtitle}</span></button></li>
                ))}
                {res.data && !items.length && <li className="px-3 py-2 text-small text-ink-500">No match in your markets.</li>}
              </ul>
            )}
          </div>
        ))}
      </div>
    </Field>
  );
}
