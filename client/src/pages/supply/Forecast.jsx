// Forecast (spec 4.4.5 SUP-050..053): 12 months back + 6 ahead, product and unit selectors, KPI row, variance table.
import { Link } from 'react-router-dom';
import { Info, Download } from 'lucide-react';
import { linkTo } from '@/lib/links.js';
import { useFilters, Card, KpiTile, KpiRow, Select, Segmented, Button, Async, Skeleton, SeedNote, cx } from '@/components/ui';
import { useApi, useParam } from '@/lib/hooks.js';
import { download } from '@/lib/api.js';
import { num, pct, signed, monthYear } from '@/lib/format.js';
import { SupplyHeader, UsageChart } from '@/components/supply/common.jsx';

const compact = v => (v == null ? '–' : Math.abs(v) >= 1e6 ? `${num(v / 1e6, 1)}M` : num(v));

export default function Forecast() {
  const gf = useFilters(['market', 'category', 'wholesaler', 'range']);
  const [sku, setSku] = useParam('sku', '');
  const [unit, setUnit] = useParam('unit', 'units');
  const q = useApi(['forecast', sku, unit], '/forecast', { ...gf.query, sku, unit }, { keepPreviousData: true });
  const prods = useApi(['supply-overview'], '/supply-chain', gf.query, { staleTime: 60_000 });
  return (
    <>
      <SupplyHeader active="forecast" gf={gf} />
      <Async q={q} skeleton={<Skeleton className="h-96" />}>{d => {
        const k = d.kpis; const fmt = unit === 'cases' ? num : compact;
        return (
          <div className="space-y-4">
            <KpiRow cols={4}>
              <KpiTile label="Usage in period" value={fmt(k.usage)} sub={`${unit}${d.partialMonth ? ', incl. month to date' : ''}`} />
              <KpiTile label="vs prior year" value={k.vsPriorPct == null ? '–' : signed(k.vsPriorPct, 1, '%')} sub={`${k.completeMonths} complete months, like for like`} />
              <KpiTile label="Forecast error" value={k.accuracyPct == null ? '–' : `MAPE ${pct(100 - k.accuracyPct)}`} sub="Mean absolute % error, complete months" />
              <KpiTile label="Peak month" value={k.peakMonth ? monthYear(k.peakMonth) : '–'} sub={k.peakValue != null ? `${fmt(k.peakValue)} ${unit}` : null} />
            </KpiRow>
            <Card>
              <UsageChart series={d} height={320} showToday
                actions={<div className="flex items-center gap-2">
                  <div className="w-64"><Select aria-label="Product" value={sku} onChange={setSku} placeholder="All products" options={(prods.data?.products || []).map(p => ({ value: p.sku, label: `${p.sku} · ${p.name}` }))} /></div>
                  <Segmented label="Unit" value={unit} onChange={setUnit} options={[{ value: 'units', label: 'Units' }, { value: 'cases', label: 'Cases' }]} />
                </div>} />
              {sku && <p className="mt-2 flex gap-4 text-small">
                <Link to={linkTo.product(sku)} className="font-medium text-blue-600 hover:underline">Open product {sku}</Link>
                <Link to={`/supply-chain/stock?sku=${encodeURIComponent(sku)}`} className="font-medium text-blue-600 hover:underline">Stock and cover</Link>
                <Link to={`/supply-chain/orders?chip=all&sku=${encodeURIComponent(sku)}`} className="font-medium text-blue-600 hover:underline">Orders</Link></p>}
              {d.notFilteredBy?.length > 0 && <p className="mt-2 text-caption text-ink-500">Not filtered by {d.notFilteredBy.join(', ')}</p>}
            </Card>
            <Card>
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-section">By month <span className="ml-1 font-normal text-ink-500">{unit === 'cases' ? 'Cases' : 'Units'}</span></h2>
                <Button size="sm" variant="secondary" icon={Download} onClick={() => download('/forecast', { ...gf.query, sku, unit, format: 'csv' })}>Export</Button>
              </div>
              <div className="overflow-x-auto scrollbar-thin">
                <table className="w-full text-body">
                  <thead><tr className="border-b border-line text-caption text-ink-500">{['Month', 'Actual', 'Forecast', 'Variance', 'Variance %', 'Prior year', 'vs prior year'].map((h, i) =>
                    <th key={h} scope="col" className={cx('h-9 whitespace-nowrap px-2 font-medium', i ? 'text-right' : 'text-left')}>{h}</th>)}</tr></thead>
                  <tbody>{d.points.filter(p => p.actual != null || p.forecast != null).map(p => (
                    <tr key={p.month} className={cx('h-9 border-b border-line-soft', p.future && 'text-ink-500')}>
                      <td className="whitespace-nowrap px-2">{monthYear(p.month)}{p.partial && <span className="ml-1 text-caption text-ink-500">(to date)</span>}{p.future && <span className="ml-1 text-caption">(forecast)</span>}</td>
                      <td className="tnum px-2 text-right">{p.actual == null ? '–' : num(p.actual)}</td>
                      <td className="tnum px-2 text-right">{p.forecast == null ? '–' : num(p.forecast)}</td>
                      <td className="tnum px-2 text-right">{p.variance == null ? '–' : signed(p.variance, 0)}</td>
                      <td className={cx('tnum px-2 text-right', p.variancePct != null && Math.abs(p.variancePct) > 10 && 'font-semibold text-warning-fg')}>{p.variancePct == null ? '–' : signed(p.variancePct, 1, '%')}</td>
                      <td className="tnum px-2 text-right">{p.prior == null ? '–' : num(p.prior)}</td>
                      <td className="tnum px-2 text-right">{p.priorPct == null ? '–' : signed(p.priorPct, 1, '%')}</td>
                    </tr>))}</tbody>
                </table>
              </div>
              <p className="mt-3 text-small text-ink-500">{d.source} Usage is packaging consumed by Circle K stores.</p>
            </Card>
          </div>
        );
      }}</Async>
      <SeedNote />
    </>
  );
}
