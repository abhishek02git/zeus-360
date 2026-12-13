// Shipments (spec 4.4.3 SUP-040/041). Default sort: ETA ascending, delivered last.
import { Ship, Truck, Plane } from 'lucide-react';
import { useFilters, Card, DataTable, StatusBadge, SearchInput, Select, Checkbox, Progress, EmptyState, SeedNote, TC } from '@/components/ui';
import { useApi, useListParams, useReference } from '@/lib/hooks.js';
import { download } from '@/lib/api.js';
import { num, date } from '@/lib/format.js';
import { SupplyHeader, FilteredBy } from '@/components/supply/common.jsx';
import { linkTo } from '@/lib/links.js';

const STATUS = [['in_transit', 'In transit (all live)'], ['booked', 'Booked'], ['departed', 'Departed'], ['at_port', 'At port'], ['customs', 'Customs'], ['arrived', 'Arrived'], ['delivered', 'Delivered']];
const MODE_ICON = { sea: Ship, road: Truck, air: Plane };

export default function Shipments() {
  const gf = useFilters(['market', 'category', 'wholesaler', 'range']);
  const ref = useReference();
  const [p, set] = useListParams({ status: '', mode: '', origin: '', delayed: '', leg: '', q: '', sort: '', page: '1' });
  const query = { ...gf.query, status: p.status, mode: p.mode, origin: p.origin, delayed: p.delayed, leg: p.leg, q: p.q, sort: p.sort, page: p.page, pageSize: p.pageSize, order: p.order, batch: p.batch, sku: p.sku };
  const q = useApi(['shipments'], '/shipments', query, { keepPreviousData: true });
  const columns = [
    { key: 'ref', label: 'Reference', sortable: true, render: s => <span className="font-semibold">{s.ref}</span> },
    { key: 'origin', label: 'Origin', sortable: true, render: s => s.origin },
    { key: 'destination', label: 'Destination', render: s => <span className="block max-w-[200px] truncate" title={s.destination}>{s.destination}</span> },
    { key: 'market', label: 'Market', sortable: true, render: s => <TC value={s.marketName || (s.leg === 'inbound' ? 'Inbound to DC' : null)} /> },
    { key: 'mode', label: 'Mode', render: s => <span className="capitalize">{s.mode}</span> },
    { key: 'status', label: 'Status', sortable: true, render: s => <span className="inline-flex items-center gap-1.5"><StatusBadge status={s.status} />{s.delayed && <StatusBadge status="delayed" label={`Delayed ${s.delayDays} d`} />}</span> },
    { key: 'departed', label: 'Departed', sortable: true, render: s => date(s.departed) ?? '–' },
    { key: 'eta', label: 'ETA', sortable: true, render: s => <span className={s.delayed ? 'font-semibold text-danger-fg' : ''}>{date(s.eta)}</span> },
    { key: 'cases', label: 'Cases', align: 'right', sortable: true, render: s => num(s.cases) },
    { key: 'units', label: 'Containers / pallets', align: 'right', render: s => `${s.containers ? `${num(s.containers)} ctr · ` : ''}${num(s.pallets)} plt` },
    { key: 'progress', label: 'Progress', render: s => <div className="w-24"><Progress value={s.progress} tone={s.delayed ? 'warning' : s.progress >= 100 ? 'success' : 'info'} label={`${s.progress}% of planned transit`} /></div> },
  ];
  return (
    <>
      <SupplyHeader active="shipments" gf={gf} />
      <Card>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <div className="w-48"><Select aria-label="Status" value={p.status} onChange={v => set({ status: v })} placeholder="Any status" options={STATUS.map(([value, label]) => ({ value, label }))} /></div>
          <div className="w-32"><Select aria-label="Mode" value={p.mode} onChange={v => set({ mode: v })} placeholder="Any mode" options={[{ value: 'sea', label: 'Sea' }, { value: 'road', label: 'Road' }, { value: 'air', label: 'Air' }]} /></div>
          <div className="w-52"><Select aria-label="Origin site" value={p.origin} onChange={v => set({ origin: v })} placeholder="Any origin"
            options={(ref?.sites || []).map(s => ({ value: s.code, label: s.name }))} /></div>
          <div className="w-48"><Select aria-label="Leg" value={p.leg} onChange={v => set({ leg: v })} placeholder="All legs" options={[{ value: 'inbound', label: 'Factory → Zeus DC' }, { value: 'outbound', label: 'Zeus DC → wholesaler' }]} /></div>
          <Checkbox checked={p.delayed === '1'} onChange={v => set({ delayed: v ? '1' : '' })} label="Delayed only" />
          <SearchInput className="ml-auto w-64" value={p.q} onChange={v => set({ q: v })} placeholder="Reference, container or order" />
        </div>
        <FilteredBy items={[p.delayed === '1' && { key: 'delayed', label: 'Delayed', value: 'only' }, { key: 'order', label: 'Order', value: p.order },
          { key: 'batch', label: 'Batch', value: p.batch }, { key: 'sku', label: 'Product', value: p.sku }]}
          onRemove={k => set({ [k]: '' })} onClear={() => set({ delayed: '', order: '', batch: '', sku: '' })} />
        <DataTable columns={columns} data={q.data} loading={q.isLoading} error={q.error} onRetry={q.refetch} sort={p.sort} onSort={v => set({ sort: v })}
          onPage={n => set({ page: String(n) })} onPageSize={n => set({ pageSize: String(n), page: '1' })} rowTo={s => linkTo.shipment(s.ref)}
          onExport={() => download('/shipments', { ...query, format: 'csv', page: undefined })} exportLabel="Export CSV"
          empty={<EmptyState compact title="No shipments match these filters" />} />
        <p className="mt-3 text-caption text-ink-500">Delivered shipments are filtered by the date range; live shipments are always shown. Phase 1 has no live carrier tracking — milestones are recorded by Zeus.</p>
      </Card>
      <SeedNote />
    </>
  );
}
