// Shared pieces for the Supply Chain section, Home and Executive: header with tabs, cover badges, pipeline,
// stock-by-market card, usage chart, OTIF marks.
import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Truck, Factory, Ship, Warehouse, Store, Building2, Check, Plus, X, Minus,
} from 'lucide-react';
import {
  ResponsiveContainer, ComposedChart, Bar, Line, XAxis, YAxis, CartesianGrid, Tooltip, ReferenceLine,
} from 'recharts';
import { PageHeader, GlobalFilters, SectionNav, Chip, Button, StatusBadge, cx, ChartFrame, LegendKey, C, TC } from '@/components/ui';
import { useAuth } from '@/lib/auth.jsx';
import { num, monthYear } from '@/lib/format.js';

// ───────── links that carry the global filters ─────────
export function qsOf(query, extra = {}) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...query, ...extra })) if (v !== undefined && v !== null && v !== '') p.set(k, v);
  const s = p.toString();
  return s ? `?${s}` : '';
}
export const withQs = (path, query, extra) => {
  const [base, q0] = path.split('?');
  const pre = Object.fromEntries(new URLSearchParams(q0 || ''));
  return `${base}${qsOf({ ...query, ...pre }, extra)}`;
};

// ───────── header + tabs (NAV-062) ─────────
const TABS = [
  { value: 'overview', label: 'Overview', to: '/supply-chain' }, { value: 'orders', label: 'Orders', to: '/supply-chain/orders' },
  { value: 'shipments', label: 'Shipments', to: '/supply-chain/shipments' }, { value: 'stock', label: 'Stock', to: '/supply-chain/stock' },
  { value: 'forecast', label: 'Forecast', to: '/supply-chain/forecast' },
];
export function SupplyHeader({ gf, show = ['market', 'category', 'wholesaler', 'range'], extraActions, trail, title, description, docTitle }) {
  const { can } = useAuth();
  return (
    <PageHeader section="supply_chain" title={title || 'Supply chain'} docTitle={docTitle} trail={trail}
      description={description}
      filters={gf && <GlobalFilters gf={gf} show={show} />}
      actions={<>{extraActions}{can('orders.request') && <Button icon={Plus} to={`/supply-chain/orders/new${gf?.filters?.market ? `?market=${gf.filters.market}` : ''}`}>New reorder request</Button>}</>}
      nav={<SectionNav section="supply_chain" />} />
  );
}

// ───────── filters applied by a link (UI-FLOW 3.6.5): always visible, each removable ─────────
/** items: [{ key, label, value }] (falsy items skipped); onRemove(key); onClear() removes all. */
export function FilteredBy({ items, onRemove, onClear, className }) {
  const shown = (items || []).filter(i => i && i.value);
  if (!shown.length) return null;
  return (
    <div className={cx('mb-3 flex flex-wrap items-center gap-2 text-small text-ink-700', className)} role="status">
      <span className="text-ink-500">Filtered by</span>
      {shown.map(i => <Chip key={i.key} onRemove={() => onRemove(i.key)}><span className="text-ink-500">{i.label}</span>&nbsp;{i.value}</Chip>)}
      {shown.length > 1 && onClear && <button type="button" onClick={onClear} className="font-medium text-blue-600 hover:underline">Clear all</button>}
    </div>
  );
}

// ───────── drawer body states (UI-FLOW 3.10): unknown id → "Not found" with Close; the list stays usable ─────────
export function DrawerAsync({ q, onClose, noun = 'record', id, children }) {
  if (q.isLoading) return <p className="py-8 text-center text-small text-ink-500" role="status">Loading…</p>;
  if (q.isError) {
    const missing = q.error?.status === 404 || q.error?.status === 403;
    return (
      <div className="py-8 text-center" role="alert">
        <p className="text-section text-ink-900">{missing ? 'Not found' : 'This could not be loaded'}</p>
        <p className="mt-1 text-body text-ink-500">{missing ? <>{id ? <strong className="font-semibold text-ink-700">{id}</strong> : `This ${noun}`} does not exist, or it is outside your markets.</> : 'Try again in a moment.'}</p>
        <div className="mt-4 flex justify-center gap-2">
          {!missing && <Button variant="secondary" onClick={() => q.refetch()}>Retry</Button>}
          <Button variant="secondary" onClick={onClose}>Close</Button>
        </div>
      </div>
    );
  }
  return children(q.data);
}

// ───────── cover status (SUP-031) ─────────
const COVER = { low: ['danger', 'Low'], watch: ['warning', 'Watch'], healthy: ['success', 'Healthy'], no_usage: ['neutral', 'No usage data'] };
export function CoverBadge({ status, dot, className }) {
  const [tone, label] = COVER[status] || COVER.no_usage;
  if (status === 'healthy' || status === 'no_usage') return <span className={cx('text-small text-ink-500', className)}>{label}</span>;
  return <StatusBadge tone={tone} label={label} dot={dot} className={className} />;
}
export const coverTone = s => (COVER[s] || COVER.no_usage)[0];
export function CoverDot({ status }) {
  if (status !== 'low' && status !== 'watch') return null;
  const tone = coverTone(status);
  const cls = { danger: 'bg-danger-solid', warning: 'bg-warning-solid', success: 'bg-success-solid', neutral: 'bg-neutral-solid' }[tone];
  return <span className={cx('inline-block h-2 w-2 shrink-0 rounded-pill', cls)} title={COVER[status]?.[1]} aria-label={COVER[status]?.[1]} />;
}
export const days = d => (d == null ? '–' : `${num(d)} d`);

// ───────── OTIF marks (SUP-011) ─────────
export function OtifMarks({ onTime, inFull }) {
  const mark = (v, l) => (
    <span className={cx('inline-flex items-center gap-0.5 text-caption font-semibold', v === true ? 'text-success-fg' : v === false ? 'text-danger-fg' : 'text-ink-400')}
      title={`${l === 'OT' ? 'On time' : 'In full'}: ${v === true ? 'yes' : v === false ? 'no' : 'not delivered yet'}`}>
      {l}{v === true ? <Check size={12} aria-hidden /> : v === false ? <X size={12} aria-hidden /> : <Minus size={12} aria-hidden />}
    </span>
  );
  return <span className="inline-flex gap-2">{mark(onTime, 'OT')}{mark(inFull, 'IF')}</span>;
}

// ───────── pipeline (HOME-003, SUP-002) ─────────
const NODE_ICON = { manufacturing: Factory, in_transit: Ship, warehouses: Warehouse, wholesalers: Truck, sites: Store };
const DOT = { danger: 'bg-danger-solid', warning: 'bg-warning-solid', ok: 'bg-success-solid' };
const DOT_LABEL = { danger: 'Action needed', warning: 'Warning', ok: 'No open alerts' };
export function PipelineFlow({ nodes, query = {} }) {
  return (
    <table className="w-full text-body">
      <thead><tr className="border-b border-line text-small text-ink-500">
        <th scope="col" className="py-1.5 text-left font-medium">Stage</th><th scope="col" className="py-1.5 text-right font-medium">Count</th>
        <th scope="col" className="py-1.5 pl-6 text-left font-medium">Now</th><th scope="col" className="py-1.5 text-left font-medium">Open alert</th>
      </tr></thead>
      <tbody>{nodes.map(n => {
        const st = n.status === 'danger' || n.status === 'warning' ? n.status : 'ok';
        return (
          <tr key={n.node} className="border-b border-line-soft last:border-0">
            <td className="whitespace-nowrap py-2 pr-4"><Link to={withQs(n.url, query)} className="text-ink-900 hover:text-blue-600">{n.label}</Link></td>
            <td className="tnum whitespace-nowrap py-2 text-right text-ink-900">{n.countLabel}</td>
            <td className="whitespace-nowrap py-2 pl-6 pr-6 text-ink-700">{n.detail}</td>
            <td className="py-2">{st === 'ok' ? <span className="text-ink-400">–</span> : (
              <span className="flex items-center gap-2"><span className={cx('h-2 w-2 shrink-0 rounded-pill', DOT[st])} role="img" aria-label={DOT_LABEL[st]} />
                <span className="text-ink-900">{n.alertTitle}</span></span>)}</td>
          </tr>);
      })}</tbody>
    </table>
  );
}

// ───────── Stock by Market (HOME-004 / SUP-003): ranked bars ─────────
export function StockByMarket({ rows, onSelect, selected, extended = false }) {
  const ranked = [...rows].sort((a, b) => b.cases - a.cases);
  const max = Math.max(1, ...ranked.map(r => r.cases));
  const total = ranked.reduce((a, r) => a + r.cases, 0);
  return (
    <table className="w-full text-small">
      <caption className="sr-only">Stock by market, ranked by cases</caption>
      <thead><tr className="border-b border-line text-caption text-ink-500">
        <th scope="col" className="py-1.5 text-left font-semibold">Market</th>
        <th scope="col" className="w-[38%] py-1.5 text-left font-semibold"><span className="sr-only">Share</span></th>
        <th scope="col" className="py-1.5 text-right font-semibold">Cases</th>
        {extended && <th scope="col" className="py-1.5 pl-3 text-right font-semibold">Cover</th>}
      </tr></thead>
      <tbody>
        {ranked.map(r => (
          <tr key={r.market} className={cx('border-b border-line-soft last:border-0', onSelect && 'cursor-pointer hover:bg-canvas', selected === r.market && 'bg-blue-50')}
            onClick={() => onSelect?.(r.market)}>
            <td className="py-1.5 pr-2">
              {onSelect ? <button type="button" className="text-left text-ink-900 hover:text-blue-600" onClick={e => { e.stopPropagation(); onSelect(r.market); }} aria-label={`Filter to ${r.name}`}>{r.name}</button>
                : <span className="text-ink-900">{r.name}</span>}
            </td>
            <td className="py-1.5 pr-3"><div className="h-1.5 w-full rounded-pill bg-line-soft"><div className="h-full rounded-pill bg-ink-400" style={{ width: `${(r.cases / max) * 100}%` }} /></div></td>
            <td className="tnum py-1.5 text-right text-ink-900">{num(r.cases)}</td>
            {extended && <td className={cx('tnum whitespace-nowrap py-1.5 pl-3 text-right', r.status === 'low' ? 'font-medium text-danger-fg' : r.status === 'watch' ? 'text-warning-fg' : 'text-ink-700')}
              title={r.status === 'low' ? 'Low cover' : r.status === 'watch' ? 'Watch' : undefined}>{days(r.daysCover)}</td>}
          </tr>
        ))}
      </tbody>
      {ranked.length > 1 && <tfoot><tr className="border-t border-line text-ink-900"><td className="py-1.5 font-semibold">Total</td><td /><td className="tnum py-1.5 text-right font-semibold">{num(total)}</td>{extended && <td />}</tr></tfoot>}
    </table>
  );
}

// ───────── Usage & Forecast chart (HOME-010, SUP-050) ─────────
const compactM = v => (v == null ? '' : Math.abs(v) >= 1e6 ? `${(v / 1e6).toFixed(v % 1e6 === 0 ? 0 : 1)}M` : Math.abs(v) >= 1e3 ? `${Math.round(v / 1e3)}k` : `${v}`);
export function UsageChart({ series, height = 200, title = 'Usage and forecast', titleTo, actions, showToday = false, summary }) {
  const unit = series?.unit === 'cases' ? 'cases' : 'units';
  const fmt = unit === 'cases' ? v => num(v) : compactM;
  // Stop the axis at the last month that has any data; the current month is labelled "(to date)".
  const pts = series?.points || [];
  let last = pts.length - 1;
  while (last > 0 && pts[last].actual == null && pts[last].forecast == null && pts[last].prior == null) last -= 1;
  const data = pts.slice(0, last + 1).map(p => ({
    ...p, label: p.partial ? `${p.label} (to date)` : p.label, actualV: p.actual, forecastV: p.forecast, priorV: p.prior,
    __fmt: { actualV: v => `${num(v)}${p.partial ? ' (month to date)' : ''}`, forecastV: v => num(v), priorV: v => num(v) },
  }));
  const today = data.find(p => p.partial) || data.filter(p => !p.future).at(-1);
  const head = titleTo ? <Link to={titleTo} className="hover:text-blue-600 hover:underline">{title}</Link> : title;
  return (
    <ChartFrame title={head} summary={summary || `${title}: monthly ${unit} actual, forecast and prior year`} data={data} height={height} actions={actions}
      legend={<LegendKey items={[{ label: 'Actual', color: C.c1 }, { label: 'Forecast', color: C.c1l }, { label: 'Prior year', color: C.c6, dashed: true }]} />}
      columns={[{ key: 'month', label: 'Month', fmt: monthYear }, { key: 'actual', label: 'Actual', fmt: v => (v == null ? '–' : num(v)) },
        { key: 'forecast', label: 'Forecast', fmt: v => (v == null ? '–' : num(v)) }, { key: 'prior', label: 'Prior year', fmt: v => (v == null ? '–' : num(v)) },
        { key: 'variancePct', label: 'Actual vs forecast', fmt: v => (v == null ? '–' : `${v > 0 ? '+' : ''}${v}%`) }]}>
      <ResponsiveContainer width="100%" height={height}>
        <ComposedChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barGap={1} barCategoryGap="22%">
          <defs>
            <pattern id="fc-hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width="5" height="5" fill={C.c1l} /><line x1="0" y1="0" x2="0" y2="5" stroke="white" strokeWidth="1.5" />
            </pattern>
          </defs>
          <CartesianGrid vertical={false} stroke={C.grid} />
          <XAxis dataKey="label" tick={<MonthTick />} interval={0} height={36} axisLine={false} tickLine={false} />
          <YAxis tick={{ fill: C.axis, fontSize: 12 }} axisLine={false} tickLine={false} width={48} tickFormatter={fmt} />
          <Tooltip content={<UsageTip fmt={v => num(v)} />} cursor={{ fill: 'rgba(16,112,200,0.06)' }} />
          <Bar dataKey="actualV" name="Actual Usage" fill={C.c1} radius={[2, 2, 0, 0]} maxBarSize={18} isAnimationActive={false} />
          <Bar dataKey="forecastV" name="Forecast" fill="url(#fc-hatch)" stroke={C.c1l} radius={[2, 2, 0, 0]} maxBarSize={18} isAnimationActive={false} />
          <Line dataKey="priorV" name="Prior Year" stroke={C.c6} strokeWidth={2} strokeDasharray="6 4" dot={false} isAnimationActive={false} connectNulls={false} />
          {showToday && today && <ReferenceLine x={today.label} stroke={C.axis} strokeDasharray="3 3" label={{ value: 'Today', position: 'insideTopRight', fill: C.axis, fontSize: 11 }} />}
        </ComposedChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}
/** Month tick; the month-to-date label "Dec (to date)" sits on two lines so every month keeps its label. */
export function MonthTick({ x, y, payload }) {
  const [m, rest] = String(payload?.value || '').split(' (');
  return (
    <text x={x} y={y + 12} textAnchor="middle" fill={C.axis} fontSize={12}>
      <tspan x={x}>{m}</tspan>{rest && <tspan x={x} dy={13} fontSize={11}>({rest}</tspan>}
    </text>
  );
}
function UsageTip({ active, payload, label, fmt }) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  const vs = p.actual != null && p.forecast ? ((p.actual - p.forecast) / p.forecast) * 100 : null;
  return (
    <div className="rounded-md border border-line bg-surface px-3 py-2 text-caption shadow-raised">
      <p className="mb-1 font-semibold text-ink-900">{monthYear(p.month)}{p.partial ? ' · month to date' : p.future ? ' · forecast' : ''}</p>
      {[['Actual usage', p.actual, C.c1], ['Forecast', p.forecast, C.c1l], ['Prior year', p.prior, C.c6]].map(([l, v, c]) => v != null && (
        <p key={l} className="flex items-center justify-between gap-4 text-ink-700"><span className="flex items-center gap-1.5"><span className="h-2 w-3 rounded-sm" style={{ background: c }} />{l}</span><span className="tnum font-semibold text-ink-900">{fmt(v)}</span></p>))}
      {vs != null && !p.partial && <p className="mt-1 text-ink-700">Actual vs forecast: <span className="font-semibold">{vs > 0 ? '+' : ''}{vs.toFixed(1)}%</span></p>}
      {label == null ? null : null}
    </div>
  );
}

/** Set the market global filter (map/table click). */
/** Company name without its legal suffix ("Sp. z o.o.", "Ltd", "AB", "Oy", "ApS", "UAB", …); full name stays in the title. */
const LEGAL = /[,\s]+(sp\.?\s*z\s*o\.?\s*o\.?|ltd\.?|limited|plc|a\/s|as|asa|ab|oy|oyj|aps|uab|sia|ou|oü|gmbh|bv|b\.v\.|inc\.?|llc|dac)$/i;
export const shortName = n => { let s = String(n || '').trim(); let prev; do { prev = s; s = s.replace(LEGAL, '').trim(); } while (s !== prev); return s || String(n || ''); };
/** Current (partial) month as YYYY-MM; rows whose month matches get the label "Dec (to date)". */
export const THIS_MONTH = new Date().toISOString().slice(0, 7);
export const isThisMonth = m => String(m || '').slice(0, 7) === THIS_MONTH;
/** Round axis ticks from 0 to just above max: steps of 1, 2, 2.5 or 5 × 10^n. */
export function niceTicks(max, count = 4) {
  if (!max || max <= 0) return [0];
  const raw = max / count; const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map(f => f * mag).find(s => s >= raw);
  const out = []; for (let v = 0; v < max + step; v += step) out.push(+v.toFixed(6));
  return out;
}

export function useMarketSetter(gf) {
  return code => gf.setFilter('market', gf.filters.market === code ? '' : code);
}

export function useGo() { const n = useNavigate(); return to => n(to); }
export { TC };
