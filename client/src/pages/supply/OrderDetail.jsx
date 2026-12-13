// Order detail (spec SUP-014..020, workflow 5.2). Action buttons come only from the API's allowedTransitions (API-009).
import { useRef, useState } from 'react';
import { Link, useParams, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Truck, Ship, Upload, Download, MessageSquareWarning, Headset, RotateCcw, Info } from 'lucide-react';
import {
  PageHeader, Card, Grid, Col, SectionHeader, StatusBadge, Button, Stepper, Timeline, DefList, Modal, ConfirmDialog, Field, Input, TextArea,
  useToast, RecordAsync, RelatedCard, ProductArt, EmptyState, FileTypeIcon, TC, cx, SeedNote,
} from '@/components/ui';
import { useApi } from '@/lib/hooks.js';
import { useAuth } from '@/lib/auth.jsx';
import { api, download } from '@/lib/api.js';
import { num, date, dateTime, money, bytes } from '@/lib/format.js';
import { AskAboutButton } from '@/components/assistant/Panel.jsx';
import { linkTo } from '@/lib/links.js';

export default function OrderDetail() {
  const { ref } = useParams();
  const q = useApi(['order', ref], `/orders/${ref}`);
  return <RecordAsync q={q} section="supply_chain" list={{ to: '/supply-chain/orders', label: 'Orders' }} noun="Order" id={ref}>{o => <Detail o={o} refetch={q.refetch} />}</RecordAsync>;
}

function Detail({ o, refetch }) {
  const { can } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [dialog, setDialog] = useState(null); // transition object
  const commercial = can('commercial.view');

  const apply = async (body) => {
    const r = await api(`/orders/${o.ref}/transitions`, { method: 'POST', body: { ...body, expectedUpdatedAt: o.updatedAt } });
    qc.setQueryData(['order', o.ref, undefined], r); qc.invalidateQueries({ queryKey: ['orders'] }); await refetch();
    toast(`Order ${o.ref}: ${r.status.replace(/_/g, ' ')}`);
  };
  const start = t => {
    if (t.to === 'submitted' && !t.release) return apply({ to: 'submitted' }).catch(e => toast(e.message, 'error'));
    if (!t.requires.length && !t.danger && t.to !== 'dispatched' && t.to !== 'closed' && !t.release) return apply({ to: t.to }).catch(e => toast(e.message, 'error'));
    setDialog(t);
  };
  const actions = o.allowedTransitions;
  const primary = actions.find(a => a.primary);
  const showDelivered = o.lines.some(l => l.casesDelivered != null);
  const showLineStatus = new Set(o.lines.map(l => l.lineStatus)).size > 1; // only when lines differ from each other
  const hold = o.status === 'on_hold' || o.status === 'cancelled' || o.status === 'rejected';

  return (
    <>
      <PageHeader section="supply_chain" title={o.ref} trail={[{ label: 'Orders', to: '/supply-chain/orders' }, { label: o.ref }]}
        description={<span className="flex flex-wrap items-center gap-x-3 gap-y-1"><StatusBadge status={o.status} />{o.urgent && <span className="rounded border border-line px-1 text-caption text-ink-700">Urgent</span>}
          <span>PO <TC value={o.poNumber} /></span><span>· {o.marketName}</span><span>· {o.wholesaler}</span></span>}
        actions={<>
          {actions.filter(a => !a.primary).map(a => <Button key={a.to + a.label} variant={a.danger ? 'tertiary' : 'secondary'} className={a.danger ? '!text-danger-fg' : ''} onClick={() => start(a)}>{a.label}</Button>)}
          {can('orders.request') && <Button variant="secondary" icon={RotateCcw} to={`/supply-chain/orders/new?from=${o.ref}`}>Reorder</Button>}
          {['delivered', 'closed'].includes(o.status) && <Button variant="secondary" icon={MessageSquareWarning} to={`/complaints/new?order=${o.ref}`}>Raise complaint</Button>}
          <AskAboutButton entity="order" refId={o.ref} />
          <Button variant="secondary" icon={Headset} to={`/enquiries/new?order=${o.ref}`}>Send an enquiry</Button>
          {primary && <Button onClick={() => start(primary)}>{primary.label}</Button>}
        </>} />

      {o.amendmentPending && <AmendmentBanner o={o} refetch={refetch} />}

      <Grid>
        <Col span={8}>
          <div className="space-y-4">
            <Card>
              {hold ? (
                <div className={cx('flex items-start gap-3 rounded-md border px-4 py-3', o.status === 'on_hold' ? 'border-warning-solid' : 'border-line')}>
                                    <div><p className="text-body font-semibold text-ink-900">{o.status === 'on_hold' ? 'On hold' : o.status === 'rejected' ? 'Rejected' : 'Cancelled'}</p>
                    <p className="text-small text-ink-700">{o.holdReason || o.rejectReason || o.events.find(e => e.to === o.status)?.comment || 'No reason recorded.'}</p></div>
                </div>
              ) : o.status === 'draft' ? <p className="text-small text-ink-700">Draft — visible only to you until it is submitted.</p> : (
                <>
                  <Stepper steps={o.steps} doneKeys={o.steps.filter(s => s.done).map(s => s.key)} current={o.steps.find(s => !s.done)?.key} />
                  <div className="mt-1 flex">{o.steps.map(s => <span key={s.key} className="flex-1 text-center text-caption text-ink-500">{s.date ? date(s.date.slice(0, 10)) : ''}</span>)}</div>
                </>
              )}
            </Card>

            <Card>
              <SectionHeader title="Lines" />
              <div className="overflow-x-auto scrollbar-thin">
                <table className="w-full text-body">
                  <thead><tr className="border-b border-line text-caption text-ink-500">
                    {['SKU', 'Product', 'Ordered', 'Confirmed', ...(showDelivered ? ['Delivered'] : []), ...(commercial ? ['Price / case', 'Line value'] : []), ...(showLineStatus ? ['Status'] : [])].map((h, i) =>
                      <th key={h} scope="col" className={cx('h-9 whitespace-nowrap px-2 font-medium', i >= 2 && h !== 'Status' ? 'text-right' : 'text-left')}>{h}</th>)}
                  </tr></thead>
                  <tbody>{o.lines.map(l => (
                    <tr key={l.id} className="h-11 border-b border-line-soft">
                      <td className="whitespace-nowrap px-2 font-medium"><Link to={linkTo.product(l.sku)} className="text-blue-600 hover:underline">{l.sku}</Link></td>
                      <td className="w-full max-w-0 truncate px-2" title={l.name}>{l.name}</td>
                      <td className="tnum px-2 text-right">{num(l.cases)}</td>
                      <td className={cx('tnum px-2 text-right', l.casesConfirmed != null && l.casesConfirmed !== l.cases && 'font-semibold text-warning-fg')} title={l.amendReason || undefined}>{l.casesConfirmed == null ? '–' : num(l.casesConfirmed)}</td>
                      {showDelivered && <td className={cx('tnum px-2 text-right', l.casesDelivered != null && l.casesDelivered < (l.casesConfirmed ?? l.cases) && 'font-semibold text-danger-fg')}>{l.casesDelivered == null ? '–' : num(l.casesDelivered)}</td>}
                      {commercial && <><td className="tnum whitespace-nowrap px-2 text-right">{money(l.pricePerCase) ?? '–'}</td><td className="tnum whitespace-nowrap px-2 text-right">{money(l.lineValue) ?? '–'}</td></>}
                      {showLineStatus && <td className="whitespace-nowrap px-2"><StatusBadge status={l.lineStatus === 'requested' ? 'submitted' : l.lineStatus === 'short' ? 'failed' : l.lineStatus} label={{ short: 'Short', requested: 'Requested' }[l.lineStatus]} /></td>}
                    </tr>))}</tbody>
                  <tfoot><tr className="h-10 font-semibold text-ink-900">
                    <td className="px-2" colSpan={2}>Total</td>
                    <td className="tnum px-2 text-right">{num(o.totals.cases)}</td>
                    <td className="tnum px-2 text-right">{o.totals.casesConfirmed == null ? '–' : num(o.totals.casesConfirmed)}</td>
                    {showDelivered && <td className="tnum px-2 text-right">{o.totals.casesDelivered == null ? '–' : num(o.totals.casesDelivered)}</td>}
                    {commercial && <><td /><td className="tnum whitespace-nowrap px-2 text-right">{money(o.totals.value) ?? '–'}</td></>}
                    {showLineStatus && <td />}
                  </tr></tfoot>
                </table>
              </div>
              {o.lines.some(l => l.amendReason) && <p className="mt-2 text-caption text-ink-500">Amended quantities show the reason on hover: {o.lines.filter(l => l.amendReason).map(l => `${l.sku} – ${l.amendReason}`).join('; ')}</p>}
            </Card>


          </div>
        </Col>
        <Col span={4}>
          <div className="space-y-4">
            <Card>
              <SectionHeader title="Details" />
              <Stacked rows={[
                ['Order date', date(o.orderDate) || '–'], ['Requested delivery', date(o.requestedDate) || '–'], ['Promised delivery', date(o.promisedDate) || 'Not confirmed yet'],
                o.dispatchedDate && ['Dispatched', date(o.dispatchedDate)], o.deliveredDate && ['Delivered', date(o.deliveredDate)],
                o.deliveredDate && ['On time / in full', `${o.onTime ? 'On time' : 'Late'} · ${o.inFull ? 'In full' : 'Short'}`],
                ['Delivery address', o.deliveryAddress], ['Requested by', o.requestedBy?.name || (o.origin === 'zeus_cs' ? 'Wholesaler via Zeus customer service' : null)],
                o.zeusContact && ['Zeus contact', o.zeusContact.name], ['Source', o.origin === 'portal' ? 'Portal request' : 'Zeus customer service'],
                commercial && ['Value', money(o.value)],
              ]} />
              {o.notes && <p className="mt-3 whitespace-pre-line text-small text-ink-700">{o.notes}</p>}
            </Card>
            <RelatedCard entity="order" id={o.ref} fallback={[
              { key: 'shipments', label: 'Shipments', total: o.shipments.length, allTo: `/supply-chain/shipments?order=${encodeURIComponent(o.ref)}`,
                items: o.shipments.map(s => ({ to: linkTo.shipment(s.ref), title: s.ref, sub: `${s.route} · ETA ${date(s.eta)}`, status: s.delayed ? 'delayed' : s.status })) },
            ]} />
            <Documents o={o} refetch={refetch} />
            <History o={o} refetch={refetch} />
          </div>
        </Col>
      </Grid>
      <SeedNote />

      {dialog && ['confirmed', 'amend'].includes(dialog.to) && !dialog.release && <ConfirmModal o={o} t={dialog} onClose={() => setDialog(null)} apply={apply} />}
      {dialog && dialog.to === 'delivered' && <DeliverModal o={o} onClose={() => setDialog(null)} apply={apply} />}
      {dialog && !['confirmed', 'amend', 'delivered'].includes(dialog.to) || dialog?.release ? (
        <ConfirmDialog open onClose={() => setDialog(null)} title={`${dialog.label} – ${o.ref}`} danger={dialog.danger}
          reason={dialog.requires.includes('comment')} reasonLabel="Reason" confirmLabel={dialog.label}
          message={dialog.to === 'dispatched' ? 'The order is marked dispatched. If no shipment is linked yet, a road shipment from the Zeus DC to the wholesaler is created.'
            : dialog.to === 'closed' ? 'Close this delivered order? It can no longer be changed.' : dialog.release ? `Return the order to ${dialog.to.replace(/_/g, ' ')}.` : undefined}
          onConfirm={async reason => { await apply({ to: dialog.to, comment: reason || undefined }); }} />
      ) : null}
    </>
  );
}

function AmendmentBanner({ o, refetch }) {
  const toast = useToast(); const navigate = useNavigate();
  const [query, setQuery] = useState(false);
  const answer = async (response, comment) => {
    const r = await api(`/orders/${o.ref}/amendment`, { method: 'POST', body: { response, comment } });
    await refetch();
    if (r.enquiryRef) { toast(`Query sent as enquiry ${r.enquiryRef}`); navigate(linkTo.enquiry(r.enquiryRef)); } else toast('Amendment accepted');
  };
  return (
    <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-warning-solid bg-surface px-4 py-3" role="status">
      <div className="min-w-0 flex-1"><p className="text-body font-semibold text-ink-900">Zeus amended this order</p>
        <p className="text-small text-ink-700">Quantities or the delivery date differ from your request. Accept, or query it with Zeus. No answer within 2 working days counts as accepted.</p></div>
      <Button variant="secondary" onClick={() => setQuery(true)}>Query</Button>
      <Button onClick={() => answer('accept').catch(e => toast(e.message, 'error'))}>Accept</Button>
      <ConfirmDialog open={query} onClose={() => setQuery(false)} title="Query the amendment" reason reasonLabel="Your question for Zeus" confirmLabel="Send query"
        onConfirm={c => answer('query', c)} />
    </div>
  );
}

function ConfirmModal({ o, t, onClose, apply }) {
  const [promised, setPromised] = useState(o.promisedDate || o.requestedDate || '');
  const [lines, setLines] = useState(o.lines.map(l => ({ id: l.id, sku: l.sku, name: l.name, cases: l.cases, prev: t.to === 'amend' ? (l.casesConfirmed ?? l.cases) : l.cases, qty: l.casesConfirmed ?? l.cases, reason: '' })));
  const [comment, setComment] = useState(''); const [err, setErr] = useState(null); const [busy, setBusy] = useState(false);
  const changed = lines.some(l => Number(l.qty) !== l.prev) || (t.to === 'confirmed' ? promised !== o.requestedDate : promised !== o.promisedDate);
  const go = async () => {
    setBusy(true); setErr(null);
    try {
      await apply({ to: t.to, promisedDate: promised, comment: comment || undefined,
        lines: lines.map(l => ({ id: l.id, casesConfirmed: Number(l.qty), amendReason: Number(l.qty) !== l.prev ? (l.reason || undefined) : undefined })) });
      onClose();
    } catch (e) { setErr(e.fields ? Object.values(e.fields).join(' ') : e.message); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title={`${t.label} – ${o.ref}`} width={760} footer={<><Button variant="tertiary" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={go}>{t.label}</Button></>}>
      <Field label="Promised delivery date" required htmlFor="promised"><Input id="promised" type="date" value={promised} onChange={e => setPromised(e.target.value)} className="w-48" /></Field>
      <table className="mt-4 w-full text-body">
        <thead><tr className="border-b border-line text-caption text-ink-500"><th className="py-1 text-left">Product</th><th className="py-1 text-right">Requested</th><th className="py-1 text-right">Confirmed</th><th className="py-1 pl-3 text-left">Reason (if changed)</th></tr></thead>
        <tbody>{lines.map((l, i) => (
          <tr key={l.id} className="border-b border-line-soft">
            <td className="py-1.5"><span className="font-semibold">{l.sku}</span> <span className="text-small text-ink-700">{l.name}</span></td>
            <td className="tnum py-1.5 text-right">{num(l.cases)}</td>
            <td className="py-1.5 text-right"><Input type="number" min={0} aria-label={`Confirmed cases ${l.sku}`} className="ml-auto w-24 text-right" value={l.qty}
              onChange={e => setLines(ls => ls.map((x, j) => (j === i ? { ...x, qty: e.target.value } : x)))} /></td>
            <td className="py-1.5 pl-3">{Number(l.qty) !== l.prev && <Input aria-label={`Reason for ${l.sku}`} value={l.reason} placeholder="e.g. pallet rounding"
              onChange={e => setLines(ls => ls.map((x, j) => (j === i ? { ...x, reason: e.target.value } : x)))} />}</td>
          </tr>))}</tbody>
      </table>
      {changed && <Field className="mt-4" label="Comment for the requester" help="The requester is asked to accept or query the amendment."><TextArea rows={2} value={comment} onChange={e => setComment(e.target.value)} /></Field>}
      {err && <p className="mt-3 text-small text-danger-fg" role="alert">{err}</p>}
    </Modal>
  );
}

function DeliverModal({ o, onClose, apply }) {
  const [d, setD] = useState(new Date().toISOString().slice(0, 10));
  const [lines, setLines] = useState(o.lines.map(l => ({ id: l.id, sku: l.sku, conf: l.casesConfirmed ?? l.cases, qty: l.casesConfirmed ?? l.cases })));
  const [err, setErr] = useState(null); const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true); setErr(null);
    try { await apply({ to: 'delivered', deliveredDate: d, lines: lines.map(l => ({ id: l.id, casesDelivered: Number(l.qty) })) }); onClose(); }
    catch (e) { setErr(e.fields ? Object.values(e.fields).join(' ') : e.message); } finally { setBusy(false); }
  };
  const onTime = !o.promisedDate || d <= o.promisedDate; const inFull = lines.every(l => Number(l.qty) >= l.conf);
  return (
    <Modal open onClose={onClose} title={`Mark delivered – ${o.ref}`} width={640} footer={<><Button variant="tertiary" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={go}>Mark delivered</Button></>}>
      <Field label="Delivered date" required htmlFor="deliv"><Input id="deliv" type="date" className="w-48" value={d} onChange={e => setD(e.target.value)} /></Field>
      <table className="mt-4 w-full text-body"><thead><tr className="border-b border-line text-caption text-ink-500"><th className="py-1 text-left">SKU</th><th className="py-1 text-right">Confirmed</th><th className="py-1 text-right">Delivered</th></tr></thead>
        <tbody>{lines.map((l, i) => (
          <tr key={l.id} className="border-b border-line-soft"><td className="py-1.5 font-semibold">{l.sku}</td><td className="tnum py-1.5 text-right">{num(l.conf)}</td>
            <td className="py-1.5 text-right"><Input type="number" min={0} aria-label={`Delivered cases ${l.sku}`} className="ml-auto w-24 text-right" value={l.qty} onChange={e => setLines(ls => ls.map((x, j) => (j === i ? { ...x, qty: e.target.value } : x)))} /></td></tr>))}</tbody></table>
      <p className="mt-3 text-small text-ink-700">This delivery counts as <b>{onTime ? 'on time' : 'late'}</b> (promised {date(o.promisedDate) || '–'}) and <b>{inFull ? 'in full' : 'short'}</b> for OTIF.</p>
      {err && <p className="mt-2 text-small text-danger-fg" role="alert">{err}</p>}
    </Modal>
  );
}

function Documents({ o, refetch }) {
  const toast = useToast(); const input = useRef(null); const [busy, setBusy] = useState(false);
  const up = async file => {
    if (!file) return; setBusy(true);
    const fd = new FormData(); fd.append('file', file); fd.append('kind', 'document');
    try { await api(`/orders/${o.ref}/documents`, { method: 'POST', body: fd }); toast(`${file.name} added`); await refetch(); }
    catch (e) { toast(e.message, 'error'); } finally { setBusy(false); if (input.current) input.current.value = ''; }
  };
  return (
    <Card>
      <SectionHeader title="Documents"
        actions={o.canUpload && <><input ref={input} type="file" className="sr-only" aria-label="Upload document" accept=".pdf,.png,.jpg,.jpeg,.xlsx,.docx,.csv" onChange={e => up(e.target.files[0])} />
          <Button size="sm" variant="secondary" icon={Upload} loading={busy} onClick={() => input.current?.click()}>Upload</Button></>} />
      {!o.documents.length ? <p className="text-small text-ink-500">No documents attached.</p> : (
        <ul>{o.documents.map(d => (
          <li key={d.id} className="flex items-center gap-3 border-b border-line-soft py-2 last:border-0">
            <FileTypeIcon mime={d.mime} /><span className="min-w-0 flex-1"><span className="block truncate" title={d.name}>{d.name}</span><span className="block text-caption text-ink-500">{bytes(d.size)} · {dateTime(d.createdAt)}</span></span>
            <button type="button" className="rounded p-1.5 text-blue-600 hover:bg-canvas" aria-label={`Download ${d.name}`} onClick={() => download(`/orders/${o.ref}/documents/${d.id}`)}><Download size={16} /></button>
          </li>))}</ul>
      )}
    </Card>
  );
}

/** Detail panel rows: label above a left-aligned value, two per row where short. */
function Stacked({ rows }) {
  return (
    <dl className="grid grid-flow-row-dense grid-cols-2 gap-x-4 gap-y-3">
      {rows.filter(Boolean).map(([k, v]) => (
        <div key={k} className={cx(String(v ?? '').length > 24 && 'col-span-2')}>
          <dt className="text-caption text-ink-500">{k}</dt><dd className="mt-0.5 text-body text-ink-900"><TC value={v} /></dd>
        </div>))}
    </dl>
  );
}

function History({ o, refetch }) {
  const toast = useToast(); const [text, setText] = useState(''); const [busy, setBusy] = useState(false); const [open, setOpen] = useState(false);
  const items = [
    ...o.events.map(e => ({ ...e, title: e.kind === 'status' ? undefined : e.kind === 'edit' ? 'Amended' : 'Note' })),
    ...o.comments.map(c => ({ at: c.createdAt, user: c.author, org: c.org, kind: 'comment', title: 'Comment', comment: c.body })),
  ].sort((a, b) => String(b.at).localeCompare(String(a.at)));
  const post = async () => {
    if (!text.trim()) return; setBusy(true);
    try { await api(`/orders/${o.ref}/comments`, { method: 'POST', body: { body: text.trim() } }); setText(''); setOpen(false); await refetch(); }
    catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  };
  return (
    <Card>
      <SectionHeader title="History" actions={o.canComment && !open && <button type="button" className="text-small font-medium text-blue-600 hover:underline" onClick={() => setOpen(true)}>Add comment</button>} />
      {o.canComment && open && (
        <div className="mb-4">
          <Field label="Comment" htmlFor="ocomment" help={`${2000 - text.length} characters left`}>
            <TextArea id="ocomment" rows={3} maxLength={2000} value={text} onChange={e => setText(e.target.value)} autoFocus />
          </Field>
          <div className="mt-2 flex justify-end gap-2"><Button size="sm" variant="tertiary" onClick={() => { setOpen(false); setText(''); }}>Cancel</Button><Button size="sm" loading={busy} disabled={!text.trim()} onClick={post}>Post comment</Button></div>
        </div>
      )}
      <Timeline events={items} empty="No status changes recorded in the portal for this order." />
    </Card>
  );
}
