// Submit an idea (spec 4.11, NPD-020..027). Creates a project in stage Idea and opens it.
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { PageHeader, Card, Field, Input, TextArea, Select, Checkbox, Button, Chip, useToast, useLeaveGuard } from '@/components/ui';
import { useReturnTo } from '@/lib/nav.js';
import { useApi, useReference } from '@/lib/hooks.js';
import { useAuth } from '@/lib/auth.jsx';
import { api } from '@/lib/api.js';
import { bytes } from '@/lib/format.js';
import { BENEFITS } from '@/components/innovation/shared.jsx';
import { linkTo } from '@/lib/links.js';

const MAX_FILES = 5, MAX_BYTES = 20 * 1024 * 1024;
const ACCEPT = '.pdf,.png,.jpg,.jpeg,.webp,.docx,.xlsx,.pptx,.csv';

export default function New() {
  const ref = useReference(); const { user } = useAuth();
  const nav = useNavigate(); const toast = useToast(); const qc = useQueryClient();
  const products = useApi(['products', 'npd-picker'], '/products', { pageSize: 100 }, { retry: false });
  const productList = products.data?.items || [];
  const [f, setF] = useState({ title: '', problem: '', proposal: '', zoneId: '', products: [], benefits: [], markets: null });
  const [sku, setSku] = useState('');
  const [files, setFiles] = useState([]);
  const [errors, setErrors] = useState({}); const [busy, setBusy] = useState(false);
  const guard = useLeaveGuard(!!(f.title || f.problem || f.proposal || f.products.length || f.benefits.length || files.length));
  const returnTo = useReturnTo('/innovation');
  const markets = ref?.markets || [];
  const chosenMarkets = f.markets ?? markets.map(m => m.code);

  const addSku = () => { const s = sku.trim().toUpperCase(); if (s && !f.products.includes(s)) setF({ ...f, products: [...f.products, s] }); setSku(''); };
  const toggle = (key, v) => { const cur = key === 'markets' ? chosenMarkets : f[key]; setF({ ...f, [key]: cur.includes(v) ? cur.filter(x => x !== v) : [...cur, v] }); };
  const pickFiles = list => {
    const next = [...files, ...list].slice(0, MAX_FILES);
    const big = next.find(x => x.size > MAX_BYTES);
    if (big) { setErrors(e => ({ ...e, files: `${big.name} is larger than 20 MB.` })); return; }
    setErrors(e => ({ ...e, files: undefined })); setFiles(next);
  };

  const submit = async e => {
    e.preventDefault();
    const er = {};
    if (!f.title.trim()) er.title = 'Enter a title.';
    if (!f.problem.trim()) er.problem = 'Describe the problem or opportunity.';
    if (!f.benefits.length) er.benefits = 'Choose at least one expected benefit.';
    if (!chosenMarkets.length) er.markets = 'Choose at least one market.';
    setErrors(er); if (Object.keys(er).length) return;
    const meta = { title: f.title.trim(), problem: f.problem.trim(), proposal: f.proposal.trim() || null, zoneId: f.zoneId || null, products: f.products, benefits: f.benefits, markets: chosenMarkets };
    const body = new FormData(); body.append('meta', JSON.stringify(meta)); files.forEach(x => body.append('files', x));
    setBusy(true);
    try {
      const r = await api('/npd', { method: 'POST', body });
      qc.invalidateQueries({ queryKey: ['npd'] });
      toast(`Idea ${r.ref} submitted. Zeus will review it within 10 working days.`);
      guard.release();
      nav(linkTo.npd(r.ref), { replace: true });
    } catch (x) { setErrors(x.fields || { _: x.message }); toast(x.message, 'error'); } finally { setBusy(false); }
  };

  return (
    <>
      <PageHeader section="innovation" title="Submit an idea" trail={[{ label: 'Submit an idea' }]} />
      {guard.dialog}
      <Card className="max-w-[720px]">
        <form onSubmit={submit} noValidate className="space-y-5">
          <Field label="Title" required error={errors.title} htmlFor="npd-title" help={`${f.title.length}/120`}>
            <Input id="npd-title" maxLength={120} value={f.title} invalid={!!errors.title} onChange={e => setF({ ...f, title: e.target.value })} />
          </Field>
          <Field label="What is the problem or opportunity?" required error={errors.problem} htmlFor="npd-problem" help={`${f.problem.length}/2,000`}>
            <TextArea id="npd-problem" maxLength={2000} rows={5} value={f.problem} invalid={!!errors.problem} onChange={e => setF({ ...f, problem: e.target.value })} />
          </Field>
          <Field label="What do you suggest?" htmlFor="npd-proposal" help={`Optional · ${f.proposal.length}/2,000`}>
            <TextArea id="npd-proposal" maxLength={2000} rows={4} value={f.proposal} onChange={e => setF({ ...f, proposal: e.target.value })} />
          </Field>
          <div className="grid gap-4 md:grid-cols-2">
            <Select label="Store zone (optional)" value={f.zoneId} onChange={v => setF({ ...f, zoneId: v })} placeholder="Not zone-specific" options={(ref?.zones || []).map(z => ({ value: z.id, label: z.name }))} />
            <Field label="Products affected (optional)" htmlFor="npd-sku" error={errors.products}>
              <div className="flex gap-2">
                <Input id="npd-sku" list="npd-sku-list" value={sku} placeholder="SKU, e.g. CK-LID-08" onChange={e => setSku(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addSku(); } }} />
                <Button variant="secondary" onClick={addSku}>Add</Button>
              </div>
              <datalist id="npd-sku-list">{productList.map(x => <option key={x.sku} value={x.sku}>{x.name}</option>)}</datalist>
              {!!f.products.length && <div className="mt-2 flex flex-wrap gap-1.5">{f.products.map(s => <Chip key={s} onRemove={() => setF({ ...f, products: f.products.filter(x => x !== s) })}>{s}</Chip>)}</div>}
            </Field>
          </div>
          <fieldset>
            <legend className="label">Expected benefit <span className="font-normal text-ink-500">(required)</span></legend>
            <div className="flex flex-wrap gap-x-6 gap-y-2">{BENEFITS.map(b => <Checkbox key={b.value} label={b.label} checked={f.benefits.includes(b.value)} onChange={() => toggle('benefits', b.value)} />)}</div>
            {errors.benefits && <p className="mt-1 text-small text-danger-fg" role="alert">{errors.benefits}</p>}
          </fieldset>
          <fieldset>
            <legend className="label">Markets</legend>
            <div className="flex flex-wrap gap-x-6 gap-y-2">{markets.map(m => <Checkbox key={m.code} label={m.name} checked={chosenMarkets.includes(m.code)} onChange={() => toggle('markets', m.code)} disabled={markets.length === 1} />)}</div>
            <p className="mt-1 text-small text-ink-500">Defaults to your markets{user?.allMarkets ? ' (all)' : ''}.</p>
            {errors.markets && <p className="mt-1 text-small text-danger-fg" role="alert">{errors.markets}</p>}
          </fieldset>
          <Field label="Attachments" help="Up to 5 files, 20 MB each: images, PDF or Office files." error={errors.files}>
            <label className="flex cursor-pointer items-center justify-center gap-1 rounded-md border border-dashed border-line px-4 py-5 text-body text-ink-700 hover:border-ink-400"
              onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); pickFiles([...e.dataTransfer.files]); }}>
              Drop files here or <span className="font-medium text-blue-600">browse</span>
              <input type="file" multiple accept={ACCEPT} className="sr-only" onChange={e => { pickFiles([...e.target.files]); e.target.value = ''; }} disabled={files.length >= MAX_FILES} />
            </label>
            {!!files.length && <ul className="mt-2 space-y-1">{files.map((x, i) => (
              <li key={i} className="flex items-center justify-between rounded bg-canvas px-3 py-1.5 text-small"><span className="truncate">{x.name} · {bytes(x.size)}</span>
                <button type="button" aria-label={`Remove ${x.name}`} className="rounded p-1 hover:bg-canvas-alt" onClick={() => setFiles(files.filter((_, j) => j !== i))}><X size={14} /></button></li>))}</ul>}
          </Field>
          {errors._ && <p className="text-small text-danger-fg" role="alert">{errors._}</p>}
          <div className="flex justify-end gap-3 border-t border-line pt-4">
            <Button variant="tertiary" onClick={() => guard.confirm(returnTo)}>Cancel</Button>
            <Button type="submit" loading={busy}>Submit idea</Button>
          </div>
        </form>
      </Card>
    </>
  );
}
