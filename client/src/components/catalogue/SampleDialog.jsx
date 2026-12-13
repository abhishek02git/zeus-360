// CAT-070/071: Request a sample dialog (up to 5 products, delivery address pre-filled from the last request).
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { Modal, Button, Field, Input, TextArea, Select, ProductArt, IconButton, useToast } from '@/components/ui';
import { api } from '@/lib/api.js';
import { useReference } from '@/lib/hooks.js';

const QTY = ['10', '25', '50', '100'];

export function SampleDialog({ open, onClose, product }) {
  const ref = useReference(); const toast = useToast(); const qc = useQueryClient(); const navigate = useNavigate();
  const defaults = useQuery({ queryKey: ['sample-defaults'], queryFn: () => api('/samples/defaults'), enabled: open, staleTime: 0 });
  const productsQ = useQuery({ queryKey: ['products', { picker: 1 }], queryFn: () => api('/products', { query: { sort: 'name' } }), enabled: open, staleTime: 60_000 });
  const [items, setItems] = useState([]);
  const [form, setForm] = useState({ market: '', purpose: '', neededBy: '', notes: '', delivery: {} });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setItems(product ? [{ sku: product.sku, qty: '50', other: '' }] : [{ sku: '', qty: '50', other: '' }]);
    setErrors({});
  }, [open, product]);
  useEffect(() => {
    if (open && defaults.data) setForm({ market: defaults.data.market || '', purpose: '', neededBy: '', notes: '', delivery: { ...defaults.data.delivery } });
  }, [open, defaults.data]);

  const all = productsQ.data?.items || [];
  const bySku = useMemo(() => Object.fromEntries(all.map(p => [p.sku, p])), [all]);
  const max = defaults.data?.maxItems || 5;
  const setD = (k, v) => setForm(f => ({ ...f, delivery: { ...f.delivery, [k]: v } }));
  const err = k => errors[k];

  const submit = async () => {
    const body = {
      items: items.filter(i => i.sku).map(i => ({ sku: i.sku, qty: Number(i.qty === 'other' ? i.other : i.qty) })),
      market: form.market, purpose: form.purpose, neededBy: form.neededBy || null, notes: form.notes || null, delivery: form.delivery,
    };
    const local = {};
    if (!body.items.length) local.items = 'Add at least one product';
    items.forEach((i, n) => { if (i.qty === 'other' && !(Number(i.other) >= 1 && Number(i.other) <= 500)) local[`items.${n}.qty`] = 'Enter 1 to 500 units'; });
    if (Object.keys(local).length) { setErrors(local); return; }
    setBusy(true); setErrors({});
    try {
      const r = await api('/samples', { method: 'POST', body });
      qc.invalidateQueries({ queryKey: ['samples'] }); qc.invalidateQueries({ queryKey: ['sample-defaults'] });
      toast(`Sample request ${r.ref} submitted`, 'success', { label: 'View', onClick: () => navigate(`/catalogue/samples?id=${r.ref}`) });
      onClose();
    } catch (e) { setErrors(e.fields || { _: e.message }); }
    finally { setBusy(false); }
  };

  const markets = (ref?.markets || []).map(m => ({ value: m.code, label: m.name }));
  return (
    <Modal open={open} onClose={onClose} title="Request a sample" width={640} footer={<>
      <Button variant="tertiary" onClick={onClose}>Cancel</Button>
      <Button loading={busy} onClick={submit}>Submit request</Button></>}>
      {errors._ && <p className="mb-3 rounded-md bg-danger-bg px-3 py-2 text-small text-danger-fg" role="alert">{errors._}</p>}
      <div className="space-y-3">
        <p className="label mb-0">Products <span className="font-normal text-ink-500">(up to {max}; quantity in units, maximum 500)</span></p>
        {items.map((it, n) => {
          const p = bySku[it.sku];
          return (
            <div key={n} className="flex items-start gap-3 rounded-md border border-line p-2">
              <ProductArt product={p || {}} size={48} />
              <div className="grid min-w-0 flex-1 grid-cols-1 gap-2 sm:grid-cols-[1fr_140px]">
                {n === 0 && product ? (
                  <div className="min-w-0"><p className="truncate text-body font-semibold text-ink-900">{product.name}</p><p className="text-caption text-ink-500">SKU: {product.sku}</p></div>
                ) : (
                  <Field error={err(`items.${n}.sku`)} className="min-w-0">
                    <Select aria-label="Product" value={it.sku} placeholder="Choose a product…" onChange={v => setItems(x => x.map((y, i) => (i === n ? { ...y, sku: v } : y)))}
                      options={all.filter(o => o.sku === it.sku || !items.some(i => i.sku === o.sku)).map(o => ({ value: o.sku, label: `${o.name} · ${o.sku}` }))} />
                  </Field>
                )}
                <div className="flex gap-2">
                  <Select aria-label="Quantity" value={it.qty} onChange={v => setItems(x => x.map((y, i) => (i === n ? { ...y, qty: v } : y)))}
                    options={[...QTY.map(q => ({ value: q, label: `${q} units` })), { value: 'other', label: 'Other…' }]} />
                  {it.qty === 'other' && <Input aria-label="Units" type="number" min={1} max={500} value={it.other} className="w-20" invalid={!!err(`items.${n}.qty`)}
                    onChange={e => setItems(x => x.map((y, i) => (i === n ? { ...y, other: e.target.value } : y)))} />}
                </div>
                {err(`items.${n}.qty`) && <p className="text-small text-danger-fg sm:col-span-2">{err(`items.${n}.qty`)}</p>}
              </div>
              {items.length > 1 && <IconButton icon={Trash2} label="Remove product" size={32} onClick={() => setItems(x => x.filter((_, i) => i !== n))} />}
            </div>
          );
        })}
        {err('items') && <p className="text-small text-danger-fg">{err('items')}</p>}
        {items.length < max && <Button variant="tertiary" icon={Plus} onClick={() => setItems(x => [...x, { sku: '', qty: '50', other: '' }])}>Add another product</Button>}
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Market" required error={err('market')} htmlFor="smp-market"><Select id="smp-market" value={form.market} placeholder="Choose a market…" onChange={v => setForm(f => ({ ...f, market: v }))} options={markets} /></Field>
        <Field label="Purpose" required error={err('purpose')} htmlFor="smp-purpose"><Select id="smp-purpose" value={form.purpose} placeholder="Choose a purpose…" onChange={v => setForm(f => ({ ...f, purpose: v }))} options={defaults.data?.purposes || []} /></Field>
        <Field label="Needed by" help={defaults.data ? `Optional; at least 5 working days ahead (${defaults.data.minNeededBy} or later)` : 'Optional'} error={err('neededBy')} htmlFor="smp-needed">
          <Input id="smp-needed" type="date" min={defaults.data?.minNeededBy} value={form.neededBy} onChange={e => setForm(f => ({ ...f, neededBy: e.target.value }))} />
        </Field>
      </div>

      <fieldset className="mt-5 rounded-md border border-line p-3">
        <legend className="px-1 text-caption font-semibold text-ink-900">Deliver to</legend>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {[['contactName', 'Contact name'], ['company', 'Company'], ['address1', 'Address line 1'], ['address2', 'Address line 2', true], ['city', 'City'], ['postcode', 'Postcode'], ['country', 'Country'], ['phone', 'Phone']].map(([k, l, opt]) => (
            <Field key={k} label={l} required={!opt} error={err(`delivery.${k}`)} htmlFor={`smp-${k}`}>
              <Input id={`smp-${k}`} value={form.delivery[k] || ''} onChange={e => setD(k, e.target.value)} invalid={!!err(`delivery.${k}`)} autoComplete="off" />
            </Field>
          ))}
        </div>
      </fieldset>
      <Field className="mt-4" htmlFor="smp-notes" label="Notes" help={`${(form.notes || '').length} / 1,000 characters`} error={err('notes')}>
        <TextArea id="smp-notes" rows={3} maxLength={1000} value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} />
      </Field>
      <p className="mt-3 text-small text-ink-500">Samples are free of charge and normally dispatched within 5 working days of approval. The Zeus account manager is notified when you submit.</p>
    </Modal>
  );
}
