// Complaints & CAPA — overview and list (spec 4.12.1, CAP-001..004).
import { Link, useLocation } from 'react-router-dom';
import { Plus, Download } from 'lucide-react';
import {
  PageHeader, GlobalFilters, useFilters, Grid, Col, Card, SectionHeader, Async, DataTable, Select, Button, SeedNote, EmptyState, FilterEmpty, SearchInput,
  ChartFrame, ComboChart, LegendKey, C, Tabs, Progress, cx,
} from '@/components/ui';
import { useApi, useListParams } from '@/lib/hooks.js';
import { download } from '@/lib/api.js';
import { useAuth } from '@/lib/auth.jsx';
import { num, pct } from '@/lib/format.js';
import { ApiKpiRow, COMPLAINT_LABEL, markToDate } from '@/components/quality/common.jsx';
import { linkTo } from '@/lib/links.js';

const SEV_LABEL = { critical: 'Critical', major: 'Major', minor: 'Minor' };
// Keep "11 Dec" on one line when the next-action text wraps.
const keepDates = t => String(t ?? '').replace(/(\d{1,2}) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/g, '$1\u00a0$2');

export const COMPLAINT_TYPES = [
  { value: 'quality_defect', label: 'Quality defect' }, { value: 'damage_in_transit', label: 'Damage in transit' }, { value: 'short_or_late_delivery', label: 'Short or late delivery' },
  { value: 'wrong_product_or_label', label: 'Wrong product or label' }, { value: 'print_artwork', label: 'Print / artwork' }, { value: 'contamination', label: 'Contamination / foreign matter' },
  { value: 'food_safety', label: 'Food safety' }, { value: 'other', label: 'Other' },
];
const VIEWS = [{ value: 'open', label: 'Open' }, { value: 'awaiting', label: 'Awaiting my action' }, { value: 'mine', label: 'Mine' }, { value: 'closed', label: 'Closed' }, { value: 'all', label: 'All' }];

export default function List() {
  const gf = useFilters(['market', 'category', 'range']);
  const [p0, set] = useListParams({ view: 'open', page: '1' });
  // Old links: ?view=action and ?ball=… both mean "Awaiting my action" (UI-FLOW 0.1).
  const p = { ...p0, view: p0.view === 'action' || (p0.ball && !p0.view) ? 'awaiting' : p0.view };
  const { can, user } = useAuth();
  const location = useLocation();
  const ov = useApi('complaints-overview', '/complaints/overview', { ...gf.query, severity: p.severity, type: p.type });
  // The list follows the period only for Closed / All; open complaints are always shown in full.
  const listQuery = { market: gf.query.market, category: gf.query.category, ...(['closed', 'all'].includes(p.view) ? { range: gf.query.range, from: gf.query.from, to: gf.query.to } : {}),
    view: p.status ? 'all' : p.view, status: p.status, severity: p.severity, type: p.type, capa: p.capa, sku: p.sku, batch: p.batch, order: p.order, q: p.q, sort: p.sort, page: p.page, pageSize: p.pageSize };
  const q = useApi('complaints', '/complaints', listQuery, { placeholderData: prev => prev });
  const canExport = ['ck_category', 'ck_compliance', 'zeus_am', 'zeus_qa', 'zeus_admin'].includes(user?.role);
  const types = user?.org === 'zeus' ? [...COMPLAINT_TYPES, { value: 'internal_quality_finding', label: 'Internal quality finding' }] : COMPLAINT_TYPES;
  const tileLink = f => {
    const sp = new URLSearchParams(location.search);
    ['page', 'status', 'capa', 'view'].forEach(k => sp.delete(k));
    for (const [k, v] of Object.entries(f)) if (v && !(k === 'view' && v === 'open')) sp.set(k, v);
    return `/complaints${sp.toString() ? `?${sp}` : ''}#complaint-list`;
  };

  return (
    <>
      <PageHeader section="complaints" title="Complaints"
        filters={<GlobalFilters gf={gf} show={['market', 'category', 'range']} extra={<>
          <Select aria-label="Severity" className="h-8 w-auto min-w-[130px] text-small" value={p.severity} onChange={v => set({ severity: v })} placeholder="All severities" options={[{ value: 'critical', label: 'Critical' }, { value: 'major', label: 'Major' }, { value: 'minor', label: 'Minor' }]} />
          <Select aria-label="Type" className="h-8 w-auto min-w-[150px] text-small" value={p.type} onChange={v => set({ type: v })} placeholder="All types" options={types} />
        </>} />}
        actions={can('complaints.raise') && <Button icon={Plus} to="/complaints/new">Raise a complaint</Button>} />

      <Async q={ov}>{d => (
        <div className="space-y-4">
          <ApiKpiRow kpis={d.kpis} links={Object.fromEntries(d.kpis.filter(k => k.filter).map(k => [k.metric, tileLink(k.filter)]))} />
          <Grid>
            <Col span={7}>
              <Card className="h-full">
                <ChartFrame title="Complaints by month" summary="Complaints raised per month by severity" data={d.byMonth} height={240}
                  legend={<LegendKey items={[{ label: 'Critical', color: C.danger }, { label: 'Major', color: C.warning }, { label: 'Minor', color: C.c1l }]} />}
                  columns={[{ key: 'label', label: 'Month' }, { key: 'critical', label: 'Critical' }, { key: 'major', label: 'Major' }, { key: 'minor', label: 'Minor' }, { key: 'cpmu', label: 'Per million units', fmt: v => v == null ? '–' : num(v, 2) }]}>
                  <ComboChart data={markToDate(d.byMonth)} height={240} allTicks stacked barSize={20} yFmt={v => num(v)} series={[
                    { key: 'critical', name: 'Critical', type: 'bar', color: C.danger },
                    { key: 'major', name: 'Major', type: 'bar', color: C.warning },
                    { key: 'minor', name: 'Minor', type: 'bar', color: C.c1l, stroke: C.c1 },
                  ]} />
                </ChartFrame>
              </Card>
            </Col>
            <Col span={5}>
              <Card className="h-full">
                <SectionHeader title="By type" sub="Raised in the period" />
                <ul className="space-y-2">
                  {d.byType.map(t => { const max = Math.max(...d.byType.map(x => x.count), 1); return (
                    <li key={t.type}><button type="button" onClick={() => set({ type: t.type, view: 'all' })} aria-label={`${t.label}: ${t.count}`}
                      className={cx('group grid w-full grid-cols-[minmax(0,210px)_1fr_28px] items-center gap-3 rounded py-0.5 text-left hover:bg-blue-50', p.type === t.type && 'bg-blue-50')}>
                      <span className="whitespace-nowrap text-small text-ink-900">{t.label}</span>
                      <span className="h-4 rounded-sm bg-line-soft"><span className="block h-4 rounded-sm bg-chart-1 group-hover:bg-blue-600" style={{ width: `${(t.count / max) * 100}%` }} /></span>
                      <span className="tnum text-right text-small text-ink-900">{t.count}</span></button></li>); })}
                </ul>
              </Card>
            </Col>
          </Grid>
          <Card>
            <SectionHeader title="Service levels" sub="Complaints raised in the period" />
            <ul className="grid grid-cols-1 gap-x-10 gap-y-4 md:grid-cols-3">{d.slaPerformance.map(s => (
              <li key={s.step}><div className="mb-1.5 flex items-baseline justify-between gap-3 text-small"><span className="whitespace-nowrap text-ink-900">{s.label}</span>
                <span className="whitespace-nowrap tnum text-ink-900">{s.pct == null ? '–' : pct(s.pct, 0)} <span className="text-ink-500">({s.met} of {s.total})</span></span></div>
                <Progress value={s.pct ?? 0} tone={s.pct == null ? 'neutral' : s.pct >= 95 ? 'success' : s.pct >= 80 ? 'warning' : 'danger'} label={s.label} /></li>))}</ul>
          </Card>
        </div>
      )}</Async>

      <Card className="mt-4" id="complaint-list">
        {ov.data && <div className="mb-4 border-b border-line-soft pb-4">
          <p className="text-small text-ink-500">Open by stage · <span className="text-ink-900">{ov.data.openByState.reduce((a, s) => a + s.count, 0)} open</span>{ov.data.breachedOpen > 0 && <>, <span className="text-danger-fg">{ov.data.breachedOpen} past a service level</span></>}</p>
          <ol className="mt-3 flex flex-wrap gap-x-10 gap-y-3">
            {ov.data.openByState.map(s => (
              <li key={s.status}><button type="button" onClick={() => set({ status: p.status === s.status ? undefined : s.status, view: p.status === s.status ? 'open' : 'all' })}
                className={cx('flex flex-col items-start rounded text-left hover:text-blue-600', p.status === s.status ? 'text-blue-600' : 'text-ink-700')} aria-pressed={p.status === s.status}>
                <span className={cx('text-kpi-sm leading-tight tnum', p.status === s.status ? 'text-blue-600' : s.count ? 'text-ink-900' : 'text-ink-400')}>{s.count}</span>
                <span className="whitespace-nowrap text-caption">{COMPLAINT_LABEL[s.status]}</span></button></li>))}
          </ol>
        </div>}
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <Tabs size="sm" value={p.status ? '' : p.view} onChange={v => set({ view: v, status: undefined, capa: undefined, ball: undefined })} tabs={VIEWS} />
          <div className="flex items-center gap-2">
            <SearchInput className="w-80" value={p.q} onChange={v => set({ q: v })} placeholder="Search reference, product or batch" />
            {canExport && <Button variant="secondary" size="sm" icon={Download} onClick={() => download('/complaints', { ...listQuery, page: undefined, format: 'xlsx' })}>Export</Button>}
          </div>
        </div>
        {(p.status || p.capa || p.type || p.severity || p.sku || p.batch || p.order) && <p className="mb-2 text-small text-ink-700">Filtered by {[p.status && COMPLAINT_LABEL[p.status], p.capa && (p.capa === 'overdue' ? 'overdue CAPA actions' : 'open CAPA actions'), p.type && types.find(t => t.value === p.type)?.label, p.severity,
          p.sku && `product ${p.sku}`, p.batch && `batch ${p.batch}`, p.order && `order ${p.order}`].filter(Boolean).join(', ')} ·{' '}
          <button type="button" className="font-semibold text-blue-600 hover:underline" onClick={() => set({ status: undefined, capa: undefined, type: undefined, severity: undefined, sku: undefined, batch: undefined, order: undefined })}>Clear</button></p>}
        <DataTable data={q.data} loading={q.isLoading} error={q.error} onRetry={q.refetch} sort={p.sort} onSort={s => set({ sort: s })}
          onPage={(q.data?.total ?? 0) > (q.data?.pageSize ?? 25) ? n => set({ page: String(n) }) : undefined} onPageSize={n => set({ pageSize: String(n) })} rowTo={r => linkTo.complaint(r.ref)}
          empty={p.q || p.status || p.type || p.severity || p.sku || p.batch || p.order ? <FilterEmpty onReset={() => set({ q: undefined, status: undefined, type: undefined, severity: undefined, capa: undefined, sku: undefined, batch: undefined, order: undefined })} />
            : <EmptyState compact title={p.view === 'awaiting' ? 'Nothing is waiting for you' : 'No complaints'} />}
          columns={[
            { key: 'ref', label: 'Reference', sortable: true, render: r => r.ref },
            { key: 'sku', label: 'Product', sortable: true, wrap: true, render: r => <span className="block min-w-[140px] max-w-[180px]">{r.sku ? <Link to={linkTo.product(r.sku)} className="block whitespace-nowrap font-medium text-blue-600 hover:underline">{r.sku}</Link> : <span className="block">–</span>}<span className="line-clamp-2 text-caption leading-snug text-ink-500" title={r.productName}>{r.productName}</span></span> },
            { key: 'market', label: 'Market', sortable: true, render: r => r.marketName },
            { key: 'type', label: 'Type', sortable: true, wrap: true, render: r => <span className="block min-w-[110px] max-w-[150px]">{r.typeLabel}</span> },
            { key: 'severity', label: 'Severity', sortable: true, render: r => <span className={cx(r.severity === 'critical' && 'font-medium text-danger-fg')}>{SEV_LABEL[r.severity] || r.severity}</span> },
            { key: 'status', label: 'Status', sortable: true, render: r => COMPLAINT_LABEL[r.status] || r.status },
            { key: 'age', label: 'Age', sortable: true, align: 'right', render: r => <span className={cx('tnum', r.breached && 'font-medium text-danger-fg')} title={r.breached ? 'Service level breached' : undefined}>{r.ageDays} d</span> },
            { key: 'next', label: 'Next action', wrap: true, render: r => <span title={r.nextAction} className={cx('line-clamp-2 min-w-[150px] max-w-[220px]', r.ball === 'circle_k' ? 'font-medium text-ink-900' : 'text-ink-500')}>{keepDates(r.nextAction)}</span> },
          ]} />
      </Card>
      <SeedNote />
    </>
  );
}
