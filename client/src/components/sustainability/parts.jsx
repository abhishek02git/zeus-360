// Sustainability & PPWR — section-private components (spec 4.9).
import { Link, useLocation } from 'react-router-dom';
import { PageHeader, GlobalFilters, SectionNav, StatusBadge, KpiTile, Card, SectionHeader, Progress, TextLink, cx } from '@/components/ui';
import { pct, num } from '@/lib/format.js';

const TABS = [
  { value: '/sustainability', label: 'Overview', to: '/sustainability' },
  { value: '/sustainability/products', label: 'Product profile', to: '/sustainability/products' },
  { value: '/sustainability/initiatives', label: 'Initiatives', to: '/sustainability/initiatives' },
];

/** Section header: icon, title, filters (market, category, range) and the tab strip. */
export function SusHeader({ gf, actions, title = 'Sustainability', docTitle }) {
  return (
    <PageHeader section="sustainability" title={title} docTitle={docTitle}
      filters={gf && <GlobalFilters gf={gf} show={['market', 'category', 'range']} />} actions={actions}
      nav={<SectionNav section="sustainability" />} />
  );
}

/** KPI tile (shared KpiTile); the KPI's definition and method sit in the tile's title attribute (SUS-001, SUS-040). */
export function InfoKpi({ label, value, unit, sub, kpi, loading, to }) {
  const tip = kpi ? [kpi.definition, kpi.method && `Method: ${kpi.method}`, kpi.detail].filter(Boolean).join('\n\n') : undefined;
  return (
    <div className="h-full" title={tip}>
      <KpiTile label={label} value={value == null ? null : `${value}${unit || ''}`} sub={sub} loading={loading} to={to} className="h-full" />
    </div>
  );
}

/** "Yes" / "No" / "To confirm" (SUS-022); only the exception is coloured. */
export function RecyclableCell({ value }) {
  if (value === true) return <span className="text-ink-700">Yes</span>;
  if (value === false) return <span className="font-medium text-danger-fg">No</span>;
  return <span className="text-ink-500">To confirm</span>;
}
/** "✓ FSC", "✓ PEFC", "–", "None", "To confirm". */
export function FibreCell({ value }) {
  if (value === 'FSC' || value === 'PEFC') return <span className="text-ink-700">{value}</span>;
  if (value === 'na') return <span className="text-ink-500" aria-label="Not a fibre product">–</span>;
  if (value === 'none') return <span className="text-warning-fg">No claim</span>;
  return <span className="text-ink-500">To confirm</span>;
}
const PPWR_LABEL = { compliant: 'Compliant', review_required: 'Review required', action_required: 'Action required', not_applicable: 'Not applicable' };
export function PpwrCell({ status, badge = false }) {
  if (!status) return <span className="text-ink-500">To confirm</span>;
  if (badge) return <StatusBadge status={status} />;
  const tone = status === 'compliant' ? 'text-ink-700' : status === 'action_required' ? 'font-medium text-danger-fg' : status === 'not_applicable' ? 'text-ink-500' : 'font-medium text-warning-fg';
  return <span className={tone}>{PPWR_LABEL[status] || status}</span>;
}

/** Zeus & Circle K Sustainability Goal (SUS-009): a plain card with progress. */
export function GoalPanel({ goal, className }) {
  const achieved = goal?.achievedPct;
  return (
    <Card className={cx('flex h-full flex-col', className)}>
      <SectionHeader title="Goal" sub={`Agreed by Zeus and Circle K, baseline ${goal?.baselineYear ?? ''}`} />
      <p className="text-subtitle text-ink-900">{goal?.text || '–'}</p>
      <div className="pt-3">
        <Progress value={goal?.progressPct ?? 0} label="Progress to goal" />
        <p className="mt-2 text-caption text-ink-700">
          {achieved == null ? 'No delivered volume yet' : achieved >= 0
            ? <><span className="tnum font-semibold text-ink-900">{pct(achieved)}</span> of {goal.targetPct}% achieved ({num(goal.baselineTonnes)} t → {num(goal.currentTonnes)} t, last 12 months)</>
            : <>{pct(-achieved)} above the {goal.baselineYear} baseline</>}
        </p>
        <TextLink to="/sustainability/initiatives" chevron={false} className="mt-2">Initiatives and progress</TextLink>
      </div>
    </Card>
  );
}

/** Initiative art keyword → a ProductArt product shape. */
const ART = { cups: ['cups', 'cup'], cup: ['cups', 'cup'], lid: ['lids', 'lid black'], lids: ['lids', 'lid black'], bag: ['bags', 'carrier bag'], bags: ['bags', 'carrier bag'],
  tray: ['pockets-trays', 'tray'], box: ['pockets-trays', 'box'], bowl: ['bowls', 'bowl'] };
export const initArt = (art, title) => { const a = ART[art]; return a ? { categoryId: a[0], name: a[1], art: a[0] } : { name: title, art }; };
