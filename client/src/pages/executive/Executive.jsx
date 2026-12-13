// Executive Dashboard (spec 4.3 EXE-001..012). Read-only scorecard; every figure from GET /executive (services/kpi.js).
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Presentation, FileDown, X } from 'lucide-react';
import {
  ResponsiveContainer, LineChart, ComposedChart, Bar, Line, XAxis, YAxis, CartesianGrid, Tooltip,
} from 'recharts';
import {
  PageHeader, GlobalFilters, useFilters, KpiTile, Grid, Col, Card, SectionHeader, Segmented, ChartFrame, LegendKey, ComboChart, C, cx,
  StatusBadge, Progress, SeedNote, Async, Skeleton, EmptyState, TextLink, RANGES, Button,
} from '@/components/ui';
import { useApi, useParam, useReference } from '@/lib/hooks.js';
import { useAuth } from '@/lib/auth.jsx';
import { num, pct, money, monthYear, month, date } from '@/lib/format.js';
import { AlertRow } from '@/components/home/HomeCards.jsx';
import { withQs, days, MonthTick, isThisMonth, niceTicks } from '@/components/supply/common.jsx';

const TILE = {
  availability: '/supply-chain/stock?chip=low_watch', otif: '/supply-chain/orders?chip=delivered&otif=no', quality: '/manufacturing/batches?result=rejected,on_hold',
  compliance: '/compliance/matrix?attention=1', spend: '/commercial', savings_delivered: '/commercial/savings?status=delivered',
  co2e_change: '/sustainability/products?sort=annualTonnes:desc', complaints_open: '/complaints?view=open',
};
const LABEL = { availability: 'Stock availability', otif: 'On time in full', quality: 'Quality acceptance', compliance: 'Compliance coverage', spend: 'Spend',
  savings_delivered: 'Savings delivered', co2e_change: 'Packaging CO₂e', complaints_open: 'Open complaints' };
// One context line per tile; the tile adds the target itself, so the sub-label never repeats it.
const shortSub = (k) => {
  if (k.metric === 'savings_delivered') return '';
  if (k.metric === 'co2e_change') return 'vs. prior year';
  const s = k.subLabel ? String(k.subLabel).replace(/\s*required documents?/i, ' documents') : null;
  return s && !/^target/i.test(s) ? s : '';
};

export default function Executive() {
  const gf = useFilters(['market', 'category', 'wholesaler', 'range']);
  const ref = useReference();
  const navigate = useNavigate();
  const [view, setView] = useParam('view', '');
  const board = view === 'board';
  const q = useApi(['executive'], '/executive', gf.query, { keepPreviousData: true, refetchInterval: board ? 300_000 : false });
  useEffect(() => {
    if (!board) return undefined;
    const esc = e => { if (e.key === 'Escape') setView(''); };
    document.addEventListener('keydown', esc); return () => document.removeEventListener('keydown', esc);
  }, [board, setView]);
  const rangeLabel = gf.filters.from ? `${monthYear(gf.filters.from)} – ${monthYear(gf.filters.to)}` : RANGES.find(r => r.value === (gf.filters.range || '12m'))?.label;
  const marketLabel = ref?.markets?.find(m => m.code === gf.filters.market)?.name || (ref?.markets?.length === 1 ? ref.markets[0].name : 'All markets');
  const setMarket = code => gf.setFilter('market', gf.filters.market === code ? '' : code);

  return (
    <div className={cx(board && 'exec-board')}>
      <PageHeader title="Executive" description={board ? `${rangeLabel} · ${marketLabel}` : undefined}
        filters={!board && <div className="no-print"><GlobalFilters gf={gf} /></div>}
        actions={<div className="no-print flex gap-3">
          <Button variant="secondary" icon={board ? X : Presentation} onClick={() => setView(board ? '' : 'board')} aria-pressed={board}>{board ? 'Leave board view' : 'Board view'}</Button>
          <Button icon={FileDown} onClick={() => window.print()}>Export PDF</Button></div>} />
      <p className="mb-3 hidden text-small text-ink-700 print:block">Filters: {marketLabel} · {rangeLabel} · exported {new Date().toLocaleString('en-GB')}</p>
      <Async q={q} skeleton={<Grid>{Array.from({ length: 8 }).map((_, i) => <Col key={i} span={3}><Skeleton className="h-24" /></Col>)}</Grid>}>
        {d => <Body d={d} gf={gf} board={board} setMarket={setMarket} navigate={navigate} />}
      </Async>
      <SeedNote />
    </div>
  );
}

function Err({ e }) { return <p className="py-4 text-small text-danger-fg" role="alert">{e.message}</p>; }

function Body({ d, gf, board, setMarket }) {
  const { can } = useAuth();
  const commercial = can('commercial.view');
  const tiles = (d.scorecard?.error ? [] : d.scorecard).filter(k => commercial || !k.commercial);
  const span = tiles.length >= 8 ? 3 : 4;
  return (
    <div className="space-y-4">
      {/* EXE-001 scorecard */}
      {d.scorecard?.error ? <Err e={d.scorecard.error} /> : (
        <Grid>
          {tiles.map(k => (
            <Col key={k.metric} span={span}>
              {/* Off-target is signalled once: the value in red (rag passed as undefined so the tile adds no icon). */}
              <KpiTile kpi={{ ...k, rag: undefined }} label={LABEL[k.metric]} to={withQs(TILE[k.metric], gf.query)} sub={shortSub(k)}
                className={cx('h-full', k.rag === 'red' && '[&_.kpi]:!text-danger-fg', board && '[&_.kpi]:text-[36px] [&_.kpi]:leading-[40px]')} />
            </Col>))}
        </Grid>
      )}

      <Grid>
        <Col span={8}><Card className="h-full">{d.performance?.error ? <Err e={d.performance.error} /> : <PerformanceVsTarget series={d.performance} />}</Card></Col>
        <Col span={4}><Card className="h-full">
          <SectionHeader title="Programme health" />
          {d.health?.error ? <Err e={d.health.error} /> : (
            <ul className="divide-y divide-line-soft">{d.health.map(h => (
              <li key={h.pillar}><Link to={h.url} className="block py-2.5 hover:bg-canvas">
                <span className="flex items-center justify-between gap-3">
                  <span className="text-body font-medium text-ink-900">{h.label}</span>
                  <StatusBadge tone={h.status === 'on_track' ? 'success' : h.status === 'watch' ? 'warning' : 'danger'} label={h.statusLabel} />
                </span>
                {h.reason && h.status !== 'on_track' && <span className="mt-0.5 block text-small text-ink-500">{h.reason}</span>}
              </Link></li>))}</ul>
          )}
        </Card></Col>
      </Grid>

      <Grid>
        <Col span={commercial && d.spendSavings ? 7 : 12}><Card className="h-full">
          <SectionHeader title="Markets" sub="Row click filters the dashboard to that market" />
          {d.marketScorecard?.error ? <Err e={d.marketScorecard.error} /> : <MarketScorecard data={d.marketScorecard} commercial={commercial} onSelect={setMarket} selected={gf.filters.market} />}
        </Card></Col>
        {commercial && d.spendSavings && <Col span={5}><Card className="h-full">
          {d.spendSavings.error ? <Err e={d.spendSavings.error} /> : <SpendSavings s={d.spendSavings} />}
        </Card></Col>}
      </Grid>

      <Grid>
        <Col span={4} className="self-start"><Card>
          <SectionHeader title="Sustainability target" link="/sustainability" linkLabel="Details" />
          {d.sustainability?.error ? <Err e={d.sustainability.error} /> : <SustainabilityTarget s={d.sustainability} />}
        </Card></Col>
        <Col span={4}><Card className="h-full">
          <SectionHeader title={<>Risks and actions <span className="ml-1 font-normal text-ink-500">{num(d.risks?.total ?? 0)}</span></>} link="/notifications?tab=alerts" linkLabel="All alerts" />
          {d.risks?.error ? <Err e={d.risks.error} /> : (
            <>
              {d.risks.items.length ? <div className="divide-y divide-line-soft">{d.risks.items.map(a => (
                <AlertRow key={a.id} a={a} meta={<span className="block w-[64px]">{a.ownerSide === 'circle_k' ? 'Circle K' : 'Zeus'}<span className="tnum block">{num(a.ageDays)} d</span></span>} />))}</div>
                : <p className="py-4 text-small text-ink-500">No open risks.</p>}
              <Link to="/complaints?capa=open" className="mt-2 flex items-center justify-between rounded-md bg-canvas px-3 py-2 text-small text-ink-700 hover:bg-canvas">
                <span>CAPAs open: <b className="text-ink-900">{num(d.risks.capasOpen)}</b> · overdue: <b className={d.risks.capasOverdue ? 'text-danger-fg' : 'text-ink-900'}>{num(d.risks.capasOverdue)}</b></span></Link>
            </>
          )}
        </Card></Col>
        <Col span={4}><Card className="h-full">
          <SectionHeader title="Coming up" sub="Next 120 days" />
          {d.comingUp?.error ? <Err e={d.comingUp.error} /> : <ComingUp items={d.comingUp} />}
        </Card></Col>
      </Grid>

      {/* EXE-011: KPI definitions, last page of the PDF */}
      <section className="hidden break-before-page print:block">
        <h2 className="mb-2 text-section">KPI definitions</h2>
        <table className="w-full text-small"><tbody>{tiles.map(k => (
          <tr key={k.metric} className="border-b border-line-soft"><td className="py-1 pr-4 font-semibold">{k.name}</td><td className="py-1 pr-4">{k.definition}</td><td className="py-1">{k.targetFormatted || '–'}</td></tr>))}</tbody></table>
      </section>
    </div>
  );
}

// ───────── EXE-002 ─────────
const pctTicks = lo => { const step = Math.max(1, Math.ceil((100 - lo) / 5)); const t = []; for (let v = 100; v >= lo; v -= step) t.unshift(v); return t; };
const METRIC_OPTS = [{ value: 'availability', label: 'Availability' }, { value: 'otif', label: 'OTIF' }, { value: 'quality', label: 'Quality' }];
function PerformanceVsTarget({ series }) {
  const [m, setM] = useParam('metric', 'availability');
  const s = series.find(x => x.metric === m) || series[0];
  const data = (s?.points || []).map(p => ({ ...p, label: isThisMonth(p.month) ? `${month(p.month)} (to date)` : month(p.month) }));
  const vals = data.flatMap(p => [p.value, p.prior, p.target]).filter(v => v != null);
  const lo = Math.max(0, Math.min(95, Math.floor(Math.min(...vals, 100))));
  return (
    <ChartFrame title="Performance against target" summary={`${METRIC_OPTS.find(o => o.value === m)?.label} by month against target and prior year`} data={data} height={290}
      actions={<Segmented label="Metric" value={m} onChange={setM} options={METRIC_OPTS} />}
      legend={<LegendKey items={[{ label: 'Actual', color: C.c1, line: true }, { label: 'Target', color: C.axis, dashed: true }, { label: 'Prior year', color: C.c6, dashed: true }]} />}
      columns={[{ key: 'month', label: 'Month', fmt: monthYear }, { key: 'value', label: 'Actual', fmt: v => pct(v) ?? '–' }, { key: 'target', label: 'Target', fmt: v => pct(v) ?? '–' }, { key: 'prior', label: 'Prior year', fmt: v => pct(v) ?? '–' }]}>
      <ResponsiveContainer width="100%" height={290}>
        <LineChart data={data} margin={{ top: 8, right: 24, left: 0, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke={C.grid} />
          <XAxis dataKey="label" tick={<MonthTick />} interval={0} height={36} axisLine={false} tickLine={false} />
          <YAxis domain={[lo, 100]} ticks={pctTicks(lo)} allowDecimals={false} tick={{ fill: C.axis, fontSize: 12 }} axisLine={false} tickLine={false} width={44}
            tickFormatter={v => `${v}%`} />
          <Tooltip formatter={v => (v == null ? '–' : `${Number(v).toFixed(1)}%`)} labelStyle={{ fontWeight: 600 }} contentStyle={{ fontSize: 12, borderRadius: 8 }} />
          <Line dataKey="value" name="Actual" stroke={C.c1} strokeWidth={2} dot={{ r: 3 }} isAnimationActive={false} />
          <Line dataKey="target" name="Target" stroke={C.axis} strokeDasharray="6 4" dot={false} isAnimationActive={false} />
          <Line dataKey="prior" name="Prior year" stroke={C.c6} strokeDasharray="4 4" dot={false} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}

// ───────── EXE-004 ─────────
function MarketScorecard({ data, commercial, onSelect, selected }) {
  const [sort, setSort] = useState({ key: 'market', dir: 'asc' });
  const rows = useMemo(() => {
    if (sort.key === 'market') return data.rows;
    const v = r => (sort.key === 'spend' ? r.spend?.amount : r[sort.key]) ?? -1;
    return [...data.rows].sort((a, b) => (sort.dir === 'asc' ? v(a) - v(b) : v(b) - v(a)));
  }, [data.rows, sort]);
  const cols = [['market', 'Market', 'left'], ['sites', 'Sites'], ['cases', 'Cases'], ['daysCover', 'Cover'], ['availability', 'Availability'], ['otif', 'OTIF'],
    ['openComplaints', 'Complaints'], ...(commercial ? [['spend', 'Spend']] : [])];
  const miss = rag => rag === 'red' || rag === 'amber';
  const pctCell = (v, rag) => <span className={cx(miss(rag) && 'font-medium text-danger-fg')} title={miss(rag) ? 'Below target' : undefined}>{pct(v) ?? '–'}</span>;
  const row = (r, total) => (
    <tr key={r.market} onClick={total ? undefined : () => onSelect(r.market)}
      className={cx('h-10 border-b border-line-soft', total ? 'bg-canvas font-semibold' : 'cursor-pointer hover:bg-canvas', selected === r.market && 'bg-blue-100')}>
      <td className="px-2">{total ? 'Total' : r.name}</td>
      <td className="tnum px-2 text-right">{num(r.sites)}</td>
      <td className="tnum px-2 text-right">{num(r.cases)}</td>
      <td className="tnum px-2 text-right">{days(r.daysCover)}</td>
      <td className="tnum px-2 text-right">{pctCell(r.availability, r.availabilityRag)}</td>
      <td className="tnum px-2 text-right">{pctCell(r.otif, r.otifRag)}</td>
      <td className="tnum px-2 text-right">{num(r.openComplaints)}</td>
      {commercial && <td className="tnum px-2 text-right">{money(r.spend, { compact: true }) ?? '–'}</td>}
    </tr>
  );
  return (
    <div className="overflow-x-auto scrollbar-thin">
      <table className="w-full text-body">
        <thead><tr className="border-b border-line">{cols.map(([k, l, a]) => (
          <th key={k} scope="col" aria-sort={sort.key === k ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined}
            className={cx('h-9 whitespace-nowrap px-2 text-caption font-semibold text-ink-900', a === 'left' ? 'text-left' : 'text-right')}>
            <button type="button" className="hover:text-blue-600" onClick={() => setSort(s => ({ key: k, dir: s.key === k && s.dir === 'desc' ? 'asc' : 'desc' }))}>{l}{sort.key === k ? (sort.dir === 'asc' ? ' ▲' : ' ▼') : ''}</button>
          </th>))}</tr></thead>
        <tbody>{rows.map(r => row(r))}{row(data.total, true)}</tbody>
      </table>
      <p className="mt-2 text-caption text-ink-500">Targets: availability ≥ {pct(data.targets.availability)}, OTIF ≥ {pct(data.targets.otif)}. Cover = stock ÷ weekly usage × 7. Complaints = open.</p>
    </div>
  );
}

// ───────── EXE-005 ─────────
// One axis: monthly spend against prior year. Savings sit in a small quarterly table underneath.
function SpendSavings({ s }) {
  const data = s.points.map(p => ({ ...p, label: isThisMonth(p.month) ? `${month(p.month)} (to date)` : month(p.month) }));
  const yTicks = niceTicks(Math.max(...data.map(p => Math.max(p.spend || 0, p.spendPrior || 0))));
  const quarters = [];
  let prevCum = 0;
  data.forEach((p, i) => {
    const qi = Math.floor(i / 3);
    const q = quarters[qi] || (quarters[qi] = { label: `${month(data[qi * 3].month)}–${month(data[Math.min(qi * 3 + 2, data.length - 1)].month)}`, spend: 0, prior: 0, savings: 0 });
    q.spend += p.spend || 0; q.prior += p.spendPrior || 0;
    const cum = p.savingsCumulative ?? prevCum; q.savings += cum - prevCum; prevCum = cum;
  });
  const fmt = v => money(v, { compact: true });
  return (
    <>
      <ChartFrame title="Spend" summary="Monthly spend against prior year" data={data} height={200}
        legend={<LegendKey items={[{ label: 'This year', color: C.c1 }, { label: 'Prior year', color: C.c6, dashed: true }]} />}
        columns={[{ key: 'month', label: 'Month', fmt: monthYear }, { key: 'spend', label: 'Spend', fmt: v => money(v) }, { key: 'spendPrior', label: 'Prior year', fmt: v => money(v) }]}>
        <ResponsiveContainer width="100%" height={200}>
          <ComposedChart data={data} margin={{ top: 8, right: 16, left: 0, bottom: 0 }} barCategoryGap="28%">
            <CartesianGrid vertical={false} stroke={C.grid} />
            <XAxis dataKey="label" interval={0} tick={<MonthTick />} height={36} axisLine={false} tickLine={false} />
            <YAxis ticks={yTicks} domain={[0, yTicks.at(-1)]} tick={{ fill: C.axis, fontSize: 12 }} axisLine={false} tickLine={false} width={52} tickFormatter={v => (v ? fmt(v) : '€0')} />
            <Tooltip formatter={v => money(v)} labelStyle={{ fontWeight: 600 }} contentStyle={{ fontSize: 12, borderRadius: 8 }} cursor={{ fill: 'rgba(16,112,200,0.06)' }} />
            <Bar dataKey="spend" name="This year" fill={C.c1} radius={[2, 2, 0, 0]} maxBarSize={22} isAnimationActive={false} />
            <Line dataKey="spendPrior" name="Prior year" stroke={C.c6} strokeDasharray="6 4" strokeWidth={2} dot={false} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </ChartFrame>
      <table className="mt-4 w-full text-body">
        <thead><tr className="border-b border-line text-caption text-ink-500">
          <th scope="col" className="py-1.5 text-left font-medium">Quarter</th>
          <th scope="col" className="py-1.5 text-right font-medium">Spend</th>
          <th scope="col" className="py-1.5 text-right font-medium">Prior year</th>
          <th scope="col" className="py-1.5 text-right font-medium">Savings</th>
        </tr></thead>
        <tbody>{quarters.map(q => (
          <tr key={q.label} className="h-9 border-b border-line-soft last:border-0">
            <td className="whitespace-nowrap text-ink-700">{q.label}</td>
            <td className="tnum whitespace-nowrap text-right text-ink-900">{fmt(q.spend)}</td>
            <td className="tnum whitespace-nowrap text-right text-ink-500">{fmt(q.prior)}</td>
            <td className="tnum whitespace-nowrap text-right text-ink-900">{q.savings ? fmt(q.savings) : '–'}</td>
          </tr>))}</tbody>
      </table>
      <p className="mt-2 text-caption text-ink-500">Spend by delivery month; savings by start month.</p>
    </>
  );
}

// ───────── EXE-006 ─────────
const sentenceFig = l => { const t = String(l || ''); return t.charAt(0).toUpperCase() + t.slice(1); };
function SustainabilityTarget({ s }) {
  return (
    <div>
      <p className="text-body font-semibold text-ink-900">{s.headline}</p>
      <div className="mt-3 flex items-baseline justify-between"><span className="text-kpi-sm text-ink-900">{s.achievedFormatted ?? '–'}</span><span className="text-small text-ink-500">{Math.round((s.progress || 0) * 100)}% of −10% target</span></div>
      <Progress value={(s.progress || 0) * 100} tone="neutral" className="mt-1" label="Progress to the 10% material reduction target" />
      <table className="mt-4 w-full text-body"><tbody>
        {s.figures.map(f => <tr key={f.label} className="h-9 border-b border-line-soft last:border-0"><td className="text-ink-700">{sentenceFig(f.label)}</td><td className="tnum whitespace-nowrap text-right text-ink-900">{f.value ?? '–'}</td></tr>)}
      </tbody></table>
      <p className="mt-3 text-caption text-ink-500">{s.caption} · packaging CO₂e {s.co2e ?? '–'}</p>
    </div>
  );
}

// ───────── EXE-008 ─────────
// Titles arrive as "<kind> – <item>"; the item leads, the kind is a short grey prefix.
function ComingTitle({ title }) {
  const t = String(title || ''); const k = t.indexOf(' – ');
  const kind = k < 0 ? '' : t.slice(0, k); const item = k < 0 ? t : t.slice(k + 3);
  return (
    <span className="min-w-0 flex-1" title={t}>
      {kind && <span className="block truncate text-caption text-ink-500">{kind}</span>}
      <span className="line-clamp-2 text-small leading-5 text-ink-900">{item}</span>
    </span>
  );
}
function ComingUp({ items }) {
  if (!items.length) return <p className="py-4 text-small text-ink-500">Nothing due in the next 120 days.</p>;
  return (
    <ul className="divide-y divide-line-soft">{items.map((i, k) => (
      <li key={k}><Link to={i.url} className="flex items-start gap-3 py-2 hover:bg-canvas">
        <span className="w-[88px] shrink-0 whitespace-nowrap text-small text-ink-500">{date(i.date)}</span>
        <ComingTitle title={i.title} />
        <span className={cx('tnum shrink-0 whitespace-nowrap text-small', i.daysRemaining <= 14 ? 'font-medium text-danger-fg' : 'text-ink-500')}>{i.daysRemaining} d</span>
      </Link></li>))}</ul>
  );
}
