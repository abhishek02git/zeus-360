// Page header pattern (NAV-060..063, UI-FLOW 3.2), global filter bar (NAV-050..059), breadcrumbs (3.4), section navigation (3.3),
// record not-found state (3.11).
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { RotateCcw } from 'lucide-react';
import { cx, Select, Card, Button, ErrorState, Spinner } from './core.jsx';
import { useGlobalFilters, useReference, useTitle } from '../../lib/hooks.js';
import { useAuth } from '../../lib/auth.jsx';
import { SECTION, GLOBAL_KEYS, sectionFor, subPageFor, landingOf } from '../../lib/sections.js';
import { listHref, useOrigin, pathOnly } from '../../lib/nav.js';

const short = (s, n = 40) => (typeof s === 'string' && s.length > n ? `${s.slice(0, n - 1)}…` : s);

/**
 * One header layout for every page (rule 3.2): breadcrumb row, title row (H1 + actions), meta line, filters, section nav or tabs.
 * section: key in lib/sections.js (default: from the URL). trail: crumbs after the section crumb, [{ label, to? }]; the last is the page.
 * Without a trail, a section sub-page gets "Section / Sub-page" automatically and a landing gets no breadcrumb.
 * nav: SectionNav element (or true for the section's own). tabs: in-page Tabs. backLabel: short name for "Back to …" on later pages.
 */
export function PageHeader({ title, description, filters, actions, crumbs, trail, section, nav, tabs, docTitle, backLabel, children }) {
  const { pathname } = useLocation(); const { can } = useAuth();
  const sec = section ? SECTION[section] : sectionFor(pathname);
  const sub = subPageFor(pathname);
  let items = crumbs || null;
  if (!items && sec && sec.key !== 'home' && sec.key !== 'executive') {
    const first = { label: sec.crumb, to: landingOf(sec, can) };
    if (trail) items = [first, ...trail];
    else if (sub && sub.path !== sec.landing) items = [first, { label: sub.crumb || sub.label }];
  }
  const last = items?.[items.length - 1]?.label;
  const pageName = typeof last === 'string' ? last : sub ? (sub.crumb || sub.label) : typeof title === 'string' ? title : sec?.label;
  const autoDoc = sec && sec.key !== 'home' ? (pageName && pageName !== sec.label && (items || sub) ? `${pageName} · ${sec.label}` : sec.label) : (typeof title === 'string' ? title : undefined);
  useTitle(docTitle || autoDoc, backLabel || (typeof last === 'string' ? last : undefined) || (sub ? (sub.crumb || sub.label) : undefined) || (typeof title === 'string' ? title : sec?.label));
  const navEl = nav === true && sec ? <SectionNav section={sec.key} /> : nav;
  return (
    <header className="mb-6">
      {items && <Breadcrumbs items={items} />}
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className="text-page-title text-ink-900">{title}</h1>
          {description && <p className="mt-0.5 text-body text-ink-500">{description}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {filters && <div className="mt-5">{filters}</div>}
      {children}
      {navEl && <div className="mt-5">{navEl}</div>}
      {tabs && <div className="mt-5">{tabs}</div>}
    </header>
  );
}

/**
 * Breadcrumb trail (rule 3.4) with the "Back to <origin>" link (3.5.4).
 * Crumbs that point at a list return to it with its remembered filters (listHref); the parent crumb goes back in history
 * when the user came from that list (3.5.3). Below lg the trail collapses to one link to the parent.
 */
export function Breadcrumbs({ items }) {
  const navigate = useNavigate(); const { pathname } = useLocation();
  const origin = useOrigin();
  const crumbs = items.map((c, i) => ({ ...c, href: c.to && i < items.length - 1 ? listHref(c.to) : null }));
  const parent = [...crumbs].reverse().find(c => c.href);
  const parentPath = parent ? pathOnly(parent.href) : null;
  const goParent = e => {
    if (origin && origin.pathname === parentPath && !e.metaKey && !e.ctrlKey && !e.shiftKey && e.button === 0) { e.preventDefault(); navigate(origin.delta); }
  };
  const showBack = origin && origin.title && origin.pathname !== parentPath && origin.pathname !== pathname;
  return (
    <nav aria-label="Breadcrumb" className="mb-3 text-small">
      {parent && (
        <p className="lg:hidden">
          <Link to={parent.href} onClick={goParent} className="font-medium text-blue-600 hover:underline">‹ {short(parent.label)}</Link>
        </p>
      )}
      <div className="hidden flex-wrap items-center gap-x-3 gap-y-1 lg:flex">
        {showBack && (
          <>
            <button type="button" onClick={() => navigate(origin.delta)} className="font-medium text-blue-600 hover:underline" title={origin.path}>Back to {short(origin.title)}</button>
            <span className="h-4 w-px bg-line" aria-hidden />
          </>
        )}
        <ol className="flex flex-wrap items-center text-ink-400">
          {crumbs.map((c, i) => (
            <li key={i} className="flex items-center">
              {i > 0 && <span className="px-1.5 text-ink-400" aria-hidden>/</span>}
              {c.href
                ? <Link to={c.href} onClick={c === parent ? goParent : undefined} title={typeof c.label === 'string' && c.label.length > 40 ? c.label : undefined} className="text-ink-500 hover:text-blue-600 hover:underline">{short(c.label)}</Link>
                : <span aria-current={i === crumbs.length - 1 ? 'page' : undefined} title={typeof c.label === 'string' && c.label.length > 40 ? c.label : undefined} className="font-medium text-ink-700">{short(c.label)}</span>}
            </li>
          ))}
        </ol>
      </div>
    </nav>
  );
}

/**
 * Links between the landing and sub-pages of one section (rule 3.3). Carries the current global filters;
 * each sub-page comes back with its own remembered filters.
 */
export function SectionNav({ section, className }) {
  const { pathname, search } = useLocation(); const { can } = useAuth();
  const sec = SECTION[section];
  const pages = (sec?.pages || []).filter(p => !p.perm || can(p.perm));
  const here = new URLSearchParams(search);
  const current = pages.find(p => p.path === pathname) || [...pages].sort((a, b) => b.path.length - a.path.length).find(p => p.path !== sec.landing && pathname.startsWith(`${p.path}/`));
  const hrefFor = p => {
    const target = listHref(p.path); const [base, q = ''] = target.split('?');
    const next = new URLSearchParams(q);
    for (const k of GLOBAL_KEYS) { next.delete(k); if (here.get(k)) next.set(k, here.get(k)); }
    const s = next.toString(); return s ? `${base}?${s}` : base;
  };
  if (!pages.length) return null;
  return (
    <nav aria-label={`${sec.label} pages`} className={cx('flex gap-6 overflow-x-auto border-b border-line scrollbar-thin', className)}>
      {pages.map(p => {
        const active = p === current;
        return (
          <Link key={p.key} to={hrefFor(p)} aria-current={active ? 'page' : undefined}
            className={cx('-mb-px inline-flex h-10 shrink-0 items-center border-b-2 text-body font-medium transition-colors',
              active ? 'border-blue-600 text-ink-900' : 'border-transparent text-ink-500 hover:border-line hover:text-ink-900')}>
            {p.label}
          </Link>
        );
      })}
    </nav>
  );
}

/**
 * Record not found / no access (rule 3.11.1): header with "Section / List / Not found", the reference, and two ways on.
 * list: { to, label } — the parent list; noun: "Order".
 */
const listCrumb = (section, list) => (list && !(section && SECTION[section]?.landing === list.to) ? [{ label: list.label, to: list.to }] : []);

export function RecordNotFound({ section, list, noun = 'Record', id, error }) {
  const forbidden = error?.status === 403;
  const listLabel = list?.label || 'list';
  return (
    <>
      <PageHeader section={section} title={forbidden ? `No access to this ${noun.toLowerCase()}` : `${noun} not found`}
        trail={[...listCrumb(section, list), { label: 'Not found' }]} backLabel="Not found" />
      <Card className="max-w-2xl">
        <p className="text-body text-ink-700">
          {id ? <><strong className="font-semibold text-ink-900">{id}</strong> {forbidden ? 'is outside your access.' : 'does not exist, or it is outside your markets.'}</> : 'This record does not exist, or it is outside your markets.'}
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          {list && <Button variant="secondary" to={listHref(list.to)}>Back to {listLabel.toLowerCase()}</Button>}
          {id && <Button variant="tertiary" className="ml-2" to={`/search?q=${encodeURIComponent(id)}`}>Search for “{id}”</Button>}
        </div>
      </Card>
    </>
  );
}

/**
 * Loading / not found / error for a record page. Keeps the header and breadcrumb in every state (rule 3.11.6).
 * <RecordAsync q={q} section="supply_chain" list={{ to: '/supply-chain/orders', label: 'Orders' }} noun="Order" id={ref}>{o => …}</RecordAsync>
 */
export function RecordAsync({ q, section, list, noun, id, children, skeleton }) {
  if (q.isLoading) return skeleton || <Spinner />;
  if (q.isError) {
    if (q.error?.status === 404 || q.error?.status === 403) return <RecordNotFound section={section} list={list} noun={noun} id={id} error={q.error} />;
    return (
      <>
        <PageHeader section={section} title={id || noun} trail={[...listCrumb(section, list), { label: id || noun }]} />
        <Card><ErrorState error={q.error} onRetry={() => q.refetch()} /></Card>
      </>
    );
  }
  return children(q.data);
}

export const RANGES = [
  { value: '30d', label: 'Last 30 days' }, { value: '90d', label: 'Last 90 days' }, { value: '6m', label: 'Last 6 months' },
  { value: '12m', label: 'Last 12 months' }, { value: 'ytd', label: 'Year to date' }, { value: 'prev_year', label: 'Previous year' },
];

/**
 * Global filter bar. show = subset of ['market','category','wholesaler','range'].
 * Pass the object returned by useGlobalFilters(show) as `gf` (so the page can use gf.query for its API calls).
 */
export function GlobalFilters({ gf, show = ['market', 'category', 'wholesaler', 'range'], extra }) {
  const ref = useReference();
  const { filters, setFilter, reset, isDefault } = gf;
  const markets = ref?.markets || [];
  const wholesalers = (ref?.wholesalers || []).filter(w => !filters.market || w.markets.includes(filters.market));
  const single = markets.length === 1;
  const sel = 'h-8 w-auto min-w-[150px] text-small';
  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filters">
      {show.includes('market') && (
        <Select aria-label="Market" className={sel} value={single ? markets[0]?.code : filters.market} disabled={single}
          onChange={v => setFilter('market', v)} placeholder={single ? undefined : 'All markets'} options={markets.map(m => ({ value: m.code, label: m.name }))} />
      )}
      {show.includes('category') && (
        <Select aria-label="Product category" className={sel} value={filters.category} onChange={v => setFilter('category', v)} placeholder="All categories"
          options={(ref?.categories || []).map(c => ({ value: c.id, label: c.name }))} />
      )}
      {show.includes('wholesaler') && (
        <Select aria-label="Wholesaler" className={sel} value={filters.wholesaler} onChange={v => setFilter('wholesaler', v)} placeholder="All wholesalers"
          options={wholesalers.map(w => ({ value: String(w.id), label: w.name }))} />
      )}
      {show.includes('range') && (
        <Select aria-label="Date range" className={sel} value={filters.range} onChange={v => setFilter('range', v)} options={RANGES} />
      )}
      {extra}
      {!isDefault && <button type="button" onClick={reset} className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-small font-medium text-ink-500 hover:bg-canvas-alt hover:text-ink-900"><RotateCcw size={13} aria-hidden />Reset</button>}
    </div>
  );
}

/** Convenience: const gf = useFilters(['market','range']); <GlobalFilters gf={gf} show={[...]} /> */
export const useFilters = useGlobalFilters;

/** 12-column grid helpers so screens follow "R2 · 4" widget widths (DS-150). */
export function Grid({ children, className }) { return <div className={cx('grid grid-cols-12 gap-5', className)}>{children}</div>; }
const SPAN = { 2: 'xl:col-span-2', 3: 'xl:col-span-3', 4: 'xl:col-span-4', 5: 'xl:col-span-5', 6: 'xl:col-span-6', 7: 'xl:col-span-7', 8: 'xl:col-span-8', 9: 'xl:col-span-9', 12: 'xl:col-span-12' };
const MD = { 2: 'md:col-span-6', 3: 'md:col-span-6', 4: 'md:col-span-6', 5: 'md:col-span-6', 6: 'md:col-span-6', 7: 'md:col-span-12', 8: 'md:col-span-12', 9: 'md:col-span-12', 12: 'md:col-span-12' };
export function Col({ span = 12, children, className }) { return <div className={cx('col-span-12 min-w-0', MD[span], SPAN[span], className)}>{children}</div>; }
