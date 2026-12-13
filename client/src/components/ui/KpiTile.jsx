// KPI tile — label, value, then one context line (change vs prior year · target). Same height in every row.
import { Link } from 'react-router-dom';
import { cx, Skeleton } from './core.jsx';

/**
 * <KpiTile kpi={kpi} to="/supply-chain" />
 * kpi: { name, formatted, deltaFormatted, deltaGood, targetFormatted, rag, subLabel }
 * icon/color/spark props are accepted for backwards compatibility and not rendered.
 */
export function KpiTile({ kpi, label, value, delta, deltaGood, sub, to, loading, tinted, className }) {
  const k = kpi || {};
  const name = label ?? k.name;
  const val = value ?? k.formatted;
  const d = delta ?? k.deltaFormatted;
  const good = deltaGood ?? k.deltaGood;
  const target = k.targetFormatted ? `Target ${k.targetFormatted}` : null;
  const subLabel = sub ?? k.subLabel ?? null;
  const miss = k.rag === 'red';
  const Comp = to ? Link : 'div';
  const context = [subLabel && subLabel !== target ? subLabel : null, target].filter(Boolean);
  return (
    <Comp to={to} className={cx('flex h-full min-h-[104px] flex-col rounded-lg border bg-surface px-4 py-3.5 shadow-card transition-all',
      tinted ? 'border-danger-solid/30' : 'border-line', to && 'hover:border-ink-400/60 hover:shadow-raised', className)}
      aria-label={to ? `${name}: ${val ?? 'no data'}${d ? `, ${d}` : ''}` : undefined}>
      <p className="text-small leading-tight text-ink-500" title={name}>{name}</p>
      {loading ? <Skeleton className="mt-2 h-8 w-28" /> : (
        <p className="mt-1 flex items-center gap-1.5">
          <span className={cx('kpi text-kpi', miss ? 'text-danger-fg' : 'text-ink-900')}>{val ?? '–'}</span>
        </p>
      )}
      <p className="mt-auto flex flex-wrap items-baseline gap-x-2 pt-1 text-caption text-ink-500">
        {d && <span className={cx('font-medium', good === true ? 'text-success-fg' : good === false ? 'text-danger-fg' : 'text-ink-500')}>{d}</span>}
        {context.map((c, i) => <span key={i} className="whitespace-nowrap">{c}</span>)}
      </p>
    </Comp>
  );
}

export function KpiRow({ children, cols = 6, className }) {
  const grid = { 2: 'xl:grid-cols-2', 3: 'xl:grid-cols-3', 4: 'xl:grid-cols-4', 5: 'xl:grid-cols-5', 6: 'xl:grid-cols-6' }[cols];
  return <div className={cx('grid grid-cols-2 gap-4 md:grid-cols-3', grid, className)}>{children}</div>;
}

/** Quiet link card: label + optional description. */
export function ShortcutTile({ label, to, description }) {
  return (
    <Link to={to} className="group block rounded-lg border border-line bg-surface p-3 shadow-card transition-all hover:border-ink-400/60 hover:shadow-raised">
      <span className="block truncate text-body font-medium text-ink-900 group-hover:text-blue-600">{label}</span>
      {description && <span className="block truncate text-caption text-ink-500">{description}</span>}
    </Link>
  );
}
