// Chart wrappers (DS-100..109). One component per chart type so styles are set once.
import { useState } from 'react';
import {
  ResponsiveContainer, ComposedChart, BarChart as RBarChart, Bar, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend,
  PieChart, Pie, Cell, LineChart as RLineChart, Area, AreaChart as RAreaChart,
} from 'recharts';
import { Table2, ChartNoAxesColumn } from 'lucide-react';
import { cx } from '../ui/core.jsx';
import { num } from '../../lib/format.js';

export const C = { c1: '#2F74E6', c1l: '#A9C6F5', c2: '#10B981', c2l: '#86E0C1', c3: '#8B5CF6', c4: '#F59E0B', c5: '#06B6D4', c6: '#94A3B8', grid: '#F1F5F9', axis: '#94A3B8',
  success: '#10B981', warning: '#F59E0B', danger: '#EF4444', neutral: '#CBD5E1' };
export const SERIES = [C.c1, C.c2, C.c3, C.c4, C.c5, C.c6];
const axis = { tick: { fill: C.axis, fontSize: 12 }, axisLine: false, tickLine: false };

function TooltipBox({ active, payload, label, fmt }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-md border border-line bg-surface px-3 py-2 text-caption shadow-raised">
      <p className="mb-1 font-semibold text-ink-900">{label}</p>
      {payload.map(p => (
        <p key={p.dataKey} className="flex items-center justify-between gap-4 text-ink-700">
          <span className="flex items-center gap-1.5"><span className="h-2 w-3 rounded-sm" style={{ background: p.color || p.fill }} />{p.name}</span>
          <span className="tnum font-semibold text-ink-900">{(p.payload?.__fmt?.[p.dataKey] || fmt)?.(p.value) ?? num(p.value)}</span>
        </p>))}
    </div>
  );
}

/**
 * Card-less chart frame with title, summary for screen readers, "View as table" toggle (DS-108), empty state (DS-109).
 * columns for table view: [{ key, label, fmt? }]
 */
export function ChartFrame({ title, summary, data, columns, height = 220, children, actions, legend, className }) {
  const [table, setTable] = useState(false);
  const empty = !data?.length;
  return (
    <figure className={cx('min-w-0', className)} aria-label={summary}>
      {(title || columns) && (
        <div className="mb-2 flex items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">{title && <h2 className="text-section text-ink-900">{title}</h2>}{legend}</div>
          <div className="flex items-center gap-2">{actions}{columns && !empty && (
            <button type="button" onClick={() => setTable(t => !t)} aria-pressed={table} title={table ? 'View as chart' : 'View as table'} className="rounded p-1 text-ink-500 hover:bg-canvas-alt">
              {table ? <ChartNoAxesColumn size={16} /> : <Table2 size={16} />}</button>)}</div>
        </div>
      )}
      {empty ? (
        <div className="flex flex-col items-center justify-center text-small text-ink-500" style={{ height }}><ChartNoAxesColumn size={28} className="mb-2 text-ink-400" />No data for this selection</div>
      ) : table ? (
        <div className="overflow-auto" style={{ maxHeight: height }}>
          <table className="w-full text-small"><thead><tr className="border-b border-line">{columns.map(c => <th key={c.key} className="px-2 py-1 text-left font-semibold text-ink-900">{c.label}</th>)}</tr></thead>
            <tbody>{data.map((r, i) => <tr key={i} className="border-b border-line-soft">{columns.map(c => <td key={c.key} className="tnum px-2 py-1">{c.fmt ? c.fmt(r[c.key]) : r[c.key]}</td>)}</tr>)}</tbody></table>
        </div>
      ) : <div style={{ height }}>{children}</div>}
    </figure>
  );
}

export function LegendKey({ items }) {
  return <div className="flex flex-wrap items-center gap-3">{items.map(i => (
    <span key={i.label} className="flex items-center gap-1.5 text-caption text-ink-700">
      {i.dashed ? <span className="w-4 border-t-2 border-dashed" style={{ borderColor: i.color }} /> : i.line ? <span className="h-0.5 w-4" style={{ background: i.color }} /> : <span className="h-2 w-3 rounded-sm" style={{ background: i.color }} />}{i.label}
    </span>))}</div>;
}

/**
 * Bars + optional lines on one axis (or a right axis). series: [{ key, name, type: 'bar'|'line', color, dashed?, axis?: 'right', fmt? }]
 */
export function ComboChart({ data, x = 'label', series, height = 220, yFmt, rightFmt, stacked = false, barSize = 18, domain, rightDomain, allTicks = false }) {
  const hasRight = series.some(s => s.axis === 'right');
  return (
    <ResponsiveContainer width="100%" height={height}>
      <ComposedChart data={data} margin={{ top: 8, right: hasRight ? 4 : 8, left: 0, bottom: 0 }} barGap={2} barCategoryGap="24%">
        <CartesianGrid vertical={false} stroke={C.grid} />
        <XAxis dataKey={x} {...axis} interval={allTicks ? 0 : 'preserveEnd'} {...(data?.some(d => /\(to date\)$/.test(String(d[x] ?? ''))) ? { tick: <TwoLineTick />, height: 36 } : {})} />
        <YAxis yAxisId="left" {...axis} width={52} tickFormatter={yFmt} domain={domain || [0, 'auto']} />
        {hasRight && <YAxis yAxisId="right" orientation="right" {...axis} width={52} tickFormatter={rightFmt} domain={rightDomain || [0, 'auto']} />}
        <Tooltip content={<TooltipBox fmt={yFmt} />} cursor={{ fill: 'rgba(16,112,200,0.06)' }} />
        {series.map(s => s.type === 'line'
          ? <Line key={s.key} yAxisId={s.axis || 'left'} type="monotone" dataKey={s.key} name={s.name} stroke={s.color} strokeWidth={2} strokeDasharray={s.dashed ? '6 4' : undefined} dot={data.length <= 12 ? { r: 3, fill: s.color } : false} isAnimationActive={false} />
          : <Bar key={s.key} yAxisId={s.axis || 'left'} dataKey={s.key} name={s.name} fill={s.color} stroke={s.stroke} radius={stacked ? 0 : [2, 2, 0, 0]} maxBarSize={32} barSize={barSize} stackId={stacked ? 'a' : undefined} isAnimationActive={false} />)}
      </ComposedChart>
    </ResponsiveContainer>
  );
}

/** Axis tick that puts a trailing "(to date)" on a second line, so "Dec (to date)" never collides with "Nov". */
function TwoLineTick({ x, y, payload }) {
  const [m, rest] = String(payload?.value ?? '').split(' (');
  return (
    <text x={x} y={y + 12} textAnchor="middle" fill={C.axis} fontSize={12}>
      <tspan x={x}>{m}</tspan>{rest && <tspan x={x} dy={13} fontSize={11}>({rest}</tspan>}
    </text>
  );
}

export function SimpleBar({ data, x = 'label', y = 'value', color = C.c1, height = 200, fmt, layout = 'horizontal', colors }) {
  const vertical = layout === 'vertical';
  return (
    <ResponsiveContainer width="100%" height={height}>
      <RBarChart data={data} layout={vertical ? 'vertical' : 'horizontal'} margin={{ top: 4, right: 12, left: vertical ? 8 : 0, bottom: 0 }}>
        <CartesianGrid horizontal={!vertical} vertical={vertical} stroke={C.grid} />
        {vertical ? <><XAxis type="number" {...axis} tickFormatter={fmt} /><YAxis type="category" dataKey={x} {...axis} width={120} /></>
          : <><XAxis dataKey={x} {...axis} /><YAxis {...axis} width={52} tickFormatter={fmt} /></>}
        <Tooltip content={<TooltipBox fmt={fmt} />} cursor={{ fill: 'rgba(16,112,200,0.06)' }} />
        <Bar dataKey={y} name="Value" fill={color} radius={vertical ? [0, 2, 2, 0] : [2, 2, 0, 0]} maxBarSize={28} isAnimationActive={false}>
          {colors && data.map((d, i) => <Cell key={i} fill={colors[i % colors.length]} />)}
        </Bar>
      </RBarChart>
    </ResponsiveContainer>
  );
}

export function TrendLine({ data, x = 'label', series, height = 200, yFmt, area = false }) {
  const Chart = area ? RAreaChart : RLineChart;
  return (
    <ResponsiveContainer width="100%" height={height}>
      <Chart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke={C.grid} />
        <XAxis dataKey={x} {...axis} />
        <YAxis {...axis} width={52} tickFormatter={yFmt} domain={['auto', 'auto']} />
        <Tooltip content={<TooltipBox fmt={yFmt} />} />
        {series.map(s => area
          ? <Area key={s.key} type="monotone" dataKey={s.key} name={s.name} stroke={s.color} fill={s.color} fillOpacity={0.12} strokeWidth={2} isAnimationActive={false} />
          : <Line key={s.key} type="monotone" dataKey={s.key} name={s.name} stroke={s.color} strokeWidth={2} strokeDasharray={s.dashed ? '6 4' : undefined} dot={data.length <= 12 ? { r: 3 } : false} isAnimationActive={false} />)}
      </Chart>
    </ResponsiveContainer>
  );
}

/** DS-104 donut with centre label and legend table. items: [{ label, value, color }] */
export function Donut({ items, centre, centreSub, size = 180, legendFmt = v => `${num(v, 0)}%`, onSegmentClick }) {
  return (
    <div className="flex flex-wrap items-center gap-6">
      <div className="relative" style={{ width: size, height: size }}>
        <ResponsiveContainer><PieChart>
          <Pie data={items} dataKey="value" nameKey="label" innerRadius="62%" outerRadius="100%" paddingAngle={1} stroke="#fff" strokeWidth={2} isAnimationActive={false} onClick={onSegmentClick ? (d, i) => onSegmentClick(items[i], i) : undefined} style={onSegmentClick ? { cursor: 'pointer' } : undefined}>
            {items.map((d, i) => <Cell key={i} fill={d.color} />)}
          </Pie>
          <Tooltip content={<TooltipBox fmt={legendFmt} />} />
        </PieChart></ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-kpi-sm text-ink-900">{centre}</span>{centreSub && <span className="text-caption text-ink-700">{centreSub}</span>}
        </div>
      </div>
      <table className="text-body"><tbody>{items.map(d => (
        <tr key={d.label}><td className="py-1 pr-2"><span className="block h-3 w-3 rounded-sm" style={{ background: d.color }} /></td>
          <td className="py-1 pr-6 text-ink-900">{d.label}</td><td className="tnum py-1 text-right font-semibold text-ink-900">{legendFmt(d.pct ?? d.value)}</td></tr>))}</tbody></table>
    </div>
  );
}

/** DS-105 progress ring */
export function ProgressRing({ value, max = 100, label, sub, size = 120, stroke = 12, color = C.c2, display }) {
  const r = (size - stroke) / 2; const c = 2 * Math.PI * r; const f = Math.max(0, Math.min(1, Math.abs(value) / max));
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} role="img" aria-label={`${label}: ${display ?? value}`}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#F1F5F9" strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeDasharray={c} strokeDashoffset={c * (1 - f)} strokeLinecap="round" />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-kpi-sm text-ink-900">{display ?? value}</span>
        {label && <span className="text-caption leading-tight text-ink-700">{label}</span>}
        {sub && <span className="text-caption text-ink-500">{sub}</span>}
      </div>
    </div>
  );
}

/** DS-106 stacked status bar. segments: [{ value, tone: 'success'|'warning'|'danger' }] */
export function StatusBar({ segments, label }) {
  const total = segments.reduce((a, s) => a + s.value, 0) || 1;
  const first = Math.round((segments[0]?.value / total) * 100);
  const color = { success: C.success, warning: C.warning, danger: C.danger, neutral: C.neutral };
  return (
    <div className="flex h-2 w-full gap-0.5 overflow-hidden rounded-pill bg-canvas-alt" role="img" aria-label={`${label}: ${first}% current`}>
      {segments.map((s, i) => s.value > 0 && (
        <div key={i} style={{ width: `${(s.value / total) * 100}%`, background: color[s.tone] }} className="h-full first:rounded-l-pill last:rounded-r-pill">
        </div>))}
    </div>
  );
}

export function Sparkline({ values, color = C.c1, width = 64, height = 24 }) {
  if (!values?.length) return null;
  const min = Math.min(...values), max = Math.max(...values), span = max - min || 1;
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * width},${height - ((v - min) / span) * (height - 2) - 1}`).join(' ');
  return <svg width={width} height={height} aria-hidden><polyline points={pts} fill="none" stroke={color} strokeWidth={1.5} /></svg>;
}
