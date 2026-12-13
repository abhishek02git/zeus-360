// Pricing & Commercial – Savings (spec 4.10.4, COM-030..032). Drawer via ?id=.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Plus, Send, Check } from 'lucide-react';
import {
  Card, Grid, Col, KpiRow, KpiTile, DataTable, Drawer, Async, StatusBadge, DefList, Select, Button, Modal, Field, Input, TextArea,
  ChartFrame, ComboChart, LegendKey, C, ThreadMessage, Timeline, ConfirmDialog, useToast, RelatedPanel, drawerSteps } from '@/components/ui';
import { DrawerAsync } from '@/components/supply/common.jsx';
import { linkTo } from '@/lib/links.js';
import { api } from '@/lib/api.js';
import { useApi, useListParams, useParam } from '@/lib/hooks.js';
import { useAuth } from '@/lib/auth.jsx';
import { money, num, date, month } from '@/lib/format.js';
import { CommercialHeader, CommercialFooter, eur } from '@/components/commercial/Section.jsx';

const STATUS_LABEL = { idea: 'Idea', approved: 'Approved', in_progress: 'In progress', delivered: 'Delivered', stopped: 'Stopped' };
const STATUSES = [['idea', 'Idea'], ['approved', 'Approved'], ['in_progress', 'In progress'], ['delivered', 'Delivered'], ['stopped', 'Stopped']].map(([value, label]) => ({ value, label }));

export default function Savings() {
  const [lp, setLp] = useListParams({ status: '', kind: '' });
  const [id, setId] = useParam('id', '');
  const { can } = useAuth();
  const [newOpen, setNewOpen] = useState(false);
  const q = useApi(['savings', 'list'], '/savings', { status: lp.status || undefined, kind: lp.kind || undefined });
  return (
    <>
      <CommercialHeader actions={can('prices.publish') && <Button icon={Plus} onClick={() => setNewOpen(true)}>New saving</Button>} />
      <Async q={q}>{d => <Body d={d} lp={lp} setLp={setLp} id={id} setId={setId} />}</Async>
      <SavingDrawer id={id} onClose={() => setId('')} steps={drawerSteps(q.data?.items, id, r => r.id, v => setId(String(v)))} />
      <SavingForm open={newOpen} onClose={() => setNewOpen(false)} kinds={q.data?.kinds || []} onSaved={s => setId(String(s.id))} />
      <CommercialFooter />
    </>
  );
}

function Body({ d, lp, setLp, id, setId }) {
  const t = d.totals;
  const cum = d.cumulative.map(c => ({ label: month(c.month), delivered: c.delivered.amount, target: c.target?.amount ?? null,
    __fmt: { delivered: v => money(v, { compact: true }), target: v => money(v, { compact: true }) } }));
  const total = r => r.id === '__total';
  const columns = [
    { key: 'title', label: 'Saving', wrap: true, className: 'min-w-[200px]', render: r => <span className="font-medium">{r.title}</span> },
    { key: 'kindLabel', label: 'Type', wrap: true, className: 'min-w-[110px]', render: r => (total(r) ? null : r.kindLabel) },
    { key: 'annual', label: 'Annualised', align: 'right', render: r => <span className="tnum">{money(r.annual, { dp: 0 })}</span> },
    { key: 'delivered', label: 'Delivered', align: 'right', render: r => <span className="tnum font-medium text-ink-900">{money(r.delivered, { dp: 0 })}</span> },
    { key: 'status', label: 'Status', render: r => (total(r) ? null : <span title={r.agreedAt ? `Agreed by ${r.agreedBy}, ${date(r.agreedAt)}` : undefined}>
      <StatusBadge status={r.status} inline label={r.agreedAt ? `${STATUS_LABEL[r.status] || r.status}, agreed` : undefined} /></span>) },
    { key: 'startDate', label: 'Start', render: r => (total(r) ? null : date(r.startDate) || '–') },
    { key: 'owner', label: 'Owner', render: r => (total(r) ? null : r.owner || '–') },
    { key: 'link', label: 'Linked to', render: r => (total(r) ? null : r.initiative ? <Link onClick={e => e.stopPropagation()} className="block max-w-[160px] truncate text-blue-600 hover:underline" title={r.initiative.title} to={`/sustainability/initiatives?id=${r.initiative.id}`}>{r.initiative.title}</Link>
      : r.npdProject ? <Link onClick={e => e.stopPropagation()} className="normal-nums text-blue-600 hover:underline" to={linkTo.npd(r.npdProject.ref)}>{r.npdProject.ref}</Link> : <span className="text-ink-400">–</span>) },
  ];
  const totalsRow = { id: '__total', title: 'Total', annual: t.annual, delivered: t.delivered };
  const rows = d.items.length ? [...d.items, totalsRow] : [];
  return (
    <div className="space-y-4">
      <KpiRow cols={4}>
        <KpiTile label="Savings delivered" value={eur(t.deliveredCounted)} sub={`${num(t.deliveredCount)} savings delivered`} />
        <KpiTile label="Annual target" value={t.target ? eur(t.target) : 'To confirm'} sub={t.target ? `${num((t.deliveredCounted.amount / t.target.amount) * 100, 0)}% achieved` : 'Set in settings'} />
        <KpiTile label="Annualised pipeline" value={eur(t.annual)} sub={`${num(t.count)} savings tracked`} />
        <KpiTile label="Agreed by Circle K" value={num(t.agreedCount)} sub={`of ${num(t.deliveredCount)} delivered`} />
      </KpiRow>
      <Grid>
        <Col span={12}><Card>
          <ChartFrame title="Cumulative savings delivered" summary="Cumulative savings delivered this year against the annual target" data={cum} height={220}
            legend={<LegendKey items={[{ label: 'Delivered (cumulative)', color: C.c1 }, ...(t.target ? [{ label: 'Target (pro rata)', color: C.c6, dashed: true }] : [])]} />}
            columns={[{ key: 'label', label: 'Month' }, { key: 'delivered', label: 'Delivered', fmt: v => money(v, { dp: 0 }) }, { key: 'target', label: 'Target', fmt: v => (v == null ? '–' : money(v, { dp: 0 })) }]}>
            <ComboChart data={cum} height={220} yFmt={v => money(v, { compact: true })}
              series={[{ key: 'delivered', name: 'Delivered', type: 'bar', color: C.c1 }, ...(t.target ? [{ key: 'target', name: 'Target', type: 'line', color: C.c6, dashed: true }] : [])]} />
          </ChartFrame>
          <p className="mt-2 text-caption text-ink-500">Savings record a delivered-to-date amount; it is phased evenly from each saving's start month across this year.</p>
        </Card></Col>
      </Grid>
      <Card>
        <DataTable title="Savings" columns={columns} data={rows} stickyFirst={false} onRow={r => r.id !== '__total' && setId(String(r.id))} selectedKey={id ? Number(id) : null}
          toolbar={<div className="flex flex-wrap gap-3">
            <div className="w-44"><Select aria-label="Status" value={lp.status} onChange={v => setLp({ status: v })} placeholder="All statuses" options={STATUSES} /></div>
            <div className="w-56"><Select aria-label="Type" value={lp.kind} onChange={v => setLp({ kind: v })} placeholder="All types" options={d.kinds} /></div>
          </div>} />
        <p className="mt-3 text-caption text-ink-500">A saving counts toward savings delivered when its status is Delivered; “agreed” means Circle K has confirmed it. All amounts in EUR.</p>
      </Card>
    </div>
  );
}

function SavingDrawer({ id, onClose, steps }) {
  const q = useApi(['savings', 'detail', id], `/savings/${id}`, undefined, { enabled: !!id });
  const qc = useQueryClient(); const toast = useToast(); const { can } = useAuth();
  const [text, setText] = useState(''); const [agree, setAgree] = useState(false); const [edit, setEdit] = useState({});
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (q.data) setEdit({ status: q.data.status, delivered: String(q.data.delivered?.amount ?? 0) }); }, [q.data]);
  const refresh = () => qc.invalidateQueries({ queryKey: ['savings'] });
  const act = async (fn, msg) => { setBusy(true); try { await fn(); refresh(); qc.invalidateQueries({ queryKey: ['commercial'] }); if (msg) toast(msg); } catch (e) { toast(e.message, 'error'); } finally { setBusy(false); } };
  const s = q.data;
  return (
    <Drawer {...steps} open={!!id} onClose={onClose} width={620} title={s?.title || 'Saving'} subtitle={s?.kindLabel}
      footer={s && can('prices.acknowledge') && s.status === 'delivered' && !s.agreedAt && <Button icon={Check} onClick={() => setAgree(true)}>Mark as agreed</Button>}>
      {id && <DrawerAsync q={q} onClose={onClose} noun="saving" id={`Saving ${id}`}>{s => (
        <div className="space-y-6">
          <div className="flex items-center gap-2"><StatusBadge status={s.status} />{s.agreedAt && <StatusBadge status="agreed" label={`Agreed by ${s.agreedBy}, ${date(s.agreedAt)}`} />}</div>
          <DefList cols={2} rows={[['Annualised saving', money(s.annual, { dp: 0 })], ['Delivered to date', money(s.delivered, { dp: 0 })], ['Start date', date(s.startDate)], ['Owner', s.owner],
            ['Products', s.products.length ? `${s.products.length} products` : null], ['Linked', s.initiative?.title || s.npdProject?.ref || '–']]} />
          {can('prices.publish') && (
            <section className="rounded-md border border-line p-3">
              <h3 className="mb-2 text-subtitle text-ink-900">Update</h3>
              <div className="flex flex-wrap items-end gap-3">
                <div className="w-44"><Select label="Status" value={edit.status} onChange={v => setEdit(x => ({ ...x, status: v }))} options={STATUSES} /></div>
                <Field label="Delivered to date (€)" htmlFor="sv-del"><Input id="sv-del" className="w-36" inputMode="decimal" value={edit.delivered ?? ''} onChange={e => setEdit(x => ({ ...x, delivered: e.target.value }))} /></Field>
                <Button variant="secondary" loading={busy} onClick={() => act(() => api(`/savings/${s.id}`, { method: 'PATCH', body: { status: edit.status, delivered: Number(edit.delivered) || 0 } }), 'Saving updated')}>Save</Button>
              </div>
            </section>
          )}
          <section>
            <h3 className="mb-1 text-subtitle text-ink-900">Comments</h3>
            {s.comments.length ? s.comments.map(c => <ThreadMessage key={c.id} m={c} />) : <p className="text-body text-ink-500">No comments yet.</p>}
            <Field className="mt-3" label="Add a comment" htmlFor="sv-c"><TextArea id="sv-c" rows={2} value={text} onChange={e => setText(e.target.value)} /></Field>
            <div className="mt-2 flex justify-end"><Button size="sm" variant="secondary" icon={Send} disabled={!text.trim()} loading={busy}
              onClick={() => act(async () => { await api(`/savings/${s.id}/comments`, { method: 'POST', body: { body: text } }); setText(''); })}>Post comment</Button></div>
          </section>
          {s.events?.length > 0 && <section><h3 className="mb-2 text-subtitle text-ink-900">History</h3><Timeline events={s.events} /></section>}
          <ConfirmDialog open={agree} onClose={() => setAgree(false)} title="Mark saving as agreed" confirmLabel="Mark as agreed"
            message={`Confirms that Circle K agrees ${money(s.delivered, { dp: 0 })} delivered for "${s.title}". Your name and today's date are recorded.`}
            onConfirm={async () => { await api(`/savings/${s.id}/agree`, { method: 'POST' }); refresh(); toast('Saving marked as agreed'); }} />
          <RelatedPanel compact groups={[
            s.initiative && { key: 'initiative', label: 'Initiative', items: [{ to: linkTo.initiative(s.initiative.id), title: s.initiative.title }] },
            s.npdProject && { key: 'npd', label: 'NPD project', items: [{ to: linkTo.npd(s.npdProject.ref), title: s.npdProject.ref, sub: s.npdProject.title }] },
            { key: 'products', label: 'Products', items: s.products.map(sku => ({ to: linkTo.product(sku), title: sku })) },
          ]} />
        </div>
      )}</DrawerAsync>}
    </Drawer>
  );
}

function SavingForm({ open, onClose, kinds, onSaved }) {
  const qc = useQueryClient(); const toast = useToast();
  const [f, setF] = useState({}); const [err, setErr] = useState(null); const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setF({ title: '', kind: kinds[0]?.value || '', annual: '', status: 'idea', startDate: '' }); setErr(null); } }, [open, kinds]);
  const save = async () => {
    if (!f.title.trim()) { setErr('Enter a title.'); return; }
    setBusy(true);
    try {
      const s = await api('/savings', { method: 'POST', body: { title: f.title.trim(), kind: f.kind, annual: Number(f.annual) || 0, status: f.status, startDate: f.startDate || null } });
      qc.invalidateQueries({ queryKey: ['savings'] }); toast('Saving created'); onSaved?.(s); onClose();
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title="New saving" width={560} footer={<><Button variant="tertiary" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={save}>Create</Button></>}>
      <div className="grid grid-cols-2 gap-4">
        <Field className="col-span-2" label="Title" required htmlFor="ns-t" error={err}><Input id="ns-t" value={f.title || ''} onChange={e => setF(x => ({ ...x, title: e.target.value }))} /></Field>
        <Select label="Type" value={f.kind} onChange={v => setF(x => ({ ...x, kind: v }))} options={kinds} />
        <Select label="Status" value={f.status} onChange={v => setF(x => ({ ...x, status: v }))} options={STATUSES} />
        <Field label="Annualised saving (€)" htmlFor="ns-a"><Input id="ns-a" inputMode="decimal" value={f.annual || ''} onChange={e => setF(x => ({ ...x, annual: e.target.value }))} /></Field>
        <Field label="Start date" htmlFor="ns-s"><Input id="ns-s" type="date" value={f.startDate || ''} onChange={e => setF(x => ({ ...x, startDate: e.target.value }))} /></Field>
      </div>
    </Modal>
  );
}
