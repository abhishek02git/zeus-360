// Stock (spec 4.4.4 SUP-030..037): by product (default) or by market, cover status, expandable location rows,
// reorder action, CSV export, inline edit for stock.edit.
import { Fragment, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Download, Pencil } from 'lucide-react';
import {
  useFilters, Card, Segmented, Select, SearchInput, Checkbox, Button, Skeleton, ErrorState, EmptyState, SeedNote, ProductArt, Input, useToast, cx,
} from '@/components/ui';
import { useApi, useListParams, useReference } from '@/lib/hooks.js';
import { useAuth } from '@/lib/auth.jsx';
import { api, download } from '@/lib/api.js';
import { num, dateTime } from '@/lib/format.js';
import { productName } from '@/components/catalogue/shared.jsx';
import { SupplyHeader, CoverBadge, CoverDot, days, FilteredBy } from '@/components/supply/common.jsx';
import { linkTo } from '@/lib/links.js';

export default function Stock() {
  const gf = useFilters(['market', 'category', 'wholesaler']);
  const ref = useReference();
  const [p, set] = useListParams({ view: 'product', status: '', zone: '', q: '', sku: '', chip: '', page: '1', sort: 'daysCover:asc' });
  const query = { ...gf.query, view: p.view, status: p.status, zone: p.zone, q: p.q, sku: p.sku, chip: p.chip, page: p.page, pageSize: p.pageSize || 50, sort: p.sort };
  const q = useApi(['stock'], '/stock', query, { keepPreviousData: true });
  const meta = q.data?.meta;
  const markets = (ref?.markets || []).filter(m => (meta?.markets || []).includes(m.code));
  return (
    <>
      <SupplyHeader active="stock" gf={gf} show={['market', 'category', 'wholesaler']} />
      <Card>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <Segmented label="Stock view" value={p.view} onChange={v => set({ view: v })} options={[{ value: 'product', label: 'By product' }, { value: 'market', label: 'By market' }]} />
          <div className="w-36"><Select aria-label="Cover status" value={p.status} onChange={v => set({ status: v })} placeholder="Any status"
            options={[{ value: 'low', label: 'Low' }, { value: 'watch', label: 'Watch' }, { value: 'healthy', label: 'Healthy' }, { value: 'no_usage', label: 'No usage data' }]} /></div>
          {p.view === 'product' && <div className="w-48"><Select aria-label="Store zone" value={p.zone} onChange={v => set({ zone: v })} placeholder="All zones" options={(ref?.zones || []).map(z => ({ value: z.id, label: z.name }))} /></div>}
          <Checkbox checked={p.chip === 'low_watch'} onChange={v => set({ chip: v ? 'low_watch' : '' })} label="Low and watch only" />
          {p.view === 'product' && <SearchInput className="w-60" value={p.q} onChange={v => set({ q: v })} placeholder="SKU or product" />}
          <Button className="ml-auto" size="sm" variant="secondary" icon={Download} onClick={() => download('/stock', { ...query, format: 'csv', page: undefined })}>Export</Button>
        </div>
        <FilteredBy items={[{ key: 'sku', label: 'Product', value: p.sku }, p.chip === 'low_watch' && { key: 'chip', label: 'Cover', value: 'Low and watch' }]}
          onRemove={k => set({ [k]: '' })} onClear={() => set({ sku: '', chip: '' })} />
        {meta && <p className={cx('mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-small', meta.stale ? 'text-warning-fg' : 'text-ink-500')}>
          <span>Stock as at {dateTime(meta.stockAsAt)}{meta.stale ? ' — stock figures may be out of date' : ''}</span>
          <span>Cover = stock ÷ weekly usage × 7</span>
          <span className="inline-flex items-center gap-1.5"><CoverDot status="low" />Low cover, under {meta.lowDays} days</span>
          <span className="inline-flex items-center gap-1.5"><CoverDot status="watch" />Watch, under {meta.watchDays} days</span></p>}
        {q.isLoading ? <Skeleton className="h-96" /> : q.isError ? <ErrorState error={q.error} onRetry={q.refetch} />
          : !q.data.items.length ? <EmptyState compact title="No stock lines match these filters" />
          : p.view === 'market' ? <ByMarket rows={q.data.items} gf={gf} /> : <ByProduct rows={q.data.items} markets={markets} sort={p.sort} onSort={v => set({ sort: v })} openSku={p.sku} />}
        {q.data && q.data.total > q.data.pageSize && (
          <div className="mt-3 flex items-center justify-end gap-3 text-small text-ink-700">
            <span>{num((q.data.page - 1) * q.data.pageSize + 1)}–{num(Math.min(q.data.total, q.data.page * q.data.pageSize))} of {num(q.data.total)}</span>
            <Button size="sm" variant="secondary" disabled={q.data.page <= 1} onClick={() => set({ page: String(q.data.page - 1) })}>Previous</Button>
            <Button size="sm" variant="secondary" disabled={q.data.page * q.data.pageSize >= q.data.total} onClick={() => set({ page: String(q.data.page + 1) })}>Next</Button>
          </div>
        )}
      </Card>
      <SeedNote />
    </>
  );
}

function SortTh({ k, label, sort, onSort, right }) {
  const [f, d] = String(sort).split(':');
  return (
    <th scope="col" aria-sort={f === k ? (d === 'desc' ? 'descending' : 'ascending') : undefined} className={cx('h-9 whitespace-nowrap px-2 font-semibold', right ? 'text-right' : 'text-left')}>
      <button type="button" className="hover:text-blue-600" onClick={() => onSort(`${k}:${f === k && d === 'asc' ? 'desc' : 'asc'}`)}>{label}{f === k ? (d === 'desc' ? ' ▼' : ' ▲') : ''}</button>
    </th>
  );
}

/** "Wooden Knife (Single Wrapped)" → "Wooden Knife SW"; full name stays in the title. */
const shortProduct = n => productName(String(n || '')).replace(/\s*\(single wrapped\)/i, ' SW').replace(/\s*\(individually wrapped\)/i, ' IW');
/** Row toggles open on click or Enter/Space (links inside keep their own behaviour). */
const rowToggle = (isOpen, toggle, label) => ({
  role: 'button', tabIndex: 0, 'aria-expanded': isOpen, 'aria-label': label,
  onClick: e => { if (!e.target.closest('a,button,input')) toggle(); },
  onKeyDown: e => { if ((e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) { e.preventDefault(); toggle(); } },
});

const coverCls = st => (st === 'low' ? 'font-medium text-danger-fg' : st === 'watch' ? 'text-warning-fg' : '');

function ByProduct({ rows, markets, sort, onSort, openSku }) {
  const { can } = useAuth();
  const [open, setOpen] = useState(openSku ? { [openSku]: true } : {});
  const tot = markets.map(m => rows.reduce((a, r) => a + (r.markets[m.code]?.cases || 0), 0));
  const anyLow = rows.some(r => r.status === 'low');
  return (
    <div className="overflow-x-auto scrollbar-thin">
      <table className="w-full text-body">
        <thead>
          <tr className="text-caption text-ink-500">
            <th colSpan={2} /><th colSpan={markets.length} scope="colgroup" className="h-7 border-b border-line-soft px-2 text-center font-medium">Cases by market</th><th colSpan={anyLow ? 4 : 3} />
          </tr>
          <tr className="border-b border-line text-caption text-ink-500">
            <SortTh k="sku" label="SKU" sort={sort} onSort={onSort} /><SortTh k="name" label="Product" sort={sort} onSort={onSort} />
            {markets.map(m => <th key={m.code} scope="col" title={m.name} className="h-9 whitespace-nowrap px-2 text-right font-medium"><abbr title={m.name} className="no-underline">{m.code}</abbr></th>)}
            <SortTh k="cases" label="Total" sort={sort} onSort={onSort} right /><SortTh k="weeklyUsage" label="Per week" sort={sort} onSort={onSort} right />
            <SortTh k="daysCover" label="Cover" sort={sort} onSort={onSort} right />{anyLow && <th />}
          </tr>
        </thead>
        <tbody>{rows.map(r => (
          <Fragment key={r.sku}>
            <tr className={cx('h-11 cursor-pointer border-b border-line-soft hover:bg-canvas focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600', open[r.sku] && 'bg-canvas')}
              {...rowToggle(!!open[r.sku], () => setOpen(o => ({ ...o, [r.sku]: !o[r.sku] })), `${open[r.sku] ? 'Hide' : 'Show'} locations for ${r.sku}`)}>
              <td className="whitespace-nowrap px-2 font-medium"><Link to={linkTo.product(r.sku)} className="text-blue-600 hover:underline">{r.sku}</Link></td>
              <td className="min-w-[200px] px-2 py-2 text-ink-700" title={r.name}>{shortProduct(r.name)}</td>
              {markets.map(m => { const c = r.markets[m.code]; return (
                <td key={m.code} className="tnum whitespace-nowrap px-2 text-right">{c ? <span className="inline-flex items-center gap-1.5" title={`${m.name}: ${days(c.daysCover)} cover`}><CoverDot status={c.status} />{num(c.cases)}</span> : '–'}</td>); })}
              <td className="tnum px-3 text-right font-medium text-ink-900">{num(r.cases)}</td>
              <td className="tnum px-3 text-right">{num(r.weeklyUsage)}</td>
              <td className="tnum whitespace-nowrap px-3 text-right">{days(r.daysCover)}</td>
              {anyLow && <td className="whitespace-nowrap px-2 text-right">{can('orders.request') && r.status === 'low' && <Link className="text-small font-medium text-blue-600 hover:underline" to={`/supply-chain/orders/new?sku=${r.sku}&market=${r.lines.find(l => l.status === 'low')?.market || ''}`}>Reorder</Link>}</td>}
            </tr>
            {open[r.sku] && <tr className="border-b border-line bg-canvas"><td colSpan={markets.length + (anyLow ? 6 : 5)} className="px-2 pb-3 pt-1"><Locations lines={r.lines} />
              <p className="mt-2 flex gap-4 text-small"><Link to={`/supply-chain/orders?chip=all&sku=${encodeURIComponent(r.sku)}`} className="font-medium text-blue-600 hover:underline">Orders for this product</Link>
                <Link to={`/supply-chain/forecast?sku=${encodeURIComponent(r.sku)}`} className="font-medium text-blue-600 hover:underline">Usage forecast</Link></p></td></tr>}
          </Fragment>))}</tbody>
        <tfoot><tr className="h-11 border-t border-line font-medium text-ink-900">
          <td className="px-2" colSpan={2}>Total</td>
          {tot.map((t, i) => <td key={markets[i].code} className="tnum px-2 text-right">{num(t)}</td>)}
          <td className="tnum px-3 text-right">{num(rows.reduce((a, r) => a + (r.cases || 0), 0))}</td>
          <td className="tnum px-3 text-right">{num(rows.reduce((a, r) => a + (r.weeklyUsage || 0), 0))}</td>
          <td />{anyLow && <td />}
        </tr></tfoot>
      </table>
    </div>
  );
}

/** Per market and location (SUP-032 expansion) with inline edit for stock.edit (SUP-035). */
function Locations({ lines }) {
  const { can } = useAuth(); const toast = useToast(); const qc = useQueryClient();
  const [edit, setEdit] = useState(null); const [vals, setVals] = useState({});
  const save = async (l, loc) => {
    try {
      await api('/stock', { method: 'PATCH', body: [{ sku: l.sku, market: l.market, locationType: loc.type, locationId: loc.id, cases: Number(vals.cases), weeklyUsage: Number(vals.weeklyUsage) }] });
      toast('Stock updated'); setEdit(null); qc.invalidateQueries({ queryKey: ['stock'] });
    } catch (e) { toast(e.message, 'error'); }
  };
  return (
    <table className="w-full text-small">
      <thead><tr className="text-caption text-ink-500">{['Market', 'Location', 'Cases', 'Weekly usage', 'Cover', 'Last updated', ''].map((h, i) => <th key={i} className={cx('px-2 py-1 font-semibold', i >= 2 && i <= 4 ? 'text-right' : 'text-left')}>{h}</th>)}</tr></thead>
      <tbody>{lines.flatMap(l => l.locations.map(loc => { const k = `${l.market}${loc.type}${loc.id}`; const ed = edit === k; return (
        <tr key={k} className="border-t border-line-soft">
          <td className="px-2 py-1">{l.market}</td>
          <td className="px-2 py-1">{loc.name} <span className="text-ink-500">({loc.type === 'warehouse' ? 'Zeus DC' : 'wholesaler'})</span></td>
          <td className="tnum px-2 py-1 text-right">{ed ? <Input type="number" min={0} aria-label="Cases" className="ml-auto h-8 w-24 text-right" value={vals.cases} onChange={e => setVals(v => ({ ...v, cases: e.target.value }))} /> : num(loc.cases)}</td>
          <td className="tnum px-2 py-1 text-right">{ed ? <Input type="number" min={0} aria-label="Weekly usage" className="ml-auto h-8 w-24 text-right" value={vals.weeklyUsage} onChange={e => setVals(v => ({ ...v, weeklyUsage: e.target.value }))} /> : num(loc.weeklyUsage)}</td>
          <td className="tnum px-2 py-1 text-right">{days(loc.daysCover)}</td>
          <td className="px-2 py-1 text-ink-500">{dateTime(loc.updatedAt)}</td>
          <td className="px-2 py-1 text-right">{can('stock.edit') && (ed
            ? <span className="inline-flex gap-2"><Button size="sm" variant="tertiary" onClick={() => setEdit(null)}>Cancel</Button><Button size="sm" onClick={() => save(l, loc)}>Save</Button></span>
            : <button type="button" className="rounded p-1 text-ink-500 hover:bg-canvas-alt" aria-label={`Edit ${loc.name}`} onClick={() => { setEdit(k); setVals({ cases: loc.cases, weeklyUsage: loc.weeklyUsage ?? 0 }); }}><Pencil size={14} /></button>)}</td>
        </tr>); }))}</tbody>
      <caption className="caption-bottom pt-1 text-left text-caption text-ink-500">Market cover uses the market's weekly usage (the Zeus DC row carries the market total; wholesaler rows their own share).</caption>
    </table>
  );
}

function ByMarket({ rows, gf }) {
  const [open, setOpen] = useState({});
  return (
    <div className="overflow-x-auto scrollbar-thin">
      <table className="w-full text-body">
        <thead><tr className="border-b border-line text-caption text-ink-500">
          {['Market', 'Sites', 'Stock (cases)', 'Zeus DC', 'Wholesalers', 'Weekly usage', 'Cover', 'Lines low', 'Lines on watch'].map((h, i) =>
            <th key={i} scope="col" className={cx('h-9 whitespace-nowrap px-3 font-semibold', i >= 1 ? 'text-right' : 'text-left')}>{h}</th>)}
        </tr></thead>
        <tbody>{rows.map(m => (
          <Fragment key={m.market}>
            <tr className={cx('h-11 cursor-pointer border-b border-line-soft hover:bg-canvas focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600', open[m.market] && 'bg-canvas')}
              {...rowToggle(!!open[m.market], () => setOpen(o => ({ ...o, [m.market]: !o[m.market] })), `${open[m.market] ? 'Hide' : 'Show'} lines for ${m.name}`)}>
              <td className="px-2"><button type="button" className="font-semibold text-ink-900 hover:text-blue-600" onClick={() => gf.setFilter('market', m.market)}>{m.name}</button></td>
              <td className="tnum px-3 text-right">{num(m.sites)}</td>
              <td className="tnum px-3 text-right font-semibold">{num(m.cases)}</td>
              <td className="tnum px-3 text-right">{num(m.warehouseCases)}</td>
              <td className="tnum px-3 text-right">{num(m.wholesalerCases)}</td>
              <td className="tnum px-3 text-right">{num(m.weeklyUsage)}</td>
              <td className={cx('tnum px-3 text-right', coverCls(m.status))}>{days(m.daysCover)}</td>
              <td className={cx('tnum px-3 text-right', m.linesLow ? 'font-medium text-danger-fg' : 'text-ink-400')}>{m.linesLow ? num(m.linesLow) : '–'}</td>
              <td className={cx('tnum px-3 text-right', m.linesWatch ? 'text-warning-fg' : 'text-ink-400')}>{m.linesWatch ? num(m.linesWatch) : '–'}</td>
            </tr>
            {open[m.market] && <tr className="border-b border-line bg-canvas"><td colSpan={9} className="px-2 pb-3"><MarketLines market={m.market} gf={gf} /></td></tr>}
          </Fragment>))}</tbody>
      </table>
    </div>
  );
}

function MarketLines({ market, gf }) {
  const q = useApi(['stock', 'lines', market], '/stock/locations', { ...gf.query, market });
  if (q.isLoading) return <Skeleton className="h-24" />;
  const lines = [...(q.data || [])].sort((a, b) => (a.daysCover ?? 1e9) - (b.daysCover ?? 1e9));
  return (
    <table className="w-full text-small">
      <thead><tr className="text-caption text-ink-500">{['SKU', 'Product', 'Cases', 'Weekly usage', 'Cover'].map((h, i) => <th key={h} className={cx('px-2 py-1 font-semibold', i >= 2 && i <= 4 ? 'text-right' : 'text-left')}>{h}</th>)}</tr></thead>
      <tbody>{lines.map(l => (
        <tr key={l.sku} className="border-t border-line-soft"><td className="whitespace-nowrap px-2 py-1 font-medium">{l.sku}</td><td className="px-2 py-1" title={l.name}>{shortProduct(l.name)}</td><td className="tnum px-2 py-1 text-right">{num(l.cases)}</td>
          <td className="tnum px-2 py-1 text-right">{num(l.weeklyUsage)}</td><td className={cx('tnum px-2 py-1 text-right', coverCls(l.status))}>{days(l.daysCover)}</td></tr>))}</tbody>
    </table>
  );
}
