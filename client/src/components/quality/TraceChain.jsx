// Zeus Trace chain (MFG-032): Raw material → Production → QC release → Shipment → Warehouse → Market.
// A node without data is drawn in outline with "Not recorded".
import { cx } from '@/components/ui';
import { date, num } from '@/lib/format.js';

export function TraceChain({ trace, product }) {
  const t = trace || {};
  const ships = t.shipments || [];
  const firstShip = ships[0];
  const nodes = [
    { label: 'Raw material', ok: !!t.rawMaterial, lines: t.rawMaterial ? [t.rawMaterial.material || product?.material, t.rawMaterial.lot && `Lot ${t.rawMaterial.lot}`, t.rawMaterial.claim].filter(Boolean) : [] },
    { label: 'Production', ok: !!t.production?.date, date: t.production?.date, lines: [t.production?.site, [t.production?.line && `Line ${t.production.line}`, t.production?.shift && `Shift ${t.production.shift}`].filter(Boolean).join(' · ')].filter(Boolean) },
    { label: 'QC release', ok: !!t.qcRelease && (t.qcRelease.result !== 'released' || !!t.qcRelease.date), date: t.qcRelease?.date, warn: t.qcRelease && t.qcRelease.result !== 'released',
      lines: t.qcRelease ? [t.qcRelease.result === 'released' ? 'Released' : t.qcRelease.result === 'on_hold' ? 'On hold' : 'Rejected', t.qcRelease.inspector].filter(Boolean) : [] },
    { label: 'Shipment', ok: ships.length > 0, date: firstShip?.departed, lines: ships.length ? [`${ships.length} shipment${ships.length > 1 ? 's' : ''}`, firstShip?.ref + (ships.length > 1 ? ' …' : '')] : [] },
    { label: 'Warehouse', ok: (t.warehouses || []).length > 0, date: t.warehouses?.[0]?.receiptDate, lines: (t.warehouses || []).slice(0, 2).map(w => `${w.name} · ${num(w.cases)} cs`) },
    { label: 'Market', ok: (t.markets || []).length > 0, date: t.markets?.[0]?.delivered,
      lines: (t.markets || []).length ? [(t.markets || []).map(m => m.marketName).filter((v, i, a) => a.indexOf(v) === i).join(', '), `${num(t.markets.reduce((a, m) => a + m.cases, 0))} cases delivered`] : [] },
  ];
  return (
    <ol className="flex flex-col gap-3 md:flex-row md:items-start md:gap-0" aria-label="Zeus Trace chain">
      {nodes.map((n, i) => (
        <li key={n.label} className="flex flex-1 items-start">
          <div className="flex flex-1 flex-col items-center text-center">
            <span className={cx('h-3 w-3 rounded-pill border-2', !n.ok ? 'border-ink-400 bg-surface' : n.warn ? 'border-warning-solid bg-warning-solid' : 'border-ink-900 bg-ink-900')} aria-hidden />
            <span className="mt-2 text-small font-semibold text-ink-900">{n.label}</span>
            <span className="text-caption text-ink-500">{n.ok ? (date(n.date) || ' ') : 'Not recorded'}</span>
            {n.ok && n.lines.map((l, j) => <span key={j} className="max-w-[160px] text-caption text-ink-700">{l}</span>)}
          </div>
          {i < nodes.length - 1 && <span className="mt-1.5 hidden h-px w-6 shrink-0 bg-line md:block" aria-hidden />}
        </li>
      ))}
    </ol>
  );
}
