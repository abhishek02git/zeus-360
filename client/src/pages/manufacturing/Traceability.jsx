// Traceability (Zeus Trace, spec 4.6.4 / CAT-047..049): one search across batch codes, material lots, shipments,
// orders and complaints, plus trace coverage and the batches that need attention. Batch level in phase 1 (OQ-09).
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { PageHeader, GlobalFilters, useFilters, Grid, Col, Card, SectionHeader, Async, DataTable, Button, Input, EmptyState, KpiTile } from '@/components/ui';
import { useApi, useParam } from '@/lib/hooks.js';
import { num, date } from '@/lib/format.js';
import { ResultBadge, MfgTabs } from '@/components/quality/common.jsx';
import { linkTo } from '@/lib/links.js';

const batchCols = extra => [
  { key: 'batch', label: 'Batch', link: false, render: r => <Link to={linkTo.batch(r.batch)} className="font-medium text-blue-600 hover:underline">{r.batch}</Link> },
  { key: 'product', label: 'Product', wrap: true, render: r => <><span className="text-ink-900">{r.productName}</span><Link to={linkTo.product(r.sku)} className="block text-caption text-ink-500 hover:text-blue-600 hover:underline">{r.sku}</Link></> },
  { key: 'site', label: 'Site', render: r => (r.site || '–').replace(/\s*·.*$/, '') },
  { key: 'produced', label: 'Produced', render: r => date(r.produced) },
  { key: 'materialLot', label: 'Material lot', render: r => r.materialLot || '–' },
  { key: 'result', label: 'QC', render: r => <ResultBadge status={r.result} /> },
  ...(extra || []),
  { key: 'markets', label: 'Markets reached', wrap: true, render: r => r.markets?.length ? r.markets.map(m => m.name).join(', ') : <span className="text-ink-500">Not yet delivered</span> },
  { key: 'deliveredCases', label: 'Delivered, all orders', align: 'right', render: r => num(r.deliveredCases || 0) },
];

const KIND_LINK = { shipment: 'Open shipment', order: 'Open order', complaint: 'Open complaint' };

const CONTEXT_LABEL = { shipment: 'In this shipment', order: 'In this order' };

function MatchBatches({ m }) {
  const [all, setAll] = useState(false);
  const rows = all ? m.batches : m.batches.slice(0, 10);
  const extra = CONTEXT_LABEL[m.kind] ? [{ key: 'contextCases', label: CONTEXT_LABEL[m.kind], align: 'right', render: r => num(r.contextCases) }] : [];
  return (
    <>
      <DataTable compact data={rows} columns={[...batchCols(), ...extra]} rowTo={r => linkTo.batch(r.batch)} />
      {m.batches.length > 10 && <button type="button" onClick={() => setAll(a => !a)} className="mt-2 text-small text-blue-600 hover:underline">
        {all ? 'Show fewer' : `Show all ${m.batches.length} batches`}</button>}
    </>
  );
}

function SearchResults({ q }) {
  const res = useApi(['trace-search', q], '/trace/search', { q }, { enabled: q.length >= 3 });
  if (q.length < 3) return null;
  return (
    <Async q={res}>{d => !d.matches.length
      ? <p className="mt-4 text-body text-ink-700">Nothing found for “{d.query}”. Check the code on the label or document, or ask Zeus.</p>
      : <div className="mt-5 space-y-5">{d.matches.map(m => (
        <div key={`${m.kind}-${m.ref}`}>
          <div className="mb-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className="text-body font-semibold text-ink-900">{m.label} {m.ref}</span>
            {m.detail && <span className="text-small text-ink-500">{m.detail}</span>}
            <span className="text-small text-ink-500">{m.batches.length} batch{m.batches.length === 1 ? '' : 'es'}</span>
            {m.link && <Link to={m.link} className="text-small text-blue-600 hover:underline">{KIND_LINK[m.kind]}</Link>}
          </div>
          {m.batches.length
            ? <MatchBatches m={m} />
            : <p className="text-small text-ink-500">No batch is recorded against this {m.kind === 'order' ? 'order yet' : m.kind}.</p>}
        </div>))}
      </div>}
    </Async>
  );
}

export default function Traceability() {
  const gf = useFilters(['market', 'range']);
  const [q, setQ] = useParam('q', '');
  const [text, setText] = useState(q);
  useEffect(() => setText(q), [q]);
  const ov = useApi('trace-overview', '/trace', gf.query);
  const submit = e => { e.preventDefault(); setQ(text.trim(), { replace: false }); };

  return (
    <>
      <PageHeader section="manufacturing" title="Manufacturing and QC"
        filters={<GlobalFilters gf={gf} show={['market', 'range']} />} nav={<MfgTabs />} />

      <div className="space-y-4">
        <Card>
          <p className="mb-3 max-w-3xl text-body text-ink-700">Trace a batch from raw material to the markets it reached, or find the batches behind a shipment, order or complaint.</p>
          <form onSubmit={submit} className="flex max-w-3xl flex-wrap items-end gap-3" role="search">
            <div className="min-w-[280px] flex-1">
              <label htmlFor="trace-q" className="label">Batch code, material lot, shipment, order or complaint reference</label>
              <Input id="trace-q" value={text} onChange={e => setText(e.target.value)} placeholder="e.g. A26-1108, SHP-2026-0412, ORD-2026-0294" autoComplete="off" />
            </div>
            <Button type="submit" disabled={text.trim().length < 3}>Trace</Button>
            {q && <Button type="button" variant="ghost" onClick={() => { setText(''); setQ(''); }}>Clear</Button>}
          </form>
          <SearchResults q={q} />
        </Card>

        <Async q={ov}>{d => (
          <>
            <Grid>
              <Col span={3}><KpiTile label="Delivered cases with a batch code" value={d.kpis.coverage.pct == null ? '–' : `${d.kpis.coverage.pct.toFixed(d.kpis.coverage.pct === 100 ? 0 : 1)}%`}
                sub={`${num(d.kpis.coverage.traced)} of ${num(d.kpis.coverage.total)} cases · ${num(d.kpis.coverage.shipments)} deliveries`} /></Col>
              <Col span={3}><KpiTile label="Batches produced" value={num(d.kpis.batches)} sub={`${num(d.kpis.deliveredBatches)} delivered to market so far`} /></Col>
              <Col span={3}><KpiTile label="Median time to market" value={d.kpis.medianDaysToMarket == null ? '–' : `${d.kpis.medianDaysToMarket} days`} sub="Production to first wholesaler delivery" /></Col>
              <Col span={3}><KpiTile label="Batches needing attention" value={num(d.kpis.attention)} sub="On hold, rejected or in a complaint" /></Col>
            </Grid>

            <Card padded={false}>
              <div className="px-5 pt-5"><SectionHeader title="Batches needing attention" count={d.attention.length} countTone="neutral" /></div>
              {d.attention.length
                ? <DataTable compact data={d.attention} rowTo={r => linkTo.batch(r.batch)} columns={batchCols([
                  { key: 'reason', label: 'Why', wrap: true, render: r => <>{r.reason}{r.complaints.length > 0 && <span className="block text-caption text-ink-500">{r.complaints.map((c, i) => <span key={c}>{i > 0 && ', '}<Link to={linkTo.complaint(c)} className="text-blue-600 hover:underline">{c}</Link></span>)}</span>}</> },
                ])} />
                : <div className="px-5 pb-5"><EmptyState compact title="Nothing needs attention">No batch is on hold, rejected or cited in an open complaint.</EmptyState></div>}
            </Card>

            <Card padded={false}>
              <div className="flex items-baseline justify-between px-5 pt-5">
                <SectionHeader title="Latest batches in market" />
                <Link to="/manufacturing/batches" className="text-small text-blue-600 hover:underline">All batches</Link>
              </div>
              <DataTable compact data={d.recent} rowTo={r => linkTo.batch(r.batch)} columns={batchCols()} />
            </Card>

            <p className="text-small text-ink-500">Zeus Trace links each batch to its raw material lot, factory, QC record, shipments and destination markets. Tracing is at batch level; case-level scanning is planned.</p>
          </>
        )}</Async>
      </div>
    </>
  );
}
