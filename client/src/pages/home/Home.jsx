// Home dashboard (spec 4.2, design rules v2): KPI row, then a few cards. One request (GET /home); each card shows its
// own skeleton and error (HOME-021). All numbers come from the API (services/kpi.js).
import { PageHeader, GlobalFilters, useFilters, KpiTile, KpiRow, Grid, Col, Card, SectionHeader, SeedNote } from '@/components/ui';
import { useApi, useReference } from '@/lib/hooks.js';
import { useAuth } from '@/lib/auth.jsx';
import { StockByMarket, UsageChart, withQs, qsOf } from '@/components/supply/common.jsx';
import { Part, AlertsCard, StagesTable, PerformanceCard, SustainabilityCard, RegulatoryCard, QuickViewCard, KeyDocumentsCard, MyWork } from '@/components/home/HomeCards.jsx';

const TILES = [
  // Each tile opens the list behind its number (UI-FLOW 3.8).
  { metric: 'availability', to: '/supply-chain/stock?chip=low_watch' }, { metric: 'otif', to: '/supply-chain/orders?chip=delivered&otif=no' },
  { metric: 'quality', to: '/manufacturing/batches?result=rejected,on_hold' }, { metric: 'compliance', to: '/compliance/matrix?attention=1' },
  { metric: 'spend', to: '/commercial' }, { metric: 'co2e_change', to: '/sustainability/products?sort=annualTonnes:desc' },
];
const LABEL = { availability: 'Stock availability', otif: 'On time in full', quality: 'Quality acceptance', compliance: 'Compliance coverage', spend: 'Spend', co2e_change: 'Packaging CO₂e' };

export default function Home() {
  const gf = useFilters(['market', 'category', 'wholesaler', 'range']);
  const { can } = useAuth();
  const ref = useReference();
  const q = useApi(['home'], '/home', gf.query, { keepPreviousData: true });
  const d = q.data;
  const commercial = can('commercial.view');
  const kpis = d?.kpis && !d.kpis.error ? d.kpis : [];
  const tiles = TILES.filter(t => t.metric !== 'spend' || commercial);
  const single = ref?.markets?.length === 1;
  const setMarket = code => gf.setFilter('market', gf.filters.market === code ? '' : code);
  const nf = !gf.isDefault && (gf.filters.wholesaler || (gf.filters.range && gf.filters.range !== '12m')) ? [gf.filters.wholesaler && 'wholesaler', gf.filters.range && gf.filters.range !== '12m' && 'date range'].filter(Boolean).join(' or ') : null;
  const carry = qsOf(gf.query).slice(1);

  return (
    <>
      <PageHeader title="Home" filters={<GlobalFilters gf={gf} />} />
      {d?.myWork && <MyWork items={d.myWork} />}

      <KpiRow cols={tiles.length}>
        {tiles.map(t => {
          const k = kpis.find(x => x.metric === t.metric);
          return <KpiTile key={t.metric} kpi={k} loading={q.isLoading} to={withQs(t.to, gf.query)} label={LABEL[t.metric]}
            sub={k ? (k.targetFormatted && t.metric !== 'co2e_change' ? `Target ${k.targetFormatted}` : k.subLabel) : null} />;
        })}
      </KpiRow>
      {d?.kpis?.error && <p className="mt-2 text-small text-danger-fg" role="alert">{d.kpis.error.message}</p>}

      <Grid className="mt-5">
        <Col span={4}><AlertsCard q={q} d={d} /></Col>
        <Col span={4}><Card className="h-full">
          <SectionHeader title="Stock by market" link={withQs('/supply-chain/stock?view=market', gf.query)} linkLabel="Stock" />
          <Part data={d?.stockByMarket} loading={q.isLoading} rows={6}>{rows => <StockByMarket rows={rows} onSelect={single ? undefined : setMarket} selected={gf.filters.market} />}</Part>
        </Card></Col>
        <Col span={4}><Card className="h-full">
          <SectionHeader title="Supply chain" link={withQs('/supply-chain', gf.query)} linkLabel="Overview" />
          <Part data={d?.pipeline} loading={q.isLoading} rows={5}>{nodes => <StagesTable nodes={nodes} query={carry} />}</Part>
        </Card></Col>
      </Grid>

      <Grid className="mt-5">
        <Col span={6}><Card className="h-full">
          <Part data={d?.usage} loading={q.isLoading} rows={6}>{u => (
            <>
              <UsageChart series={u} height={272} title="Usage and forecast" titleTo={withQs('/supply-chain/forecast', gf.query)} />
              {u.notFilteredBy?.length > 0 && <p className="mt-1 text-small text-ink-500">Not filtered by {u.notFilteredBy.join(', ')}</p>}
            </>
          )}</Part>
        </Card></Col>
        <Col span={3}><SustainabilityCard q={q} d={d} /></Col>
        <Col span={3}><KeyDocumentsCard q={q} d={d} notFiltered={nf} /></Col>
      </Grid>

      <Grid className="mt-5">
        <Col span={4}><RegulatoryCard q={q} d={d} notFiltered={nf} /></Col>
        <Col span={4}><PerformanceCard q={q} d={d} notFiltered={nf} /></Col>
        <Col span={4}><QuickViewCard q={q} d={d} commercial={commercial} /></Col>
      </Grid>
      <SeedNote />
    </>
  );
}
