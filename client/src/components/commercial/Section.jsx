// Pricing & Commercial section chrome: header, confidential chip, tab strip, filters (spec 4.10).
import { Link, useLocation } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { PageHeader, SectionNav, GlobalFilters, SeedNote, cx } from '@/components/ui';
import { money, signed, pct } from '@/lib/format.js';

const TABS = [
  { value: 'overview', label: 'Overview', path: '/commercial' },
  { value: 'prices', label: 'Price list', path: '/commercial/prices' },
  { value: 'agreements', label: 'Agreements', path: '/commercial/agreements' },
  { value: 'savings', label: 'Savings', path: '/commercial/savings' },
  { value: 'notices', label: 'Price notices', path: '/commercial/notices' },
];
const KEEP = ['market', 'category', 'wholesaler', 'range', 'from', 'to'];

export function ConfidentialChip({ className }) {
  return (
    <span className={cx('inline-flex h-6 items-center gap-1.5 rounded-md border border-line px-2 text-caption font-medium text-ink-500', className)}>
      <Lock size={12} aria-hidden />Confidential
    </span>
  );
}

/** Header for every commercial page. gf = useFilters(...) result (optional). */
export function CommercialHeader({ gf, filterKeys = ['market', 'category', 'range'], actions, extraFilters, docTitle }) {
  return (
    <PageHeader section="commercial" docTitle={docTitle} backLabel={undefined}
      title={<span className="inline-flex flex-wrap items-center gap-3">Pricing<ConfidentialChip /></span>}
      filters={gf ? <GlobalFilters gf={gf} show={filterKeys} extra={extraFilters} /> : extraFilters}
      actions={actions}
      nav={<SectionNav section="commercial" />} />
  );
}

export function CommercialFooter() {
  return <SeedNote>Demonstration data. Prices are illustrative (EUR); spend is calculated from delivered order lines at the agreed line price. Commercial – confidential.</SeedNote>;
}

/** € compact (€12.6M, €412k) */
export const eur = (m, compact = true) => money(m, { compact });
/** Signed % with colour class: increases are bad for prices (danger), decreases good. */
export function ChangePct({ value, dp = 1, invert = false, title }) {
  if (value == null) return <span className="text-ink-500">–</span>;
  const up = value > 0.05, down = value < -0.05;
  const bad = invert ? down : up;
  return <span title={title} className={cx('tnum font-semibold', bad ? 'text-danger-fg' : (up || down) ? 'text-success-fg' : 'text-ink-700')}>{signed(value, dp, '%')}</span>;
}
export { pct };

/** Sorted horizontal bar list: label, bar, value, share. rows: [{ key, label, value, display, share?, to?, onClick?, active? }] */
export function BarList({ rows, labelWidth = 150, stacked = false }) {
  const sorted = [...rows].sort((a, b) => b.value - a.value);
  const max = Math.max(1, ...sorted.map(r => r.value));
  return (
    <ul className="space-y-0.5">{sorted.map(r => {
      const bar = <span className={cx('h-2 overflow-hidden rounded-pill bg-canvas-alt', stacked && 'col-span-3 mt-1')}><span className={cx('block h-full rounded-pill', r.active ? 'bg-blue-600' : 'bg-chart-1')} style={{ width: `${(r.value / max) * 100}%` }} /></span>;
      const inner = (<>
        <span className="truncate text-body text-ink-900">{r.label}</span>
        {!stacked && bar}
        <span className="tnum text-right text-body font-medium text-ink-900">{r.display}</span>
        <span className="tnum text-right text-caption text-ink-500">{r.share ?? ''}</span>
        {stacked && bar}
      </>);
      const cls = cx('grid w-full items-center rounded px-1 text-left hover:bg-canvas', stacked ? 'gap-x-3 py-1' : 'gap-3 py-1.5');
      const style = { gridTemplateColumns: stacked ? 'minmax(0,1fr) 64px 40px' : `${labelWidth}px minmax(0,1fr) 64px 40px` };
      return (
        <li key={r.key}>
          {r.to ? <Link to={r.to} className={cls} style={style} title={r.title}>{inner}</Link>
            : <button type="button" onClick={r.onClick} className={cls} style={style} title={r.title} aria-pressed={r.active}>{inner}</button>}
        </li>
      );
    })}</ul>
  );
}
