// Testing & Performance shared pieces: heat-retention curve (TST-003), result drawer (TST-021), result form (TST-022).
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Pencil, RotateCcw, MessageCircleQuestion, MessageSquareWarning } from 'lucide-react';
import {
  Drawer, Modal, Button, Async, RelatedPanel, DefList, ChartFrame, TrendLine, LegendKey, C, DocRow, Checkbox, useToast, StatusBadge, Segmented,
} from '@/components/ui';
import { useApi, useReference } from '@/lib/hooks.js';
import { api } from '@/lib/api.js';
import { useAuth } from '@/lib/auth.jsx';
import { num, date, bytes } from '@/lib/format.js';
import { ResultBadge } from './common.jsx';
import { DrawerAsync } from '@/components/supply/common.jsx';
import { linkTo } from '@/lib/links.js';
import { FInput, FSelect, FText } from './form.jsx';

const OUTCOME = { pass: 'pass', fail: 'fail', info: 'info' };
export const OutcomeBadge = ({ outcome }) => <ResultBadge status={OUTCOME[outcome] || outcome} />;

/** TST-003 heat retention curve: beverage, external wall and specification minimum. */
export function HeatCurve({ curve, height = 240, title = 'Heat retention curve' }) {
  if (!curve?.points?.length) return null;
  const data = curve.points.map(p => ({ label: `${p.min} min`, beverage: p.beverage, external: p.external, spec: p.spec ?? null }));
  const hasExt = data.some(d => d.external != null); const hasSpec = data.some(d => d.spec != null);
  return (
    <ChartFrame title={title} summary={`Beverage temperature from ${data[0].beverage} °C to ${data[data.length - 1].beverage} °C over ${curve.points[curve.points.length - 1].min} minutes`}
      data={data} height={height}
      legend={<LegendKey items={[{ label: 'Beverage (cup with lid)', color: C.c1, line: true }, hasExt && { label: 'External wall', color: C.c4, line: true }, hasSpec && { label: 'Specification minimum', color: C.neutral, dashed: true }].filter(Boolean)} />}
      columns={[{ key: 'label', label: 'Time' }, { key: 'beverage', label: 'Beverage °C', fmt: v => num(v, 1) }, hasExt && { key: 'external', label: 'External °C', fmt: v => v == null ? '–' : num(v, 1) }, hasSpec && { key: 'spec', label: 'Spec min °C' }].filter(Boolean)}>
      <TrendLine data={data} height={height} yFmt={v => `${num(v, 0)}°`} series={[
        { key: 'beverage', name: 'Beverage', color: C.c1 }, hasExt && { key: 'external', name: 'External wall', color: C.c4 }, hasSpec && { key: 'spec', name: 'Spec minimum', color: C.neutral, dashed: true },
      ].filter(Boolean)} />
    </ChartFrame>
  );
}

/** TST-021 result drawer (640 px). */
export function TestDrawer({ id, onClose, steps }) {
  const q = useApi(['test', id], `/tests/${id}`);
  const { can } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState(null);
  const t = q.data;
  return (
    <Drawer {...steps} open onClose={onClose} width={640} title={t ? `${t.testName} – ${t.sku}` : 'Test result'} subtitle={t?.productName}
      footer={t && <>
        <Button variant="tertiary" icon={MessageCircleQuestion} onClick={() => navigate(`/enquiries/new?category=quality&sku=${encodeURIComponent(t.sku)}&subject=${encodeURIComponent(`Test result: ${t.testName} – ${t.sku} (${date(t.date)})`)}`)}>Send an enquiry about this result</Button>
        {can('quality.edit') && t.outcome === 'fail' && can('complaints.raise') && <Button variant="secondary" icon={MessageSquareWarning}
          onClick={() => navigate(`/complaints/new?type=internal_quality_finding&sku=${t.sku}&test=${t.id}`)}>Raise CAPA</Button>}
        {can('quality.edit') && <Button variant="secondary" icon={RotateCcw} onClick={() => setForm({ retestOf: t })}>Add retest</Button>}
        {can('quality.edit') && <Button icon={Pencil} onClick={() => setForm({ test: t })}>Edit</Button>}
      </>}>
      <DrawerAsync q={q} onClose={onClose} noun="test result">{t => (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-3">
            <span className="tnum text-kpi text-ink-900">{t.result}</span><OutcomeBadge outcome={t.outcome} />
            {t.independent && <StatusBadge status="certified" label="Independent laboratory" tone="info" />}
            {!t.visibleToCustomer && <StatusBadge status="draft" label="Not published to Circle K" />}
          </div>
          <DefList cols={2} rows={[['Product', `${t.sku} · ${t.productName}`], ['Test', t.testName], ['Method / standard', t.method], ['Specification', t.spec],
            ['Test date', date(t.date)], ['Next due', date(t.nextDue)], ['Laboratory', t.lab], ['Accreditation', t.accreditation || '–'],
            ['Conditions', t.conditions || '–'], ['Retest interval', t.intervalMonths ? `${t.intervalMonths} months` : null], ['Recorded by', t.createdBy || '–']]} />
          {t.notes && <p className="rounded-md bg-canvas p-3 text-body text-ink-700">{t.notes}</p>}
          {t.series && <HeatCurve curve={t.series} height={220} />}
          {t.history.length > 1 && (
            <ChartFrame title="Previous results" summary="Results of the same test for this product over time" data={t.history} height={160}
              columns={[{ key: 'date', label: 'Date', fmt: date }, { key: 'result', label: 'Result' }, { key: 'outcome', label: 'Outcome' }, { key: 'lab', label: 'Laboratory' }]}>
              {t.history.some(h => h.value != null)
                ? <TrendLine data={t.history.map(h => ({ ...h, label: date(h.date) }))} height={160} series={[{ key: 'value', name: t.testName, color: C.c1 }]} />
                : <ul className="space-y-1">{t.history.map(h => <li key={h.id} className="flex justify-between text-small"><span>{date(h.date)} · {h.lab}</span><OutcomeBadge outcome={h.outcome} /></li>)}</ul>}
            </ChartFrame>
          )}
          <div>
            <h3 className="mb-1 text-subtitle text-ink-900">Report</h3>
            {t.document ? <DocRow doc={t.document} meta={t.document.status === 'pending' ? 'Pending approval' : undefined} /> : <p className="text-body text-ink-500">No report document linked.</p>}
          </div>
          <RelatedPanel compact groups={[
            { key: 'product', label: 'Product', items: [{ to: linkTo.product(t.sku, 'quality'), title: t.sku, sub: t.productName }] },
            t.document?.id && { key: 'documents', label: 'Documents', items: [{ to: linkTo.document(t.document.id), title: t.document.name || 'Test report' }] },
          ]} />
        </div>
      )}</DrawerAsync>
      {form && <TestForm {...form} onClose={() => setForm(null)} />}
    </Drawer>
  );
}

/** TST-022 add / edit test result (880 px). */
export function TestForm({ test, retestOf, onClose, onSaved }) {
  const ref = useReference();
  const opts = useApi('complaint-form-options', '/complaints/form-options');
  const base = test || retestOf || {};
  const [f, setF] = useState({
    sku: base.sku || '', testTypeId: base.testTypeId || '', method: base.method || '', value: test?.value ?? '', unit: base.unit || '',
    outcome: test?.outcome || '', specOp: base.specOp || '>=', specLimit: base.specLimit ?? '', testDate: test?.date || '', lab: base.lab || '',
    independent: base.independent ?? false, accreditation: base.accreditation || '', visible: test ? test.visibleToCustomer : !!base.independent, notes: test?.notes || '',
    conditions: base.conditions || '',
  });
  const [file, setFile] = useState(null);
  const [err, setErr] = useState({}); const [busy, setBusy] = useState(false);
  const qc = useQueryClient(); const toast = useToast();
  const types = ref?.testTypes || [];
  const type = types.find(t => t.id === f.testTypeId);
  const numeric = type ? !!type.numeric : true;
  const s = k => v => setF(x => ({ ...x, [k]: v?.target ? v.target.value : v }));
  const pickType = id => { const t = types.find(x => x.id === id); setF(x => ({ ...x, testTypeId: id, method: t?.method || x.method, unit: t?.unit || x.unit })); };
  const computed = numeric && f.value !== '' && f.specLimit !== '' ? (f.specOp === '>=' ? +f.value >= +f.specLimit : f.specOp === '<=' ? +f.value <= +f.specLimit : f.specOp === '>' ? +f.value > +f.specLimit : f.specOp === '<' ? +f.value < +f.specLimit : +f.value === +f.specLimit) ? 'pass' : 'fail' : null;
  const today = ref?.asAt || new Date().toISOString().slice(0, 10);

  const save = async () => {
    const e = {};
    if (!f.sku) e.sku = 'Required'; if (!f.testTypeId) e.testTypeId = 'Required'; if (!f.testDate) e.testDate = 'Required'; else if (f.testDate > today) e.testDate = 'Cannot be in the future';
    if (!f.lab.trim()) e.lab = 'Required'; if (!computed && !f.outcome) e.outcome = 'Choose an outcome';
    if (f.independent && !file && !test?.document) e.file = 'Attach the laboratory report for an independent test';
    setErr(e); if (Object.keys(e).length) return;
    setBusy(true);
    try {
      const data = { sku: f.sku, testTypeId: f.testTypeId, method: f.method || null, value: numeric && f.value !== '' ? +f.value : null, unit: numeric ? f.unit || null : null,
        specOp: numeric && f.specLimit !== '' ? f.specOp : null, specLimit: numeric && f.specLimit !== '' ? +f.specLimit : null, outcome: computed || f.outcome,
        testDate: f.testDate, lab: f.lab.trim(), independent: !!f.independent, accreditation: f.accreditation || null, visibleToCustomer: !!f.visible, notes: f.notes || null, conditions: f.conditions || null };
      let body = data;
      if (file) { body = new FormData(); body.append('data', JSON.stringify(data)); body.append('file', file); }
      const r = await api(test ? `/tests/${test.id}` : '/tests', { method: test ? 'PATCH' : 'POST', body });
      ['tests', 'test', 'testing-overview', 'test-matrix'].forEach(k => qc.invalidateQueries({ queryKey: [k] }));
      toast(r.outcome === 'fail' ? 'Saved. Fail recorded – Zeus QA and the account manager have been alerted.' : test ? 'Test result updated' : 'Test result added', r.outcome === 'fail' ? 'warning' : 'success');
      onSaved?.(r); onClose();
    } catch (x) { setErr(x.fields || {}); toast(x.message, 'error'); } finally { setBusy(false); }
  };

  return (
    <Modal open onClose={onClose} width={880} title={test ? 'Edit test result' : retestOf ? `Add retest – ${retestOf.testName}` : 'Add test result'}
      footer={<><Button variant="tertiary" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={save}>Save result</Button></>}>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <FSelect label="Product" required className="md:col-span-2" error={err.sku} value={f.sku} onChange={s('sku')} disabled={!!retestOf} placeholder="Choose a product"
          options={(opts.data?.products || []).map(p => ({ value: p.sku, label: `${p.sku} · ${p.name}` }))} />
        <FSelect label="Test type" required error={err.testTypeId} value={f.testTypeId} onChange={pickType} disabled={!!retestOf} placeholder="Choose a test" options={types.map(t => ({ value: t.id, label: t.name }))} />
        <FInput label="Method / standard" className="md:col-span-3" value={f.method} onChange={s('method')} />
        {numeric ? <>
          <FInput label={`Result value${f.unit ? ` (${f.unit})` : ''}`} type="number" step="any" value={f.value} onChange={s('value')} />
          <div className="grid grid-cols-[90px_1fr] gap-2">
            <FSelect label="Spec" value={f.specOp} onChange={s('specOp')} options={['>=', '<=', '>', '<', '='].map(o => ({ value: o, label: { '>=': '≥', '<=': '≤' }[o] || o }))} />
            <FInput label="Limit" type="number" step="any" value={f.specLimit} onChange={s('specLimit')} />
          </div>
          <div>
            {computed ? <><p className="label">Outcome</p><div className="flex h-9 items-center gap-2"><OutcomeBadge outcome={computed} /><span className="text-caption text-ink-500">calculated from value and specification</span></div></>
              : <FSelect label="Outcome" required error={err.outcome} value={f.outcome} onChange={s('outcome')} placeholder="Choose" options={[{ value: 'pass', label: 'Pass' }, { value: 'fail', label: 'Fail' }, { value: 'info', label: 'Information only' }]} />}
          </div>
        </> : (
          <div className="md:col-span-3"><p className="label">Outcome <span className="font-normal text-ink-500">(required)</span></p>
            <Segmented label="Outcome" value={f.outcome} onChange={s('outcome')} options={[{ value: 'pass', label: 'Pass' }, { value: 'fail', label: 'Fail' }, { value: 'info', label: 'Information only' }]} />
            {err.outcome && <p className="mt-1 text-small text-danger-fg" role="alert">{err.outcome}</p>}</div>
        )}
        <FInput label="Test date" required type="date" max={today} error={err.testDate} value={f.testDate} onChange={s('testDate')} />
        <FInput label="Laboratory" required error={err.lab} value={f.lab} onChange={s('lab')} />
        <FInput label="Accreditation reference" value={f.accreditation} onChange={s('accreditation')} />
        <FInput label="Conditions" className="md:col-span-3" value={f.conditions} onChange={s('conditions')} help="Temperature, fill volume, sample size" />
        <div className="flex flex-col gap-2 md:col-span-3">
          <Checkbox label="Independent laboratory" checked={f.independent} onChange={v => setF(x => ({ ...x, independent: v, visible: v ? true : x.visible }))} />
          <Checkbox label="Visible to Circle K" checked={f.visible} onChange={v => setF(x => ({ ...x, visible: v }))} />
        </div>
        <div className="md:col-span-3">
          <label className="label" htmlFor="test-report">Report file{f.independent ? <span className="font-normal text-ink-500"> (required for independent tests)</span> : ''}</label>
          <label className="flex cursor-pointer items-center gap-3 rounded-md border border-dashed border-ink-400 p-3 hover:bg-blue-50">
            <span className="text-body text-ink-700">{file ? `${file.name} · ${bytes(file.size)}` : test?.document ? `Current: ${test.document.name}` : 'Choose a PDF report'}</span>
            <input id="test-report" type="file" accept="application/pdf,image/png,image/jpeg" className="sr-only" onChange={e => setFile(e.target.files?.[0] || null)} />
          </label>
          {err.file && <p className="mt-1 text-small text-danger-fg" role="alert">{err.file}</p>}
          <p className="mt-1 text-caption text-ink-500">The report is filed in the Document Centre under Quality & Testing Reports, pending approval.</p>
        </div>
        <FText label="Notes" className="md:col-span-3" rows={2} value={f.notes} onChange={s('notes')} />
      </div>
    </Modal>
  );
}

