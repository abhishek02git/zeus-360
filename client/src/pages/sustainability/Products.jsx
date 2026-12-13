// Product Sustainability Profile (spec 4.9.2, SUS-020..022). Volumes over the global date range; summary recomputed for the filtered rows.
import { Card, DataTable, Select, SearchInput, KpiRow, KpiTile, SeedNote, Button, SectionHeader, useFilters } from '@/components/ui';
import { useApi, useListParams, useReference } from '@/lib/hooks.js';
import { download } from '@/lib/api.js';
import { num, pct, date } from '@/lib/format.js';
import { SusHeader, RecyclableCell, FibreCell, PpwrCell } from '@/components/sustainability/parts.jsx';
import { linkTo } from '@/lib/links.js';

const PAGE = 25;
const DEFAULTS = { page: '', zone: '', materialGroup: '', recyclable: '', fibre: '', ppwr: '', q: '', sort: 'annualTonnes:desc' };

export default function Products() {
  const gf = useFilters(['market', 'category', 'range']);
  const ref = useReference();
  const [p, setP] = useListParams(DEFAULTS);
  const query = { ...gf.query, zone: p.zone, materialGroup: p.materialGroup, recyclable: p.recyclable, fibre: p.fibre, ppwr: p.ppwr, q: p.q, sort: p.sort };
  const qr = useApi('sustainability-products', '/sustainability/products', query, { keepPreviousData: true });
  const s = qr.data?.summary;
  const period = qr.data?.meta?.period;
  const items = qr.data?.items || [];
  const page = Math.max(1, Math.min(Math.ceil(items.length / PAGE) || 1, +p.page || 1));
  const pageData = { items: items.slice((page - 1) * PAGE, page * PAGE), total: items.length, page, pageSize: PAGE };
  const zones = Object.fromEntries((ref?.zones || []).map(z => [z.id, z.name]));

  return (
    <>
      <SusHeader gf={gf} docTitle="Product profile"
        actions={<Button variant="secondary" onClick={() => download('/sustainability/products', { ...query, format: 'xlsx' })}>Export</Button>} />

      <KpiRow cols={4} className="mb-4">
        <KpiTile label="Weight supplied" value={s ? `${num(s.weightTonnes, 0)} t` : null} loading={qr.isLoading}
          sub={period ? `${date(period.from)} – ${date(period.to)}` : null} />
        <KpiTile label="Recycled content" value={pct(s?.recycledPct, 0)} loading={qr.isLoading} sub="Weighted by weight supplied" />
        <KpiTile label="Recyclable share" value={pct(s?.recyclablePct, 0)} loading={qr.isLoading} sub="By weight" />
        <KpiTile label="Certified fibre" value={pct(s?.certifiedFibrePct, 0)} loading={qr.isLoading} sub="Paper, board and wood" />
      </KpiRow>

      <Card>
        <SectionHeader title="Products" count={qr.data ? num(items.length) : null} />
        <div className="mb-4 flex flex-wrap items-center gap-3" role="group" aria-label="Table filters">
          <SearchInput className="w-48" value={p.q} onChange={v => setP({ q: v, page: '' })} placeholder="Search products" />
          <div className="w-[150px]"><Select aria-label="Store zone" value={p.zone} onChange={v => setP({ zone: v, page: '' })} placeholder="All zones" options={(ref?.zones || []).map(z => ({ value: z.id, label: z.name }))} /></div>
          <div className="w-[150px]"><Select aria-label="Material group" value={p.materialGroup} onChange={v => setP({ materialGroup: v, page: '' })} placeholder="All materials" options={(ref?.materialGroups || []).map(m => ({ value: m.id, label: m.name }))} /></div>
          <div className="w-[150px]"><Select aria-label="Recyclable" value={p.recyclable} onChange={v => setP({ recyclable: v, page: '' })} placeholder="Recyclability" options={[{ value: 'yes', label: 'Recyclable' }, { value: 'no', label: 'Not recyclable' }, { value: 'tbc', label: 'To confirm' }]} /></div>
          <div className="w-[150px]"><Select aria-label="Certified fibre" value={p.fibre} onChange={v => setP({ fibre: v, page: '' })} placeholder="Fibre claim" options={[{ value: 'certified', label: 'FSC or PEFC' }, { value: 'FSC', label: 'FSC' }, { value: 'PEFC', label: 'PEFC' }, { value: 'none', label: 'Fibre, no claim' }, { value: 'na', label: 'Not a fibre product' }]} /></div>
          <div className="w-[150px]"><Select aria-label="PPWR status" value={p.ppwr} onChange={v => setP({ ppwr: v, page: '' })} placeholder="PPWR status" options={[{ value: 'compliant', label: 'Compliant' }, { value: 'review_required', label: 'Review required' }, { value: 'action_required', label: 'Action required' }, { value: 'not_applicable', label: 'Not applicable' }]} /></div>
        </div>
        <DataTable compact data={pageData} loading={qr.isLoading} error={qr.error} onRetry={() => qr.refetch()} sort={p.sort} onSort={v => setP({ sort: v, page: '' })}
          onPage={n => setP({ page: String(n) })} stickyFirst={false}
          rowKey={r => r.sku} rowTo={r => `${linkTo.product(r.sku)}?tab=compliance`}
          columns={[
            { key: 'name', label: 'Product', sortable: true, className: 'py-1.5', render: r => (
              <span className="block max-w-[210px] leading-tight" title={r.zoneId ? zones[r.zoneId] || r.zoneId : 'Reference range'}><span className="block truncate text-ink-900">{r.name}</span>
                <span className="block text-caption font-normal normal-nums text-ink-500">{r.sku}</span></span>) },
            { key: 'material', label: 'Material', sortable: true, render: r => <span className="block max-w-[120px] truncate" title={r.material}>{r.material}</span> },
            { key: 'recycledPct', label: 'Recycled', align: 'right', sortable: true, render: r => (r.recycledPct == null ? <span className="text-ink-500">To confirm</span> : pct(r.recycledPct, 0)) },
            { key: 'weightG', label: 'Weight', align: 'right', sortable: true, render: r => (r.weightG == null ? <span className="text-ink-500">To confirm</span> : `${num(r.weightG, 1)} g`) },
            { key: 'recyclable', label: 'Recyclable', render: r => <RecyclableCell value={r.recyclable} /> },
            { key: 'fibreCert', label: 'FSC/PEFC', render: r => <FibreCell value={r.fibreCert} /> },
            { key: 'ppwrStatus', label: 'PPWR', sortable: true, render: r => <PpwrCell status={r.ppwrStatus} /> },
            { key: 'co2ePer1000', label: <span title="kg CO₂e per 1,000 units">CO₂e / 1k</span>, align: 'right', sortable: true, render: r => num(r.co2ePer1000, 1) },
            { key: 'annualTonnes', label: 'Supplied (t)', align: 'right', sortable: true, render: r => num(r.annualTonnes, 1) },
          ]} />
        <p className="mt-3 text-caption text-ink-500">Supplied = deliveries in the selected date range and markets. CO₂e / 1k = kg CO₂e per 1,000 units = unit weight × material emission factor + freight.</p>
      </Card>
      <SeedNote />
    </>
  );
}
