// Product–regulation record drawer (REG-021): status, basis, evidence, review history, edit for regulations.edit.
import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { MessageCircleQuestion, Pencil } from 'lucide-react';
import { Drawer, Async, StatusBadge, DefList, DocRow, Timeline, Button, Field, Select, Input, TextArea, useToast, TC, RelatedPanel } from '@/components/ui';
import { useApi } from '@/lib/hooks.js';
import { api } from '@/lib/api.js';
import { date } from '@/lib/format.js';
import { PR_OPTIONS, PR_LABEL, cellTone, cellText } from './Section.jsx';
import { linkTo } from '@/lib/links.js';

/** value = "SKU:code" (from the URL), onClose clears it. */
export function RecordDrawer({ value, onClose }) {
  const [sku, code] = (value || '').split(':');
  const q = useApi(['compliance-record', sku, code], `/compliance/matrix/${encodeURIComponent(sku)}/${encodeURIComponent(code)}`, undefined, { enabled: !!value });
  const [editing, setEditing] = useState(false);
  useEffect(() => setEditing(false), [value]);
  const d = q.data;
  return (
    <Drawer open={!!value} onClose={onClose} width={600} title={d ? `${d.product.sku} · ${d.regulation.code}` : 'Product–regulation record'}
      subtitle={d ? `${d.product.name} — ${d.regulation.name}` : undefined}
      footer={d && !editing && (<>
        <Button variant="secondary" icon={MessageCircleQuestion} to={`/enquiries/new?sku=${encodeURIComponent(d.product.sku)}&regulation=${encodeURIComponent(d.regulation.code)}&subject=${encodeURIComponent(`${d.regulation.code} – ${d.product.sku}`)}`}>Send an enquiry</Button>
        {d.canEdit && <Button icon={Pencil} onClick={() => setEditing(true)}>Change status</Button>}
      </>)}>
      <Async q={q}>{data => editing ? <EditForm data={data} onDone={() => setEditing(false)} /> : <View data={data} />}</Async>
    </Drawer>
  );
}

function View({ data }) {
  const r = data.record;
  return (
    <div className="space-y-6">
      <section>
        <h3 className="mb-2 text-subtitle text-ink-900">Status</h3>
        {r ? <StatusBadge tone={cellTone(r)} label={cellText(r)} /> : <p className="text-body text-ink-500">No record for this product.</p>}
        {r && <Fields rows={[
          ['Basis', r.basis],
          ['Evidence document', r.documentName],
          ['Evidence expiry', r.expiry ? date(r.expiry) : (r.documentId ? 'No expiry' : null)],
          ['Last reviewed', r.reviewedAt ? `${date(r.reviewedAt)}${r.reviewedBy ? ` by ${r.reviewedBy}` : ''}` : null],
          ['Next review', r.nextReview ? `${date(r.nextReview)}${r.reviewDue ? ' (review due)' : ''}` : null],
          ['Source', r.source === 'check' ? 'Derived from the product evidence check' : 'Product–regulation record'],
        ]} />}
      </section>
      <section>
        <h3 className="mb-2 text-subtitle text-ink-900">Evidence documents</h3>
        {data.evidence.length ? data.evidence.map(d => <DocRow key={d.id} doc={d} meta={<StatusBadge status={d.displayStatus} dot />} />)
          : <p className="text-body text-ink-500">No evidence documents of this type are linked to the product.</p>}
      </section>
      <section>
        <h3 className="mb-2 text-subtitle text-ink-900">Review history</h3>
        <Timeline events={data.history} empty="No changes recorded yet." />
      </section>
      <RelatedPanel compact groups={[
        { key: 'product', label: 'Product', items: [{ to: `${linkTo.product(data.product.sku)}?tab=compliance`, title: data.product.sku, sub: data.product.name }] },
        { key: 'regulation', label: 'Regulation', items: [{ to: linkTo.regulation(data.regulation.slug || data.regulation.code), title: data.regulation.code, sub: data.regulation.name }] },
      ]} />
    </div>
  );
}

function Fields({ rows }) {
  return (
    <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3">
      {rows.filter(([, v]) => v != null && v !== '').map(([k, v]) => (
        <div key={k} className={k === 'Basis' || k === 'Evidence document' ? 'col-span-2' : ''}>
          <dt className="text-small text-ink-500">{k}</dt><dd className="mt-0.5 text-body text-ink-900">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function EditForm({ data, onDone }) {
  const r = data.record || {};
  const valid = data.evidence.filter(e => e.valid);
  const [f, setF] = useState({ status: r.status || 'compliant', basis: r.basis || '', documentId: r.documentId ? String(r.documentId) : '', nextReview: r.nextReview || '', reason: '' });
  const [err, setErr] = useState({}); const [busy, setBusy] = useState(false);
  const qc = useQueryClient(); const toast = useToast();
  const set = (k, v) => setF(x => ({ ...x, [k]: v }));
  const save = async () => {
    setBusy(true); setErr({});
    try {
      await api(`/products/${encodeURIComponent(data.product.sku)}/regulations/${encodeURIComponent(data.regulation.slug)}`, { method: 'PUT',
        body: { status: f.status, basis: f.basis || null, documentId: f.documentId ? Number(f.documentId) : null, nextReview: f.nextReview || null, reason: f.reason } });
      qc.invalidateQueries({ queryKey: ['compliance-record'] }); qc.invalidateQueries({ queryKey: ['compliance-matrix'] });
      qc.invalidateQueries({ queryKey: ['regulation'] }); qc.invalidateQueries({ queryKey: ['compliance-overview'] });
      toast(`${data.product.sku} ${data.regulation.code} set to ${PR_LABEL[f.status]}`); onDone();
    } catch (e) { setErr(e.fields || { _: e.message }); } finally { setBusy(false); }
  };
  return (
    <div className="space-y-4">
      <Select label="Status" value={f.status} onChange={v => set('status', v)} options={PR_OPTIONS} />
      <Field label="Basis" required={f.status === 'not_applicable'} error={err.basis} htmlFor="rec-basis"
        help={f.status === 'not_applicable' ? 'For example "Out of scope".' : 'What the status rests on.'}>
        <Input id="rec-basis" value={f.basis} onChange={e => set('basis', e.target.value)} />
      </Field>
      <Field label="Evidence document" help={f.status === 'compliant' ? 'Compliant needs an Approved, unexpired document.' : undefined} htmlFor="rec-doc">
        <Select id="rec-doc" value={f.documentId} onChange={v => set('documentId', v)} placeholder={valid.length ? 'Latest valid document' : 'None available'}
          options={valid.map(d => ({ value: String(d.id), label: `${d.name}${d.version ? ` (v${d.version})` : ''}` }))} />
      </Field>
      <Field label="Next review" help="Defaults to 12 months from today." error={err.nextReview} htmlFor="rec-next">
        <Input id="rec-next" type="date" value={f.nextReview} onChange={e => set('nextReview', e.target.value)} />
      </Field>
      <Field label="Reason for change" required error={err.reason} htmlFor="rec-reason">
        <TextArea id="rec-reason" rows={3} value={f.reason} onChange={e => set('reason', e.target.value)} />
      </Field>
      {(err._ || err.status) && <p className="text-small text-danger-fg" role="alert"><TC value={err._ || err.status} /></p>}
      <div className="flex justify-end gap-3">
        <Button variant="tertiary" onClick={onDone}>Cancel</Button>
        <Button loading={busy} onClick={save}>Save</Button>
      </div>
    </div>
  );
}
