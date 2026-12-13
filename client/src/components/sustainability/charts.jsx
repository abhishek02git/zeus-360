// Sustainability charts: material mix donut (SUS-002), environmental trend (SUS-003), circularity flow (SUS-006).
import { Link } from 'react-router-dom';
import { C, ChartFrame, ComboChart, Segmented } from '@/components/ui';
import { num, month, monthYear } from '@/lib/format.js';

export const GROUP_COLOR = { paper_board: C.c2, plastic: C.c1, compostable: C.c3, wood: C.c5, other: C.c4 };

/** Material mix as a sorted bar list (SUS-002): one row per material group, click → Product profile filtered. */
export function MaterialMix({ mix }) {
  const segs = [...(mix?.segments || [])].sort((a, b) => b.tonnes - a.tonnes);
  if (!segs.length) return <ChartFrame data={[]} height={160} />;
  const max = Math.max(1, ...segs.map(s => s.tonnes));
  return (
    <ul className="space-y-1" aria-label={`Packaging material mix: ${segs.map(s => `${s.label} ${num(s.pct, 0)}%`).join(', ')}`}>
      {segs.map(s => (
        <li key={s.id}>
          <Link to={`/sustainability/products?materialGroup=${s.id}`} title={`${s.label}: ${num(s.tonnes, 0)} t`}
            className="grid grid-cols-[minmax(0,1fr)_40px] items-center gap-x-3 rounded px-1 py-1 hover:bg-canvas">
            <span className="truncate text-small text-ink-900">{s.label}</span>
            <span className="tnum row-span-2 text-right text-small font-medium text-ink-900">{num(s.pct, 0)}%</span>
            <span className="mt-1 h-1.5 rounded-pill bg-canvas-alt"><span className="block h-full rounded-pill bg-chart-1" style={{ width: `${(s.tonnes / max) * 100}%` }} /></span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Packaging weight and CO2e as two small single-axis charts. mode: 'rolling' | 'monthly'. */
export function TrendChart({ trend, mode, onMode, height = 180 }) {
  const rolling = mode !== 'monthly';
  const data = (trend || []).map(t => ({
    label: t.partial && !rolling ? `${month(t.month)} (to date)` : month(t.month), month: t.month, weight: rolling ? t.rollingWeightT : t.weightT, co2e: rolling ? t.rollingCo2eT : t.co2eT, partial: t.partial,
  }));
  const fmtT = v => (v == null ? '–' : `${num(v, 0)} t`);
  return (
    <ChartFrame title="Weight and CO₂e" data={data} height={height + 24}
      summary={`Packaging weight and CO2e by month (${rolling ? 'rolling 12-month totals' : 'monthly'})`}
      actions={<Segmented label="Series" value={rolling ? 'rolling' : 'monthly'} onChange={onMode}
        options={[{ value: 'rolling', label: 'Rolling 12 months' }, { value: 'monthly', label: 'Monthly' }]} />}
      columns={[{ key: 'month', label: 'Month', fmt: monthYear }, { key: 'weight', label: 'Weight (t)', fmt: v => num(v, 0) }, { key: 'co2e', label: 'CO₂e (t)', fmt: v => num(v, 0) },
        { key: 'partial', label: 'Note', fmt: v => (v ? 'to latest delivery' : '') }]}>
      <div className="grid h-full grid-cols-1 gap-6 md:grid-cols-2">
        <div className="min-w-0">
          <p className="mb-1 text-caption text-ink-500">Packaging weight, tonnes</p>
          <ComboChart data={data} height={height} barSize={12} yFmt={v => num(v, 0)}
            series={[{ key: 'weight', name: 'Packaging weight', type: 'bar', color: C.c1, fmt: fmtT }]} />
        </div>
        <div className="min-w-0">
          <p className="mb-1 text-caption text-ink-500">CO₂e, tonnes</p>
          <ComboChart data={data} height={height} barSize={12} yFmt={v => num(v, 0)}
            series={[{ key: 'co2e', name: 'CO₂e', type: 'bar', color: C.c6, fmt: fmtT }]} />
        </div>
      </div>
    </ChartFrame>
  );
}

const STEPS = [
  { key: 'design', title: 'Design for recycling', linkLabel: 'Product profile', to: '/sustainability/products',
    text: 'Mono-material where possible, water-based inks, aqueous barrier instead of PE on hot cups.' },
  { key: 'optimise', title: 'Optimise material and weight', linkLabel: 'Weight initiatives', to: '/sustainability/initiatives?area=Weight+reduction',
    text: 'Every specification is reviewed for weight; cup and tray lightweighting drives the reduction above.' },
  { key: 'use', title: 'Reduce waste in use', linkLabel: 'Initiatives', to: '/sustainability/initiatives',
    text: 'Right-sized packs and case quantities reduce over-ordering and store waste.' },
  { key: 'recycle', title: 'Recycle through local systems', linkLabel: 'EPR by country', to: '/compliance/epr',
    text: 'Placed on the market under national EPR schemes; recycling stream shown per product.' },
  { key: 'loop', title: 'Close the loop', linkLabel: 'Recycled-content initiatives', to: '/sustainability/initiatives?area=Recycled+content',
    text: 'Food-grade rPET in lids and cold cups, recycled kraft in bags.' },
];

/** Circularity & End-of-Life (SUS-006): five numbered steps, one line each; the step title links to the evidence. */
export function Circularity() {
  return (
    <ol>
      {STEPS.map((s, i) => (
        <li key={s.key} className="flex items-baseline gap-3 border-b border-line-soft py-2 last:border-0">
          <span className="tnum w-3 shrink-0 text-small text-ink-500">{i + 1}</span>
          <div className="min-w-0 flex-1">
            <Link to={s.to} className="text-body font-medium text-ink-900 hover:text-blue-600">{s.title}</Link>
            <p className="text-small text-ink-500">{s.text}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}
