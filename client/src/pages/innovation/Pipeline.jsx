// Innovation & NPD pipeline (spec 4.11, NPD-001..005): KPIs, board / list / timeline, filters and view in the URL.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { PageHeader, Card, KpiTile, KpiRow, Segmented, Select, Button, DataTable, Async, EmptyState, SeedNote, Chip } from '@/components/ui';
import { useApi, useListParams, useReference } from '@/lib/hooks.js';
import { useAuth } from '@/lib/auth.jsx';
import { download } from '@/lib/api.js';
import { num, date } from '@/lib/format.js';
import Board from '@/components/innovation/Board.jsx';
import Timeline from '@/components/innovation/Timeline.jsx';
import { STAGES, SIDE, BENEFITS, ZoneChip, BenefitChips, StageBadge, TransitionDialog, MoveMenu } from '@/components/innovation/shared.jsx';
import { linkTo } from '@/lib/links.js';

const SEL = 'h-8 w-auto min-w-[150px] text-small';

export default function Pipeline() {
  const { can } = useAuth();
  const ref = useReference();
  const [p, set] = useListParams({ view: 'board', sort: 'ref:asc' });
  const query = { stage: p.stage, owner: p.owner, benefit: p.benefit, category: p.category, awaiting: p.awaiting, review: p.review, sort: p.sort };
  const q = useApi(['npd', 'list'], '/npd', query);
  const [move, setMove] = useState(null);
  const canManage = can('npd.manage');
  const zones = ref?.zones || [];
  const filtered = ['stage', 'owner', 'benefit', 'category', 'awaiting', 'review'].some(k => p[k]);

  const filters = (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filters">
      <Select aria-label="Product category" className={SEL} value={p.category} onChange={v => set({ category: v })} placeholder="All categories"
        options={[...zones.map(z => ({ value: z.id, label: z.name })), ...(ref?.categories || []).map(c => ({ value: c.id, label: c.name }))]} />
      <Select aria-label="Stage" className={SEL} value={p.stage} onChange={v => set({ stage: v })} placeholder="All stages" options={[...STAGES, ...SIDE].map(s => ({ value: s.key, label: s.label }))} />
      <Select aria-label="Owner" className={SEL} value={p.owner} onChange={v => set({ owner: v })} placeholder="All owners" options={(q.data?.owners || []).map(o => ({ value: String(o.id), label: o.name }))} />
      <Select aria-label="Benefit type" className={SEL} value={p.benefit} onChange={v => set({ benefit: v })} placeholder="All benefits" options={BENEFITS} />
    </div>
  );

  const k = q.data?.kpis;
  const columns = [
    { key: 'ref', label: 'Reference', sortable: true, render: r => <span className="whitespace-nowrap">{r.ref}</span> },
    { key: 'title', label: 'Title', sortable: true, render: r => <span className="line-clamp-1 max-w-[280px]">{r.title}</span> },
    { key: 'zone', label: 'Zone / category', render: r => r.zoneId ? <ZoneChip zoneId={r.zoneId} zones={zones} /> : (ref?.categories?.find(c => c.id === r.categoryId)?.name || '–') },
    { key: 'stage', label: 'Stage', sortable: true, render: r => <StageBadge stage={r.stage} /> },
    { key: 'benefit', label: 'Benefit', render: r => <span className="flex gap-1"><BenefitChips benefits={r.benefits} max={2} /></span> },
    { key: 'owner', label: 'Owner', sortable: true, render: r => <span className="whitespace-nowrap">{r.owner?.name || '–'}</span> },
    { key: 'started', label: 'Started', sortable: true, render: r => <span className="whitespace-nowrap">{date(r.started)}</span> },
    { key: 'targetDate', label: 'Target launch', sortable: true, render: r => <span className="whitespace-nowrap">{date(r.targetDate) || '–'}</span> },
    { key: 'daysInStage', label: 'Days in stage', sortable: true, align: 'right', render: r => num(r.daysInStage) },
    { key: 'gateStatus', label: 'Gate status', render: r => r.gate ? <span className="whitespace-nowrap">{r.gate} · <StatusStatus r={r} /></span> : '–' },
    { key: 'impact', label: 'Projected impact', sortable: true, align: 'right', render: r => <span className="whitespace-nowrap">{r.impact?.tonnesPa != null ? `${num(r.impact.tonnesPa, 1)} t p.a.` : '–'}</span> },
    ...(canManage ? [{ key: 'move', label: <span className="relative block"><span className="sr-only">Actions</span></span>, render: r => <span onClick={e => e.stopPropagation()}><MoveMenu project={r} onPick={setMove} /></span> }] : []),
  ];

  return (
    <>
      <PageHeader section="innovation" title="Innovation" filters={filters}
        actions={<>
          <Segmented label="View" value={p.view} onChange={v => set({ view: v })} options={[{ value: 'board', label: 'Board' }, { value: 'list', label: 'List' }, { value: 'timeline', label: 'Timeline' }]} />
          {can('npd.submit') && <Button icon={Plus} to="/innovation/new">Submit an idea</Button>}
        </>} />

      <KpiRow cols={6} className="mb-5">
        <KpiTile label="Active projects" value={k && num(k.active)} sub="In a stage gate" loading={q.isLoading} to="/innovation?view=list" />
        <KpiTile label="In trial" value={k && num(k.inTrial)} sub="Sampling and trial" loading={q.isLoading} to="/innovation?view=list&stage=trial" />
        <KpiTile label="Launched" value={k && num(k.launched12m)} sub="Last 12 months" loading={q.isLoading} to="/innovation?view=list&stage=launched" />
        <KpiTile label="Ideas to review" value={k && num(k.awaitingReview)} sub="G1 not passed" loading={q.isLoading} to="/innovation?view=list&review=1" />
        <KpiTile label="Months to launch" value={k && (k.avgMonthsToLaunch != null ? <span className="whitespace-nowrap">{num(k.avgMonthsToLaunch, 1)}<span className="ml-1 text-subtitle font-normal text-ink-500">months</span></span> : '–')} sub="Average" loading={q.isLoading} to="/innovation?view=list&stage=launched" />
        <KpiTile label="Material saving" value={k && `${num(k.projectedTonnes, 1)} t`} sub="Projected per year" loading={q.isLoading} to="/innovation?view=list&sort=impact:desc" />
      </KpiRow>

      {(p.awaiting || p.review) && (
        <div className="mb-3 flex gap-2">
          {p.awaiting && <Chip onRemove={() => set({ awaiting: '' })}>Awaiting decision</Chip>}
          {p.review && <Chip onRemove={() => set({ review: '' })}>Ideas awaiting review</Chip>}
        </div>
      )}

      <Card>
        <Async q={q}>{d => !d.projects.length ? (
          <EmptyState title={filtered ? 'No projects match these filters' : 'No projects yet'}
            action={filtered ? <Button variant="secondary" onClick={() => set({ stage: '', owner: '', benefit: '', category: '', awaiting: '', review: '' })}>Reset filters</Button>
              : can('npd.submit') && <Button icon={Plus} to="/innovation/new">Submit an idea</Button>}>
            Ideas from Circle K or Zeus are taken through stage gates to launch.
          </EmptyState>
        ) : p.view === 'list' ? (
          <DataTable columns={columns} data={d.projects} sort={p.sort} onSort={s => set({ sort: s })} rowTo={r => linkTo.npd(r.ref)} rowKey={r => r.ref}
            title={`${num(d.projects.length)} project${d.projects.length === 1 ? '' : 's'}`} onExport={() => download('/npd', { ...query, format: 'xlsx' })} />
        ) : p.view === 'timeline' ? (
          <Timeline projects={d.projects} today={d.meta.today} />
        ) : (
          <>
            {canManage && <p className="mb-3 text-caption text-ink-500">Drag a card to the next stage, or use its “Move to…” menu. A project moves forward only when its gate is passed.</p>}
            <Board projects={d.projects} zones={zones} canManage={canManage} onMove={setMove} />
          </>
        )}</Async>
      </Card>

      {can('npd.decide') && k?.awaitingDecision > 0 && (
        <p className="mt-3 text-small text-ink-700">{k.awaitingDecision} gate{k.awaitingDecision > 1 ? 's await' : ' awaits'} a decision. <Link className="font-medium text-blue-600 hover:text-blue-700" to="/innovation?view=list&awaiting=1">Show them</Link></p>
      )}

      <TransitionDialog target={move} onClose={() => setMove(null)} />
      <SeedNote />
    </>
  );
}

function StatusStatus({ r }) {
  return <span className="text-ink-700">{{ open: 'Open', submitted: 'Awaiting decision', changes_requested: 'Changes requested', passed: 'Passed', reset: 'Reset' }[r.gateStatus]}</span>;
}
