// Administration → Settings (spec 4.19.3 ADM-020..026): portal, contacts, thresholds, service levels, sustainability goal,
// KPI definitions, e-mail (outbox + test), data (sync runs).
import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  Card, Grid, Col, Field, Input, TextArea, Select, Checkbox, Button, Async, DataTable, StatusBadge, Modal, useToast, SectionHeader, Tabs, cx, useLeaveGuard,
} from '@/components/ui';
import { api } from '@/lib/api.js';
import { useApi, useListParams } from '@/lib/hooks.js';
import { dateTime, ago } from '@/lib/format.js';
import { AdminHeader, AdminFooter } from '@/components/platform/AdminShell.jsx';

const SECTIONS = [
  { value: 'portal', label: 'Portal' }, { value: 'contacts', label: 'Contacts' }, { value: 'thresholds', label: 'Thresholds' },
  { value: 'service_levels', label: 'Service levels' }, { value: 'kpis', label: 'KPI definitions' }, { value: 'sustainability', label: 'Sustainability goal' },
  { value: 'email', label: 'E-mail' }, { value: 'data', label: 'Data' },
];

export default function Settings() {
  const [p, setP] = useListParams({ section: 'portal', page: '' });
  const q = useApi(['admin', 'settings'], '/admin/settings');
  // Unsaved-changes guard (UI-FLOW 3.9.6): leaving by a link or switching section asks first.
  const [dirty, setDirty] = useState(false);
  const guard = useLeaveGuard(dirty);
  return (
    <>
      <AdminHeader active="settings" />
      <Tabs size="sm" className="mb-4" tabs={SECTIONS} value={p.section} onChange={v => guard.confirm(() => setP({ section: v }))} />
      {p.section === 'kpis' ? <KpiDefinitions /> : p.section === 'data' ? <DataJobs p={p} setP={setP} /> : (
        <Async q={q}>{d => {
          const g = d.groups.find(x => x.id === p.section) || d.groups[0];
          return (
            <Grid>
              <Col span={p.section === 'email' ? 5 : 8}><SettingsGroup key={g.id} g={g} d={d} onDirty={setDirty} /></Col>
              {p.section === 'email' && <Col span={7}><Outbox p={p} setP={setP} /></Col>}
              {p.section === 'portal' && d.other.length > 0 && (
                <Col span={4}>
                  <Card><SectionHeader title="Other stored settings" sub="Set by the seed or other modules" />
                    <dl className="space-y-2">{d.other.map(o => <div key={o.key} className="border-b border-line-soft pb-2 last:border-0"><dt className="text-caption text-ink-500">{o.key}</dt><dd className="break-all text-body text-ink-900">{o.value}</dd></div>)}</dl>
                  </Card>
                </Col>
              )}
            </Grid>
          );
        }}</Async>
      )}
      <AdminFooter />
      {guard.dialog}
    </>
  );
}

function SettingsGroup({ g, d, onDirty }) {
  const init = () => Object.fromEntries(g.items.map(i => [i.key, i.value ?? '']));
  const [v, setV] = useState(init); const [err, setErr] = useState({}); const [busy, setBusy] = useState(false);
  const toast = useToast(); const qc = useQueryClient();
  useEffect(() => setV(init()), [g]); // eslint-disable-line react-hooks/exhaustive-deps
  const changed = g.items.filter(i => !i.readOnly && String(v[i.key] ?? '') !== String(i.value ?? ''));
  useEffect(() => { onDirty?.(changed.length > 0); }, [changed.length > 0]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => onDirty?.(false), []); // eslint-disable-line react-hooks/exhaustive-deps
  const save = async () => {
    setBusy(true); setErr({});
    try {
      const r = await api('/admin/settings', { method: 'PUT', body: Object.fromEntries(changed.map(i => [i.key, v[i.key]])) });
      qc.invalidateQueries({ queryKey: ['admin', 'settings'] }); qc.invalidateQueries({ queryKey: ['reference'] }); qc.invalidateQueries({ queryKey: ['help'] });
      toast(r.changed.length ? `Saved ${r.changed.length} setting${r.changed.length === 1 ? '' : 's'}` : 'Nothing to save');
    } catch (e) { setErr(e.fields || {}); toast(e.message, 'error'); } finally { setBusy(false); }
  };
  const control = i => {
    const val = v[i.key] ?? ''; const set = x => setV({ ...v, [i.key]: x }); const id = `set-${i.key}`;
    const placeholder = i.default ? `Default: ${i.type === 'zeus_user' ? 'role default' : i.default}` : undefined;
    if (i.type === 'textarea') return <TextArea id={id} rows={3} value={val} onChange={e => set(e.target.value)} disabled={i.readOnly} placeholder={placeholder} />;
    if (i.type === 'bool') return <Checkbox checked={(val || i.default) === 'true'} disabled={i.readOnly} onChange={x => set(x ? 'true' : 'false')} label={(val || i.default) === 'true' ? 'On' : 'Off'} />;
    if (i.type === 'family') return <Select id={id} value={val || i.default} onChange={set} options={d.families.map(f => ({ value: f.id, label: f.name }))} />;
    if (i.type === 'zeus_user') return <Select id={id} value={val} onChange={set} placeholder="Role default" options={d.zeusUsers.map(u => ({ value: String(u.id), label: `${u.name} · ${u.roleLabel}` }))} />;
    return <Input id={id} type={i.type === 'number' ? 'number' : i.type === 'date' ? 'date' : i.type === 'email' ? 'email' : 'text'} min={i.type === 'number' ? 0 : undefined}
      value={val} onChange={e => set(e.target.value)} disabled={i.readOnly} placeholder={placeholder} invalid={!!err[i.key]} />;
  };
  return (
    <Card>
      <SectionHeader title={g.label} sub={changed.length ? `${changed.length} unsaved change${changed.length === 1 ? '' : 's'}` : undefined} />
      <div className={cx('grid gap-x-6 gap-y-4', g.id !== 'portal' && g.id !== 'sustainability' && 'md:grid-cols-2')}>
        {g.items.map(i => (
          <Field key={i.key} label={i.label} htmlFor={`set-${i.key}`} error={err[i.key]}
            help={[i.help, i.updatedBy ? `Changed by ${i.updatedBy} ${ago(i.updatedAt)}` : null].filter(Boolean).join(' · ') || undefined}>
            {control(i)}
          </Field>
        ))}
      </div>
      <div className="mt-5 flex justify-end gap-3 border-t border-line pt-4">
        <Button variant="tertiary" disabled={!changed.length} onClick={() => setV(init())}>Discard</Button>
        <Button loading={busy} disabled={!changed.length} onClick={save}>Save {g.label.toLowerCase()}</Button>
      </div>
    </Card>
  );
}

function KpiDefinitions() {
  const q = useApi(['admin', 'kpis'], '/admin/kpi-definitions');
  const [edit, setEdit] = useState(null); const toast = useToast(); const qc = useQueryClient();
  const save = async () => {
    try {
      await api(`/admin/kpi-definitions/${edit.metric}`, { method: 'PUT', body: {
        target: edit.target === '' || edit.target == null ? null : Number(edit.target), targetOp: edit.targetOp || undefined,
        amberMargin: edit.amberMargin === '' || edit.amberMargin == null ? null : Number(edit.amberMargin), goodDirection: edit.goodDirection, mode: edit.mode } });
      qc.invalidateQueries({ queryKey: ['admin', 'kpis'] }); toast(`${edit.name} saved`); setEdit(null);
    } catch (e) { toast(e.message, 'error'); }
  };
  const columns = [
    { key: 'name', label: 'KPI', render: k => <div><p className="font-medium">{k.name}</p><p className="max-w-[360px] truncate text-caption text-ink-500">{k.definition}</p></div> },
    { key: 'pillar', label: 'Area', render: k => String(k.pillar || '').replace(/_/g, ' ') },
    { key: 'unit', label: 'Unit' },
    { key: 'target', label: 'Target', align: 'right', render: k => k.target == null ? '—' : `${k.targetOp || ''} ${k.target}` },
    { key: 'amberMargin', label: 'Amber margin', align: 'right', render: k => k.amberMargin ?? '—' },
    { key: 'goodDirection', label: 'Good direction', render: k => k.goodDirection === 'up' ? 'Higher is better' : 'Lower is better' },
    { key: 'mode', label: 'Mode', render: k => <StatusBadge status={k.mode === 'computed' ? 'active' : 'draft'} label={k.mode === 'computed' ? 'Computed' : 'Seed'} /> },
  ];
  return (
    <Card>
      <SectionHeader title="KPI definitions" sub="Targets drive the red / amber / green status on every KPI tile (Appendix B). Select a row to edit." />
      <DataTable columns={columns} data={q.data || []} loading={q.isLoading} error={q.error} onRetry={q.refetch} rowKey={k => k.metric} onRow={k => setEdit({ ...k })} />
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit ? `Edit ${edit.name}` : ''} width={520}
        footer={<><Button variant="tertiary" onClick={() => setEdit(null)}>Cancel</Button><Button onClick={save}>Save</Button></>}>
        {edit && (
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Target operator" htmlFor="k-op"><Select id="k-op" value={edit.targetOp || ''} onChange={v => setEdit({ ...edit, targetOp: v })} placeholder="None" options={['>=', '<=', '=']} /></Field>
            <Field label={`Target (${edit.unit})`} htmlFor="k-target"><Input id="k-target" type="number" step="any" value={edit.target ?? ''} onChange={e => setEdit({ ...edit, target: e.target.value })} /></Field>
            <Field label="Amber margin" htmlFor="k-amber" help="Distance from target still shown amber."><Input id="k-amber" type="number" step="any" value={edit.amberMargin ?? ''} onChange={e => setEdit({ ...edit, amberMargin: e.target.value })} /></Field>
            <Field label="Good direction" htmlFor="k-dir"><Select id="k-dir" value={edit.goodDirection} onChange={v => setEdit({ ...edit, goodDirection: v })} options={[{ value: 'up', label: 'Higher is better' }, { value: 'down', label: 'Lower is better' }]} /></Field>
            <Field label="Mode" htmlFor="k-mode" help="Computed from operational rows, or taken from seeded monthly metrics."><Select id="k-mode" value={edit.mode} onChange={v => setEdit({ ...edit, mode: v })} options={[{ value: 'computed', label: 'Computed' }, { value: 'seed', label: 'Seed' }]} /></Field>
          </div>
        )}
      </Modal>
    </Card>
  );
}

function Outbox({ p, setP }) {
  const q = useApi(['admin', 'outbox'], '/admin/email-outbox', { page: p.page || undefined }, { placeholderData: prev => prev });
  const [open, setOpen] = useState(null); const [test, setTest] = useState(false); const [to, setTo] = useState(''); const toast = useToast(); const qc = useQueryClient();
  const send = async () => {
    try { await api('/admin/email-test', { method: 'POST', body: { to } }); toast('Test e-mail queued'); setTest(false); qc.invalidateQueries({ queryKey: ['admin', 'outbox'] }); }
    catch (e) { toast(e.fields?.to || e.message, 'error'); }
  };
  const columns = [
    { key: 'createdAt', label: 'Queued', render: m => <span title={dateTime(m.createdAt)}>{ago(m.createdAt)}</span> },
    { key: 'to', label: 'To' },
    { key: 'subject', label: 'Subject', render: m => <span className="block max-w-[260px] truncate">{m.subject}</span> },
    { key: 'kind', label: 'Kind', render: m => m.kind || '–' },
    { key: 'status', label: 'Status', render: m => <StatusBadge status={m.status === 'sent' ? 'delivered' : m.status === 'failed' ? 'failed' : 'pending'} label={m.status === 'queued' ? 'Queued' : m.status === 'sent' ? 'Sent' : 'Failed'} /> },
  ];
  return (
    <Card>
      <SectionHeader title="E-mail outbox" sub="Messages queued by the portal. Phase 1 has no SMTP: messages stay queued." actions={<Button size="sm" variant="secondary" onClick={() => setTest(true)}>Send test e-mail</Button>} />
      <DataTable compact columns={columns} data={q.data} loading={q.isLoading} error={q.error} onRetry={q.refetch} onRow={setOpen} onPage={n => setP({ page: String(n) })} />
      <Modal open={!!open} onClose={() => setOpen(null)} title={open?.subject || ''} width={600}>
        {open && <><p className="mb-3 text-small text-ink-500">To {open.to} · {dateTime(open.createdAt)}</p><pre className="whitespace-pre-wrap rounded-md bg-canvas p-3 font-sans text-body text-ink-900">{open.body}</pre></>}
      </Modal>
      <Modal open={test} onClose={() => setTest(false)} title="Send a test e-mail" width={440}
        footer={<><Button variant="tertiary" onClick={() => setTest(false)}>Cancel</Button><Button onClick={send}>Queue test e-mail</Button></>}>
        <Field label="Send to" htmlFor="test-to"><Input id="test-to" type="email" value={to} onChange={e => setTo(e.target.value)} data-autofocus /></Field>
      </Modal>
    </Card>
  );
}

function DataJobs({ p, setP }) {
  const q = useApi(['admin', 'sync'], '/admin/sync-runs', { page: p.page || undefined });
  const columns = [
    { key: 'startedAt', label: 'Started', render: s => dateTime(s.startedAt) }, { key: 'provider', label: 'Source' }, { key: 'domain', label: 'Data' },
    { key: 'status', label: 'Status', render: s => <StatusBadge status={s.status} /> },
    { key: 'rowsRead', label: 'Rows read', align: 'right' }, { key: 'rowsUpserted', label: 'Rows written', align: 'right' },
    { key: 'error', label: 'Error', render: s => s.error || '–' },
  ];
  return (
    <Grid>
      <Col span={8}>
        <Card>
          <SectionHeader title="Import and sync runs" sub="Stock, forecast, price and document imports, and integration syncs (phase 2)." />
          <DataTable columns={columns} data={q.data} loading={q.isLoading} error={q.error} onRetry={q.refetch} onPage={n => setP({ page: String(n) })}
            empty={<p className="py-6 text-center text-body text-ink-500">No import or sync runs yet. Phase 1 data comes from the seed.</p>} />
        </Card>
      </Col>
      <Col span={4}>
        <Card>
          <SectionHeader title="Demonstration data" />
          <p className="text-body text-ink-700">This environment runs on generated demonstration data. To rebuild it, run <code className="rounded bg-canvas-alt px-1">npm run seed</code> in the server folder (not available in production). Everyone must sign in again afterwards.</p>
        </Card>
      </Col>
    </Grid>
  );
}
