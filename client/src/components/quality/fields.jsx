// Detail-panel helpers for the quality pages: label-above-value field grid, figure strip, short site names.
import { cx } from '@/components/ui';
import { FLAG } from './common.jsx';

const COLS = { 1: 'grid-cols-1', 2: 'grid-cols-1 sm:grid-cols-2', 3: 'grid-cols-1 sm:grid-cols-3', 4: 'grid-cols-2 md:grid-cols-4', 5: 'grid-cols-2 md:grid-cols-3 xl:grid-cols-5' };

/** rows: [[label, value, wide?], …] — label above a left-aligned value; falsy rows are skipped, empty values show "–". */
export function Fields({ rows, cols = 2, className }) {
  return (
    <dl className={cx('grid gap-x-6 gap-y-4', COLS[cols], className)}>
      {rows.filter(Boolean).map(([k, v, wide]) => (
        <div key={k} className={cx('min-w-0', wide && 'col-span-full')}>
          <dt className="text-caption text-ink-500">{k}</dt>
          <dd className="mt-0.5 text-body text-ink-900">{v == null || v === '' ? <span className="text-ink-500">–</span> : v}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Key figures strip: one row of label + value cells inside a card. items: [[label, value, sub?]] */
export function FigureStrip({ items, className }) {
  return (
    <dl className={cx('grid grid-cols-2 overflow-hidden rounded-lg border border-line bg-surface shadow-card md:grid-cols-3 xl:grid-cols-6', className)}>
      {items.filter(Boolean).map(([k, v, sub]) => (
        <div key={k} className="min-w-0 border-line px-4 py-3 [&:not(:first-child)]:xl:border-l">
          <dt className="whitespace-nowrap text-caption text-ink-500">{k}</dt>
          <dd className="tnum mt-0.5 whitespace-nowrap text-kpi-sm text-ink-900">{v ?? '–'}</dd>
          {sub && <dd className="whitespace-nowrap text-caption text-ink-500">{sub}</dd>}
        </div>
      ))}
    </dl>
  );
}

/** "Site A · Paper cups (PL)" → { short: 'Site A', cc: 'PL', country: 'Poland' }; "Zeus Nordic DC (SE)" → { short: 'Zeus Nordic DC', … } */
export function siteParts(name = '') {
  const cc = name.match(/\(([A-Z]{2})\)\s*$/)?.[1] || null;
  const short = name.split(' · ')[0].replace(/\s*\([A-Z]{2}\)\s*$/, '');
  return { short, cc, country: cc ? FLAG[cc] || cc : null };
}
