// Sample Requests list + detail drawer (?id=REF) — spec 4.5.3 (CAT-072/073), workflow 5.1.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Star } from 'lucide-react';
import {
  PageHeader, Card, Button, DataTable, StatusBadge, Drawer, Timeline, ProductArt, Field, Input, TextArea, Select, Segmented, TC, Spinner, ErrorState,
  ThreadMessage, EmptyState, useToast, RelatedPanel, cx, drawerSteps } from '@/components/ui';
import { api, download } from '@/lib/api.js';
import { useAuth } from '@/lib/auth.jsx';
import { useReference, useListParams, useParam } from '@/lib/hooks.js';
import { date, num } from '@/lib/format.js';
import { CatalogueTabs, FilterSelect } from '@/components/catalogue/shared.jsx';
import { SampleDialog } from '@/components/catalogue/SampleDialog.jsx';
import { DrawerAsync } from '@/components/supply/common.jsx';
import { linkTo } from '@/lib/links.js';

const STATUSES = [
  ['requested', 'Requested'], ['approved', 'Approved'], ['dispatched', 'Dispatched'], ['delivered', 'Delivered'], ['feedback_received', 'Feedback received'],
  ['closed', 'Closed'], ['declined', 'Declined'], ['cancelled', 'Cancelled'],
];
const LABEL = Object.fromEntries(STATUSES);
const TONE = { requested: 'pending', approved: 'info', dispatched: 'info', delivered: 'success', feedback_received: 'success', closed: 'neutral', declined: 'danger', cancelled: 'neutral' };
const SampleStatus = ({ s }) => <StatusBadge status={s} tone={TONE[s]} label={LABEL[s]} />;

export default function Samples() {
  const ref = useReference(); const { user, can } = useAuth();
  const [lp, setLp] = useListParams({ status: '', market: '', mine: '', page: '1', sort: 'createdAt:desc' });
  const [id, setId] = useParam('id', '');
  const [creating, setCreating] = useState(false);
  const query = { status: lp.status || undefined, market: lp.market || undefined, mine: lp.mine || undefined, page: lp.page, sort: lp.sort };
  const q = useQuery({ queryKey: ['samples', query], queryFn: () => api('/samples', { query }), placeholderData: prev => prev });
  const counts = q.data?.meta?.counts || {};
  const seesAll = user?.org === 'zeus' || user?.role === 'ck_category';

  return (
    <>
      <PageHeader section="catalogue" title="Catalogue"
        actions={can('samples.request') && <Button icon={Plus} onClick={() => setCreating(true)}>Request a sample</Button>}
        nav={<CatalogueTabs />} />

      <Card>
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <FilterSelect label="Status" value={lp.status} onChange={v => setLp({ status: v })} placeholder="All statuses" options={STATUSES.map(([v, l]) => ({ value: v, label: `${l}${counts[v] ? ` (${counts[v]})` : ''}` }))} />
          <FilterSelect label="Market" value={lp.market} onChange={v => setLp({ market: v })} placeholder="All markets" options={(ref?.markets || []).map(m => ({ value: m.code, label: m.name }))} width="w-40" />
          {seesAll && <div><Segmented label="Show" value={lp.mine ? '1' : ''} onChange={v => setLp({ mine: v })} options={[{ value: '', label: 'All' }, { value: '1', label: 'Mine' }]} /></div>}
          <div className="ml-auto flex items-center gap-2 text-small text-ink-500">
            {counts.requested > 0 && user?.org === 'zeus' && <span><span className="tnum font-medium text-ink-900">{counts.requested}</span> awaiting approval</span>}
          </div>
        </div>
        <DataTable data={q.data} loading={q.isLoading} error={q.error} onRetry={() => q.refetch()} sort={lp.sort} onSort={s => setLp({ sort: s })} onPage={n => setLp({ page: String(n) })}
          rowKey={r => r.ref} onRow={r => setId(r.ref, { replace: false })} selectedKey={id || undefined}
          onExport={() => download('/samples', { ...query, format: 'xlsx', page: undefined })}
          empty={<EmptyState title="No sample requests" action={can('samples.request') && <Button variant="secondary" onClick={() => setCreating(true)}>Request a sample</Button>}>
            Request samples of any catalogue product for store trials, quality checks or artwork checks.</EmptyState>}
          columns={[
            { key: 'ref', label: 'Reference', sortable: true, render: r => <span className="whitespace-nowrap">{r.ref}{r.overdue && <span className="ml-1.5 inline-block h-1.5 w-1.5 rounded-pill bg-warning-solid align-middle" role="img" aria-label="Awaiting approval for more than 2 working days" title="Awaiting approval for more than 2 working days" />}</span> },
            { key: 'items', label: 'Product(s)', render: r => (
              <span className="flex items-center gap-2">
                <span className="flex -space-x-3">{r.items.slice(0, 3).map(i => <ProductArt key={i.sku} product={i} size={32} className="ring-2 ring-surface" />)}</span>
                <span className="min-w-0"><span className="block max-w-[260px] truncate">{r.items.map(i => i.name).join(', ')}</span>
                  <span className="block whitespace-nowrap text-caption text-ink-500">{r.items.map(i => i.sku).join(', ')}</span></span>
              </span>) },
            { key: 'qty', label: 'Units', align: 'right', render: r => <span className="tnum">{num(r.qty)}</span> },
            { key: 'market', label: 'Market', sortable: true, render: r => <span className="whitespace-nowrap">{r.marketName}</span> },
            { key: 'requestedBy', label: 'Requested by', render: r => <span className="whitespace-nowrap">{r.requestedBy}</span> },
            { key: 'createdAt', label: 'Requested', sortable: true, render: r => <span className="whitespace-nowrap">{date(r.createdAt)}</span> },
            { key: 'neededBy', label: 'Needed by', sortable: true, render: r => <span className="whitespace-nowrap">{date(r.neededBy) || <span className="text-ink-400">–</span>}</span> },
            { key: 'status', label: 'Status', sortable: true, render: r => <SampleStatus s={r.status} /> },
          ]} />
      </Card>
      <p className="mt-3 text-caption text-ink-500">Samples are free of charge: up to 5 products per request and 500 units per product, normally dispatched within 5 working days of approval.</p>
      <SampleDrawer id={id} onClose={() => setId('', { replace: false })} steps={drawerSteps(q.data, id, r => r.ref, v => setId(v))} />
      <SampleDialog open={creating} onClose={() => setCreating(false)} product={null} />
    </>
  );
}

// ───────── Detail drawer (CAT-073) ─────────
function SampleDrawer({ id, onClose, steps }) {
  const q = useQuery({ queryKey: ['sample', id], queryFn: () => api(`/samples/${encodeURIComponent(id)}`), enabled: !!id });
  const s = q.data;
  return (
    <Drawer {...steps} open={!!id} onClose={onClose} width={640} title={id ? `Sample request ${id}` : ''} subtitle={s ? `${s.purpose} · ${s.marketName} · requested ${date(s.createdAt)} by ${s.requestedBy}` : undefined}>
      {id && <DrawerAsync q={q} onClose={onClose} noun="sample request" id={id}>{s => <SampleBody s={s} />}</DrawerAsync>}
    </Drawer>
  );
}

function Section({ title, children, className }) {
  return <section className={cx('mt-5', className)}><h3 className="mb-2 text-subtitle text-ink-900">{title}</h3>{children}</section>;
}

function SampleBody({ s }) {
  const qc = useQueryClient(); const toast = useToast(); const { user } = useAuth();
  const [action, setAction] = useState(null);
  const refresh = r => { qc.setQueryData(['sample', s.ref], r); qc.invalidateQueries({ queryKey: ['samples'] }); };
  const t = s.allowedTransitions;
  const ACTIONS = [
    ['approved', 'Approve', null, 'primary'], ['dispatched', 'Mark dispatched', null, 'primary'], ['delivered', s.mine ? 'I have received it' : 'Mark delivered', null, 'primary'],
    ['feedback_received', 'Give feedback', null, 'primary'], ['declined', 'Decline', null, 'secondary'], ['closed', 'Close', null, 'secondary'], ['cancelled', 'Cancel request', null, 'secondary'],
  ].filter(([k]) => t.includes(k));
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SampleStatus s={s.status} />
        {s.neededBy && <span className="text-small text-ink-700">Needed by <b>{date(s.neededBy)}</b></span>}
      </div>
      {ACTIONS.length > 0 && <div className="mt-3 flex flex-wrap gap-2">{ACTIONS.map(([k, l, I, v]) => <Button key={k} size="sm" variant={v} icon={I} onClick={() => setAction(k)}>{l}</Button>)}</div>}
      {action && <TransitionForm s={s} to={action} onDone={r => { refresh(r); setAction(null); toast(`Sample request ${s.ref}: ${LABEL[r.status]}`); }} onCancel={() => setAction(null)} />}

      <Section title="Products">
        <ul className="divide-y divide-line-soft rounded-md border border-line">
          {s.items.map(i => (
            <li key={i.sku} className="flex items-center gap-3 px-3 py-2">
              <ProductArt product={i} size={40} />
              <div className="min-w-0 flex-1"><Link to={linkTo.product(i.sku)} className="block truncate text-body font-medium text-blue-600 hover:underline">{i.name}</Link>
                <span className="text-caption text-ink-500"><span className="whitespace-nowrap">{i.sku}</span> · {i.materialShort}</span></div>
              <span className="tnum whitespace-nowrap text-body text-ink-900">{num(i.qty)} units</span>
            </li>
          ))}
        </ul>
      </Section>

      <div className="grid grid-cols-1 gap-x-6 sm:grid-cols-2">
        <Section title="Deliver to">
          <address className="text-body not-italic text-ink-700">
            <b className="text-ink-900">{s.delivery.contactName}</b><br />{s.delivery.company}<br />{s.delivery.address1}{s.delivery.address2 && <><br />{s.delivery.address2}</>}<br />
            {s.delivery.postcode} {s.delivery.city}<br />{s.delivery.country}<br />{s.delivery.phone}
          </address>
        </Section>
        <Section title="Shipping">
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-body">
            <dt className="text-ink-500">Carrier</dt><dd><TC value={s.carrier} /></dd>
            <dt className="text-ink-500">Tracking ref.</dt><dd><TC value={s.trackingRef} /></dd>
            <dt className="text-ink-500">Dispatched</dt><dd>{date(s.dispatchedAt) || '–'}</dd>
            <dt className="text-ink-500">Delivered</dt><dd>{date(s.deliveredAt) || '–'}</dd>
          </dl>
          {s.declineReason && <p className="mt-2 text-small text-danger-fg">Declined: {s.declineReason}</p>}
        </Section>
      </div>

      {s.notes && <Section title="Notes"><p className="whitespace-pre-line text-body text-ink-700">{s.notes}</p></Section>}

      {s.feedback && (
        <Section title="Feedback">
          <div className="rounded-md border border-line p-3">
            <div className="flex items-center gap-3"><StatusBadge status={s.feedback.outcome === 'approved_for_use' ? 'approved' : s.feedback.outcome === 'not_suitable' ? 'rejected' : 'review_required'} label={s.feedback.outcomeLabel} />
              <span className="flex" aria-label={`${s.feedback.rating} out of 5`}>{[1, 2, 3, 4, 5].map(n => <Star key={n} size={16} className={n <= s.feedback.rating ? 'fill-ink-700 text-ink-700' : 'text-ink-400'} aria-hidden />)}</span></div>
            {s.feedback.comment && <p className="mt-2 text-body text-ink-700">{s.feedback.comment}</p>}
            {s.feedback.outcome === 'not_suitable' && s.mine && <Button className="mt-3" size="sm" variant="secondary" to={`/enquiries/new?category=product&sku=${encodeURIComponent(s.items[0]?.sku || '')}&subject=${encodeURIComponent(`Sample ${s.ref} not suitable`)}`}>Raise an enquiry</Button>}
          </div>
        </Section>
      )}

      <Section title="Timeline"><Timeline events={[...s.events].reverse().map(e => ({ ...e, title: e.to ? `${e.from ? `${LABEL[e.from] || e.from} → ` : ''}${LABEL[e.to] || e.to}` : undefined }))} /></Section>

      <Section title="Messages">
        {s.comments.length ? s.comments.map(c => <ThreadMessage key={c.id} m={c} />) : <p className="text-body text-ink-500">No messages yet.</p>}
        <MessageBox s={s} onSent={refresh} zeus={user?.org === 'zeus'} />
      </Section>
      <RelatedPanel compact groups={[
        { key: 'products', label: 'Products', items: s.items.map(i => ({ to: linkTo.product(i.sku), title: i.sku, sub: i.name })) },
        s.npd && { key: 'npd', label: 'NPD project', items: [{ to: linkTo.npd(s.npd.ref), title: s.npd.ref, sub: s.npd.title }] },
      ]} />
    </div>
  );
}

function MessageBox({ s, onSent, zeus }) {
  const [body, setBody] = useState(''); const [internal, setInternal] = useState(false); const [busy, setBusy] = useState(false); const toast = useToast();
  const send = async () => {
    if (!body.trim()) return;
    setBusy(true);
    try { onSent(await api(`/samples/${s.ref}/comments`, { method: 'POST', body: { body, internal } })); setBody(''); setInternal(false); }
    catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  };
  return (
    <div className="mt-3">
      <label htmlFor="smp-msg" className="sr-only">Message</label>
      <TextArea id="smp-msg" rows={3} value={body} onChange={e => setBody(e.target.value)} placeholder="Write a message…" />
      <div className="mt-2 flex items-center justify-between">
        {zeus ? <label className="flex items-center gap-2 text-small text-ink-700"><input type="checkbox" className="h-4 w-4 accent-blue-600" checked={internal} onChange={e => setInternal(e.target.checked)} />Internal note (Zeus only)</label> : <span />}
        <Button size="sm" loading={busy} disabled={!body.trim()} onClick={send}>Send</Button>
      </div>
    </div>
  );
}

const OUTCOMES = [{ value: 'approved_for_use', label: 'Approved for use' }, { value: 'not_suitable', label: 'Not suitable' }, { value: 'more_testing_needed', label: 'More testing needed' }];

function TransitionForm({ s, to, onDone, onCancel }) {
  const today = new Date().toISOString().slice(0, 10);
  const [f, setF] = useState({ comment: '', carrier: '', trackingRef: '', dispatchedAt: today, deliveredAt: today, expectedDispatch: '', outcome: '', rating: '', fbComment: '' });
  const [errors, setErrors] = useState({}); const [busy, setBusy] = useState(false);
  useEffect(() => { setErrors({}); }, [to]);
  const set = k => e => setF(x => ({ ...x, [k]: e?.target ? e.target.value : e }));
  const submit = async () => {
    const body = { to, comment: f.comment || undefined };
    if (to === 'dispatched') Object.assign(body, { carrier: f.carrier, trackingRef: f.trackingRef, dispatchedAt: f.dispatchedAt });
    if (to === 'delivered') body.deliveredAt = f.deliveredAt;
    if (to === 'approved' && f.expectedDispatch) body.expectedDispatch = f.expectedDispatch;
    if (to === 'feedback_received') {
      const e = {}; if (!f.outcome) e['feedback.outcome'] = 'Choose an outcome'; if (!f.rating) e['feedback.rating'] = 'Choose a rating';
      if (Object.keys(e).length) { setErrors(e); return; }
      body.feedback = { outcome: f.outcome, rating: Number(f.rating), comment: f.fbComment || undefined };
    }
    if (to === 'declined' && !f.comment.trim()) { setErrors({ comment: 'Give a reason' }); return; }
    setBusy(true); setErrors({});
    try { onDone(await api(`/samples/${s.ref}/transitions`, { method: 'POST', body })); }
    catch (e) { setErrors(e.fields || { _: e.message }); } finally { setBusy(false); }
  };
  const title = { approved: 'Approve request', declined: 'Decline request', dispatched: 'Mark dispatched', delivered: 'Confirm delivery', feedback_received: 'Give feedback', closed: 'Close request', cancelled: 'Cancel request' }[to];
  return (
    <div className="mt-4 rounded-md border border-line p-4">
      <h3 className="text-subtitle text-ink-900">{title}</h3>
      {errors._ && <p className="mt-2 text-small text-danger-fg" role="alert">{errors._}</p>}
      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
        {to === 'approved' && <Field label="Expected dispatch date" htmlFor="tr-exp"><Input id="tr-exp" type="date" value={f.expectedDispatch} onChange={set('expectedDispatch')} /></Field>}
        {to === 'dispatched' && <>
          <Field label="Carrier" required htmlFor="tr-car" error={errors.carrier}><Input id="tr-car" value={f.carrier} onChange={set('carrier')} /></Field>
          <Field label="Tracking reference" required htmlFor="tr-trk" error={errors.trackingRef}><Input id="tr-trk" value={f.trackingRef} onChange={set('trackingRef')} /></Field>
          <Field label="Dispatch date" required htmlFor="tr-dd" error={errors.dispatchedAt}><Input id="tr-dd" type="date" value={f.dispatchedAt} onChange={set('dispatchedAt')} /></Field>
        </>}
        {to === 'delivered' && <Field label="Delivery date" required htmlFor="tr-del" error={errors.deliveredAt}><Input id="tr-del" type="date" value={f.deliveredAt} onChange={set('deliveredAt')} /></Field>}
        {to === 'feedback_received' && <>
          <Field label="Outcome" required htmlFor="tr-out" error={errors['feedback.outcome']}><Select id="tr-out" value={f.outcome} onChange={set('outcome')} placeholder="Choose…" options={OUTCOMES} /></Field>
          <Field label="Rating" required htmlFor="tr-rat" error={errors['feedback.rating']}><Select id="tr-rat" value={f.rating} onChange={set('rating')} placeholder="Choose…" options={[5, 4, 3, 2, 1].map(n => ({ value: String(n), label: `${n} – ${['Poor', 'Fair', 'Good', 'Very good', 'Excellent'][n - 1]}` }))} /></Field>
          <Field className="sm:col-span-2" label="Comments" htmlFor="tr-fbc"><TextArea id="tr-fbc" rows={3} value={f.fbComment} onChange={set('fbComment')} /></Field>
        </>}
        {to !== 'feedback_received' && <Field className="sm:col-span-2" label={to === 'declined' ? 'Reason' : 'Comment'} required={to === 'declined'} htmlFor="tr-com" error={errors.comment}>
          <TextArea id="tr-com" rows={2} value={f.comment} onChange={set('comment')} /></Field>}
      </div>
      <div className="mt-3 flex justify-end gap-2">
        <Button variant="tertiary" onClick={onCancel}>Back</Button>
        <Button variant={['declined', 'cancelled'].includes(to) ? 'danger' : 'primary'} loading={busy} onClick={submit}>{title}</Button>
      </div>
    </div>
  );
}
