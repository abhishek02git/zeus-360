// Packaging reduction initiatives (spec 4.9.3, SUS-030..032). Drawer via ?id=.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Plus, Pencil } from 'lucide-react';
import {
  Card, Async, KpiRow, KpiTile, Select, DataTable, StatusBadge, Drawer, Modal, Button, Field, Input, TextArea,
  Timeline, DocRow, DefList, SectionHeader, EmptyState, SeedNote, useToast, cx, drawerSteps } from '@/components/ui';
import { useApi, useListParams } from '@/lib/hooks.js';
import { useAuth } from '@/lib/auth.jsx';
import { api } from '@/lib/api.js';
import { num, pct, money, date } from '@/lib/format.js';
import { SusHeader } from '@/components/sustainability/parts.jsx';
import { linkTo } from '@/lib/links.js';

const STATUS_LABEL = { proposed: 'Proposed', approved: 'Approved', in_progress: 'In progress', delivered: 'Delivered', stopped: 'Stopped' };

export default function Initiatives() {
  const [p, setP] = useListParams({ status: '', area: '', id: '' });
  const q = useApi('initiatives', '/initiatives', { status: p.status, area: p.area });
  const { can } = useAuth();
  const [edit, setEdit] = useState(null); // null | {} (new) | initiative

  return (
    <>
      <SusHeader docTitle="Initiatives"
        actions={can('sustainability.edit') && <Button onClick={() => setEdit({})}>New initiative</Button>} />
      <Async q={q}>{d => (
        <>
          <KpiRow cols={4} className="mb-4">
            <KpiTile label="Material saved a year" value={`${num(d.kpis.tonnesSaved)} t`}
              sub={d.kpis.zeusWideTonnes ? `Circle K range · +${num(d.kpis.zeusWideTonnes)} t Zeus-wide` : 'Circle K range'} />
            <KpiTile label="Delivered" value={num(d.kpis.delivered)} sub={wideNote(d.kpis.deliveredZeusWide)} />
            <KpiTile label="In progress" value={num(d.kpis.inProgress)} sub={wideNote(d.kpis.inProgressZeusWide)} />
            <KpiTile label={`Progress to ${d.kpis.goal.year} goal`}
              value={d.kpis.goal.achievedPct == null ? null : `${pct(d.kpis.goal.achievedPct, 1)} of ${d.kpis.goal.targetPct}%`}
              sub={`${num(d.kpis.goal.baselineTonnes)} t (${d.kpis.goal.baselineYear}) → ${num(d.kpis.goal.currentTonnes)} t`} />
          </KpiRow>
          <Card>
            <SectionHeader title="Initiatives" count={d.items.length} />
            <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
              <div className="flex flex-wrap items-end gap-3" role="group" aria-label="Filters">
                <div className="w-44"><Select aria-label="Status" value={p.status} onChange={v => setP({ status: v })} placeholder="All statuses" options={d.statuses.map(s => ({ value: s, label: STATUS_LABEL[s] }))} /></div>
                <div className="w-48"><Select aria-label="Area" value={p.area} onChange={v => setP({ area: v })} placeholder="All areas" options={d.areas} /></div>
              </div>
            </div>
            {!d.items.length ? <EmptyState title="No initiatives match these filters" />
              : <InitTable items={d.items} onOpen={id => setP({ id: String(id) })} />}
          </Card>
        </>
      )}</Async>
      <InitiativeDrawer id={p.id} onClose={() => setP({ id: '' })} onEdit={i => setEdit(i)} steps={drawerSteps(q.data, p.id, r => r.id, v => setP({ id: String(v) }))} />
      {edit && <InitiativeForm init={edit} onClose={() => setEdit(null)} onSaved={id => setP({ id: String(id) })} />}
      <SeedNote />
    </>
  );
}

const wideNote = n => (n ? `Incl. ${num(n)} Zeus-wide` : null);

function InitTable({ items, onOpen }) {
  const commercial = items.some(i => 'saving' in i);
  return (
    <DataTable data={items} onRow={r => onOpen(r.id)} stickyFirst={false} columns={[
      { key: 'title', label: 'Initiative', wrap: true, className: 'min-w-[200px]', render: r => (
        <span className="block leading-snug"><span className="block font-medium text-ink-900">{r.title}</span>
          <span className="block text-caption font-normal text-ink-500">{[r.area, r.scope === 'zeus_wide' ? 'Outside Circle K range' : null].filter(Boolean).join(' · ')}</span></span>) },
      { key: 'changeLabel', label: 'Change', wrap: true, className: 'min-w-[220px] normal-nums text-ink-700' },
      { key: 'products', label: 'Products', align: 'right', render: r => (r.products?.length ? num(r.products.length) : '–') },
      { key: 'tonnesSaved', label: 't / year', align: 'right', render: r => num(r.tonnesSaved) ?? '–' },
      { key: 'tco2eSaved', label: 'tCO₂e / year', align: 'right', render: r => num(r.tco2eSaved) ?? '–' },
      commercial && { key: 'saving', label: '€ / year', align: 'right', render: r => money(r.saving, { compact: true }) ?? '–' },
      { key: 'status', label: 'Status', render: r => <StatusBadge status={r.status} /> },
      { key: 'date', label: 'Delivered / target', render: r => date(r.delivered || r.targetDate) },
      { key: 'owner', label: 'Owner' },
    ].filter(Boolean)} />
  );
}

function InitiativeDrawer({ id, onClose, onEdit, steps }) {
  const q = useApi(['initiative', id], `/initiatives/${id}`, undefined, { enabled: !!id });
  const { can } = useAuth();
  const d = q.data;
  return (
    <Drawer {...steps} open={!!id} onClose={onClose} width={640} title={d?.title || 'Initiative'} subtitle={d ? `${d.area || 'Area to confirm'} · ${STATUS_LABEL[d.status] || d.status}` : null}
      footer={d && can('sustainability.edit') && <Button variant="secondary" onClick={() => onEdit(d)}>Edit</Button>}>
      <Async q={q}>{d => (
        <div className="space-y-6">
          <div className="flex items-center gap-3">
            <StatusBadge status={d.status} />
            <span className="text-body font-semibold text-ink-900">{d.changeLabel}</span>
            <span className="text-small text-ink-700">{d.impactLabel}</span>
          </div>
          {d.description && <p className="whitespace-pre-line text-body text-ink-700">{d.description}</p>}
          <DefList cols={2} rows={[
            ['Material saved per year', d.tonnesSaved != null ? `${num(d.tonnesSaved, 1)} t` : null],
            ['CO₂e avoided per year', d.tco2eSaved != null ? `${num(d.tco2eSaved, 1)} t` : null],
            d.commercial && ['Saving per year', money(d.saving, { compact: true })],
            ['Owner', d.owner],
            [d.status === 'delivered' ? 'Delivered' : 'Target date', date(d.delivered || d.targetDate)],
            ['Linked NPD project', d.npdRef ? <Link className="text-blue-600 hover:underline" to={linkTo.npd(d.npdRef)}>{d.npdRef}</Link> : '–'],
          ]} />

          <section>
            <SectionHeader as="h3" title="Impact calculation" sub="Units a year (last 12 months of deliveries) × change per unit" />
            {d.productDetails.length ? (
              <>
                <DataTable compact stickyFirst={false} data={d.productDetails} rowKey={r => r.sku} rowTo={r => linkTo.product(r.sku)} columns={[
                  { key: 'sku', label: 'SKU' },
                  { key: 'name', label: 'Product', render: r => <span className="whitespace-nowrap">{r.name}</span> },
                  { key: 'unitsPerYear', label: 'Units / yr', align: 'right', render: r => num(r.unitsPerYear) },
                  { key: 'w', label: 'Weight (g)', align: 'right', render: r => (r.priorWeightG != null ? `${num(r.priorWeightG, 1)} → ${num(r.weightG, 1)}` : num(r.weightG, 1)) },
                  { key: 'tonnesPerYear', label: 't / yr', align: 'right', render: r => (r.tonnesPerYear == null ? '–' : num(r.tonnesPerYear, 1)) },
                ]} />
                {d.computedTonnes != null && (
                  <p className="mt-2 text-small text-ink-700">Computed from deliveries: <b className="text-ink-900">{num(d.computedTonnes, 1)} t</b> per year
                    {d.tonnesSaved != null && Math.abs(d.computedTonnes - d.tonnesSaved) >= 1 ? ` (recorded estimate ${num(d.tonnesSaved, 1)} t)` : ''}.</p>
                )}
              </>
            ) : <p className="text-body text-ink-500">Not linked to products in the Circle K range (Zeus-wide initiative).</p>}
          </section>

          {d.commercial && d.savings.length > 0 && (
            <section>
              <SectionHeader as="h3" title="Commercial saving" link="/commercial/savings" linkLabel="All savings" />
              {d.savings.map(s => <p key={s.id} className="text-body"><Link className="text-blue-600 hover:underline" to={`/commercial/savings?id=${s.id}`}>{s.title}</Link> — {money(s.annual, { compact: true })} per year, {money(s.delivered, { compact: true })} delivered <StatusBadge status={s.status} className="ml-2" /></p>)}
            </section>
          )}

          <section>
            <SectionHeader as="h3" title="Evidence documents" />
            {d.documents.length ? d.documents.map(doc => <DocRow key={doc.id} doc={doc} meta={date(doc.issued)} />) : <p className="text-body text-ink-500">No linked evidence documents.</p>}
          </section>

          <section>
            <SectionHeader as="h3" title="Timeline" />
            <Timeline events={d.timeline} />
          </section>
        </div>
      )}</Async>
    </Drawer>
  );
}

function InitiativeForm({ init, onClose, onSaved }) {
  const isNew = !init.id;
  const { can } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const [f, setF] = useState(() => ({
    title: init.title || '', area: init.area || '', status: init.status || 'proposed', changeLabel: init.changeLabel || '', impactLabel: init.impactLabel || '',
    tonnesSaved: init.tonnesSaved ?? '', tco2eSaved: init.tco2eSaved ?? '', saving: init.saving?.amount ?? '', delivered: init.delivered || '', targetDate: init.targetDate || '',
    description: init.description || '', products: (init.products || []).join(', '), comment: '',
  }));
  const [err, setErr] = useState({}); const [busy, setBusy] = useState(false);
  useEffect(() => { setErr({}); }, [init]);
  const set = k => e => setF(x => ({ ...x, [k]: e?.target ? e.target.value : e }));
  const numOrNull = v => (v === '' || v == null ? null : Number(v));
  const save = async () => {
    setBusy(true); setErr({});
    const body = { title: f.title, area: f.area || null, status: f.status, changeLabel: f.changeLabel || null, impactLabel: f.impactLabel || null,
      tonnesSaved: numOrNull(f.tonnesSaved), tco2eSaved: numOrNull(f.tco2eSaved), delivered: f.delivered || null, targetDate: f.targetDate || null,
      description: f.description || null, products: f.products.split(',').map(s => s.trim()).filter(Boolean), comment: f.comment || undefined };
    if (can('commercial.view')) body.saving = numOrNull(f.saving);
    try {
      const r = await api(isNew ? '/initiatives' : `/initiatives/${init.id}`, { method: isNew ? 'POST' : 'PATCH', body });
      qc.invalidateQueries({ queryKey: ['initiatives'] }); qc.invalidateQueries({ queryKey: ['initiative'] }); qc.invalidateQueries({ queryKey: ['sustainability-overview'] });
      toast(isNew ? 'Initiative created' : 'Initiative updated'); onClose(); onSaved(r.id);
    } catch (e) { setErr(e.fields || { _: e.message }); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title={isNew ? 'New initiative' : `Edit – ${init.title}`} width={720}
      footer={<><Button variant="tertiary" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={save}>{isNew ? 'Create' : 'Save'}</Button></>}>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Field className="md:col-span-2" label="Title" required error={err.title} htmlFor="i-title"><Input id="i-title" value={f.title} onChange={set('title')} /></Field>
        <Select label="Area" value={f.area} onChange={set('area')} placeholder="Choose…" options={['Weight reduction', 'Recycled content', 'Material switch', 'Reuse', 'Recyclability', 'Logistics']} />
        <Select label="Status" value={f.status} onChange={set('status')} options={Object.entries(STATUS_LABEL).map(([value, label]) => ({ value, label }))} />
        <Field label="Change" help="e.g. −1.5 g per cup" htmlFor="i-change"><Input id="i-change" value={f.changeLabel} onChange={set('changeLabel')} /></Field>
        <Field label="Result line" help="e.g. = 75 tonnes less material p.a." htmlFor="i-impact"><Input id="i-impact" value={f.impactLabel} onChange={set('impactLabel')} /></Field>
        <Field label="Material saved (t / year)" error={err.tonnesSaved} htmlFor="i-t"><Input id="i-t" type="number" min="0" step="0.1" value={f.tonnesSaved} onChange={set('tonnesSaved')} /></Field>
        <Field label="CO₂e avoided (t / year)" error={err.tco2eSaved} htmlFor="i-c"><Input id="i-c" type="number" min="0" step="0.1" value={f.tco2eSaved} onChange={set('tco2eSaved')} /></Field>
        {can('commercial.view') && <Field label="Saving (€ / year)" error={err.saving} htmlFor="i-s"><Input id="i-s" type="number" min="0" value={f.saving} onChange={set('saving')} /></Field>}
        <Field label="Target date" htmlFor="i-td"><Input id="i-td" type="date" value={f.targetDate} onChange={set('targetDate')} /></Field>
        <Field label="Delivered date" htmlFor="i-dd"><Input id="i-dd" type="date" value={f.delivered} onChange={set('delivered')} /></Field>
        <Field className="md:col-span-2" label="Products (SKUs, comma separated)" htmlFor="i-p" error={err.products}><Input id="i-p" value={f.products} onChange={set('products')} placeholder="CK-CUP-08, CK-CUP-12" /></Field>
        <Field className="md:col-span-2" label="Description" htmlFor="i-d"><TextArea id="i-d" rows={4} value={f.description} onChange={set('description')} /></Field>
        <Field className="md:col-span-2" label="Comment for the timeline" htmlFor="i-cm"><Input id="i-cm" value={f.comment} onChange={set('comment')} /></Field>
      </div>
      {err._ && <p className={cx('mt-3 text-small text-danger-fg')} role="alert">{err._}</p>}
    </Modal>
  );
}
