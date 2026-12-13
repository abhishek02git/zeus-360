// Regulatory updates (spec 4.8.5, REG-040..043, WF-1004). Drawer via ?id=, authoring via ?new=1 or ?edit=<id>.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { ExternalLink, CheckCheck, Pencil, Send, Paperclip } from 'lucide-react';
import {
  Card, Async, StatusBadge, NewMarker, Chip, GlobalFilters, useFilters, Select, Drawer, Button, Modal, Field, Input, TextArea, Checkbox,
  ThreadMessage, Timeline, useToast, EmptyState, FilterEmpty, cx,
  RelatedPanel, drawerSteps } from '@/components/ui';
import { useApi, useListParams, useReference } from '@/lib/hooks.js';
import { api } from '@/lib/api.js';
import { useAuth } from '@/lib/auth.jsx';
import { date, num, bytes } from '@/lib/format.js';
import { ComplianceHeader, LegalFooter, ReviewState } from '@/components/compliance/Section.jsx';
import { linkTo } from '@/lib/links.js';

const IMPACTS = [{ value: 'high', label: 'High' }, { value: 'medium', label: 'Medium' }, { value: 'low', label: 'Low' }, { value: 'info', label: 'Information' }];
const impactLabel = i => IMPACTS.find(x => x.value === i)?.label || i;

export default function Updates() {
  const gf = useFilters(['market']);
  const ref = useReference();
  const { can } = useAuth();
  const [p, set] = useListParams({ regulation: '', impact: '', review: '', status: '', page: '1', id: '', new: '', edit: '' });
  const query = { ...gf.query, regulation: p.regulation || undefined, impact: p.impact || undefined, review: p.review || undefined, status: p.status || undefined, page: p.page };
  const q = useApi('reg-updates', '/reg-updates', query);
  const regs = (ref?.regulations || []).map(r => ({ value: r.code.toLowerCase().replace(/[^a-z0-9]/g, ''), label: r.code }));
  const sel = 'h-8 w-auto min-w-[140px] text-small';
  const allMarkets = (ref?.markets || []).length;
  const extra = (
    <>
      <Select aria-label="Regulation" className={sel} value={p.regulation} onChange={v => set({ regulation: v })} placeholder="All regulations" options={regs} />
      <Select aria-label="Impact" className={sel} value={p.impact} onChange={v => set({ impact: v })} placeholder="Any impact" options={IMPACTS} />
      <Select aria-label="Review state" className={sel} value={p.review} onChange={v => set({ review: v })} placeholder="Any review state"
        options={[{ value: 'to_review', label: 'To review' }, { value: 'reviewed', label: 'Reviewed' }]} />
      {can('regulations.edit') && <Select aria-label="Status" className={sel} value={p.status} onChange={v => set({ status: v })} placeholder="Published and draft"
        options={[{ value: 'published', label: 'Published' }, { value: 'draft', label: 'Draft' }]} />}
    </>
  );
  return (
    <>
      <ComplianceHeader tab="updates" packQuery={gf.query} filters={<GlobalFilters gf={gf} show={['market']} extra={extra} />} />
      <Async q={q}>{d => d.items.length ? (
        <>
          <p className="mb-3 text-small text-ink-500">{num(d.total)} updates · {num(d.meta.toReview)} to review</p>
          <Card padded={false}><ul className="divide-y divide-line-soft">{d.items.map(u => <UpdateCard key={u.id} u={u} allMarkets={allMarkets} onOpen={() => set({ id: String(u.id), page: p.page })} />)}</ul></Card>
          {d.total > d.pageSize && (
            <div className="mt-4 flex items-center justify-end gap-3 text-small">
              <Button variant="secondary" size="sm" disabled={d.page <= 1} onClick={() => set({ page: String(d.page - 1) })}>Previous</Button>
              <span>Page {d.page} of {Math.ceil(d.total / d.pageSize)}</span>
              <Button variant="secondary" size="sm" disabled={d.page * d.pageSize >= d.total} onClick={() => set({ page: String(d.page + 1) })}>Next</Button>
            </div>
          )}
        </>
      ) : (gf.isDefault && !p.regulation && !p.impact && !p.review && !p.status
        ? <Card><EmptyState title="No regulatory updates yet" /></Card>
        : <Card><FilterEmpty onReset={() => { gf.reset(); set({ regulation: '', impact: '', review: '', status: '' }); }} /></Card>)}</Async>
      <UpdateDrawer id={p.id} steps={drawerSteps(q.data, p.id, r => r.id, v => set({ id: String(v), page: p.page }))} onClose={() => set({ id: '', page: p.page })} onEdit={id => set({ id: '', edit: String(id), page: p.page })} />
      {(p.new === '1' || p.edit) && <AuthorModal id={p.edit || null} onClose={() => set({ new: '', edit: '', page: p.page })} onSaved={id => set({ new: '', edit: '', id: String(id), page: p.page })} />}
      <LegalFooter />
    </>
  );
}

const firstSentence = t => { const m = /^.*?[.!?](?=\s|$)/.exec(String(t || '').trim()); return m ? m[0] : t; };

function UpdateCard({ u, onOpen, allMarkets }) {
  const markets = !u.markets.length || (allMarkets && u.markets.length >= allMarkets) ? 'All markets' : u.markets.join(', ');
  return (
    <li>
      <button type="button" onClick={onOpen} className="flex w-full items-start gap-6 px-5 py-4 text-left hover:bg-canvas">
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-x-2 text-caption text-ink-500">
            <span className="font-medium text-ink-700">{u.regulation}</span><span aria-hidden>·</span>
            <span>{impactLabel(u.impact) === 'Information' ? 'For information' : `${impactLabel(u.impact)} impact`}</span><span aria-hidden>·</span>
            <span>{date(u.published) || 'Not published'}</span><span aria-hidden>·</span><span>{markets}</span>
            {u.productCount ? <><span aria-hidden>·</span><span>{u.productCount} products</span></> : null}
            {u.status === 'draft' && <StatusBadge status="draft" label="Draft – Zeus only" className="ml-1" />}
            {u.isNew && <span className="ml-1"><NewMarker /></span>}
          </p>
          <h2 className="mt-1 text-subtitle font-semibold text-ink-900">{u.title}</h2>
          {u.summary && <p className="mt-1 text-body text-ink-700">{firstSentence(u.summary)}</p>}
        </div>
        <div className="w-40 shrink-0 pt-0.5 text-right"><ReviewState u={u} /></div>
      </button>
    </li>
  );
}

function UpdateDrawer({ id, onClose, onEdit, steps }) {
  const q = useApi(['reg-update', id], `/reg-updates/${id}`, undefined, { enabled: !!id });
  const qc = useQueryClient(); const toast = useToast();
  const [reviewing, setReviewing] = useState(false); const [note, setNote] = useState(''); const [comment, setComment] = useState(''); const [busy, setBusy] = useState(false);
  useEffect(() => { setReviewing(false); setNote(''); setComment(''); }, [id]);
  const refresh = () => { qc.invalidateQueries({ queryKey: ['reg-update'] }); qc.invalidateQueries({ queryKey: ['reg-updates'] }); qc.invalidateQueries({ queryKey: ['compliance-overview'] }); };
  const review = async () => {
    setBusy(true);
    try { await api(`/reg-updates/${id}/review`, { method: 'POST', body: { note: note || undefined } }); refresh(); setReviewing(false); toast('Marked as reviewed for Circle K'); }
    catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  };
  const send = async () => {
    if (!comment.trim()) return;
    setBusy(true);
    try { await api(`/reg-updates/${id}/comments`, { method: 'POST', body: { body: comment } }); setComment(''); refresh(); }
    catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  };
  const u = q.data;
  return (
    <Drawer {...steps} open={!!id} onClose={onClose} width={680} title={u ? u.title : 'Regulatory update'}
      subtitle={u ? `${u.regulation} · Published ${date(u.published) || '–'}` : undefined}
      footer={u && (<>
        {u.canEdit && <Button variant="secondary" icon={Pencil} onClick={() => onEdit(u.id)}>Edit</Button>}
        {u.canReview && !reviewing && <Button icon={CheckCheck} onClick={() => setReviewing(true)}>Mark as reviewed</Button>}
      </>)}>
      <Async q={q}>{u => (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-small text-ink-700">{impactLabel(u.impact)} impact</span>
            {u.status === 'draft' ? <StatusBadge status="draft" label="Draft – Zeus only" /> : <ReviewState u={u} />}
            {u.markets.length ? u.markets.map(m => <Chip key={m}>{m}</Chip>) : <Chip>All markets</Chip>}
          </div>
          {u.reviewNote && <p className="text-small text-ink-700"><span className="text-ink-500">Review note: </span>{u.reviewNote}</p>}
          {reviewing && (
            <div className="rounded-md border border-line bg-canvas p-3">
              <Field label="Note (optional)" htmlFor="rv-note"><TextArea id="rv-note" rows={2} value={note} onChange={e => setNote(e.target.value)} /></Field>
              <div className="mt-2 flex justify-end gap-2"><Button variant="tertiary" onClick={() => setReviewing(false)}>Cancel</Button><Button loading={busy} onClick={review}>Confirm review</Button></div>
            </div>
          )}
          {u.summary && <p className="text-body text-ink-900">{u.summary}</p>}
          {[['What changed', u.whatChanged], ['Who is affected', u.whoAffected], ['Zeus’s assessment', u.zeusAssessment],
            ['What Circle K needs to do', u.customerAction], ['What Zeus will do', u.zeusAction]].map(([t, b]) => b && (
            <section key={t}><h3 className="mb-1 text-subtitle text-ink-900">{t}</h3><p className="whitespace-pre-line text-body text-ink-700">{b}</p></section>))}
          <p className="text-small text-ink-700">Effective date: <span className="font-semibold">{date(u.effective) || 'To confirm'}</span></p>
          {u.sourceUrl && <a href={u.sourceUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-small font-semibold text-blue-600 hover:underline">Source<ExternalLink size={14} aria-label="(opens in a new tab)" /></a>}
          {u.attachments.length > 0 && (
            <section><h3 className="mb-1 text-subtitle text-ink-900">Attachments</h3>
              {u.attachments.map(a => <p key={a.id} className="flex items-center gap-2 text-body"><Paperclip size={14} aria-hidden />{a.fileName} <span className="text-caption text-ink-500">{bytes(a.size)}</span></p>)}</section>
          )}
          <section>
            <h3 className="mb-1 text-subtitle text-ink-900">Affected products ({u.products.length})</h3>
            {u.products.length ? <div className="flex flex-wrap gap-2">{u.products.map(p => (
              <Link key={p.sku} to={linkTo.product(p.sku)} className="rounded-md border border-line px-2 py-0.5 text-caption font-medium text-blue-600 hover:bg-canvas hover:underline">{p.sku}</Link>))}</div>
              : <p className="text-body text-ink-500">No specific products – programme-wide.</p>}
          </section>
          <section>
            <h3 className="mb-1 text-subtitle text-ink-900">Comments</h3>
            {u.comments.length ? <div className="divide-y divide-line-soft">{u.comments.map(c => <ThreadMessage key={c.id} m={c} />)}</div>
              : <p className="text-body text-ink-500">No comments yet.</p>}
            <Field className="mt-3" label="Add a comment" htmlFor="rv-comment"><TextArea id="rv-comment" rows={3} value={comment} onChange={e => setComment(e.target.value)} /></Field>
            <div className="mt-2 flex justify-end"><Button size="sm" icon={Send} loading={busy} disabled={!comment.trim()} onClick={send}>Post comment</Button></div>
          </section>
          <section><h3 className="mb-2 text-subtitle text-ink-900">History</h3><Timeline events={u.history} /></section>
          <RelatedPanel compact groups={[
            { key: 'regulation', label: 'Regulation', items: [{ to: linkTo.regulation(String(u.regulation).toLowerCase().replace(/[^a-z0-9-]/g, '')), title: u.regulation }] },
            { key: 'documents', label: 'Evidence documents', items: [{ to: `/documents/browse?regulation=${encodeURIComponent(u.regulation)}`, title: `Documents for ${u.regulation}` }] },
          ]} />
        </div>
      )}</Async>
    </Drawer>
  );
}

const EMPTY = { regulation: '', title: '', periodLabel: '', published: '', effective: '', impact: 'medium', markets: [], summary: '', whatChanged: '',
  whoAffected: '', zeusAssessment: '', customerAction: '', zeusAction: '', sourceUrl: '', products: [] };

function AuthorModal({ id, onClose, onSaved }) {
  const ref = useReference();
  const existing = useApi(['reg-update', id], `/reg-updates/${id}`, undefined, { enabled: !!id });
  const products = useApi('compliance-matrix', '/compliance/matrix', {});
  const [f, setF] = useState(EMPTY); const [material, setMaterial] = useState(false); const [notify, setNotify] = useState(true);
  const [err, setErr] = useState({}); const [busy, setBusy] = useState(false);
  const qc = useQueryClient(); const toast = useToast();
  useEffect(() => {
    const u = existing.data;
    if (u) setF({ regulation: u.regulation.toLowerCase().replace(/[^a-z0-9]/g, ''), title: u.title || '', periodLabel: u.periodLabel || '', published: u.published || '',
      effective: u.effective || '', impact: u.impact || 'medium', markets: u.markets || [], summary: u.summary || '', whatChanged: u.whatChanged || '',
      whoAffected: u.whoAffected || '', zeusAssessment: u.zeusAssessment || '', customerAction: u.customerAction || '', zeusAction: u.zeusAction || '',
      sourceUrl: u.sourceUrl || '', products: u.products.map(p => p.sku) });
  }, [existing.data]);
  const set = (k, v) => setF(x => ({ ...x, [k]: v }));
  const isDraft = !id || existing.data?.status === 'draft';
  const save = async publish => {
    setBusy(true); setErr({});
    try {
      const body = { ...f, publish, material, notify };
      const r = id ? await api(`/reg-updates/${id}`, { method: 'PATCH', body }) : await api('/reg-updates', { method: 'POST', body });
      qc.invalidateQueries({ queryKey: ['reg-updates'] }); qc.invalidateQueries({ queryKey: ['reg-update'] }); qc.invalidateQueries({ queryKey: ['compliance-overview'] });
      toast(publish ? 'Update published' : 'Saved'); onSaved(r.id);
    } catch (e) { setErr(e.fields || { _: e.message }); } finally { setBusy(false); }
  };
  const allSkus = (products.data?.groups || []).flatMap(g => g.rows.map(r => r.sku));
  const regs = (ref?.regulations || []).map(r => ({ value: r.code.toLowerCase().replace(/[^a-z0-9]/g, ''), label: `${r.code} – ${r.name}` }));
  const toggle = (k, v) => set(k, f[k].includes(v) ? f[k].filter(x => x !== v) : [...f[k], v]);
  return (
    <Modal open onClose={onClose} width={880} title={id ? 'Edit regulatory update' : 'Add regulatory update'} footer={<>
      <Button variant="tertiary" onClick={onClose}>Cancel</Button>
      {isDraft && <Button variant="secondary" loading={busy} onClick={() => save(false)}>Save draft</Button>}
      <Button loading={busy} onClick={() => save(isDraft)}>{isDraft ? 'Publish' : 'Save changes'}</Button></>}>
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Regulation" required error={err.regulation} htmlFor="au-reg"><Select id="au-reg" value={f.regulation} onChange={v => set('regulation', v)} placeholder="Choose…" options={regs} /></Field>
        <Field label="Impact" htmlFor="au-imp"><Select id="au-imp" value={f.impact} onChange={v => set('impact', v)} options={IMPACTS} /></Field>
        <Field className="md:col-span-2" label="Title" required error={err.title} htmlFor="au-title"><Input id="au-title" value={f.title} onChange={e => set('title', e.target.value)} /></Field>
        <Field label="Period label" help="For example “Dec 2026”." htmlFor="au-pl"><Input id="au-pl" value={f.periodLabel} onChange={e => set('periodLabel', e.target.value)} /></Field>
        <Field label="Source URL" htmlFor="au-src"><Input id="au-src" type="url" value={f.sourceUrl} onChange={e => set('sourceUrl', e.target.value)} /></Field>
        <Field label="Published date" help="Defaults to today when published." htmlFor="au-pub"><Input id="au-pub" type="date" value={f.published} onChange={e => set('published', e.target.value)} /></Field>
        <Field label="Effective date" htmlFor="au-eff"><Input id="au-eff" type="date" value={f.effective} onChange={e => set('effective', e.target.value)} /></Field>
        <fieldset className="md:col-span-2"><legend className="label">Markets (none = all markets)</legend>
          <div className="flex flex-wrap gap-4">{(ref?.markets || []).map(m => <Checkbox key={m.code} label={m.name} checked={f.markets.includes(m.code)} onChange={() => toggle('markets', m.code)} />)}</div>
        </fieldset>
        {[['summary', 'Summary'], ['whatChanged', 'What changed'], ['whoAffected', 'Who is affected'], ['zeusAssessment', 'Zeus’s assessment'],
          ['customerAction', 'What Circle K needs to do'], ['zeusAction', 'What Zeus will do']].map(([k, l]) => (
          <Field key={k} label={l} htmlFor={`au-${k}`} className={k === 'summary' ? 'md:col-span-2' : ''}><TextArea id={`au-${k}`} rows={3} value={f[k]} onChange={e => set(k, e.target.value)} /></Field>))}
        <fieldset className="md:col-span-2"><legend className="label">Affected products ({f.products.length})</legend>
          <div className="flex max-h-40 flex-wrap gap-x-4 gap-y-1 overflow-y-auto rounded border border-line p-2">
            {allSkus.map(s => <Checkbox key={s} label={s} checked={f.products.includes(s)} onChange={() => toggle('products', s)} />)}</div>
        </fieldset>
        {isDraft ? <Checkbox className="md:col-span-2" label="Notify Circle K when published" checked={notify} onChange={setNotify} />
          : <Checkbox className="md:col-span-2" label="Material change – reset the review state and notify Circle K again" checked={material} onChange={setMaterial} />}
      </div>
      {err._ && <p className="mt-3 text-small text-danger-fg" role="alert">{err._}</p>}
    </Modal>
  );
}
