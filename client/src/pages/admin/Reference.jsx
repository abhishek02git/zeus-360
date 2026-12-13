// Administration → Reference Data (spec 4.19.4 ADM-030): markets, wholesalers, store zones, sites, categories, families.
// Simple tables with add, edit and deactivate; rows are never deleted.
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { Card, DataTable, Modal, Field, Input, Select, Checkbox, Button, StatusBadge, Tabs, useToast, SectionHeader } from '@/components/ui';
import { api } from '@/lib/api.js';
import { useApi, useListParams, useReference } from '@/lib/hooks.js';
import { AdminHeader, AdminFooter, MarketPicker } from '@/components/platform/AdminShell.jsx';

const TABLES = [
  { value: 'markets', label: 'Markets', sub: 'Code, name, countries, Circle K sites served, currency and time zone.' },
  { value: 'wholesalers', label: 'Wholesalers', sub: 'Distribution partners that place orders on Zeus, and the markets they serve.' },
  { value: 'zones', label: 'Store zones', sub: 'The store map on the catalogue page: name, colour, icon and hotspot position.' },
  { value: 'sites', label: 'Sites', sub: 'Manufacturing partner sites and Zeus warehouses. Suspend a site instead of deleting it.' },
  { value: 'categories', label: 'Product categories', sub: 'Categories used for filters and product silhouettes.' },
  { value: 'families', label: 'Families', sub: 'Product families; quick-access families appear as tiles in the catalogue.' },
];
const LABELS = {
  code: 'Code', name: 'Name', countries: 'Countries (ISO, comma-separated)', sites: 'Circle K sites', currency: 'Currency', timezone: 'Time zone', sort: 'Sort order',
  active: 'Active', address: 'Address', contact: 'Contact', externalId: 'ERP reference', id: 'Code', color: 'Colour', tint: 'Tint', icon: 'Icon (lucide name)',
  hotspotX: 'Hotspot X (%)', hotspotY: 'Hotspot Y (%)', displayName: 'Display name', kind: 'Kind', city: 'City', country: 'Country', description: 'Description',
  status: 'Status', approvedYear: 'Approved since', shapeClass: 'Shape', quickAccess: 'Quick-access position (0 = none)', markets: 'Markets',
};

export default function Reference() {
  const [p, setP] = useListParams({ table: 'markets' });
  const t = TABLES.find(x => x.value === p.table) || TABLES[0];
  const q = useApi(['admin', 'reference', t.value], `/admin/reference/${t.value}`);
  const [edit, setEdit] = useState(null);
  const fields = q.data?.fields || [];
  const show = fields.filter(f => !['description', 'address', 'tint', 'hotspotX', 'hotspotY', 'externalId'].includes(f.key)).slice(0, 8);
  const columns = [
    ...show.map(f => ({ key: f.key, label: LABELS[f.key] || f.key, align: ['int', 'real'].includes(f.type) ? 'right' : undefined,
      render: r => cell(f, r[f.key]) })),
    ...(t.value === 'wholesalers' ? [{ key: 'markets', label: 'Markets', render: r => r.markets?.join(', ') || '–' }] : []),
  ];
  return (
    <>
      <AdminHeader active="reference" />
      <Tabs size="sm" className="mb-4" tabs={TABLES} value={t.value} onChange={v => setP({ table: v })} />
      <Card>
        <SectionHeader title={t.label} sub={t.sub} actions={<Button size="sm" icon={Plus} onClick={() => setEdit({ creating: true, row: {} })}>Add {t.label.toLowerCase().replace(/s$/, '')}</Button>} />
        <DataTable columns={columns} data={q.data?.items || []} loading={q.isLoading} error={q.error} onRetry={q.refetch} rowKey={r => r.key}
          onRow={r => setEdit({ creating: false, row: r })} compact />
        <p className="mt-3 text-caption text-ink-500">Rows are never deleted, because other records refer to them. Deactivate (or suspend) instead.</p>
      </Card>
      {edit && <EditRow table={t} fields={fields} edit={edit} onClose={() => setEdit(null)} />}
      <AdminFooter />
    </>
  );
}

function cell(f, v) {
  if (f.type === 'bool') return v ? <StatusBadge status="active" /> : <StatusBadge status="inactive" />;
  if (f.type === 'colour') return v ? <span className="inline-flex items-center gap-2"><span className="h-4 w-4 rounded-sm border border-line" style={{ background: v }} aria-hidden />{v}</span> : '–';
  if (f.type === 'list') return (v || []).join(', ') || '–';
  if (f.key === 'status') return <StatusBadge status={v} />;
  if (v == null || v === '') return <span className="text-ink-500">–</span>;
  return String(v);
}

function EditRow({ table, fields, edit, onClose }) {
  const ref = useReference(); const toast = useToast(); const qc = useQueryClient();
  const [f, setF] = useState(() => {
    const o = {};
    for (const x of fields) o[x.key] = x.type === 'list' ? (edit.row[x.key] || []).join(', ') : x.type === 'bool' ? (edit.creating ? true : !!edit.row[x.key]) : edit.row[x.key] ?? '';
    if (table.value === 'wholesalers') o.markets = edit.row.markets || [];
    return o;
  });
  const [err, setErr] = useState({}); const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true); setErr({});
    try {
      const body = { ...f };
      if (!edit.creating) for (const x of fields) if (x.pk) delete body[x.key];
      await api(edit.creating ? `/admin/reference/${table.value}` : `/admin/reference/${table.value}/${encodeURIComponent(edit.row.key)}`, { method: edit.creating ? 'POST' : 'PATCH', body });
      qc.invalidateQueries({ queryKey: ['admin', 'reference', table.value] }); qc.invalidateQueries({ queryKey: ['reference'] });
      toast(edit.creating ? 'Added' : 'Saved'); onClose();
    } catch (e) { setErr(e.fields || {}); toast(e.message, 'error'); } finally { setBusy(false); }
  };
  const control = x => {
    const id = `ref-${x.key}`; const v = f[x.key]; const set = val => setF({ ...f, [x.key]: val });
    if (x.type === 'bool') return <Checkbox checked={!!v} onChange={set} label={v ? 'Active' : 'Inactive'} />;
    if (x.type.startsWith('enum:')) return <Select id={id} value={v} onChange={set} placeholder="Choose…" options={x.type.slice(5).split(',').map(o => ({ value: o, label: o.replace(/_/g, ' ').replace(/^\w/, c => c.toUpperCase()) }))} />;
    if (x.type === 'colour') return <div className="flex gap-2"><input type="color" aria-label={`${LABELS[x.key]} picker`} className="h-9 w-12 rounded border border-ink-400" value={v || '#1070C8'} onChange={e => set(e.target.value.toUpperCase())} /><Input id={id} value={v} onChange={e => set(e.target.value)} /></div>;
    return <Input id={id} type={['int', 'real'].includes(x.type) ? 'number' : 'text'} step={x.type === 'real' ? 'any' : undefined} value={v ?? ''} disabled={!edit.creating && x.pk} onChange={e => set(e.target.value)} invalid={!!err[x.key]} />;
  };
  return (
    <Modal open onClose={onClose} width={640} title={edit.creating ? `Add ${table.label.toLowerCase().replace(/s$/, '')}` : `Edit ${edit.row.name || edit.row.key}`}
      footer={<><Button variant="tertiary" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={save}>{edit.creating ? 'Add' : 'Save'}</Button></>}>
      <div className="grid gap-4 md:grid-cols-2">
        {fields.map(x => (
          <Field key={x.key} label={LABELS[x.key] || x.key} required={x.required || (edit.creating && x.pk)} htmlFor={`ref-${x.key}`} error={err[x.key]}
            className={['description', 'address', 'countries'].includes(x.key) ? 'md:col-span-2' : undefined}
            help={!edit.creating && x.pk ? 'The code cannot change once records refer to it.' : undefined}>{control(x)}</Field>
        ))}
      </div>
      {table.value === 'wholesalers' && (
        <div className="mt-4"><MarketPicker markets={ref?.markets || []} allMarkets={false} canAll={false} selected={f.markets} error={err.markets} onChange={(_, sel) => setF({ ...f, markets: sel })} /></div>
      )}
    </Modal>
  );
}
