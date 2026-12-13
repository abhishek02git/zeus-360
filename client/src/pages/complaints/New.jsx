// New complaint (spec 4.12.2, CAP-010..024): three titled groups, photo upload, draft or submit, Critical alert modal.
import { useEffect, useId, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { PageHeader, Card, Button, Checkbox, Modal, useToast, Async, useLeaveGuard, cx } from '@/components/ui';
import { useReturnTo } from '@/lib/nav.js';
import { useApi, useReference } from '@/lib/hooks.js';
import { api } from '@/lib/api.js';
import { useAuth } from '@/lib/auth.jsx';
import { date } from '@/lib/format.js';
import { FInput, FSelect, FText } from '@/components/quality/form.jsx';
import { FilePicker, uploadFiles } from '@/components/quality/complaints.jsx';
import { linkTo } from '@/lib/links.js';

const SEVERITY = [
  { value: 'critical', label: 'Critical', help: 'Food safety risk, injury, or product unusable across a market' },
  { value: 'major', label: 'Major', help: 'Product not fit for use in several stores or a full delivery affected' },
  { value: 'minor', label: 'Minor', help: 'Isolated or cosmetic issue' },
];
const SEVERITY_HELP = 'Critical: food safety or injury · Major: several stores or a full delivery · Minor: isolated or cosmetic';

export default function New() {
  const opts = useApi('complaint-form-options', '/complaints/form-options');
  return (
    <>
      <PageHeader section="complaints" title="Raise a complaint" trail={[{ label: 'Raise a complaint' }]} />
      <AboutLine />
      <Async q={opts}>{o => <ComplaintForm o={o} />}</Async>
    </>
  );
}

/** "About ORD-…" line linking back to the record the form was opened from (rule 3.9.5). */
export function AboutLine() {
  const [sp] = useSearchParams();
  const ctx = [['order', 'Order', v => linkTo.order(v)], ['batch', 'Batch', v => linkTo.batch(v)],
    ['shipment', 'Shipment', v => linkTo.shipment(v)], ['sku', 'Product', v => linkTo.product(v)],
    ['test', 'Test result', v => `/testing/results?id=${encodeURIComponent(v)}`]].filter(([k]) => sp.get(k));
  if (!ctx.length) return null;
  return (
    <p className="-mt-3 mb-4 text-small text-ink-500">About {ctx.map(([k, label, to], i) => <span key={k}>{i > 0 && ', '}{label.toLowerCase()} <Link className="font-medium text-blue-600 hover:underline" to={to(sp.get(k))}>{k === 'test' ? `#${sp.get(k)}` : sp.get(k)}</Link></span>)}</p>
  );
}

function ComplaintForm({ o }) {
  const [sp] = useSearchParams();
  const ref = useReference();
  const { user } = useAuth();
  const navigate = useNavigate(); const toast = useToast(); const qc = useQueryClient();
  const today = ref?.asAt || new Date().toISOString().slice(0, 10);
  const preSku = sp.get('sku'); const preTest = sp.get('test');
  const [f, setF] = useState({
    sku: preSku || '', notListed: false, productText: '', market: o.markets.length === 1 ? o.markets[0].code : '', store: '', batchCode: sp.get('batch') || '',
    orderRef: sp.get('order') || '', type: sp.get('type') || '', severity: '', qty: '', qtyUnit: 'cases', noticed: today, description: '',
    outcomes: [], stockIsolated: '', contactName: '', contactPhone: '', shareWithCircleK: false,
  });
  const [init] = useState(() => JSON.stringify(f));
  const [files, setFiles] = useState([]);
  const guard = useLeaveGuard(JSON.stringify(f) !== init || files.length > 0);
  const returnTo = useReturnTo('/complaints');
  const [err, setErr] = useState({}); const [busy, setBusy] = useState(null);
  const [batchInfo, setBatchInfo] = useState(null);
  const [critical, setCritical] = useState(null);
  const s = k => v => setF(x => ({ ...x, [k]: v?.target ? v.target.value : v }));
  const productId = useId();

  // Pre-fill from a failed test (Raise CAPA, TST-023)
  const test = useApi(['test', preTest], `/tests/${preTest}`, undefined, { enabled: !!preTest });
  useEffect(() => {
    if (test.data && !f.description) setF(x => ({ ...x, severity: x.severity || 'major',
      description: `Internal finding from test result #${test.data.id}: ${test.data.testName} on ${test.data.sku} (${test.data.productName}) tested ${date(test.data.date)} at ${test.data.lab} – result ${test.data.result} against specification ${test.data.spec || 'n/a'}. Outcome: ${test.data.outcome}.` }));
  }, [test.data]); // eslint-disable-line react-hooks/exhaustive-deps

  // CAP-013 batch lookup
  const lookup = async code => {
    if (!code?.trim()) { setBatchInfo(null); return; }
    try { const r = await api('/batches/lookup', { query: { code: code.trim() } }); setBatchInfo({ ok: true, ...r.batch }); if (!f.sku && r.batch.sku) setF(x => ({ ...x, sku: r.batch.sku })); }
    catch { setBatchInfo({ ok: false }); }
  };
  useEffect(() => { if (f.batchCode) lookup(f.batchCode); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const product = o.products.find(p => p.sku === f.sku);
  const orders = useMemo(() => o.orders.filter(x => !f.market || x.market === f.market), [o.orders, f.market]);
  const types = o.types;
  const forcedCritical = f.type === 'food_safety';
  useEffect(() => { if (forcedCritical) setF(x => ({ ...x, severity: 'critical' })); }, [forcedCritical]);

  const validate = submit => {
    const e = {};
    if (!f.market) e.market = 'Choose a market';
    if (!f.type) e.type = 'Choose a type';
    if (!f.severity) e.severity = 'Choose a severity';
    if (!f.description.trim()) e.description = 'Describe the problem';
    if (submit) {
      if (!f.notListed && !f.sku) e.productId = 'Choose a product, or tick "Product not listed"';
      if (f.notListed && !f.productText.trim()) e.productText = 'Describe the product';
      if (f.description.trim().length < 20) e.description = 'Describe the problem in at least 20 characters';
      if (!f.noticed) e.noticed = 'Required'; else if (f.noticed > today) e.noticed = 'Cannot be in the future';
    }
    if (f.description.length > 4000) e.description = 'At most 4,000 characters';
    return e;
  };

  const save = async submit => {
    const e = validate(submit); setErr(e);
    if (Object.keys(e).length) { document.querySelector('[aria-invalid="true"], [role="alert"]')?.scrollIntoView({ block: 'center' }); return; }
    setBusy(submit ? 'submit' : 'draft');
    try {
      const body = { submit, market: f.market, type: f.type, severity: f.severity, description: f.description.trim(), noticed: f.noticed,
        ...(f.notListed ? { productText: f.productText.trim() } : { sku: f.sku || null }), store: f.store || null, batchCode: f.batchCode || null, orderRef: f.orderRef || null,
        qty: f.qty === '' ? null : +f.qty, qtyUnit: f.qty === '' ? null : f.qtyUnit, outcomes: f.outcomes, stockIsolated: f.stockIsolated || null,
        contactName: f.contactName || null, contactPhone: f.contactPhone || null, ...(f.type === 'internal_quality_finding' ? { shareWithCircleK: f.shareWithCircleK } : {}) };
      const c = await api('/complaints', { method: 'POST', body });
      if (files.length) {
        try { await uploadFiles(c.ref, files); } catch (x) { toast(`Complaint saved, but files were not attached: ${x.message}`, 'warning'); }
      }
      qc.invalidateQueries({ queryKey: ['complaints'] }); qc.invalidateQueries({ queryKey: ['complaints-overview'] });
      guard.release();
      if (submit && c.criticalAlert) { setCritical(c); return; }
      toast(submit ? `Complaint ${c.ref} submitted to Zeus` : `Draft ${c.ref} saved`);
      navigate(linkTo.complaint(c.ref), { replace: true });
    } catch (x) { setErr(x.fields || {}); toast(x.message, 'error'); } finally { setBusy(null); }
  };

  const Group = ({ n, title, children }) => (
    <Card as="fieldset" className="space-y-4">
      <legend className="sr-only">{title}</legend>
      <h2 className="text-section text-ink-900"><span className="mr-2 text-ink-500">{n}.</span>{title}</h2>
      {children}
    </Card>
  );

  return (
    <div className="max-w-[760px] space-y-4">
      {Group({ n: 1, title: 'What is affected', children: <>
        <div>
          <label className="label" htmlFor={productId}>Product</label>
          {!f.notListed ? <>
            <input id={productId} list={`${productId}-list`} className={cx('field', err.productId && '!border-danger-solid')} aria-invalid={!!err.productId || undefined}
              placeholder="Search by SKU or name" value={product ? `${product.sku} · ${product.name}` : f.sku}
              onChange={e => { const v = e.target.value; const m = o.products.find(p => `${p.sku} · ${p.name}` === v || p.sku.toLowerCase() === v.toLowerCase()); setF(x => ({ ...x, sku: m ? m.sku : v })); }} />
            <datalist id={`${productId}-list`}>{o.products.map(p => <option key={p.sku} value={`${p.sku} · ${p.name}`} />)}</datalist>
            {f.sku && !product && <p className="mt-1 text-small text-warning-fg">Choose a product from the list.</p>}
            {err.productId && <p className="mt-1 text-small text-danger-fg" role="alert">{err.productId}</p>}
          </> : <FInput label="" aria-label="Product description" error={err.productText} value={f.productText} onChange={s('productText')} placeholder="Describe the product" maxLength={200} />}
          <Checkbox className="mt-2" label="Product not listed" checked={f.notListed} onChange={v => setF(x => ({ ...x, notListed: v }))} />
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <FSelect label="Market" error={err.market} value={f.market} onChange={s('market')} disabled={o.markets.length === 1} placeholder="Choose a market" options={o.markets.map(m => ({ value: m.code, label: m.name }))} />
          <FInput label="Store / site or wholesaler" optional value={f.store} onChange={s('store')} maxLength={120} placeholder="Store number or name" />
          <div>
            <FInput label="Batch / lot code" optional help="Printed on the case label" value={f.batchCode} onChange={s('batchCode')} onBlur={e => lookup(e.target.value)} maxLength={40} />
            {batchInfo?.ok && <p className="mt-1 text-small text-ink-700">Batch found: produced {date(batchInfo.produced)} at {batchInfo.site} ({batchInfo.sku})</p>}
            {batchInfo && !batchInfo.ok && <p className="mt-1 text-small text-ink-500">No matching batch in your markets – the code will be checked by Zeus.</p>}
          </div>
          <FSelect label="Order or delivery reference" optional value={f.orderRef} onChange={s('orderRef')} placeholder={orders.length ? 'Choose an order' : 'No orders found'}
            options={orders.map(x => ({ value: x.ref, label: `${x.ref} · ${x.wholesaler || x.market} · ${date(x.orderDate)}` }))} />
        </div>
      </> })}

      {Group({ n: 2, title: 'What happened', children: <>
        <FSelect label="Type" error={err.type} value={f.type} onChange={s('type')} placeholder="Choose a type" options={types} />
        {f.type === 'internal_quality_finding' && <Checkbox label="Share with Circle K" checked={f.shareWithCircleK} onChange={v => setF(x => ({ ...x, shareWithCircleK: v }))} />}
        <fieldset>
          <legend className="label">Severity</legend>
          <div className="flex flex-wrap gap-x-6 gap-y-2" role="radiogroup">
            {SEVERITY.map(v => {
              const dis = forcedCritical && v.value !== 'critical';
              return (
                <label key={v.value} className={cx('inline-flex items-center gap-2 text-body text-ink-900', dis ? 'cursor-not-allowed text-ink-400' : 'cursor-pointer')}>
                  <input type="radio" name="severity" value={v.value} checked={f.severity === v.value} disabled={dis} onChange={() => setF(x => ({ ...x, severity: v.value }))} className="accent-blue-600" />{v.label}
                </label>);
            })}
          </div>
          {!err.severity && <p className="mt-1 text-small text-ink-500">{forcedCritical ? 'Food safety is always Critical.' : SEVERITY.find(v => v.value === f.severity)?.help || SEVERITY_HELP}</p>}
          {err.severity && <p className="mt-1 text-small text-danger-fg" role="alert">{err.severity}</p>}
        </fieldset>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <FInput label="Quantity affected" optional type="number" min={0} value={f.qty} onChange={s('qty')} />
          <FSelect label="Unit" value={f.qtyUnit} onChange={s('qtyUnit')} options={[{ value: 'units', label: 'Units' }, { value: 'cases', label: 'Cases' }, { value: 'pallets', label: 'Pallets' }]} />
          <FInput label="Date noticed" type="date" max={today} error={err.noticed} value={f.noticed} onChange={s('noticed')} />
        </div>
        <FText label="Description" error={err.description} rows={6} maxLength={4000} value={f.description} onChange={s('description')}
          help={`What did you find, where, and how was it noticed? (${f.description.length} / 4,000)`} />
        <FilePicker files={files} setFiles={setFiles} label={<>Photographs and files<span className="font-normal text-ink-500"> (optional)</span></>} help="Include a photo of the defect and of the case label. Up to 10 files: photos or PDF up to 20 MB, MP4 video up to 100 MB." />
      </> })}

      {Group({ n: 3, title: 'What you need', children: <>
        <fieldset>
          <legend className="label">Requested outcome<span className="font-normal text-ink-500"> (optional)</span></legend>
          <div className="flex flex-wrap gap-x-6 gap-y-2">
            {o.outcomes.map(x => <Checkbox key={x.value} label={x.label} checked={f.outcomes.includes(x.value)}
              onChange={v => setF(y => ({ ...y, outcomes: v ? [...y.outcomes, x.value] : y.outcomes.filter(z => z !== x.value) }))} />)}
          </div>
        </fieldset>
        <fieldset>
          <legend className="label">Product on hold?<span className="font-normal text-ink-500"> (optional)</span></legend>
          <div className="flex flex-col gap-2 md:flex-row md:gap-6">
            {[['isolated', 'Affected stock has been isolated'], ['in_use', 'Stock is still in use'], ['unknown', 'Not known']].map(([v, l]) => (
              <label key={v} className="inline-flex items-center gap-2 text-body"><input type="radio" name="hold" className="accent-blue-600" checked={f.stockIsolated === v} onChange={() => setF(x => ({ ...x, stockIsolated: v }))} />{l}</label>))}
          </div>
        </fieldset>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <FInput label="Contact name" optional value={f.contactName} onChange={s('contactName')} placeholder={`${user?.firstName} ${user?.lastName}`} help="Leave empty to use your own details" />
          <FInput label="Contact phone" optional type="tel" value={f.contactPhone} onChange={s('contactPhone')} placeholder={user?.phone || ''} />
        </div>
      </> })}

      <div className="flex flex-wrap justify-end gap-2 pb-6">
        <Button variant="ghost" onClick={() => guard.confirm(returnTo)}>Cancel</Button>
        <Button variant="secondary" loading={busy === 'draft'} onClick={() => save(false)}>Save draft</Button>
        <Button loading={busy === 'submit'} onClick={() => save(true)}>Submit complaint</Button>
      </div>

      {guard.dialog}
      {critical && (
        <Modal open onClose={() => navigate(linkTo.complaint(critical.ref), { replace: true })} title="Zeus QA has been alerted" width={520}
          footer={<Button onClick={() => navigate(linkTo.complaint(critical.ref), { replace: true })}>Open {critical.ref}</Button>}>
          <div>
            <div className="text-body text-ink-700">
              <p>Your Critical complaint <span className="font-semibold">{critical.ref}</span> has been sent to Zeus QA, the account manager and the Zeus administrator.</p>
              <p className="mt-2">For an urgent food-safety issue also call <span className="font-semibold">{o.emergencyPhone || 'the Zeus QA emergency line (number to confirm)'}</span>.</p>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
