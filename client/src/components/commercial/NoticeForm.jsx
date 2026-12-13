// New / edit price notice (COM-042). Lines: add products singly or by zone, new price per line or % to all.
import { useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2, Percent } from 'lucide-react';
import { Modal, Button, Field, Input, TextArea, Select, Checkbox, useToast, IconButton, cx } from '@/components/ui';
import { api } from '@/lib/api.js';
import { useApi, useReference } from '@/lib/hooks.js';
import { money, signed, num } from '@/lib/format.js';

const addDays = (d, n) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

/** notice: existing detail (edit draft / revise queried) or null (new). onSaved(detail). */
export function NoticeForm({ open, onClose, notice, onSaved, asAt }) {
  const qc = useQueryClient(); const toast = useToast(); const ref = useReference();
  const prices = useApi(['prices', 'picker'], '/prices', { pageSize: 200 }, { enabled: open });
  const products = prices.data?.items || [];
  const bySku = useMemo(() => Object.fromEntries(products.map(p => [p.sku, p])), [products]);
  const [f, setF] = useState({}); const [lines, setLines] = useState([]); const [errors, setErrors] = useState({});
  const [pick, setPick] = useState(''); const [zone, setZone] = useState(''); const [pctAll, setPctAll] = useState(''); const [busy, setBusy] = useState(null);
  const revising = notice?.status === 'queried';

  useEffect(() => {
    if (!open) return;
    setErrors({}); setPick(''); setZone(''); setPctAll('');
    setF(notice ? { title: notice.title, reason: notice.reason || '', effective: notice.effective, shortNotice: notice.shortNotice, shortNoticeNote: notice.shortNoticeNote || '' }
      : { title: '', reason: '', effective: addDays(asAt || new Date().toISOString().slice(0, 10), 60), shortNotice: false, shortNoticeNote: '' });
    setLines(notice ? notice.lines.map(l => ({ sku: l.sku, newPrice: String(l.newPrice?.amount ?? '') })) : []);
  }, [open, notice, asAt]);

  const set = (k, v) => setF(x => ({ ...x, [k]: v }));
  const add = skus => setLines(ls => [...ls, ...skus.filter(s => !ls.some(l => l.sku === s) && bySku[s]).map(s => ({ sku: s, newPrice: String(bySku[s].price?.amount ?? '') }))]);
  const applyPct = () => {
    const p = Number(pctAll); if (!Number.isFinite(p)) return;
    setLines(ls => ls.map(l => { const cur = bySku[l.sku]?.price?.amount; return cur == null ? l : { ...l, newPrice: (Math.round(cur * (1 + p / 100) * 100) / 100).toFixed(2) }; }));
  };

  const save = async (issue) => {
    const e = {};
    if (!f.title?.trim()) e.title = 'Enter a title.';
    if (!f.effective) e.effective = 'Enter the effective date.';
    if (issue && !lines.length) e.lines = 'Add at least one product.';
    if (lines.some(l => !(Number(l.newPrice) > 0))) e.lines = 'Every line needs a new price.';
    if (f.shortNotice && !f.shortNoticeNote?.trim()) e.shortNoticeNote = 'Add a note about the shorter notice agreed.';
    setErrors(e); if (Object.keys(e).length) return;
    const body = { title: f.title.trim(), reason: f.reason || null, effective: f.effective, shortNotice: !!f.shortNotice, shortNoticeNote: f.shortNoticeNote || null,
      lines: lines.map(l => ({ sku: l.sku, newPrice: Number(l.newPrice) })) };
    setBusy(issue ? 'issue' : 'save');
    try {
      let d;
      if (notice) {
        d = await api(`/price-notices/${notice.ref}`, { method: 'PATCH', body });
        if (issue) d = await api(`/price-notices/${notice.ref}/transitions`, { method: 'POST', body: { to: 'issued' } });
      } else d = await api('/price-notices', { method: 'POST', body: { ...body, issue } });
      qc.invalidateQueries({ queryKey: ['price-notices'] }); qc.invalidateQueries({ queryKey: ['commercial'] });
      toast(issue ? `${d.ref} issued to Circle K` : `${d.ref} saved as draft`);
      onSaved?.(d); onClose();
    } catch (err) {
      setErrors({ ...(err.fields || {}), _: err.message });
    } finally { setBusy(null); }
  };

  const zoneProducts = zone ? products.filter(p => (zone === 'unassigned' ? !p.zoneId : p.zoneId === zone)).map(p => p.sku) : [];
  return (
    <Modal open={open} onClose={onClose} width={880} title={notice ? (revising ? `Revise ${notice.ref}` : `Edit ${notice.ref}`) : 'New price notice'}
      footer={<>
        <Button variant="tertiary" onClick={onClose}>Cancel</Button>
        {!revising && <Button variant="secondary" loading={busy === 'save'} disabled={!!busy} onClick={() => save(false)}>Save draft</Button>}
        <Button loading={busy === 'issue'} disabled={!!busy} onClick={() => save(true)}>{revising ? 'Save revision and re-issue' : 'Issue to Circle K'}</Button>
      </>}>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Field label="Title" required error={errors.title} htmlFor="pn-title" className="md:col-span-2">
          <Input id="pn-title" value={f.title || ''} onChange={e => set('title', e.target.value)} invalid={!!errors.title} placeholder="e.g. Paper cup price adjustment – board index Q1 2027" />
        </Field>
        <Field label="Reason and basis" htmlFor="pn-reason" className="md:col-span-2" help="For example a raw-material index movement, with the index and period.">
          <TextArea id="pn-reason" rows={3} value={f.reason || ''} onChange={e => set('reason', e.target.value)} />
        </Field>
        <Field label="Effective date" required error={errors.effective} htmlFor="pn-eff">
          <Input id="pn-eff" type="date" value={f.effective || ''} onChange={e => set('effective', e.target.value)} invalid={!!errors.effective} />
        </Field>
        <div className="flex flex-col justify-end gap-2 pb-1">
          <Checkbox checked={f.shortNotice} onChange={v => set('shortNotice', v)} label="Shorter notice agreed with Circle K" />
        </div>
        {f.shortNotice && (
          <Field label="Shorter notice note" required error={errors.shortNoticeNote} htmlFor="pn-sn" className="md:col-span-2">
            <Input id="pn-sn" value={f.shortNoticeNote || ''} onChange={e => set('shortNoticeNote', e.target.value)} placeholder="Who agreed, when" />
          </Field>
        )}
      </div>

      <h3 className="mb-2 mt-6 text-subtitle text-ink-900">Lines</h3>
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-72"><Select label="Add product" value={pick} onChange={v => { setPick(''); if (v) add([v]); }} placeholder={prices.isLoading ? 'Loading…' : 'Choose a product'}
          options={products.filter(p => !lines.some(l => l.sku === p.sku)).map(p => ({ value: p.sku, label: `${p.sku} – ${p.name}` }))} /></div>
        <div className="w-56"><Select label="Add all in zone" value={zone} onChange={setZone} placeholder="Choose a zone"
          options={[...(ref?.zones || []).map(z => ({ value: z.id, label: z.name })), { value: 'unassigned', label: 'Reference range' }]} /></div>
        <Button variant="secondary" icon={Plus} disabled={!zoneProducts.length} onClick={() => { add(zoneProducts); setZone(''); }}>Add {zoneProducts.length || ''}</Button>
        <div className="ml-auto flex items-end gap-2">
          <Field label="Change all by %" htmlFor="pn-pct"><Input id="pn-pct" className="w-24" inputMode="decimal" value={pctAll} onChange={e => setPctAll(e.target.value)} placeholder="+3.5" /></Field>
          <Button variant="secondary" icon={Percent} disabled={!lines.length || pctAll === ''} onClick={applyPct}>Apply</Button>
        </div>
      </div>
      {errors.lines && <p className="mt-2 text-small text-danger-fg" role="alert">{errors.lines}</p>}
      <div className="mt-3 overflow-x-auto">
        <table className="w-full text-body">
          <thead><tr className="border-b border-line bg-blue-50 text-left text-caption font-semibold text-ink-900">
            <th className="h-9 px-3">SKU</th><th className="px-3">Product</th><th className="px-3 text-right">Current / case</th><th className="px-3 text-right">New / case (€)</th><th className="px-3 text-right">Change</th><th className="w-10" />
          </tr></thead>
          <tbody>
            {!lines.length && <tr><td colSpan={6} className="py-6 text-center text-ink-500">No products yet. Add products singly or by zone.</td></tr>}
            {lines.map((l, i) => {
              const p = bySku[l.sku]; const cur = p?.price?.amount; const nw = Number(l.newPrice);
              const ch = cur && nw > 0 ? ((nw - cur) / cur) * 100 : null;
              return (
                <tr key={l.sku} className="h-10 border-b border-line-soft">
                  <td className="px-3 font-semibold">{l.sku}</td><td className="px-3">{p?.name}</td>
                  <td className="tnum px-3 text-right">{money(p?.price) ?? 'To confirm'}</td>
                  <td className="px-3 text-right"><input aria-label={`New price for ${l.sku}`} className="field h-8 w-28 text-right" inputMode="decimal" value={l.newPrice}
                    onChange={e => setLines(ls => ls.map((x, j) => j === i ? { ...x, newPrice: e.target.value } : x))} /></td>
                  <td className={cx('tnum px-3 text-right font-semibold', ch > 0.05 ? 'text-danger-fg' : ch < -0.05 ? 'text-success-fg' : 'text-ink-700')}>{ch == null ? '–' : signed(ch, 1, '%')}</td>
                  <td><IconButton icon={Trash2} label={`Remove ${l.sku}`} size={32} onClick={() => setLines(ls => ls.filter((_, j) => j !== i))} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {lines.length > 0 && <p className="mt-2 text-caption text-ink-500">{num(lines.length)} products. Prices change only when the notice becomes effective; the price list then updates automatically.</p>}
      {errors._ && <p className="mt-3 text-small text-danger-fg" role="alert">{errors._}</p>}
    </Modal>
  );
}
