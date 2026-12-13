// New reorder request (spec SUP-021..029, WF-201/202). Query: market, sku (prefill a line), from=<ref> (copy lines),
// edit=<ref> (continue your own draft).
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2, TriangleAlert } from 'lucide-react';
import {
  PageHeader, useLeaveGuard, Card, Field, Input, TextArea, Select, Checkbox, Button, Modal, useToast, SectionHeader, DefList, Skeleton, cx,
} from '@/components/ui';
import { useApi, useReference } from '@/lib/hooks.js';
import { useAuth } from '@/lib/auth.jsx';
import { api } from '@/lib/api.js';
import { num, money, date } from '@/lib/format.js';
import { CoverBadge, days } from '@/components/supply/common.jsx';
import { useReturnTo } from '@/lib/nav.js';
import { linkTo } from '@/lib/links.js';

export default function OrderNew() {
  const [sp] = useSearchParams();
  const ref = useReference();
  const from = sp.get('from') || sp.get('edit');
  const src = useApi(['order', from], `/orders/${from}`, undefined, { enabled: !!from });
  const markets = ref?.markets || [];
  if (!ref || (from && src.isLoading)) return <Skeleton className="h-96" />;
  const initial = {
    market: src.data?.market || sp.get('market') || (markets.length === 1 ? markets[0].code : ''),
    wholesalerId: src.data?.wholesalerId ? String(src.data.wholesalerId) : '',
    lines: src.data ? src.data.lines.map(l => ({ sku: l.sku, cases: String(l.casesConfirmed ?? l.cases) })) : sp.get('sku') ? [{ sku: sp.get('sku'), cases: '' }] : [{ sku: '', cases: '' }],
    poNumber: sp.get('edit') ? src.data?.poNumber || '' : '', notes: sp.get('edit') ? src.data?.notes || '' : '',
    requestedDate: sp.get('edit') ? src.data?.requestedDate || '' : '', urgent: sp.get('edit') ? !!src.data?.urgent : false,
    deliveryAddress: sp.get('edit') ? src.data?.deliveryAddress || '' : '',
  };
  return <Form initial={initial} markets={markets} editRef={sp.get('edit')} copiedFrom={sp.get('from')} />;
}

function Form({ initial, markets, editRef, copiedFrom }) {
  const [f, setF] = useState(initial);
  const [errors, setErrors] = useState({});
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(null);
  const toast = useToast(); const navigate = useNavigate(); const qc = useQueryClient();
  // Dirty = the user typed or chose something (prefills by the form itself do not count).
  const [touched, setTouched] = useState(false);
  const guard = useLeaveGuard(touched);
  const returnTo = useReturnTo(editRef ? linkTo.order(editRef) : '/supply-chain/orders');
  const { can } = useAuth(); const commercial = can('commercial.view');
  const opt = useApi(['order-form', f.market], '/orders/form-options', { market: f.market }, { enabled: !!f.market });
  const o = opt.data;
  const set = patch => setF(x => ({ ...x, ...patch }));

  // wholesaler pre-select and default address (SUP-022, SUP-026)
  useEffect(() => {
    if (!o) return;
    const ws = o.wholesalers;
    let wid = f.wholesalerId;
    if (!ws.find(w => String(w.id) === wid)) wid = ws.length === 1 ? String(ws[0].id) : '';
    const w = ws.find(x => String(x.id) === wid);
    set({ wholesalerId: wid, deliveryAddress: f.deliveryAddress || (w ? `${w.name}, Goods-in, ${w.address}` : '') });
    // drop copied lines for products not orderable in this market (WF-214)
    const known = new Set(o.products.map(p => p.sku));
    const dropped = f.lines.filter(l => l.sku && !known.has(l.sku));
    if (dropped.length) { toast(`${dropped.map(l => l.sku).join(', ')} not available and removed`, 'warning'); set({ lines: f.lines.filter(l => !l.sku || known.has(l.sku)) }); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [o]);

  const bySku = useMemo(() => Object.fromEntries((o?.products || []).map(p => [p.sku, p])), [o]);
  const lead = Math.max(0, ...f.lines.map(l => bySku[l.sku]?.leadTimeDays || 0));
  const earliest = lead ? addDays(o?.today, lead) : o?.defaultEarliest;
  const early = f.requestedDate && earliest && f.requestedDate < earliest;
  const summary = useMemo(() => {
    let cases = 0, pallets = 0, cbm = 0, value = 0, priceMissing = false;
    for (const l of f.lines) {
      const p = bySku[l.sku]; const c = Number(l.cases) || 0; if (!p || !c) continue;
      cases += c; const pal = p.palletCases ? c / p.palletCases : 0; pallets += pal; cbm += pal * (p.cbmPerPallet || 0);
      if (p.pricePerCase) value += c * p.pricePerCase.amount; else priceMissing = true;
    }
    return { cases, pallets: Math.ceil(pallets), cbm, value, priceMissing };
  }, [f.lines, bySku]);

  const save = async submit => {
    setBusy(submit ? 'submit' : 'draft'); setErrors({});
    const body = { market: f.market, wholesalerId: Number(f.wholesalerId) || undefined, requestedDate: f.requestedDate || null, urgent: f.urgent,
      poNumber: f.poNumber || null, deliveryAddress: f.deliveryAddress || null, notes: f.notes || null,
      lines: f.lines.filter(l => l.sku).map(l => ({ sku: l.sku, cases: Number(l.cases) })), submit };
    try {
      const r = await api(editRef ? `/orders/${editRef}` : '/orders', { method: editRef ? 'PATCH' : 'POST', body });
      qc.invalidateQueries({ queryKey: ['orders'] });
      toast(submit ? `Reorder request ${r.ref} submitted` : `Draft ${r.ref} saved`);
      guard.release();
      navigate(linkTo.order(r.ref), { replace: true });
    } catch (e) { setErrors({ ...(e.fields || {}), _: e.message }); setConfirm(false); } finally { setBusy(null); }
  };
  const lineErr = (i, k) => errors[`lines.${i}.${k}`];

  return (
    <>
      <PageHeader section="supply_chain" title={editRef ? `Edit draft ${editRef}` : 'New reorder request'}
        description={copiedFrom ? <>About <Link to={linkTo.order(copiedFrom)} className="font-medium text-blue-600 hover:underline">{copiedFrom}</Link> · lines copied from this order</> : undefined}
        trail={editRef ? [{ label: 'Orders', to: '/supply-chain/orders' }, { label: editRef, to: linkTo.order(editRef) }, { label: 'Edit draft' }]
          : [{ label: 'Orders', to: '/supply-chain/orders' }, { label: 'New reorder request' }]} />
      {guard.dialog}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,880px)_320px]">
        <Card>
          <form onSubmit={e => { e.preventDefault(); setConfirm(true); }} onChange={() => setTouched(true)} noValidate className="space-y-5">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <Field label="Market" required error={errors.market} htmlFor="mkt">
                <Select id="mkt" value={f.market} onChange={v => set({ market: v, wholesalerId: '', deliveryAddress: '' })} placeholder="Choose a market" options={markets.map(m => ({ value: m.code, label: m.name }))} disabled={markets.length === 1} />
              </Field>
              <Field label="Wholesaler" required error={errors.wholesalerId} htmlFor="ws">
                <Select id="ws" value={f.wholesalerId} onChange={v => { const w = o?.wholesalers.find(x => String(x.id) === v); set({ wholesalerId: v, deliveryAddress: w ? `${w.name}, Goods-in, ${w.address}` : '' }); }}
                  placeholder="Choose a wholesaler" options={(o?.wholesalers || []).map(w => ({ value: String(w.id), label: w.name }))} disabled={!o} />
              </Field>
              <Field label="Requested delivery date" required error={errors.requestedDate} htmlFor="rd"
                help={earliest ? `Earliest standard delivery: ${date(earliest)}${lead ? ` (lead time ${lead} days)` : ''}` : undefined}>
                <Input id="rd" type="date" min={o?.today} value={f.requestedDate} onChange={e => set({ requestedDate: e.target.value })} invalid={!!errors.requestedDate} />
              </Field>
              <Field label="PO number" error={errors.poNumber} htmlFor="po"><Input id="po" maxLength={40} value={f.poNumber} onChange={e => set({ poNumber: e.target.value })} /></Field>
            </div>
            {early && (
              <div className="rounded-md border border-warning-solid px-4 py-3">
                <p className="text-small text-ink-900">                  Earliest standard delivery is {date(earliest)}. For urgent supply add a note; Zeus will confirm what is possible.</p>
                <Checkbox className="mt-2" checked={f.urgent} onChange={v => set({ urgent: v })} label="This is urgent" />
              </div>
            )}

            <div>
              <SectionHeader title="Lines" />
              {errors.lines && <p className="mb-2 text-small text-danger-fg" role="alert">{errors.lines}</p>}
              <div className="space-y-3">
                {f.lines.map((l, i) => {
                  const p = bySku[l.sku]; const c = Number(l.cases) || 0;
                  const warn = p && c ? [p.moqCases && c < p.moqCases && `Below the minimum order of ${p.moqCases} cases.`,
                    p.palletCases && c % p.palletCases !== 0 && `A full pallet is ${p.palletCases} cases.`].filter(Boolean) : [];
                  return (
                    <div key={i} className="grid grid-cols-[minmax(0,1fr)_120px_36px] items-start gap-3 border-b border-line-soft pb-3 last:border-0">
                      <Field error={lineErr(i, 'sku')}>
                        <Select aria-label={`Product, line ${i + 1}`} value={l.sku} onChange={v => set({ lines: f.lines.map((x, j) => (j === i ? { ...x, sku: v } : x)) })}
                          placeholder={o ? 'Choose a product' : 'Choose a market first'} disabled={!o}
                          options={(o?.products || []).map(pp => ({ value: pp.sku, label: `${pp.sku} · ${pp.name}`, disabled: pp.sku !== l.sku && f.lines.some(x => x.sku === pp.sku) }))} />
                        {p && <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-caption text-ink-500">
                          <span>Stock {p.stockCases == null ? '–' : `${num(p.stockCases)} cases`}</span><span>Cover {days(p.daysCover)}</span>
                          {p.coverStatus && <CoverBadge status={p.coverStatus} dot />}<span>{num(p.caseQty)} per case</span>
                          {commercial && p.pricePerCase && <span>{money(p.pricePerCase)} per case</span>}</p>}
                      </Field>
                      <Field error={lineErr(i, 'cases')}>
                        <Input type="number" min={1} step={1} aria-label={`Cases, line ${i + 1}`} placeholder="Cases" value={l.cases} invalid={!!lineErr(i, 'cases')}
                          onChange={e => set({ lines: f.lines.map((x, j) => (j === i ? { ...x, cases: e.target.value } : x)) })} />
                        {warn.map(w => <p key={w} className="mt-1 text-caption text-warning-fg">{w}</p>)}
                      </Field>
                      <button type="button" className="mt-1 rounded p-1.5 text-ink-500 hover:bg-canvas disabled:opacity-40" aria-label={`Remove line ${i + 1}`} disabled={f.lines.length === 1}
                        onClick={() => set({ lines: f.lines.filter((_, j) => j !== i) })}><Trash2 size={16} /></button>
                    </div>
                  );
                })}
              </div>
              <Button className="mt-2" variant="tertiary" icon={Plus} onClick={() => set({ lines: [...f.lines, { sku: '', cases: '' }] })} disabled={!o}>Add line</Button>
            </div>

            <Field label="Delivery address" htmlFor="addr" help="Pre-filled from the wholesaler; change it if needed."><TextArea id="addr" rows={2} value={f.deliveryAddress} onChange={e => set({ deliveryAddress: e.target.value })} /></Field>
            <Field label="Notes" htmlFor="notes" error={errors.notes} help={`${2000 - (f.notes || '').length} characters left`}><TextArea id="notes" rows={3} maxLength={2000} value={f.notes} onChange={e => set({ notes: e.target.value })} /></Field>

            {errors._ && <p className="text-small text-danger-fg" role="alert">{errors._}</p>}
            <div className="flex flex-wrap justify-end gap-3 border-t border-line pt-4">
              <Button variant="tertiary" onClick={() => guard.confirm(returnTo)}>Cancel</Button>
              <Button variant="secondary" loading={busy === 'draft'} onClick={() => save(false)} disabled={!f.market}>Save draft</Button>
              <Button type="submit" disabled={!f.market}>Submit request</Button>
            </div>
          </form>
        </Card>
        <Summary s={summary} commercial={commercial} />
      </div>
      <Modal open={confirm} onClose={() => setConfirm(false)} title="Submit reorder request" width={520}
        footer={<><Button variant="tertiary" onClick={() => setConfirm(false)}>Back</Button><Button loading={busy === 'submit'} onClick={() => save(true)}>Submit request</Button></>}>
        <p className="text-body text-ink-700">Zeus will confirm quantities and the delivery date, usually within one working day.</p>
        <DefList className="mt-3" rows={[['Market', o?.market], ['Wholesaler', o?.wholesalers.find(w => String(w.id) === f.wholesalerId)?.name], ['Requested delivery', date(f.requestedDate)],
          ['Lines', num(f.lines.filter(l => l.sku).length)], ['Cases', num(summary.cases)], ['Pallets', num(summary.pallets)], f.urgent && ['Urgent', 'Yes']]} />
      </Modal>
    </>
  );
}

function Summary({ s, commercial }) {
  return (
    <Card className={cx('h-fit xl:sticky xl:top-20')}>
      <SectionHeader title="Summary" />
      <DefList rows={[['Total cases', num(s.cases)], ['Pallets (rounded up)', num(s.pallets)], ['Volume', `${num(s.cbm, 1)} m³`],
        commercial && ['Total value', s.cases ? (s.priceMissing ? null : money(s.value)) : '–']]} />
      <p className="mt-3 text-caption text-ink-500">Values use the current agreed price per case. Zeus confirms the final order.</p>
    </Card>
  );
}

function addDays(d, n) { if (!d) return null; const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); }
