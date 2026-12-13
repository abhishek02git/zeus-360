// Pricing & Commercial – Overview (spec 4.10.1, COM-001..007).
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { FilePlus2 } from 'lucide-react';
import {
  Card, Grid, Col, KpiTile, KpiRow, SectionHeader, ChartFrame, ComboChart, LegendKey, C, Segmented, Async, StatusBadge,
  EmptyState, Button, NotFiltered,
} from '@/components/ui';
import { useApi, useReference } from '@/lib/hooks.js';
import { useFilters } from '@/components/ui';
import { useAuth } from '@/lib/auth.jsx';
import { money, num, pct, signed, date, month, monthYear } from '@/lib/format.js';
import { CommercialHeader, CommercialFooter, ChangePct, BarList, eur } from '@/components/commercial/Section.jsx';
import { NoticeForm } from '@/components/commercial/NoticeForm.jsx';

const THIS_MONTH = (() => { const t = new Date(); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}`; })();

export default function Overview() {
  const gf = useFilters(['market', 'category', 'wholesaler', 'range']);
  const q = useApi(['commercial', 'overview'], '/commercial/overview', gf.query);
  const { can } = useAuth(); const ref = useReference();
  const [newOpen, setNewOpen] = useState(false);
  return (
    <>
      <CommercialHeader gf={gf} filterKeys={['market', 'category', 'wholesaler', 'range']}
        actions={can('prices.publish') && <Button icon={FilePlus2} onClick={() => setNewOpen(true)}>New price notice</Button>} />
      <Async q={q}>{d => <Body d={d} gf={gf} />}</Async>
      <NoticeForm open={newOpen} onClose={() => setNewOpen(false)} asAt={ref?.asAt} />
      <CommercialFooter />
    </>
  );
}

function Body({ d, gf }) {
  const k = d.kpis;
  const [mode, setMode] = useState('spend');
  const qs = new URLSearchParams(Object.entries(gf.query).filter(([, v]) => v)).toString();
  const withQs = (path, extra = '') => `${path}${qs || extra ? `?${[qs, extra].filter(Boolean).join('&')}` : ''}`;
  const trend = d.spendTrend.map(m => ({
    label: String(m.month).slice(0, 7) === THIS_MONTH ? `${month(m.month)} (to date)` : month(m.month), spend: m.spend.amount, prior: m.prior.amount, cases: m.cases, priorCases: m.priorCases,
    __fmt: { spend: v => money(v, { compact: true }), prior: v => money(v, { compact: true }), cases: v => `${num(v)} cases`, priorCases: v => `${num(v)} cases` },
  }));
  const total = k.spend.value.amount;
  const maxSav = Math.max(1, ...d.savingsSummary.map(s => Math.max(s.target.amount, s.delivered.amount)));
  const zoneRows = d.spendByZone.filter(z => z.spend.amount > 0).map(z => ({ key: z.zoneId, label: z.name, value: z.spend.amount, display: eur(z.spend),
    share: pct(z.sharePct, 0), to: `/commercial/prices?zone=${z.zoneId}`, title: `${z.name}: ${money(z.spend)} – open prices` }));
  const marketRows = d.spendByMarket.map(m => ({ key: m.market, label: m.name, value: m.spend.amount, display: eur(m.spend), share: pct(m.sharePct, 0),
    active: gf.filters.market === m.market, onClick: () => gf.setFilter('market', gf.filters.market === m.market ? '' : m.market), title: `Filter by ${m.name}` }));
  const savings = d.savingsSummary.filter(s => s.target.amount > 0 || s.delivered.amount > 0);
  return (
    <div className="space-y-5">
      <KpiRow>
        <KpiTile label="Annual spend" value={eur(k.spend.value)} to={withQs('/commercial/prices')}
          delta={k.spend.changePct == null ? null : signed(k.spend.changePct, 1, '%')} deltaGood={null}
          sub={`vs ${eur(k.spend.prior)} prior year`} />
        <KpiTile label="Savings delivered" value={eur(k.savings.delivered)} to="/commercial/savings?status=delivered"
          sub={k.savings.target ? `Target ${eur(k.savings.target)} a year` : 'Target to confirm'} />
        <KpiTile label="Average price change" value={k.priceChange.pct == null ? '–' : signed(k.priceChange.pct, 1, '%')}
          sub="vs prior year" to="/commercial/prices" />
        <KpiTile label="Active agreements" value={num(k.agreements.active)} sub="Supply, price, service" to="/commercial/agreements" />
        <KpiTile label="Price list validity" value={k.priceList.daysRemaining != null ? `${num(k.priceList.daysRemaining)} days` : '–'} to="/commercial/prices"
          sub={k.priceList.validTo ? `Until ${date(k.priceList.validTo)}` : null} />
        <KpiTile label="Notices to answer" value={num(k.notices.awaiting)}
          sub={k.notices.queried ? `${num(k.notices.queried)} queried` : 'Not yet acknowledged'} to="/commercial/notices?status=issued" />
      </KpiRow>

      <Grid>
        <Col span={8}><Card className="h-full">
          <ChartFrame title="Spend trend" summary={`Monthly ${mode === 'spend' ? 'spend' : 'cases'} against the prior year`} data={trend} height={320}
            legend={<LegendKey items={[{ label: mode === 'spend' ? 'Spend' : 'Cases delivered', color: C.c1 }, { label: 'Prior year', color: C.c6, dashed: true }]} />}
            actions={<Segmented label="Measure" value={mode} onChange={setMode} options={[{ value: 'spend', label: 'Spend' }, { value: 'volume', label: 'Cases' }]} />}
            columns={mode === 'spend'
              ? [{ key: 'label', label: 'Month' }, { key: 'spend', label: 'Spend', fmt: v => money(v) }, { key: 'prior', label: 'Prior year', fmt: v => money(v) }]
              : [{ key: 'label', label: 'Month' }, { key: 'cases', label: 'Cases', fmt: v => num(v) }, { key: 'priorCases', label: 'Prior year', fmt: v => num(v) }]}>
            <div className="pr-5 [&_svg]:overflow-visible"><ComboChart data={trend} height={320} barSize={22} allTicks
              series={mode === 'spend'
                ? [{ key: 'spend', name: 'Spend', type: 'bar', color: C.c1 }, { key: 'prior', name: 'Prior year', type: 'line', color: C.c6, dashed: true }]
                : [{ key: 'cases', name: 'Cases', type: 'bar', color: C.c1 }, { key: 'priorCases', name: 'Prior year', type: 'line', color: C.c6, dashed: true }]}
              yFmt={mode === 'spend' ? v => (v ? money(v, { compact: true }) : '€0') : v => num(v)} /></div>
          </ChartFrame>
          <p className="mt-2 text-caption text-ink-500">{monthYear(d.range.from)} – {monthYear(d.range.to)}, delivered order lines at the agreed line price.</p>
        </Card></Col>
        <Col span={4}><Card className="h-full">
          <SectionHeader title="Spend by store zone" sub="Select a zone for its prices" />
          {zoneRows.length ? <BarList rows={zoneRows} stacked /> : <EmptyState compact title="No spend in this period" />}
        </Card></Col>

        <Col span={6}><Card>
          <SectionHeader title="Spend by market" sub="Select a market to filter the page" />
          {marketRows.length ? <BarList rows={marketRows} labelWidth={96} /> : <EmptyState compact title="No spend in this period" />}
        </Card></Col>
        <Col span={6}><Card className="h-full">
          <SectionHeader title="Top products by spend" link={withQs('/commercial/prices')} linkLabel="Price list" />
          {d.topProducts.length ? (
            <table className="w-full table-fixed text-body">
              <colgroup><col /><col className="w-[72px]" /><col className="w-[60px]" /><col className="w-[84px]" /></colgroup>
              <thead><tr className="border-b border-line text-left text-caption text-ink-500">
                <th className="h-8 pr-2 font-medium">Product</th><th className="px-2 text-right font-medium">Spend</th><th className="px-2 text-right font-medium">Share</th><th className="pl-2 text-right font-medium">Price vs PY</th>
              </tr></thead>
              <tbody>{d.topProducts.map(p => (
                <tr key={p.sku} className="h-10 border-b border-line-soft last:border-0 hover:bg-canvas">
                  <td className="py-1.5 pr-2"><Link to={`/commercial/prices?sku=${p.sku}`} className="line-clamp-2 hover:text-blue-600" title={`${p.name} · ${p.sku} · ${num(p.cases)} cases`}>
                    <span className="text-ink-900">{p.name}</span> <span className="normal-nums text-caption text-ink-500">{p.sku}</span></Link></td>
                  <td className="tnum px-2 text-right font-medium text-ink-900">{eur(p.spend)}</td>
                  <td className="tnum px-2 text-right text-ink-500">{pct(p.sharePct, 0)}</td>
                  <td className="pl-2 text-right"><ChangePct value={p.priceChangePct} /></td>
                </tr>))}</tbody>
            </table>
          ) : <EmptyState compact title="No spend in this period" />}
        </Card></Col>

        <Col span={6}><Card className="h-full">
          <SectionHeader title="Savings by type" sub="Delivered against annualised target" link="/commercial/savings" linkLabel="Savings tracker" />
          {!savings.length && <EmptyState compact title="No savings recorded" />}
          <ul className="space-y-3">{savings.map(s => (
            <li key={s.kind}>
              <div className="mb-1 flex items-baseline justify-between gap-2 text-body"><span className="text-ink-900">{s.label}</span>
                <span className="tnum text-small text-ink-500"><span className="font-medium text-ink-900">{eur(s.delivered)}</span> of {eur(s.target)}</span></div>
              <div className="relative h-2 rounded-pill bg-canvas-alt" role="img" aria-label={`${s.label}: ${money(s.delivered)} delivered of ${money(s.target)}`}>
                <div className="absolute inset-y-0 left-0 rounded-pill bg-chart-1" style={{ width: `${(s.delivered.amount / maxSav) * 100}%` }} />
                {s.target.amount > 0 && <div className="absolute -inset-y-1 w-0.5 -translate-x-1/2 rounded-sm bg-ink-700" style={{ left: `${(s.target.amount / maxSav) * 100}%` }} title={`Target ${money(s.target)}`} />}
              </div>
            </li>))}</ul>
          {savings.length > 0 && <div className="mt-3"><LegendKey items={[{ label: 'Delivered', color: C.c1 }, { label: 'Annualised target', color: '#334155', line: true }]} /></div>}
        </Card></Col>
        <Col span={6}><Card className="h-full">
          <SectionHeader title="Agreements and notices" />
          <h3 className="mb-1 text-small font-medium text-ink-500">Agreements ending within 180 days</h3>
          {d.agreementsEnding.length ? d.agreementsEnding.map(a => (
            <Link key={a.id} to={`/commercial/agreements?id=${a.id}`} className="flex h-10 items-center justify-between gap-3 border-b border-line-soft text-body hover:bg-canvas">
              <span className="truncate text-ink-900">{a.title}</span>
              <span className="tnum shrink-0 whitespace-nowrap text-small text-ink-500">{date(a.endDate)} · in {num(a.daysRemaining)} d</span>
            </Link>)) : <p className="py-2 text-body text-ink-500">None in the next 180 days.</p>}
          <h3 className="mb-1 mt-5 text-small font-medium text-ink-500">Price notices not yet effective</h3>
          {d.noticesOpen.length ? d.noticesOpen.map(n => (
            <Link key={n.ref} to={`/commercial/notices?ref=${n.ref}`} className="flex items-start justify-between gap-3 border-b border-line-soft py-2 text-body last:border-0 hover:bg-canvas">
              <span className="line-clamp-2 min-w-0 text-ink-900" title={n.title}>{n.title} <span className="normal-nums text-caption text-ink-500">{n.ref}</span></span>
              <span className="flex shrink-0 items-center gap-3 whitespace-nowrap text-small text-ink-500">From {date(n.effective)}<StatusBadge status={n.status} inline /></span>
            </Link>)) : <p className="py-2 text-body text-ink-500">No open price notices.</p>}
        </Card></Col>
      </Grid>
      {gf.filters.category && <NotFiltered by="category for agreements and savings" />}
    </div>
  );
}
