// CAT-052: Zeus edit drawer (fields of the current tab, split by technical / commercial permission) and change history.
import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Drawer, Button, Field, Input, Select, Checkbox, Timeline, Spinner, useToast } from '@/components/ui';
import { api } from '@/lib/api.js';

// tab → [apiField, label, value getter]
const TAB_FIELDS = {
  specifications: [
    ['name', 'Product name', p => p.name], ['application', 'Application', p => p.specs.application], ['categoryLabel', 'Category label', p => p.categoryLabel],
    ['material', 'Material', p => p.material], ['materialLong', 'Material (full description)', p => p.specs.materialLong], ['size', 'Size', p => p.specs.size],
    ['capacityMl', 'Capacity (ml)', p => p.specs.capacityMl], ['weightG', 'Weight (g)', p => p.specs.weightG], ['weightTol', 'Weight tolerance', p => p.specs.weightTol],
    ['diameterMm', 'Diameter (mm)', p => p.specs.diameterMm], ['widthMm', 'Width (mm)', p => p.specs.widthMm], ['lengthMm', 'Length (mm)', p => p.specs.lengthMm],
    ['heightMm', 'Height (mm)', p => p.specs.heightMm], ['gussetMm', 'Gusset (mm)', p => p.specs.gussetMm], ['dimTol', 'Dimension tolerance', p => p.specs.dimTol],
    ['colour', 'Colour', p => p.specs.colour], ['print', 'Print', p => p.specs.print], ['gsm', 'Board / paper weight (gsm)', p => p.specs.gsm],
    ['fits', 'Fits', p => p.specs.fits], ['use', 'Use', p => p.specs.use], ['notes', 'Additional notes', p => p.specs.notes],
  ],
  logistics: [
    ['gtin', 'Barcode (GTIN, unit)', p => p.logistics.gtin], ['caseGtin', 'Barcode (case, ITF-14)', p => p.logistics.caseGtin], ['caseQty', 'Case quantity', p => p.logistics.caseQty],
    ['unitsPerSleeve', 'Units per sleeve', p => p.logistics.unitsPerSleeve], ['caseLMm', 'Case length (mm)', p => p.logistics.caseLMm], ['caseWMm', 'Case width (mm)', p => p.logistics.caseWMm],
    ['caseHMm', 'Case height (mm)', p => p.logistics.caseHMm], ['caseWeightKg', 'Case gross weight (kg)', p => p.logistics.caseWeightKg], ['cbm', 'Pallet volume (CBM)', p => p.logistics.palletCbm],
    ['casesPerLayer', 'Cases per layer', p => p.logistics.casesPerLayer], ['layersPerPallet', 'Layers per pallet', p => p.logistics.layersPerPallet], ['palletCases', 'Cases per pallet', p => p.logistics.palletCases],
    ['palletType', 'Pallet type', p => p.logistics.palletType], ['hsCode', 'HS code', p => p.logistics.hsCode], ['leadTimeDays', 'Lead time (days)', p => p.logistics.leadTimeDays],
    ['moqCases', 'MOQ (cases)', p => p.logistics.moqCases], ['storage', 'Shelf life / storage', p => p.logistics.storage],
  ],
  pricing: [
    ['agreedPrice', 'Agreed price per case', p => p.pricing?.agreedPrice?.amount], ['priceBasis', 'Price basis', p => p.pricing?.basis],
    ['priceValidFrom', 'Valid from (YYYY-MM-DD)', p => p.pricing?.validFrom], ['priceValidTo', 'Valid to (YYYY-MM-DD)', p => p.pricing?.validTo],
  ],
  compliance: [
    ['recycledPct', 'Recycled content (%)', p => p.sustainability.recycledPct], ['recyclingStream', 'Recycling stream', p => p.sustainability.recyclingStream],
    ['ppwrStatus', 'PPWR status', p => p.sustainability.ppwrStatus], ['co2eKgPer1000', 'kg CO₂e per 1,000 units', p => p.sustainability.co2eKgPer1000],
  ],
};
const NONE = {};
// Provisional columns ↔ API fields for the "confirm" list.
const COL = { gtin: 'gtin', case_gtin: 'caseGtin', case_qty: 'caseQty', weight_g: 'weightG', price_minor: 'agreedPrice', cbm: 'cbm', pallet_cases: 'palletCases' };

export function EditDrawer({ open, onClose, p, tab }) {
  const qc = useQueryClient(); const toast = useToast();
  const meta = useQuery({ queryKey: ['product-editable'], queryFn: () => api('/products/meta/editable'), enabled: open, staleTime: 600_000 });
  const allowed = meta.data?.fields || NONE;
  const fields = useMemo(() => (TAB_FIELDS[tab] || []).filter(([k]) => allowed[k]), [tab, allowed]);
  const canStatus = !!allowed.status;
  const [vals, setVals] = useState({}); const [confirm, setConfirm] = useState([]); const [errors, setErrors] = useState({}); const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    setVals({ ...Object.fromEntries(fields.map(([k, , g]) => [k, g(p) ?? ''])), status: p.status }); setConfirm([]); setErrors({});
  }, [open, p, fields]);
  const prov = (p.provisionalFields || []).map(c => COL[c]).filter(k => k && allowed[k]);

  const save = async () => {
    const body = {};
    for (const [k, , g] of fields) { const before = g(p) ?? ''; if (String(vals[k] ?? '') !== String(before)) body[k] = vals[k] === '' ? null : vals[k]; }
    if (canStatus && vals.status !== p.status) body.status = vals.status;
    if (confirm.length) body.confirm = confirm;
    if (!Object.keys(body).length) { onClose(); return; }
    setBusy(true); setErrors({});
    try {
      const r = await api(`/products/${encodeURIComponent(p.sku)}`, { method: 'PATCH', body });
      qc.setQueryData(['product', p.sku], r); qc.invalidateQueries({ queryKey: ['products'] }); qc.invalidateQueries({ queryKey: ['product-history', p.sku] });
      toast('Product updated'); onClose();
    } catch (e) { setErrors(e.fields || { _: e.message }); }
    finally { setBusy(false); }
  };

  return (
    <Drawer open={open} onClose={onClose} title={`Edit ${p.name}`} subtitle={`${p.sku} · ${tab.replace(/^\w/, c => c.toUpperCase())} fields · changes are audit-logged`} footer={<>
      <Button variant="tertiary" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={save}>Save changes</Button></>}>
      {meta.isLoading ? <Spinner /> : (
        <div className="space-y-3">
          {errors._ && <p className="rounded-md bg-danger-bg px-3 py-2 text-small text-danger-fg" role="alert">{errors._}</p>}
          {canStatus && (
            <Field label="Product status" htmlFor="ed-status"><Select id="ed-status" value={vals.status} onChange={v => setVals(x => ({ ...x, status: v }))}
              options={[{ value: 'approved', label: 'Approved' }, { value: 'review_required', label: 'Review required' }, { value: 'in_development', label: 'In development' }, { value: 'discontinued', label: 'Discontinued' }]} /></Field>
          )}
          {fields.map(([k, label]) => (
            <Field key={k} label={label} htmlFor={`ed-${k}`} error={errors[k]}>
              <Input id={`ed-${k}`} value={vals[k] ?? ''} onChange={e => setVals(x => ({ ...x, [k]: e.target.value }))} invalid={!!errors[k]} />
            </Field>
          ))}
          {!fields.length && !canStatus && <p className="text-body text-ink-500">Your role cannot edit the fields on this tab. {tab === 'logistics' || tab === 'pricing' ? 'Logistics and pricing are edited by the Zeus account team.' : 'Specifications and compliance are edited by Zeus QA.'}</p>}
          {prov.length > 0 && (
            <fieldset className="rounded-md border border-line p-3">
              <legend className="px-1 text-caption font-semibold text-ink-900">Confirm provisional values</legend>
              {prov.map(k => <Checkbox key={k} className="mr-4" label={k} checked={confirm.includes(k)} onChange={c => setConfirm(x => (c ? [...x, k] : x.filter(y => y !== k)))} />)}
            </fieldset>
          )}
        </div>
      )}
    </Drawer>
  );
}

export function HistoryDrawer({ open, onClose, p }) {
  const q = useQuery({ queryKey: ['product-history', p.sku], queryFn: () => api(`/products/${encodeURIComponent(p.sku)}/history`), enabled: open });
  const events = (q.data || []).map(h => ({ at: h.at, user: h.user, title: h.summary, comment: h.after ? Object.entries(h.after).filter(([k]) => k !== 'provisional_fields').map(([k, v]) => `${k.replace(/_/g, ' ')}: ${h.before?.[k] ?? '–'} → ${v ?? '–'}`).join('\n') : null }));
  return (
    <Drawer open={open} onClose={onClose} title="Change history" subtitle={`${p.name} · ${p.sku}`}>
      {q.isLoading ? <Spinner /> : <Timeline events={events} empty="No changes recorded since the catalogue was loaded." />}
    </Drawer>
  );
}
