// Shipment detail (spec SUP-042/043): milestones (planned vs actual, late in danger), contents with batch links
// (Zeus Trace), linked orders; shipments.edit users record milestones and ETA changes.
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Ship, Truck, Check, Clock, Download } from 'lucide-react';
import {
  PageHeader, Card, Grid, Col, SectionHeader, StatusBadge, Button, DefList, Modal, Field, Input, TextArea, useToast, RecordAsync, RelatedCard, ProductArt, Progress,
  EmptyState, FileTypeIcon, Timeline, SeedNote, cx,
} from '@/components/ui';
import { useApi } from '@/lib/hooks.js';
import { api, download } from '@/lib/api.js';
import { num, date, dateTime, bytes } from '@/lib/format.js';
import { AskAboutButton } from '@/components/assistant/Panel.jsx';
import { linkTo } from '@/lib/links.js';

export default function ShipmentDetail() {
  const { ref } = useParams();
  const q = useApi(['shipment', ref], `/shipments/${ref}`);
  return <RecordAsync q={q} section="supply_chain" list={{ to: '/supply-chain/shipments', label: 'Shipments' }} noun="Shipment" id={ref}>{s => <Detail s={s} refetch={q.refetch} />}</RecordAsync>;
}

function Detail({ s, refetch }) {
  const toast = useToast();
  const [step, setStep] = useState(null); const [eta, setEta] = useState(false);
  const Mode = s.mode === 'sea' ? Ship : Truck;
  const primary = s.allowedTransitions.find(t => t.primary);
  return (
    <>
      <PageHeader section="supply_chain" title={s.ref} trail={[{ label: 'Shipments', to: '/supply-chain/shipments' }, { label: s.ref }]}
        description={<span className="flex flex-wrap items-center gap-x-3 gap-y-1">{s.delayed ? <StatusBadge status="delayed" label={`Delayed ${s.delayDays} days`} /> : <StatusBadge status={s.status} />}
          <span>{s.route} · {s.mode === 'sea' ? 'Sea' : s.mode === 'road' ? 'Road' : s.mode}</span></span>}
        actions={<>
          <AskAboutButton entity="shipment" refId={s.ref} />
          <Button variant="secondary" to={`/enquiries/new?shipment=${encodeURIComponent(s.ref)}`}>Send an enquiry</Button>
          {s.canEdit && <>
          <Button variant="secondary" onClick={() => setEta(true)}>Change ETA</Button>
          {s.allowedTransitions.filter(t => !t.primary).map(t => <Button key={t.to} variant="secondary" onClick={() => setStep(t)}>{t.label}</Button>)}
          {primary && <Button onClick={() => setStep(primary)}>{primary.label}</Button>}
          </>}
        </>} />
      {s.delayed && s.delayReason && (
        <Card className="mb-5">
          <p className="text-caption text-ink-500">Delay reason</p>
          <p className="mt-0.5 text-body text-ink-900">{s.delayReason}</p>
          {s.etaOriginal && s.etaOriginal !== s.eta && !String(s.delayReason).includes('ETA') && <p className="mt-1 text-small text-ink-500">ETA moved from {date(s.etaOriginal)} to {date(s.eta)}.</p>}
        </Card>
      )}
      <Grid>
        <Col span={8}>
          <div className="space-y-4">
            <Card>
              <SectionHeader title="Milestones" />
              <ol className="space-y-0">
                {s.milestones.map((m, i) => (
                  <li key={m.code + i} className="flex items-center gap-3 border-b border-line-soft py-2.5 last:border-0">
                    <span className={cx('h-2 w-2 shrink-0 rounded-pill', m.late ? 'bg-danger-solid' : m.done ? 'bg-success-solid' : 'bg-line')} role="img" aria-label={m.done ? 'Done' : m.late ? 'Overdue' : 'Pending'} />
                    <span className="w-40 whitespace-nowrap text-body font-medium text-ink-900">{m.label}</span>
                    <span className="w-40 whitespace-nowrap text-small text-ink-700">Planned {date(m.planned) ?? '–'}</span>
                    <span className={cx('w-40 whitespace-nowrap text-small', m.late ? 'font-medium text-danger-fg' : 'text-ink-700')}>{m.actual ? `Actual ${date(m.actual)}` : m.late ? 'Overdue' : '–'}</span>
                  </li>))}
              </ol>
              <div className="mt-3 flex items-center gap-3 text-small text-ink-700"><span>Transit</span><Progress value={s.progress} tone="neutral" className="max-w-xs" label="Share of planned transit time elapsed" /><span>{s.progress}%</span></div>
            </Card>
            <Card>
              <SectionHeader title="Contents" sub={`${num(s.items.length)} lines · ${num(s.cases)} cases`} />
              <div className="overflow-x-auto scrollbar-thin">
                <table className="w-full text-body">
                  <thead><tr className="border-b border-line text-caption text-ink-500">{['SKU', 'Product', 'Batch', 'Produced', 'Cases'].map((h, i) => <th key={h} scope="col" className={cx('h-9 whitespace-nowrap px-2 font-medium', i === 4 ? 'text-right' : 'text-left')}>{h}</th>)}</tr></thead>
                  <tbody>{s.items.map(it => (
                    <tr key={it.id} className="h-10 border-b border-line-soft last:border-0">
                      <td className="whitespace-nowrap px-2 font-medium"><Link to={linkTo.product(it.sku)} className="text-blue-600 hover:underline">{it.sku}</Link></td>
                      <td className="w-full max-w-0 truncate px-2" title={it.name}>{it.name}</td>
                      <td className="whitespace-nowrap px-2">{it.batch ? <Link to={linkTo.batch(it.batch)} className="text-blue-600 hover:underline">{it.batch}</Link> : '–'}
                        {it.batchResult && it.batchResult !== 'released' && <StatusBadge status={it.batchResult} className="ml-2" />}</td>
                      <td className="whitespace-nowrap px-2">{date(it.produced) ?? '–'}</td>
                      <td className="tnum px-2 text-right">{num(it.cases)}</td>
                    </tr>))}</tbody>
                </table>
              </div>
            </Card>
          </div>
        </Col>
        <Col span={4}>
          <div className="space-y-4">
            <Card>
              <SectionHeader title="Details" />
              <Stacked rows={[['ETA', date(s.eta)], !s.delayed && s.etaOriginal && s.etaOriginal !== s.eta && ['Original ETA', date(s.etaOriginal)], ['Departed', date(s.departed) || '–'], ['Arrived', date(s.arrived) || '–'],
                ['Origin', s.origin], ['Destination', s.destination], ['Carrier', s.carrier], ['Container / vehicle', s.containerRef],
                s.containers ? ['Containers', num(s.containers)] : null, ['Pallets', num(s.pallets)]]} />
            </Card>
            <RelatedCard entity="shipment" id={s.ref} fallback={[
              { key: 'orders', label: 'Orders', items: s.orders.map(o => ({ to: linkTo.order(o.ref), title: o.ref, sub: `${o.wholesaler} · promised ${date(o.promisedDate) ?? '–'}`, status: o.status })) },
              { key: 'batches', label: 'Batches', items: [...new Map(s.items.filter(it => it.batch).map(it => [it.batch, it])).values()]
                .map(it => ({ to: linkTo.batch(it.batch), title: it.batch, sub: `${it.sku} · produced ${date(it.produced) ?? '–'}`, status: it.batchResult })) },
            ]} />
            {s.documents.length > 0 && <Card>
              <SectionHeader title="Documents" />
              {s.documents.map(d => (
                <div key={d.id} className="flex h-9 items-center gap-3 border-b border-line-soft last:border-0"><FileTypeIcon mime={d.mime} /><span className="min-w-0 flex-1 truncate">{d.name}</span>
                  <span className="text-caption text-ink-500">{bytes(d.size)}</span>
                  <button type="button" className="rounded p-1.5 text-blue-600 hover:bg-canvas" aria-label={`Download ${d.name}`} onClick={() => download(`/shipments/${s.ref}/documents/${d.id}`)}><Download size={16} /></button></div>))}
            </Card>}
            {s.events.length > 0 && <Card><SectionHeader title="History" /><Timeline events={s.events} /></Card>}
          </div>
        </Col>
      </Grid>
      <SeedNote />
      {step && <StepModal s={s} t={step} onClose={() => setStep(null)} done={async () => { await refetch(); toast(`${s.ref}: ${step.label.toLowerCase()}`); }} />}
      {eta && <EtaModal s={s} onClose={() => setEta(false)} done={async () => { await refetch(); toast(`${s.ref}: ETA updated`); }} />}
    </>
  );
}

/** Detail panel rows: label above a left-aligned value; short values two per row. */
function Stacked({ rows }) {
  return (
    <dl className="grid grid-flow-row-dense grid-cols-2 gap-x-4 gap-y-3">
      {rows.filter(Boolean).map(([k, v]) => (
        <div key={k} className={cx(String(v ?? '').length > 20 && 'col-span-2')}>
          <dt className="text-caption text-ink-500">{k}</dt><dd className="mt-0.5 text-body text-ink-900">{v ?? '–'}</dd>
        </div>))}
    </dl>
  );
}

function StepModal({ s, t, onClose, done }) {
  const [actual, setActual] = useState(new Date().toISOString().slice(0, 10)); const [note, setNote] = useState(''); const [err, setErr] = useState(null); const [busy, setBusy] = useState(false);
  const go = async () => { setBusy(true); try { await api(`/shipments/${s.ref}/transitions`, { method: 'POST', body: { to: t.to, actual, note: note || undefined } }); await done(); onClose(); } catch (e) { setErr(e.message); } finally { setBusy(false); } };
  return (
    <Modal open onClose={onClose} title={`${t.label} – ${s.ref}`} width={480} footer={<><Button variant="tertiary" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={go}>{t.label}</Button></>}>
      <Field label="Actual date" required htmlFor="act"><Input id="act" type="date" value={actual} onChange={e => setActual(e.target.value)} className="w-48" /></Field>
      <Field className="mt-3" label="Note" htmlFor="note"><TextArea id="note" rows={2} value={note} onChange={e => setNote(e.target.value)} /></Field>
      {err && <p className="mt-2 text-small text-danger-fg" role="alert">{err}</p>}
    </Modal>
  );
}

function EtaModal({ s, onClose, done }) {
  const [eta, setEta] = useState(s.eta || ''); const [reason, setReason] = useState(''); const [err, setErr] = useState(null); const [busy, setBusy] = useState(false);
  const later = eta && s.eta && eta > s.eta;
  const go = async () => { setBusy(true); try { await api(`/shipments/${s.ref}`, { method: 'PATCH', body: { eta, delayReason: reason || undefined } }); await done(); onClose(); } catch (e) { setErr(e.fields ? Object.values(e.fields).join(' ') : e.message); } finally { setBusy(false); } };
  return (
    <Modal open onClose={onClose} title={`Change ETA – ${s.ref}`} width={480} footer={<><Button variant="tertiary" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={go}>Save ETA</Button></>}>
      <Field label="New ETA" required htmlFor="eta" help={`Current ETA ${date(s.eta)} · original ${date(s.etaOriginal)}`}><Input id="eta" type="date" value={eta} onChange={e => setEta(e.target.value)} className="w-48" /></Field>
      {later && <Field className="mt-3" label="Delay reason" required htmlFor="dr" help="A delay of more than one day flags the shipment, raises an alert and notifies requesters of linked orders."><TextArea id="dr" rows={2} value={reason} onChange={e => setReason(e.target.value)} /></Field>}
      {err && <p className="mt-2 text-small text-danger-fg" role="alert">{err}</p>}
    </Modal>
  );
}
