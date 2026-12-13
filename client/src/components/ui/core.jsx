// Core UI kit (spec 3.7). Screens are built only from these components (DS-004).
import { forwardRef, useId, useState } from 'react';
import { Link } from 'react-router-dom';
import clsx from 'clsx';
import {
  CircleCheck, TriangleAlert, OctagonAlert, Info, Circle, Clock, ChevronRight, Loader2, Inbox, RotateCcw, X, Search,
} from 'lucide-react';
import { statusStyle, TONE } from '../../lib/statusStyles.js';

export const cx = clsx;

// ───────── Buttons (DS-010..015) ─────────
const BTN = {
  primary: 'bg-blue-600 text-white shadow-xs hover:bg-blue-700 disabled:bg-canvas-alt disabled:text-ink-400 disabled:shadow-none',
  secondary: 'bg-surface text-ink-900 border border-line shadow-xs hover:bg-canvas hover:border-ink-400 disabled:text-ink-400',
  tertiary: 'text-blue-600 hover:text-blue-700 px-0 disabled:text-ink-400',
  danger: 'bg-danger-fg text-white shadow-xs hover:opacity-90 disabled:bg-canvas-alt disabled:text-ink-400',
  ghost: 'text-ink-700 hover:bg-canvas-alt hover:text-ink-900',
  gold: 'bg-gold-500 text-ink-900 hover:bg-gold-600',
};
export const Button = forwardRef(function Button({ variant = 'primary', size = 'md', icon: Icon, trailing: Trail, loading, className, children, to, href, ...rest }, ref) {
  const cls = cx('inline-flex items-center justify-center gap-1.5 rounded-md font-medium whitespace-nowrap transition-colors duration-150 disabled:cursor-not-allowed',
    variant !== 'tertiary' && (size === 'sm' ? 'h-8 px-2.5 text-small' : size === 'lg' ? 'h-10 px-5 text-body' : 'h-9 px-3.5 text-body'), BTN[variant], className);
  const inner = <>{loading ? <Loader2 size={16} className="animate-spin" aria-hidden /> : Icon && <Icon size={16} strokeWidth={2} aria-hidden />}{children}{Trail && <Trail size={16} aria-hidden />}</>;
  if (to) return <Link ref={ref} to={to} className={cls} {...rest}>{inner}</Link>;
  if (href) return <a ref={ref} href={href} className={cls} {...rest}>{inner}</a>;
  return <button ref={ref} type="button" className={cls} disabled={loading || rest.disabled} aria-busy={loading || undefined} {...rest}>{inner}</button>;
});

export function IconButton({ icon: Icon, label, className, size = 36, tone = 'ink', ...rest }) {
  return (
    <button type="button" aria-label={label} title={label} className={cx('inline-flex items-center justify-center rounded transition-colors',
      tone === 'light' ? 'text-white/90 hover:bg-white/10' : 'text-ink-500 hover:bg-canvas-alt hover:text-ink-900', className)} style={{ width: size, height: size }} {...rest}>
      <Icon size={18} strokeWidth={1.75} aria-hidden />
    </button>
  );
}

export function TextLink({ to, children, className, chevron = false, ...rest }) {
  return <Link to={to} className={cx('inline-flex items-center gap-0.5 text-small font-medium text-blue-600 hover:text-blue-700', className)} {...rest}>{children}{chevron && <ChevronRight size={14} aria-hidden />}</Link>;
}

// ───────── Card & section header (DS-030..034) ─────────
export function Card({ className, children, as: As = 'section', padded = true, ...rest }) {
  return <As className={cx('bg-surface border border-line rounded-lg shadow-card', padded && 'p-5', className)} {...rest}>{children}</As>;
}
export function SectionHeader({ title, count, countTone = 'danger', link, linkLabel = 'View all', actions, sub, className, as: H = 'h2', icon: Icon }) {
  return (
    <div className={cx('mb-4 flex items-start justify-between gap-3', className)}>
      <div className="min-w-0">
        <H className="flex items-center gap-2 text-section text-ink-900">
          <span className="truncate">{title}</span>
          {count != null && <span className="text-ink-400 font-normal">{count}</span>}
        </H>
        {sub && <p className="mt-0.5 text-caption text-ink-500">{sub}</p>}
      </div>
      <div className="flex shrink-0 items-center gap-2">{actions}{link && <TextLink to={link}>{linkLabel}</TextLink>}</div>
    </div>
  );
}

// ───────── Status (DS-080..083, DS-003) ─────────
const TONE_ICON = { success: CircleCheck, warning: TriangleAlert, danger: OctagonAlert, info: Info, neutral: Circle, pending: Clock };
export function StatusBadge({ status, label, tone, inline = false, dot = false, className, title }) {
  const s = statusStyle(status);
  const t = tone || s.tone; const text = label || s.label; const Icon = TONE_ICON[t];
  const c = TONE[t];
  if (inline || !['warning', 'danger'].includes(t)) return (
    <span className={cx('inline-flex items-center gap-1.5 whitespace-nowrap text-small text-ink-700', className)} title={title}>
      <span className={cx('h-2 w-2 shrink-0 rounded-pill', ['info', 'pending', 'neutral'].includes(t) ? 'bg-ink-400' : c.solid)} aria-hidden />{text}
    </span>
  );
  return (
    <span className={cx('inline-flex h-[22px] items-center gap-1.5 whitespace-nowrap rounded-md px-2 text-caption font-medium ring-1 ring-inset ring-black/5', c.bg, c.fg, className)} title={title}>
      <span className={cx('h-1.5 w-1.5 shrink-0 rounded-pill', c.solid)} aria-hidden />{text}
    </span>
  );
}
export const NewMarker = () => <span className="inline-flex h-5 items-center rounded-md bg-blue-600 px-1.5 text-[11px] font-semibold text-white">New</span>;
export function ToneIcon({ tone = 'success', size = 20, className }) { const I = TONE_ICON[tone]; return <I size={size} className={cx(TONE[tone].fg, className)} aria-hidden />; }

/** DS-115: render a value or the words "To confirm". */
export function TC({ value, children, na = false, className }) {
  const v = children ?? value;
  if (na) return <span className={cx('text-ink-500', className)}>–</span>;
  if (v === null || v === undefined || v === '' || (typeof v === 'number' && Number.isNaN(v))) return <span className={cx('text-ink-500', className)}>To confirm</span>;
  return <span className={className}>{v}</span>;
}

export function Chip({ children, onRemove, className }) {
  return (
    <span className={cx('inline-flex h-6 items-center gap-1 rounded-md border border-line bg-surface px-2 text-caption font-medium text-ink-700', className)}>
      {children}{onRemove && <button type="button" onClick={onRemove} aria-label="Remove" className="-mr-1 rounded-pill p-0.5 hover:bg-white/60"><X size={12} /></button>}
    </span>
  );
}

export function OrgBadge({ org }) {
  return org === 'zeus'
    ? <span className="inline-flex h-5 items-center rounded-md bg-blue-50 px-1.5 text-[11px] font-semibold text-blue-700 ring-1 ring-inset ring-blue-100">Zeus</span>
    : <span className="inline-flex h-5 items-center rounded-md bg-canvas-alt px-1.5 text-[11px] font-semibold text-ink-700 ring-1 ring-inset ring-line">Circle K</span>;
}

// ───────── States (DS-110..116) ─────────
export const Skeleton = ({ className }) => <div className={cx('skeleton', className)} aria-hidden />;
export function Spinner({ label = 'Loading…' }) {
  return <div className="flex items-center justify-center gap-2 py-10 text-ink-500" role="status"><Loader2 className="animate-spin" size={20} aria-hidden />{label}</div>;
}
export function EmptyState({ icon: Icon = Inbox, title = 'Nothing here yet', children, action, compact }) {
  return (
    <div className={cx('flex flex-col items-center justify-center text-center', compact ? 'py-6' : 'py-12')}>
      <p className="text-section text-ink-900">{title}</p>
      {children && <p className="mt-1 max-w-md text-body text-ink-500">{children}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
export function FilterEmpty({ onReset }) {
  return <EmptyState icon={Search} title="No results for these filters" action={onReset && <Button variant="secondary" icon={RotateCcw} onClick={onReset}>Reset filters</Button>}>Try removing a filter or searching for something else.</EmptyState>;
}
export function ErrorState({ error, onRetry, compact }) {
  return (
    <div className={cx('flex flex-col items-center justify-center text-center', compact ? 'py-6' : 'py-12')} role="alert">
      <p className="text-section text-ink-900">{error?.status === 404 ? 'Not found' : 'This could not be loaded'}</p>
      {error?.status === 404 && <p className="text-body text-ink-500">It may have been removed, or it is outside your markets.</p>}
      {error?.requestId && error?.status !== 404 && <p className="mt-1 text-caption text-ink-500">Reference {error.requestId}</p>}
      {onRetry && error?.status !== 404 && <Button className="mt-4" variant="secondary" icon={RotateCcw} onClick={onRetry}>Retry</Button>}
    </div>
  );
}
/** Render loading / error / content for a react-query result. */
export function Async({ q, children, skeleton, compact }) {
  if (q.isLoading) return skeleton || <Spinner />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} compact={compact} />;
  return children(q.data);
}

/** NAV-063 page footer note. */
export function SeedNote() { return null; }
function _SeedNoteUnused({ children }) {
  return (
    <div className="mt-8 flex items-center gap-2 border-t border-line pt-4 text-caption text-ink-500">
      <Info size={14} className="shrink-0" aria-hidden />
      <span>{children || 'Demonstration data: a consistent mock data set generated for the Zeus 360° proposal. Fields marked “To confirm” await the Circle K Product & Specs workbook.'}</span>
    </div>
  );
}

export function NotFiltered({ by }) { return <p className="-mt-2 mb-2 text-caption text-ink-500">Not filtered by {by}</p>; }

// ───────── Form controls (DS-040..049) ─────────
export function Field({ label, required, help, error, children, className, htmlFor }) {
  return (
    <div className={className}>
      {label && <label htmlFor={htmlFor} className="label">{label}{required && <span className="font-normal text-ink-500"> (required)</span>}</label>}
      {children}
      {help && !error && <p className="mt-1 text-small text-ink-500">{help}</p>}
      {error && <p className="mt-1 flex items-center gap-1 text-small text-danger-fg" role="alert"><OctagonAlert size={14} aria-hidden />{error}</p>}
    </div>
  );
}
export const Input = forwardRef(function Input({ className, invalid, ...rest }, ref) {
  return <input ref={ref} className={cx('field', invalid && '!border-danger-solid', className)} {...rest} />;
});
export const TextArea = forwardRef(function TextArea({ className, invalid, rows = 4, ...rest }, ref) {
  return <textarea ref={ref} rows={rows} className={cx('field h-auto min-h-[96px] py-2', invalid && '!border-danger-solid', className)} {...rest} />;
});
export function Select({ value, onChange, options, placeholder, className = '', label, id, ...rest }) {
  const auto = useId();
  const sel = (
    <select id={id || auto} value={value ?? ''} onChange={e => onChange?.(e.target.value)}
      className={cx('field appearance-none bg-[length:16px] bg-[right_10px_center] bg-no-repeat pr-8', className)}
      style={{ backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='%2364748B' stroke-width='2'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")" }} {...rest}>
      {placeholder !== undefined && <option value="">{placeholder}</option>}
      {options.map(o => typeof o === 'string' ? <option key={o} value={o}>{o}</option> : <option key={o.value} value={o.value} disabled={o.disabled}>{o.label}</option>)}
    </select>
  );
  if (!label) return sel;
  return <div><label htmlFor={id || auto} className="label">{label}</label>{sel}</div>;
}
export function SearchInput({ value, onChange, placeholder = 'Search…', className, ...rest }) {
  const [v, setV] = useState(value || '');
  return (
    <div className={cx('relative', className)}>
      <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-400" aria-hidden />
      <input className="field pl-9 pr-8" value={v} placeholder={placeholder} aria-label={placeholder}
        onChange={e => setV(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') onChange(v); }} onBlur={() => v !== (value || '') && onChange(v)} {...rest} />
      {v && <button type="button" aria-label="Clear search" className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-ink-500 hover:bg-canvas-alt" onClick={() => { setV(''); onChange(''); }}><X size={14} /></button>}
    </div>
  );
}
export function Checkbox({ checked, onChange, label, className, ...rest }) {
  return (
    <label className={cx('inline-flex cursor-pointer items-center gap-2 text-body text-ink-900', className)}>
      <input type="checkbox" className="h-5 w-5 rounded border-ink-400 accent-blue-600" checked={!!checked} onChange={e => onChange?.(e.target.checked)} {...rest} />{label}
    </label>
  );
}

// ───────── Tabs (DS-060) and segmented toggle (DS-048) ─────────
export function Tabs({ tabs, value, onChange, className, size = 'md' }) {
  return (
    <div role="tablist" className={cx('flex gap-6 overflow-x-auto border-b border-line scrollbar-thin', className)}
      onKeyDown={e => {
        const i = tabs.findIndex(t => t.value === value);
        if (e.key === 'ArrowRight') onChange(tabs[(i + 1) % tabs.length].value);
        if (e.key === 'ArrowLeft') onChange(tabs[(i - 1 + tabs.length) % tabs.length].value);
      }}>
      {tabs.map(t => {
        const active = t.value === value;
        const cls = cx('-mb-px inline-flex shrink-0 items-center gap-2 border-b-2 font-medium transition-colors', size === 'sm' ? 'h-9 text-small' : 'h-10 text-body',
          active ? 'border-blue-600 text-ink-900' : 'border-transparent text-ink-500 hover:border-line hover:text-ink-900');
        const inner = <>{t.icon && <t.icon size={15} aria-hidden />}{t.label}{t.count != null && <span className="text-caption font-normal text-ink-400">{t.count}</span>}</>;
        // In-page views only (rule 3.3); moving between pages of a section is SectionNav.
        return <button key={t.value} type="button" role="tab" aria-selected={active} tabIndex={active ? 0 : -1} className={cls} onClick={() => onChange(t.value)}>{inner}</button>;
      })}
    </div>
  );
}
export function Segmented({ options, value, onChange, label }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex h-8 rounded-md border border-line bg-canvas-alt p-0.5">
      {options.map(o => (
        <button key={o.value} type="button" role="radio" aria-checked={value === o.value} onClick={() => onChange(o.value)}
          className={cx('inline-flex items-center gap-1.5 whitespace-nowrap rounded px-2.5 text-small font-medium', value === o.value ? 'bg-surface text-ink-900 shadow-xs' : 'text-ink-500 hover:text-ink-900')}>
          {o.icon && <o.icon size={14} aria-hidden />}{o.label}
        </button>
      ))}
    </div>
  );
}

/** Key–value rows used in detail panels. */
export function DefList({ rows, cols = 1, className, stacked = false }) {
  if (stacked) return (
    <dl className={cx('grid gap-x-6 gap-y-3', cols === 2 ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1', className)}>
      {rows.filter(Boolean).map(([k, v], i) => (
        <div key={i}><dt className="text-caption text-ink-500">{k}</dt><dd className="mt-0.5 text-body text-ink-900"><TC value={v} /></dd></div>
      ))}
    </dl>
  );
  return (
    <dl className={cx('grid gap-x-6', cols === 2 ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1', className)}>
      {rows.filter(Boolean).map(([k, v], i) => (
        <div key={i} className="flex items-baseline justify-between gap-4 border-b border-line-soft py-2 last:border-0">
          <dt className="text-small text-ink-500">{k}</dt><dd className="text-right text-body text-ink-900"><TC value={v} /></dd>
        </div>
      ))}
    </dl>
  );
}

/** Progress bar */
export function Progress({ value, tone = 'info', className, label }) {
  const v = Math.max(0, Math.min(100, value || 0));
  return (
    <div className={cx('h-1.5 w-full overflow-hidden rounded-pill bg-canvas-alt', className)} role="progressbar" aria-valuenow={Math.round(v)} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      <div className={cx('h-full rounded-pill', TONE[tone].solid)} style={{ width: `${v}%` }} />
    </div>
  );
}

export function Avatar({ first, last, size = 32, className }) {
  return <span className={cx('inline-flex shrink-0 items-center justify-center rounded-pill bg-canvas-alt font-semibold text-ink-700', className)} style={{ width: size, height: size, fontSize: size * 0.38 }} aria-hidden>{`${first?.[0] || ''}${last?.[0] || ''}`.toUpperCase()}</span>;
}

// ───────── Wizard steps (UI-FLOW 3.3): numbered text steps, not a tab strip ─────────
/** steps: [{ value, label }]; value = current; onChange(value) when a step is clickable (done or current). */
export function Steps({ steps, value, onChange, className }) {
  const cur = steps.findIndex(s => s.value === value);
  return (
    <ol className={cx('flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-line pb-3', className)}>
      {steps.map((s, i) => {
        const state = i < cur ? 'done' : i === cur ? 'current' : 'todo';
        const inner = <><span className={cx('tnum', state === 'current' ? 'text-ink-900' : 'text-ink-400')}>{i + 1}.</span> {s.label}</>;
        return (
          <li key={s.value} aria-current={state === 'current' ? 'step' : undefined} className={cx('text-body font-medium', state === 'current' ? 'text-ink-900' : state === 'done' ? 'text-ink-700' : 'text-ink-400')}>
            {onChange && state !== 'todo' && state !== 'current' ? <button type="button" className="hover:text-blue-600 hover:underline" onClick={() => onChange(s.value)}>{inner}</button> : inner}
          </li>
        );
      })}
    </ol>
  );
}
