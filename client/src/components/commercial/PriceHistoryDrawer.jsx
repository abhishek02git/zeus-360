// Price history drawer (COM-012): product summary, step chart, change table, 12-month volume and spend.
import { Link } from 'react-router-dom';
import { Drawer, RelatedPanel, DefList, ChartFrame, TrendLine, ComboChart, LegendKey, C, ProductArt, StatusBadge, TC } from '@/components/ui';
import { useApi } from '@/lib/hooks.js';
import { money, date, num, month, monthYear } from '@/lib/format.js';
import { ChangePct, eur } from './Section.jsx';
import { DrawerAsync } from '@/components/supply/common.jsx';
import { linkTo } from '@/lib/links.js';

export function PriceHistoryDrawer({ sku, onClose, steps }) {
  const q = useApi(['prices', 'history', sku], `/prices/${sku}/history`, undefined, { enabled: !!sku });
  return (
    <Drawer {...steps} open={!!sku} onClose={onClose} width={720} title={q.data ? `${q.data.product.sku} · ${q.data.product.name}` : sku} subtitle="Price history">
      {sku && <DrawerAsync q={q} onClose={onClose} noun="product" id={sku}>{d => <Body d={d} />}</DrawerAsync>}
    </Drawer>
  );
}

function Body({ d }) {
  const p = d.product;
  // Step series: each change holds until the next one, then today's price.
  const steps = [];
  d.history.forEach((h, i) => {
    if (i > 0) steps.push({ label: date(h.effective), price: d.history[i - 1].price?.amount });
    steps.push({ label: date(h.effective), price: h.price?.amount });
  });
  if (d.history.length) steps.push({ label: 'Today', price: p.price?.amount });
  const months = d.months.map(m => ({ label: month(m.month), cases: m.cases, spend: m.spend?.amount || 0, __fmt: { spend: v => money(v, { compact: true }), cases: v => `${num(v)} cases` } }));
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-4">
        <ProductArt product={{ ...p, art: p.art }} size={64} />
        <div className="min-w-0 flex-1">
          <DefList cols={2} rows={[
            ['Price per case', money(p.price)], ['Per 1,000 units', money(p.per1000)], ['Case quantity', num(p.caseQty)],
            ['Valid', p.validFrom ? `${date(p.validFrom)} – ${date(p.validTo)}` : null], ['Material', p.material], ['Basis', p.priceBasis],
          ]} />
        </div>
      </div>
      {d.pendingNotices.length > 0 && (
        <div className="rounded-md bg-blue-50 p-3 text-small text-ink-700">
          {d.pendingNotices.map(n => <p key={n.ref}>Pending: <Link className="font-semibold text-blue-600 hover:underline" to={linkTo.notice(n.ref)}>{n.ref}</Link> sets {money(n.newPrice)} from {date(n.effective)} <StatusBadge status={n.status} className="ml-1" /></p>)}
        </div>
      )}
      <ChartFrame title="Price over time" summary={`Price history of ${p.sku}`} data={steps} height={180}
        columns={[{ key: 'label', label: 'Date' }, { key: 'price', label: 'Price per case', fmt: v => money(v) }]}>
        <TrendLine data={steps} series={[{ key: 'price', name: 'Price per case', color: C.c1 }]} yFmt={v => `€${num(v, 0)}`} height={180} />
      </ChartFrame>
      <section>
        <h3 className="mb-2 text-subtitle text-ink-900">Changes</h3>
        <table className="w-full text-body">
          <thead><tr className="border-b border-line bg-blue-50 text-left text-caption font-semibold text-ink-900"><th className="h-9 px-3">Effective</th><th className="px-3 text-right">Price</th><th className="px-3 text-right">Change</th><th className="px-3">Reason</th><th className="px-3">Notice</th></tr></thead>
          <tbody>
            {!d.history.length && <tr><td colSpan={5} className="py-4 text-center text-ink-500">No price history recorded.</td></tr>}
            {[...d.history].reverse().map((h, i) => (
              <tr key={i} className="h-10 border-b border-line-soft last:border-0">
                <td className="px-3">{date(h.effective)}</td><td className="tnum px-3 text-right font-semibold">{money(h.price)}</td>
                <td className="px-3 text-right"><ChangePct value={h.changePct} /></td><td className="px-3 text-small text-ink-700"><TC value={h.reason} /></td>
                <td className="px-3">{h.noticeRef ? <Link className="text-blue-600 hover:underline" to={linkTo.notice(h.noticeRef)}>{h.noticeRef}</Link> : '–'}</td>
              </tr>))}
          </tbody>
        </table>
      </section>
      <ChartFrame title="Last 12 months" summary="Cases delivered and spend per month" data={months} height={180}
        legend={<LegendKey items={[{ label: 'Cases', color: C.c1 }, { label: 'Spend', color: C.c4, line: true }]} />}
        columns={[{ key: 'label', label: 'Month' }, { key: 'cases', label: 'Cases', fmt: v => num(v) }, { key: 'spend', label: 'Spend', fmt: v => money(v) }]}>
        <ComboChart data={months} height={180} series={[{ key: 'cases', name: 'Cases', type: 'bar', color: C.c1 }, { key: 'spend', name: 'Spend', type: 'line', color: C.c4, axis: 'right' }]}
          yFmt={v => num(v)} rightFmt={v => money(v, { compact: true })} />
      </ChartFrame>
      <p className="text-small text-ink-700">Last 12 months: <strong>{num(d.last12.cases)}</strong> cases · <strong>{num(d.last12.units)}</strong> units · <strong>{eur(d.last12.spend)}</strong> (your markets).</p>
      <RelatedPanel compact groups={[
        { key: 'product', label: 'Product', items: [{ to: linkTo.product(p.sku, 'pricing'), title: p.sku, sub: p.name }] },
        { key: 'notices', label: 'Price notices', items: [{ to: `/commercial/notices?sku=${encodeURIComponent(p.sku)}`, title: `Price notices for ${p.sku}` }] },
      ]} />
    </div>
  );
}
export { monthYear };
