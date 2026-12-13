// Orders (spec 4.4.2 SUP-010..013). Chips: Open (default), Awaiting confirmation, Delivered in period (reconciles with
// the OTIF KPI), Delivered last 30 days, All. Every filter/sort/page lives in the URL.
import { useNavigate } from 'react-router-dom';
import { Download } from 'lucide-react';
import { useFilters, Card, DataTable, Button, StatusBadge, SearchInput, Select, Menu, Segmented, EmptyState, SeedNote, TC, cx } from '@/components/ui';
import { useApi, useListParams } from '@/lib/hooks.js';
import { useAuth } from '@/lib/auth.jsx';
import { download } from '@/lib/api.js';
import { num, date, money, pct } from '@/lib/format.js';
import { SupplyHeader, OtifMarks, shortName, FilteredBy } from '@/components/supply/common.jsx';
import { linkTo } from '@/lib/links.js';

const CHIPS = [
  { value: 'open', label: 'Open' }, { value: 'awaiting', label: 'Awaiting confirmation' }, { value: 'delivered', label: 'Delivered in period' },
  { value: 'delivered30', label: 'Delivered last 30 days' }, { value: 'all', label: 'All' },
];
const STATUSES = ['draft', 'submitted', 'confirmed', 'in_production', 'dispatched', 'delivered', 'closed', 'on_hold', 'cancelled', 'rejected'];
const LABEL = s => s.replace(/_/g, ' ').replace(/^\w/, c => c.toUpperCase());

export default function Orders() {
  const gf = useFilters(['market', 'category', 'wholesaler', 'range']);
  const [p, set] = useListParams({ chip: 'open', sort: '', page: '1', status: '', origin: '', q: '', otif: '' });
  const { can } = useAuth();
  const navigate = useNavigate();
  const query = { ...gf.query, chip: p.status ? 'all' : p.chip, sort: p.sort, page: p.page, pageSize: p.pageSize, status: p.status, origin: p.origin, q: p.q, otif: p.otif, sku: p.sku, batch: p.batch };
  const q = useApi(['orders'], '/orders', query, { keepPreviousData: true });
  const commercial = can('commercial.view');
  const s = q.data?.meta?.summary;
  const delivered = ['delivered', 'delivered30'].includes(query.chip);
  const multiPage = (q.data?.total ?? 0) > 25; // the pager (and page-size picker) only when there is more than one page

  const columns = [
    { key: 'ref', label: 'Reference', sortable: true, render: o => <span className="font-medium">{o.ref}{o.urgent && <span className="ml-2 rounded border border-line px-1 text-caption font-normal text-ink-700">Urgent</span>}</span> },
    { key: 'wholesaler', label: 'Wholesaler', sortable: true, wrap: true, render: o => <span className="line-clamp-2 min-w-[160px] max-w-[220px] leading-5" title={`${o.wholesaler} · ${o.marketName}${o.poNumber ? ` · PO ${o.poNumber}` : ''}`}>{shortName(o.wholesaler)}</span> },
    { key: 'orderDate', label: 'Order date', sortable: true, render: o => date(o.orderDate) ?? '–' },
    ...(delivered ? [] : [{ key: 'requestedDate', label: 'Requested', sortable: true, render: o => date(o.requestedDate) ?? '–' }]),
    { key: 'promisedDate', label: 'Promised', sortable: true, render: o => date(o.promisedDate) ?? '–' },
    ...(delivered ? [{ key: 'deliveredDate', label: 'Delivered', sortable: true, render: o => date(o.deliveredDate) }] : []),
    { key: 'status', label: 'Status', sortable: true, render: o => <StatusBadge status={o.status} /> },
    { key: 'cases', label: 'Cases', align: 'right', sortable: true, render: o => num(o.cases) },
    ...(commercial ? [{ key: 'value', label: 'Value', align: 'right', sortable: true, render: o => <span className="tnum">{money(o.value, { dp: 0 }) ?? '–'}</span> }] : []),
    ...(delivered ? [{ key: 'otif', label: 'OTIF', render: o => <OtifMarks onTime={o.onTime} inFull={o.inFull} /> }] : []),
    { key: 'actions', label: <span className="sr-only">Actions</span>, render: o => (
      <Menu label={`Actions for ${o.ref}`} items={[
        { label: 'Open', onClick: () => navigate(linkTo.order(o.ref)) },
        can('orders.request') && { label: 'Reorder', onClick: () => navigate(`/supply-chain/orders/new?from=${o.ref}`) },
        { label: 'Track', onClick: () => navigate(`${linkTo.order(o.ref)}#shipments`) },
      ]} />) },
  ];

  return (
    <>
      <SupplyHeader active="orders" gf={gf} />
      <Card>
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <Segmented label="Order view" value={p.status ? '' : p.chip} onChange={v => set({ chip: v, status: '', otif: '' })} options={CHIPS} />
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <div className="w-44"><Select aria-label="Status" value={p.status} onChange={v => set({ status: v })} placeholder="Any status" options={STATUSES.map(x => ({ value: x, label: LABEL(x) }))} /></div>
            <div className="w-48"><Select aria-label="Source" value={p.origin} onChange={v => set({ origin: v })} placeholder="Any source" options={[{ value: 'portal', label: 'Portal request' }, { value: 'zeus_cs', label: 'Zeus customer service' }]} /></div>
            {delivered && <div className="w-40"><Select aria-label="OTIF" value={p.otif} onChange={v => set({ otif: v })} placeholder="Any OTIF" options={[{ value: 'yes', label: 'On time in full' }, { value: 'no', label: 'Missed OTIF' }]} /></div>}
            <SearchInput className="w-80" value={p.q} onChange={v => set({ q: v })} placeholder="Reference, PO number or SKU" />
            <Button variant="secondary" icon={Download} onClick={() => download('/orders', { ...query, format: 'csv', page: undefined })}>Export</Button>
          </div>
        </div>
        <FilteredBy items={[{ key: 'sku', label: 'Product', value: p.sku }, { key: 'batch', label: 'Batch', value: p.batch },
          p.otif && { key: 'otif', label: 'OTIF', value: p.otif === 'no' ? 'Missed' : 'On time in full' }]}
          onRemove={k => set({ [k]: '' })} onClear={() => set({ sku: '', batch: '', otif: '' })} />
        {delivered && s && (
          <p className="mb-3 text-small text-ink-700" role="status">
            {num(s.delivered)} orders delivered · {num(s.onTimeInFull)} on time and in full · OTIF <span className="font-semibold text-ink-900">{pct(s.otifPct) ?? '–'}</span>
            {p.chip === 'delivered' && <span className="text-ink-500"> — the same orders as the OTIF KPI for these filters</span>}
          </p>
        )}
        <DataTable columns={columns} data={q.data} loading={q.isLoading} error={q.error} onRetry={q.refetch} sort={p.sort} onSort={v => set({ sort: v })}
          onPage={multiPage ? n => set({ page: String(n) }) : undefined} onPageSize={n => set({ pageSize: String(n), page: '1' })} rowTo={o => linkTo.order(o.ref)}
          empty={<EmptyState compact title={p.chip === 'all' && !p.q && !p.status ? 'No orders yet. Raise a reorder request to start.' : 'No orders match these filters'} />} />
      </Card>
      <SeedNote />
    </>
  );
}
