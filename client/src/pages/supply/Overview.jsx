// Supply Chain & Orders – Overview (spec 4.4.1 SUP-001..007).
import { Link } from 'react-router-dom';
import {
  useFilters, KpiTile, KpiRow, Grid, Col, Card, SectionHeader, Async, Skeleton, Button, ProductArt, Progress, StatusBadge, Select, EmptyState, SeedNote, cx,
} from '@/components/ui';
import { useApi, useParam } from '@/lib/hooks.js';
import { useAuth } from '@/lib/auth.jsx';
import { num, date } from '@/lib/format.js';
import { linkTo } from '@/lib/links.js';
import { SupplyHeader, PipelineFlow, StockByMarket, UsageChart, CoverBadge, withQs, days, shortName } from '@/components/supply/common.jsx';

const KPI = {
  availability: { to: '/supply-chain/stock' },
  otif: { to: '/supply-chain/orders?chip=delivered' },
  open_orders: { to: '/supply-chain/orders?chip=open' },
  shipments_in_transit: { to: '/supply-chain/shipments?status=in_transit' },
  lead_time_days: { to: '/supply-chain/orders?chip=delivered&range=90d', sub: 'Order to delivery, 90 days' },
  low_stock_lines: { to: '/supply-chain/stock?status=low', sub: 'Under 10 days cover' },
};

const LABEL = { availability: 'Stock availability', otif: 'On time in full', open_orders: 'Open orders', shipments_in_transit: 'Shipments in transit', lead_time_days: 'Average lead time', low_stock_lines: 'Low-stock lines' };

export default function Overview() {
  const gf = useFilters(['market', 'category', 'wholesaler', 'range']);
  const q = useApi(['supply-overview'], '/supply-chain', gf.query, { keepPreviousData: true });
  return (
    <>
      <SupplyHeader active="overview" gf={gf} />
      <Async q={q} skeleton={<KpiRow>{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-[88px]" />)}</KpiRow>}>{d => <Body d={d} gf={gf} />}</Async>
      <SeedNote />
    </>
  );
}

function Body({ d, gf }) {
  const { can } = useAuth();
  const [sku, setSku] = useParam('sku', '');
  const fq = useApi(['forecast', sku], '/forecast', { ...gf.query, sku }, { enabled: !!sku, keepPreviousData: true });
  const usage = sku ? fq.data : d.usage;
  const setMarket = code => gf.setFilter('market', gf.filters.market === code ? '' : code);
  // Delayed shipments: the same query as the list it opens, so the number equals the list total (rule 3.8.1).
  const delayed = useApi(['shipments', 'delayed-count'], '/shipments', { ...gf.query, delayed: '1', pageSize: 1 }, { keepPreviousData: true });
  return (
    <div className="space-y-4">
      <KpiRow cols={4}>
        {d.kpis.map(k => { const t = KPI[k.metric]; return (
          <KpiTile key={k.metric} label={LABEL[k.metric]} to={withQs(t.to, gf.query)}
            kpi={t.sub ? { ...k, targetFormatted: null } : k}
            sub={t.sub || (k.targetFormatted && ['availability', 'otif'].includes(k.metric) ? `Target ${k.targetFormatted}` : k.subLabel)} />); })}
        <KpiTile label="Delayed shipments" to={withQs('/supply-chain/shipments?delayed=1', gf.query)} loading={delayed.isLoading}
          value={delayed.data ? num(delayed.data.total) : null} sub="Live and in the period" />
      </KpiRow>

      <Card>
        <SectionHeader title="Supply chain" />
        <PipelineFlow nodes={d.pipeline} query={gf.query} />
      </Card>

      <Grid>
        <Col span={6}><Card className="h-full">
          <SectionHeader title="Stock by market" link={withQs('/supply-chain/stock?view=market', gf.query)} />
          <StockByMarket rows={d.stockByMarket} onSelect={setMarket} selected={gf.filters.market} extended />
        </Card></Col>
        <Col span={6}><Card className="h-full">
          <SectionHeader title="Lowest cover" link={withQs('/supply-chain/stock', gf.query, { sort: 'daysCover:asc' })} />
          <table className="w-full text-small">
            <thead><tr className="border-b border-line text-caption text-ink-500">
              {['SKU', 'Market', 'Cases', 'Weekly usage', 'Cover', ...(can('orders.request') ? ['Action'] : [])].map((h, i) => <th key={i} scope="col" className={cx('h-8 whitespace-nowrap px-2 font-medium', i >= 2 && i <= 4 ? 'text-right' : 'text-left')}>{h}</th>)}
            </tr></thead>
            <tbody>{d.lowStock.map(l => (
              <tr key={`${l.sku}${l.market}`} className="group h-10 border-b border-line-soft last:border-0 hover:bg-canvas">
                <td className="whitespace-nowrap px-2"><Link to={`/supply-chain/stock?sku=${l.sku}&market=${l.market}`} title={l.name} className="font-medium text-ink-900 hover:text-blue-600">{l.sku}</Link></td>
                <td className="whitespace-nowrap px-2">{l.marketName}</td>
                <td className="tnum px-2 text-right">{num(l.cases)}</td>
                <td className="tnum px-2 text-right">{num(l.weeklyUsage)}</td>
                <td className={cx('tnum whitespace-nowrap px-2 text-right', l.status === 'low' ? 'font-medium text-danger-fg' : l.status === 'watch' && 'text-warning-fg')}
                  title={l.status === 'low' ? 'Low cover' : undefined}>{days(l.daysCover)}</td>
                {can('orders.request') && <td className="w-16 whitespace-nowrap px-2">
                  <Link to={`/supply-chain/orders/new?sku=${l.sku}&market=${l.market}`} className="text-small text-blue-600 hover:underline" aria-label={`Reorder ${l.sku} for ${l.marketName}`}>Reorder</Link></td>}
              </tr>))}</tbody>
          </table>
        </Card></Col>
      </Grid>

      <Grid className="items-start">
        <Col span={6}><Card>
          <SectionHeader title="Shipments in transit" link={withQs('/supply-chain/shipments?status=in_transit', gf.query)} />
          {!d.inTransit.length ? <p className="py-4 text-small text-ink-500">No shipments in transit.</p> : (
            <ul className="divide-y divide-line-soft">{d.inTransit.map(s => (
              <li key={s.ref}><Link to={linkTo.shipment(s.ref)} className="block py-2.5 hover:bg-canvas">
                <span className="flex items-baseline justify-between gap-3 text-body">
                  <span className="whitespace-nowrap font-medium text-ink-900">{s.ref}</span>
                  <span className="whitespace-nowrap text-small">{s.delayed ? <span className="mr-2 font-medium text-danger-fg">Delayed {s.delayDays} d</span> : null}<span className="text-ink-700">ETA {date(s.eta)}</span></span>
                </span>
                <span className="mt-0.5 block truncate text-small text-ink-500" title={`${s.route} · ${s.mode}`}>{s.route} · {s.mode}</span>
                <Progress value={s.progress} tone={s.delayed ? 'warning' : 'neutral'} className="mt-1.5" label={`${s.progress}% of planned transit time`} />
              </Link></li>))}</ul>
          )}
        </Card></Col>
        <Col span={6}><Card>
          <SectionHeader title="Recent orders" link={withQs('/supply-chain/orders?chip=all', gf.query)} />
          <table className="w-full text-small">
            <thead><tr className="border-b border-line text-caption text-ink-500">{['Reference', 'Wholesaler', 'Delivery', 'Status'].map((h, i) => <th key={h} scope="col" className={cx('h-8 whitespace-nowrap px-2 text-left font-medium', i === 2 && 'text-right')}>{h}</th>)}</tr></thead>
            <tbody>{d.recentOrders.map(o => (
              <tr key={o.ref} className="h-10 border-b border-line-soft last:border-0">
                <td className="whitespace-nowrap px-2"><Link to={linkTo.order(o.ref)} className="font-medium text-blue-600 hover:underline">{o.ref}</Link>{o.urgent && <span className="block text-caption leading-4 text-ink-500">Urgent</span>}</td>
                <td className="w-full max-w-0 px-2 py-1.5" title={`${o.wholesaler} · ${o.marketName}`}><span className="line-clamp-2 leading-5">{shortName(o.wholesaler)}</span></td>
                <td className="whitespace-nowrap px-2 text-right">{date(o.requestedDate)}</td>
                <td className="whitespace-nowrap px-2"><StatusBadge status={o.status} /></td>
              </tr>))}</tbody>
          </table>
        </Card></Col>
      </Grid>

      <Card>
        {usage ? <UsageChart series={usage} height={260} titleTo={withQs('/supply-chain/forecast', gf.query, sku ? { sku } : {})}
          actions={<div className="w-56"><Select aria-label="Product" value={sku} onChange={setSku} placeholder="All products"
            options={PRODUCT_OPTIONS(d)} /></div>} /> : <Skeleton className="h-64" />}
      </Card>
    </div>
  );
}

// Product choices for the usage chart: products that appear in stock lines (all SKUs in range)
const PRODUCT_OPTIONS = d => (d.products || []).map(p => ({ value: p.sku, label: `${p.sku} · ${p.name}` }));
