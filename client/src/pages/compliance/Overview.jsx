// Regulatory & Compliance overview (spec 4.8.1, REG-001..006).
import { Link } from 'react-router-dom';
import {
  Card, SectionHeader, KpiTile, KpiRow, Grid, Col, Async, StatusBadge, StatusBar, DataTable, GlobalFilters, useFilters, EmptyState, cx,
} from '@/components/ui';
import { useApi } from '@/lib/hooks.js';
import { num, pct, date } from '@/lib/format.js';
import { TONE } from '@/lib/statusStyles.js';
import { ComplianceHeader, LegalFooter, regLabel, ReviewState } from '@/components/compliance/Section.jsx';
import { RegTimeline } from '@/components/compliance/RegTimeline.jsx';
import { linkTo } from '@/lib/links.js';

export default function Overview() {
  const gf = useFilters(['market', 'category']);
  const q = useApi('compliance-overview', '/compliance/overview', gf.query);
  return (
    <>
      <ComplianceHeader tab="overview" filters={<GlobalFilters gf={gf} show={['market', 'category']} />} packQuery={gf.query} />
      <Async q={q}>{d => <Body d={d} query={gf.query} />}</Async>
      <LegalFooter />
    </>
  );
}

function Body({ d, query }) {
  const k = d.kpis;
  const qs = new URLSearchParams(Object.entries(query).filter(([, v]) => v)).toString();
  const withQs = (path, extra = '') => `${path}?${[qs, extra].filter(Boolean).join('&')}`;
  return (
    <div className="space-y-4">
      <KpiRow>
        <KpiTile label={sc(k.coverage.name)} value={pct(k.coverage.value, 1)} sub={k.coverage.subLabel?.replace(' required documents', ' documents')} to={withQs('/compliance/matrix')} />
        <KpiTile label={sc(k.regulations.name)} value={num(k.regulations.value)} sub="Regulations and schemes" to="#regulations" />
        <KpiTile label="Products compliant (all regulations)" value={`${num(k.productsCompliant.value)} of ${num(k.productsCompliant.total)}`}
          sub="In-scope products" to={withQs('/compliance/matrix', 'attention=1')} />
        <KpiTile label={sc(k.documentsExpiring.name)} value={num(k.documentsExpiring.value)} sub={k.documentsExpiring.subLabel} to="/documents/alerts?tab=expiring" />
        <KpiTile label={sc(k.actionsRequired.name)} value={num(k.actionsRequired.value)} sub={`${num(k.actionsRequired.evidenceGaps)} gaps · ${num(k.actionsRequired.expired)} expired`} to={withQs('/compliance/matrix', 'attention=1')} />
        <KpiTile label={sc(k.updatesToReview.name)} value={num(k.updatesToReview.value)} sub="Not yet reviewed" to={withQs('/compliance/updates', 'review=to_review')} />
      </KpiRow>

      <section id="regulations" aria-label="Regulations" className="grid grid-cols-1 gap-4 md:grid-cols-3 2xl:grid-cols-5">
        {d.regulations.length ? d.regulations.map(r => <RegCard key={r.slug} r={r} />)
          : <Card className="md:col-span-3 2xl:col-span-5"><EmptyState title="No regulations recorded yet" compact /></Card>}
      </section>

      <Grid className="items-start">
        <Col span={6}>
          <Card>
            <SectionHeader title="Compliance by regulation" sub="Share of in-scope products by status" />
            <ul className="space-y-3">
              {d.byRegulation.map(r => (
                <li key={r.slug}>
                  <Link to={withQs('/compliance/matrix', `regulation=${r.slug}`)} className="group block">
                    <div className="mb-1 flex items-baseline justify-between gap-2 text-small">
                      <span className="font-semibold text-ink-900 group-hover:text-blue-600">{r.code}</span>
                      <span className="text-ink-500">{num(r.counts.success)} compliant · {num(r.counts.warning)} review · {num(r.counts.danger)} action{r.counts.neutral ? ` · ${num(r.counts.neutral)} not applicable` : ''}</span>
                    </div>
                    <StatusBar label={r.code} segments={[{ value: r.counts.success, tone: 'success' }, { value: r.counts.warning, tone: 'warning' }, { value: r.counts.danger, tone: 'danger' }]} />
                  </Link>
                </li>
              ))}
            </ul>
            <div className="mt-3 flex flex-wrap gap-4 text-caption text-ink-700">
              <Legend tone="success" label="Compliant" /><Legend tone="warning" label="Review required or expiring evidence" /><Legend tone="danger" label="Action required" />
            </div>
          </Card>
        </Col>
        <Col span={6}>
          <Card>
            <SectionHeader title="Regulatory updates" link={withQs('/compliance/updates')} linkLabel="All updates" />
            {d.updates.length ? (
              <ul>
                {d.updates.map(u => (
                  <li key={u.id} className="border-b border-line-soft last:border-0">
                    <Link to={`/compliance/updates?id=${u.id}`} className="flex items-start gap-3 py-2.5 hover:bg-canvas">
                      <div className="min-w-0 flex-1">
                        <p className="text-body text-ink-900"><span className="font-semibold">{u.regulation}</span> · {u.title}</p>
                        <p className="text-caption text-ink-500">{date(u.published)} · {u.impact === 'high' ? 'High impact' : u.impact === 'medium' ? 'Medium impact' : 'Low impact'}{u.isNew ? ' · New' : ''}</p>
                      </div>
                      <ReviewState u={u} />
                    </Link>
                  </li>
                ))}
              </ul>
            ) : <EmptyState compact title="No regulatory updates" />}
          </Card>
        </Col>
      </Grid>

      <Card>
        <SectionHeader title="Regulatory timeline" sub="Next 24 months · hover a milestone for details" />
        <RegTimeline items={d.timeline} regulations={d.regulations} asAt={d.asAt} />
      </Card>

      <Card>
        <SectionHeader title="Evidence expiring" count={d.expiringEvidence.total}
          sub="Within 90 days or already expired" link="/documents/alerts" linkLabel="Document alerts" />
        <DataTable compact data={d.expiringEvidence.items} rowTo={r => linkTo.document(r.id)}
          empty={<EmptyState compact title="No evidence expiring in the next 90 days" />}
          columns={[
            { key: 'name', label: 'Document', wrap: true, render: r => <span className="line-clamp-2">{r.name}</span> },
            { key: 'sku', label: 'SKU', render: r => r.sku ? `${r.sku}${r.skuCount > 1 ? ` +${r.skuCount - 1}` : ''}` : 'Site level' },
            { key: 'regulation', label: 'Regulation' },
            { key: 'expiryDate', label: 'Expiry date', render: r => date(r.expiryDate) },
            { key: 'daysRemaining', label: 'Days left', align: 'right', render: r => <span className={cx('tnum', r.daysRemaining < 0 && 'font-medium text-danger-fg')} title={r.daysRemaining < 0 ? `Expired ${num(-r.daysRemaining)} days ago` : undefined}>{r.daysRemaining < 0 ? `\u2212${num(-r.daysRemaining)}` : num(r.daysRemaining)}</span> },
          ]} />
      </Card>
    </div>
  );
}

function RegCard({ r }) {
  return (
    <Link to={linkTo.regulation(r.slug)} className="group flex h-full flex-col rounded-lg border border-line bg-surface p-4 shadow-card transition-all hover:border-ink-400/60 hover:shadow-raised">
      <span className="text-subtitle font-semibold text-ink-900 group-hover:text-blue-600">{r.code}</span>
      <p className="mt-0.5 text-small text-ink-700">{r.name}</p>
      <p className="mt-2 flex items-start gap-1.5 text-small text-ink-900">
        <span className={cx('mt-1.5 h-2 w-2 shrink-0 rounded-pill', TONE[r.tone]?.solid || TONE.neutral.solid)} aria-hidden />{regLabel(r)}
      </p>
      <div className="mt-auto border-t border-line-soft pt-3 text-caption text-ink-500">
        <p><span className="font-medium text-ink-900">{num(r.productsInScope)}</span> products in scope</p>
        {r.nextMilestone && <p className="mt-1">Next: <span className="text-ink-700">{r.nextMilestone.title}</span> · {r.nextMilestone.dueLabel || date(r.nextMilestone.due)}</p>}
      </div>
    </Link>
  );
}

const Legend = ({ tone, label }) => <span className="flex items-center gap-1.5"><span className={cx('h-2 w-2 rounded-pill', TONE[tone].solid)} />{label}</span>;

const sc = t => t ? t.charAt(0) + t.slice(1).toLowerCase() : t;
