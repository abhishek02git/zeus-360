// Pricing & Commercial – Price List (spec 4.10.2, COM-010..014). Prices change only via price notices.
import { useState } from 'react';
import { Download, FilePlus2 } from 'lucide-react';
import { Card, DataTable, Select, SearchInput, Checkbox, Button, Menu, drawerSteps } from '@/components/ui';
import { useApi, useListParams, useReference, useParam } from '@/lib/hooks.js';
import { useFilters } from '@/components/ui';
import { useAuth } from '@/lib/auth.jsx';
import { download } from '@/lib/api.js';
import { money, num, date } from '@/lib/format.js';
import { CommercialHeader, CommercialFooter, ChangePct } from '@/components/commercial/Section.jsx';
import { PriceHistoryDrawer } from '@/components/commercial/PriceHistoryDrawer.jsx';
import { NoticeForm } from '@/components/commercial/NoticeForm.jsx';

export default function Prices() {
  const gf = useFilters(['market', 'category']);
  const ref = useReference(); const { can } = useAuth();
  const [lp, setLp] = useListParams({ page: '1', sort: '', zone: '', changed: '', toConfirm: '', q: '', currency: '' });
  const [sku, setSku] = useParam('sku', '', { drawer: true });
  const [newOpen, setNewOpen] = useState(false);
  const query = { ...gf.query, page: lp.page, sort: lp.sort || undefined, zone: lp.zone || undefined, changed: lp.changed || undefined,
    toConfirm: lp.toConfirm || undefined, q: lp.q || undefined, currency: lp.currency || undefined, pageSize: lp.pageSize || 50 };
  const q = useApi(['prices', 'list'], '/prices', query);
  const currencies = q.data?.meta?.currencies || [];
  const exp = fmt => download('/prices', { ...query, page: undefined, pageSize: undefined, format: fmt });

  const validTos = [...new Set((q.data?.items || []).map(r => r.validTo))];
  const oneValidTo = validTos.length === 1 && validTos[0] ? validTos[0] : null;
  const dash = <span className="text-ink-400" aria-label="To confirm">–</span>;
  const opt = (v, f = x => x) => (v == null || v === '' ? dash : f(v));
  // Size applies to cups, lids, bowls and sleeves; elsewhere a missing size is "not applicable", not "to confirm".
  const sized = r => ['cups', 'lids', 'bowls'].includes(r.categoryId) || /\b(cup|lid|bowl|sleeve)\b/i.test(r.name || '');
  const sizeCell = r => (r.size != null && r.size !== '' ? r.size : sized(r)
    ? <span className="text-ink-500">To confirm</span> : <span className="text-ink-400" aria-label="Not applicable" title="Not applicable">–</span>);
  const hdr = (label, title) => <span title={title} className="cursor-help border-b border-dotted border-ink-400">{label}</span>;
  const columns = [
    { key: 'name', label: 'Product', sortable: true, wrap: true, className: 'py-1.5', render: r => (
      <span className="block min-w-[180px] max-w-[240px] leading-tight" title={r.name}><span className="line-clamp-2">{r.name}</span>
        <span className="block text-caption font-normal normal-nums text-ink-500">{r.sku}</span></span>) },
    { key: 'size', label: 'Size', render: sizeCell },
    { key: 'material', label: 'Material', wrap: true, render: r => <span className="line-clamp-2 min-w-[120px] max-w-[170px] leading-snug" title={r.material}>{opt(r.material)}</span> },
    { key: 'caseQty', label: 'Case qty', align: 'right', render: r => opt(r.caseQty, num) },
    { key: 'palletCases', label: hdr('Pallet', 'Cases per pallet'), align: 'right', render: r => opt(r.palletCases, num) },
    { key: 'cbm', label: hdr('CBM', 'Cubic metres per case'), align: 'right', render: r => opt(r.cbm, v => num(v, 2)) },
    { key: 'price', label: 'Price / case', align: 'right', sortable: true, render: r => <span className="tnum font-medium text-ink-900">{opt(r.price, money)}</span> },
    { key: 'per1000', label: 'Per 1,000', align: 'right', sortable: true, render: r => <span className="tnum">{opt(r.per1000, money)}</span> },
    ...(currencies.length > 1 ? [{ key: 'currency', label: 'Currency' }] : []),
    ...(oneValidTo ? [] : [{ key: 'validTo', label: 'Valid to', sortable: true, render: r => opt(r.validTo, date) }]),
    { key: 'lastChangePct', label: 'Last change', align: 'right', sortable: true,
      render: r => <ChangePct value={r.lastChangePct} title={r.lastChangeDate ? `Effective ${date(r.lastChangeDate)}${r.lastChangeReason ? ` – ${r.lastChangeReason}` : ''}` : undefined} /> },
  ];
  const tbc = q.data?.items?.filter(r => (r.size == null || r.size === '') && sized(r)).length || 0;

  return (
    <>
      <CommercialHeader gf={gf} filterKeys={['market', 'category']}
        actions={<>
          <Menu label="Export price list" trigger={({ toggle }) => <Button variant="secondary" icon={Download} onClick={toggle}>Export price list</Button>}
            items={[{ label: 'Excel (.xlsx)', onClick: () => exp('xlsx') }, { label: 'CSV', onClick: () => exp('csv') }]} />
          {can('prices.publish') && <Button icon={FilePlus2} onClick={() => setNewOpen(true)}>New price notice</Button>}
        </>} />
      <Card>
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <SearchInput className="w-64" value={lp.q} onChange={v => setLp({ q: v })} placeholder="Search SKU or description" />
          <div className="w-48"><Select aria-label="Store zone" value={lp.zone} onChange={v => setLp({ zone: v })} placeholder="All zones"
            options={[...(ref?.zones || []).map(z => ({ value: z.id, label: z.name })), { value: 'unassigned', label: 'Reference range' }]} /></div>
          {currencies.length > 1 && <div className="w-28"><Select aria-label="Currency" value={lp.currency} onChange={v => setLp({ currency: v })} placeholder="All" options={currencies} /></div>}
          <Checkbox checked={lp.changed === '90d'} onChange={v => setLp({ changed: v ? '90d' : '' })} label="Changed in last 90 days" />
          <Checkbox checked={lp.toConfirm === '1'} onChange={v => setLp({ toConfirm: v ? '1' : '' })} label="Price to confirm" />
        </div>
        <DataTable columns={columns} data={q.data} loading={q.isLoading} error={q.error} onRetry={q.refetch}
          sort={lp.sort} onSort={s => setLp({ sort: s })} onPage={n => setLp({ page: String(n) })} onPageSize={n => setLp({ pageSize: String(n) })}
          onRow={r => setSku(r.sku)} selectedKey={sku || null} />
        <p className="mt-3 text-caption text-ink-500">All prices in EUR per case, delivered duty paid to the Zeus DC{oneValidTo ? `, valid to ${date(oneValidTo)}` : ''}. Size “To confirm” = not yet recorded{tbc ? ` (${num(tbc)} products on this page)` : ''}; – = not applicable. Prices change only through a price notice; select a row for its price history.</p>
      </Card>
      <PriceHistoryDrawer sku={sku || null} onClose={() => setSku('')} steps={drawerSteps(q.data, sku, r => r.sku, v => setSku(v))} />
      <NoticeForm open={newOpen} onClose={() => setNewOpen(false)} asAt={ref?.asAt} />
      <CommercialFooter />
    </>
  );
}
