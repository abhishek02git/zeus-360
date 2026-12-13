// Manufacturing site detail (spec 4.6.2, MFG-010..013). Zeus-internal fields (capacity, address) only reach Zeus users.
import { useParams, useNavigate, Link } from 'react-router-dom';
import { Factory } from 'lucide-react';
import {
  PageHeader, Grid, Col, Card, SectionHeader, RecordAsync, DataTable, StatusBadge, EmptyState, ChartFrame, ComboChart, C, RelatedCard,
} from '@/components/ui';
import { useApi, useReference } from '@/lib/hooks.js';
import { num, pct, date } from '@/lib/format.js';
import { ResultBadge, Country, FLAG, markToDate, roundDomain, AxisUnit } from '@/components/quality/common.jsx';
import { Fields, FigureStrip } from '@/components/quality/fields.jsx';
import { linkTo } from '@/lib/links.js';

export default function SiteDetail() {
  const { id } = useParams();
  const q = useApi(['site', id], `/sites/${id}`);
  const ref = useReference();
  const navigate = useNavigate();
  const famName = f => ref?.families?.find(x => x.id === f)?.name || f;
  return (
    <RecordAsync q={q} section="manufacturing" list={{ to: '/manufacturing', label: 'Manufacturing' }} noun="Site" id={id}>{s => { const expiring = s.certifications.filter(c => c.status !== 'current').length; return (
      <>
        <PageHeader section="manufacturing" title={s.displayName} trail={[{ label: s.displayName }]}
          description={<span className="flex flex-wrap items-center gap-3"><span>{s.name}</span><Country code={s.country} />{s.city && <span className="text-ink-500">{s.city}</span>}</span>}
          actions={<StatusBadge status={s.status} />} />
        <FigureStrip className="mb-5" items={[
          ['Acceptance', s.acceptance == null ? null : pct(s.acceptance), 'last 12 months'],
          ['Defect rate', s.ppm == null ? null : `${num(s.ppm)} ppm`, 'last 12 months'],
          ['Batches', num(s.batches), 'last 12 months'],
          ['Certificates', `${s.certifications.length}`, expiring ? `${expiring} expiring` : 'all current'],
          ['Last audit', s.lastAudit ? date(s.lastAudit.auditDate) : null, s.lastAudit?.auditType],
          ['Approved since', s.approvedYear],
        ]} />
        <Grid className="items-start">
          <Col span={8}>
            <div className="space-y-5">
              <Card>
                <SectionHeader title="About" />
                {s.description && <p className="mb-4 max-w-3xl text-body text-ink-700">{s.description}</p>}
                <Fields cols={5} rows={[
                  ['Type', s.kind === 'manufacturing' ? 'Manufacturing' : 'Warehouse'],
                  ['Product families', s.families?.length ? s.families.map(famName).join(', ') : null],
                  ['Location', s.address || [s.city, FLAG[s.country] || s.country].filter(Boolean).join(', ')],
                  s.capacity !== undefined && ['Capacity (Zeus only)', s.capacity],
                  ['Zeus QA owner', s.contacts[0] ? <span><span className="block">{s.contacts[0].name}</span><a className="text-small text-blue-600 hover:underline" href={`mailto:${s.contacts[0].email}`}>{s.contacts[0].email}</a></span> : null],
                  ['Social audit', s.socialCompliance ? `${s.socialCompliance.auditType} · ${date(s.socialCompliance.auditDate)}` : 'None recorded'],
                ]} />
              </Card>

              <Card>
                <SectionHeader title="Certifications" />
                <DataTable compact stickyFirst={false} data={s.certifications} columns={[
                  { key: 'scheme', label: 'Scheme', wrap: true, link: false, render: r => {
                    const name = `${r.scheme}${r.grade ? ` – Grade ${r.grade}` : ''}`;
                    return r.documentId ? <Link className="font-medium text-blue-600 hover:underline" to={linkTo.document(r.documentId)} title="Open certificate">{name}</Link> : name;
                  } },
                  { key: 'certNumber', label: 'Certificate no.', render: r => <><span className="block">{r.certNumber}</span><span className="block text-caption text-ink-500">Issued {date(r.issued)}</span></> , wrap: true },
                  { key: 'expires', label: 'Expires', render: r => date(r.expires) },
                  { key: 'status', label: 'Status', render: r => r.status === 'current' ? <span className="text-ink-500">Current</span> : <ResultBadge status={r.status} label={r.status === 'expiring' ? `Expires in ${r.daysToExpiry} days` : undefined} /> },
                ]} empty={<EmptyState compact title="No certificates recorded" />} />
              </Card>

              <Card>
                <ChartFrame title="Defect rate by month" summary="Site defect rate in parts per million by month" data={s.trend.filter(t => t.batches)} height={200}
                  columns={[{ key: 'label', label: 'Month' }, { key: 'ppm', label: 'Defect rate (ppm)', fmt: v => v == null ? '–' : num(v) }, { key: 'acceptance', label: 'Acceptance %', fmt: v => v == null ? '–' : pct(v, 2) }, { key: 'batches', label: 'Batches' }]}>
                  <AxisUnit>ppm</AxisUnit>
                  <ComboChart data={markToDate(s.trend)} height={180} domain={roundDomain(s.trend, 'ppm')} yFmt={v => num(v)} allTicks series={[{ key: 'ppm', name: 'Defect rate (ppm)', type: 'bar', color: C.c1 }]} />
                </ChartFrame>
              </Card>

              <Card>
                <SectionHeader title="Products made here" count={s.products.length} countTone="neutral" />
                {s.products.length ? (
                  <ul className="divide-y divide-line-soft">
                    {s.products.map(p => (
                      <li key={p.sku}><Link to={linkTo.product(p.sku)} className="group flex items-baseline gap-4 py-2">
                        <span className="w-32 shrink-0 whitespace-nowrap text-body font-medium text-blue-600 group-hover:underline">{p.sku}</span>
                        <span className="min-w-0 flex-1 truncate text-body text-ink-700">{p.name}</span>
                        {p.status !== 'approved' && <StatusBadge status={p.status} />}
                      </Link></li>))}
                  </ul>) : <p className="text-body text-ink-500">No Circle K products assigned.</p>}
              </Card>
            </div>
          </Col>
          <Col span={4}>
            <div className="space-y-5">
              <RelatedCard entity="site" id={s.id} omit={['products']} fallback={[
              { key: 'audits', label: 'Audits', total: s.audits.length, allTo: `/manufacturing/audits?site=${s.id}`, items: s.audits.slice(0, 5).map(a => ({ to: linkTo.audit(a.id), title: `${a.auditType} audit`, sub: date(a.auditDate), status: a.status === 'completed' ? a.result : a.displayStatus })) },
              { key: 'batches', label: 'Batches', total: s.batches, allTo: `/manufacturing/batches?site=${s.id}`, items: s.recentBatches.slice(0, 5).map(b => ({ to: linkTo.batch(b.batch), title: b.batch, sub: `${b.sku} · ${date(b.produced)}` })) },
              { key: 'documents', label: 'Documents', items: s.certifications.filter(c => c.documentId).map(c => ({ to: linkTo.document(c.documentId), title: c.scheme, sub: c.certNumber })) },
            ]} />
              <Card>
                <SectionHeader title="Markets supplied" sub="Cases shipped from this site's batches" />
                <DataTable compact stickyFirst={false} data={s.marketsSupplied} rowKey={r => r.code} columns={[
                  { key: 'name', label: 'Market' },
                  { key: 'cases', label: 'Cases', align: 'right', render: r => <span className="tnum">{num(r.cases)}</span> },
                ]} empty={<EmptyState compact title="No shipments recorded in your markets" />} />
              </Card>
            </div>
          </Col>
        </Grid>
        <div className="mt-5">
          <Card>
            <SectionHeader title="Batch quality" sub="Last 20 batches" link={`/manufacturing/batches?site=${s.id}`} linkLabel="All batches at this site" />
            <DataTable compact data={s.recentBatches} rowTo={r => linkTo.batch(r.batch)} columns={[
              { key: 'batch', label: 'Batch' }, { key: 'sku', label: 'SKU' }, { key: 'productName', label: 'Product' },
              { key: 'produced', label: 'Produced', render: r => date(r.produced) },
              { key: 'qtyCases', label: 'Cases', align: 'right', render: r => <span className="tnum">{num(r.qtyCases)}</span> },
              { key: 'defectsPpm', label: 'Defect rate (ppm)', align: 'right', render: r => <span className="tnum">{num(r.defectsPpm)}</span> },
              ...(s.recentBatches.some(r => r.result !== 'released') ? [{ key: 'result', label: 'Result', render: r => r.result === 'released' ? null : <ResultBadge status={r.result} /> }] : []),
            ]} empty={<EmptyState compact title="No batches in your markets" />} />
          </Card>
        </div>
      </>
    ); }}</RecordAsync>
  );
}
