// Complaint detail (spec 4.12.3, CAP-030..038): stepper + SLA, details, investigation, CAPA plan (accept / request changes),
// actions, outcome, conversation with Zeus-only internal notes, side panel with people, dates, links and history.
import { useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { MessageSquareWarning, Printer, Plus, Pencil, Send } from 'lucide-react';
import {
  PageHeader, Grid, Col, Card, Modal, SectionHeader, RecordAsync, RelatedCard, DataTable, Button, EmptyState, Timeline, ThreadMessage, Checkbox, TextArea, useToast, cx,
} from '@/components/ui';
import { useApi } from '@/lib/hooks.js';
import { api } from '@/lib/api.js';
import { useAuth } from '@/lib/auth.jsx';
import { num, date, dateTime, money } from '@/lib/format.js';
import { COMPLAINT_LABEL } from '@/components/quality/common.jsx';
import { ComplaintStepper, SlaStrip, TransitionDialog, AttachmentGallery, ActionForm, AttachLink, Facts, uploadFiles } from '@/components/quality/complaints.jsx';
import { FInput, FSelect, FText } from '@/components/quality/form.jsx';
import { AskAboutButton } from '@/components/assistant/Panel.jsx';
import { linkTo } from '@/lib/links.js';

const OUTCOME_LABEL = { replacement: 'Replacement', credit: 'Credit', investigation: 'Investigation and report', information: 'Information only' };
const HOLD = { isolated: 'Affected stock has been isolated', in_use: 'Stock is still in use', unknown: 'Not known' };
const ACTION_STATUS = { open: 'Open', in_progress: 'In progress', done: 'Done', verified: 'Verified', na: 'Not applicable', overdue: 'Overdue' };
const KIND = { correction: 'Correction', corrective: 'Corrective', preventive: 'Preventive' };
const METHOD = { '5_whys': '5 Whys', fishbone: 'Fishbone', other: 'Other' };

export default function Detail() {
  const { ref } = useParams();
  const q = useApi(['complaint', ref], `/complaints/${ref}`);
  const qc = useQueryClient();
  const [t, setT] = useState(null);
  const refresh = data => { if (data) qc.setQueryData(['complaint', ref, undefined], data); qc.invalidateQueries({ queryKey: ['complaint', ref] }); qc.invalidateQueries({ queryKey: ['complaints'] }); qc.invalidateQueries({ queryKey: ['complaints-overview'] }); };
  return (
    <RecordAsync q={q} section="complaints" list={{ to: '/complaints', label: 'Complaints' }} noun="Complaint" id={ref}>{c => (
      <>
        <PageHeader section="complaints" title={`${c.ref} · ${c.title}`} trail={[{ label: c.ref }]}
          description={<span className="flex flex-wrap items-center gap-x-2 text-ink-500">
            <span className={cx(c.severity === 'critical' ? 'font-medium text-danger-fg' : 'text-ink-900')}>{SEV_LABEL[c.severity] || c.severity}</span><Dot />
            <span className="text-ink-900">{COMPLAINT_LABEL[c.status] || c.status}</span><Dot />
            {c.internal && <><span>{c.sharedWithCircleK ? 'Internal finding, shared' : 'Internal finding, Zeus only'}</span><Dot /></>}
            <span>Raised by {c.raisedBy?.name}{c.raisedAt ? `, ${dateTime(c.raisedAt)}` : ' (draft)'}</span>
            {c.raisedAt && <><Dot /><span>{c.ageDays} days open</span></>}
            {c.reopenCount > 0 && <><Dot /><span>Reopened {c.reopenCount === 1 ? 'once' : `${c.reopenCount} times`}</span></>}</span>}
          actions={<>
            <AskAboutButton entity="complaint" refId={c.ref} label={c.title} />
            <Button variant="ghost" icon={Printer} onClick={() => window.print()}>Print</Button>
            {c.allowedTransitions.map(x => <Button key={x.to + x.label} variant={x.variant === 'danger' ? 'danger' : x.variant === 'secondary' ? 'secondary' : 'primary'} onClick={() => setT(x)}>{x.label}</Button>)}
          </>} />

        <Card className="mb-4">
          <ComplaintStepper c={c} />
          <SlaStrip sla={c.sla} />
          {c.nextAction?.text && c.nextAction.text !== '—' && <p className="mt-2 text-small text-ink-500">Next: <span className="font-semibold text-ink-900">{c.nextAction.text}</span></p>}
        </Card>

        <Grid>
          <Col span={8} className="space-y-4">
            <Details c={c} />
            <Investigation c={c} onSaved={refresh} />
            <CapaPlan c={c} />
            {['verifying', 'closed'].includes(c.status) || c.outcome?.effectiveness ? <Outcome c={c} onSaved={refresh} /> : null}
            <Conversation c={c} onSaved={refresh} />
          </Col>
          <Col span={4} className="space-y-4">
            <Side c={c} />
          </Col>
        </Grid>
        {t && <TransitionDialog c={c} t={t} onClose={() => setT(null)} onDone={refresh} />}
      </>
    )}</RecordAsync>
  );
}

function Details({ c }) {
  return (
    <Card>
      <SectionHeader title="Details" />
      <Facts cols={3} rows={[
        ['Product', c.product ? <Link className="text-blue-600 hover:underline" to={linkTo.product(c.product.sku)}>{c.product.sku}<span className="block text-small text-ink-500">{c.product.name}</span></Link> : c.productText || null],
        ['Market', c.marketName], ['Type', c.typeLabel],
        ['Store / site', c.store],
        ['Batch / lot', c.batch ? <><Link className="text-blue-600 hover:underline" to={linkTo.batch(c.batch.batch)}>{c.batch.batch}</Link>
          <span className="block text-small text-ink-500">Produced {date(c.batch.produced)}</span></> : c.batchCode],
        ['Order', c.order ? <Link className="text-blue-600 hover:underline" to={linkTo.order(c.order.ref)}>{c.order.ref}</Link> : null],
        ['Quantity affected', c.qty != null ? `${num(c.qty)} ${c.qtyUnit || ''}` : null], ['Date noticed', date(c.noticed)],
        ['Product on hold?', HOLD[c.stockIsolated]],
        ['Requested outcome', c.outcomesRequested?.length ? c.outcomesRequested.map(o => OUTCOME_LABEL[o] || o).join(', ') : null],
        ['Contact', [c.contactName || c.raisedBy?.name, c.contactPhone].filter(Boolean).join(' · ')],
        ['Description', c.description, { wide: true }],
        c.attachments?.length > 0 && ['Photographs and files', <AttachmentGallery key="f" files={c.attachments} />, { wide: true }],
      ]} />
    </Card>
  );
}

function Investigation({ c, onSaved }) {
  const inv = c.investigation || {};
  const opts = useApi('complaint-form-options', '/complaints/form-options', undefined, { enabled: !!c.permissions.investigate });
  const [edit, setEdit] = useState(false);
  const [f, setF] = useState(null);
  const toast = useToast(); const [busy, setBusy] = useState(false);
  const canEdit = c.permissions.investigate && ['acknowledged', 'investigating'].includes(c.status);
  const start = () => { setF({ containment: inv.containment || '', rootCauseCategory: inv.rootCauseCategory || '', rootCause: inv.rootCause || '', method: inv.method || '', analysis: inv.analysis || '', conclusion: inv.conclusion || '' }); setEdit(true); };
  const s = k => v => setF(x => ({ ...x, [k]: v?.target ? v.target.value : v }));
  const save = async () => {
    setBusy(true);
    try { const r = await api(`/complaints/${c.ref}`, { method: 'PATCH', body: { ...Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v || null])), expectedUpdatedAt: c.updatedAt } }); onSaved(r); setEdit(false); toast('Investigation saved'); }
    catch (x) { toast(x.message, 'error'); } finally { setBusy(false); }
  };
  if (['draft', 'new'].includes(c.status) && !inv.containment) return null;
  return (
    <Card>
      <SectionHeader title="Investigation" sub={inv.shared ? `Shared with Circle K ${date(inv.sharedAt)}` : c.permissions.investigate ? 'Not yet shared with Circle K' : null}
        actions={canEdit && !edit && <Button size="sm" variant="secondary" icon={Pencil} onClick={start}>Edit</Button>} />
      {edit ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <FText label="Containment action" className="md:col-span-2" rows={2} value={f.containment} onChange={s('containment')} />
          <FSelect label="Root cause category" value={f.rootCauseCategory} onChange={s('rootCauseCategory')} placeholder="Choose" options={opts.data?.rootCauses || []} />
          <FSelect label="Method" value={f.method} onChange={s('method')} placeholder="Choose" options={Object.entries(METHOD).map(([value, label]) => ({ value, label }))} />
          <FText label="Root cause" className="md:col-span-2" rows={2} value={f.rootCause} onChange={s('rootCause')} />
          <FText label="Analysis" className="md:col-span-2" rows={4} value={f.analysis} onChange={s('analysis')} help="5 Whys or fishbone notes; attach supporting files in the conversation" />
          <FSelect label="Conclusion" value={f.conclusion} onChange={s('conclusion')} placeholder="Not concluded" options={opts.data?.conclusions || []} />
          <div className="flex items-end justify-end gap-2"><Button variant="tertiary" onClick={() => setEdit(false)}>Cancel</Button><Button loading={busy} onClick={save}>Save</Button></div>
        </div>
      ) : (inv.shared || c.permissions.investigate) ? (
        <Facts cols={3} rows={[['Containment', inv.containment, { wide: true }], ['Root cause', inv.rootCause, { wide: true }],
          ['Analysis', inv.analysis, { wide: true }], ['Root cause category', inv.rootCauseLabel], ['Method', METHOD[inv.method]], ['Conclusion', inv.conclusionLabel]]} />
      ) : (
        <>{inv.containment && <Facts cols={1} rows={[['Containment', inv.containment]]} />}<p className="mt-2 text-body text-ink-500">Zeus is investigating. The findings appear here when they are shared with Circle K.</p></>
      )}
    </Card>
  );
}

function CapaPlan({ c }) {
  const [form, setForm] = useState(null);
  const [evidenceFor, setEvidenceFor] = useState(null);
  if (['draft', 'new'].includes(c.status) && !c.actions.length) return null;
  const decision = c.capaDecision?.text;
  return (
    <Card>
      <SectionHeader title="CAPA plan" count={c.actions.length} countTone="neutral" sub={decision ? `Circle K decision: ${decision}` : null}
        actions={c.permissions.manageActions && <Button size="sm" variant="secondary" icon={Plus} onClick={() => setForm({})}>Add action</Button>} />
      <DataTable compact data={c.actions} onRow={c.permissions.manageActions ? r => setForm(r) : undefined} columns={[
        { key: 'kind', label: 'Type', render: r => KIND[r.kind] },
        { key: 'description', label: 'Description', wrap: true, width: '50%', render: r => <span className="block min-w-[240px]">{r.description}{r.naReason && <span className="block text-caption text-ink-500">N/A: {r.naReason}</span>}</span> },
        { key: 'owner', label: 'Owner', render: r => r.owner ? <span>{r.owner.name}<span className="block text-caption text-ink-500">{r.owner.org === 'zeus' ? 'Zeus' : 'Circle K'}</span></span> : '–' },
        { key: 'due', label: 'Due', render: r => date(r.due) },
        { key: 'status', label: 'Status', render: r => (
          <span>
            <span className={cx(r.displayStatus === 'overdue' && 'font-medium text-danger-fg')}>{ACTION_STATUS[r.displayStatus] || r.displayStatus}</span>
            {r.doneAt && <span className="block text-caption text-ink-500">Done {date(r.doneAt)}</span>}
            {r.evidence.length > 0 && <button type="button" className="block text-caption text-blue-600 hover:underline" onClick={e => { e.stopPropagation(); setEvidenceFor(r); }}>{r.evidence.length} file{r.evidence.length > 1 ? 's' : ''}</button>}
          </span>) },
      ]} empty={<EmptyState compact title="No actions yet" />} />
      {form && <ActionForm c={c} action={form.id ? form : null} onClose={() => setForm(null)} />}
      {evidenceFor && <EvidenceModal action={evidenceFor} onClose={() => setEvidenceFor(null)} />}
    </Card>
  );
}

function EvidenceModal({ action, onClose }) {
  return <Modal open onClose={onClose} title={`Evidence – action ${action.seq}`} width={560}><AttachmentGallery files={action.evidence} /></Modal>;
}

function Outcome({ c, onSaved }) {
  const o = c.outcome || {};
  const { can } = useAuth();
  const [edit, setEdit] = useState(false); const [f, setF] = useState(null); const [busy, setBusy] = useState(false); const toast = useToast();
  const canEdit = c.permissions.investigate && c.status === 'verifying';
  const s = k => v => setF(x => ({ ...x, [k]: v?.target ? v.target.value : v }));
  const save = async () => {
    setBusy(true);
    try {
      const r = await api(`/complaints/${c.ref}`, { method: 'PATCH', body: { effectiveness: f.effectiveness || null, effectivenessDate: f.effectivenessDate || null, replacementQty: f.replacementQty || null,
        creditRef: f.creditRef || null, closureStatement: f.closureStatement || null, ...(can('commercial.view') && f.credit !== '' ? { credit: { amount: +f.credit, currency: 'EUR' } } : {}) } });
      onSaved(r); setEdit(false); toast('Outcome saved');
    } catch (x) { toast(x.message, 'error'); } finally { setBusy(false); }
  };
  return (
    <Card>
      <SectionHeader title="Outcome" actions={canEdit && !edit && <Button size="sm" variant="secondary" icon={Pencil}
        onClick={() => { setF({ effectiveness: o.effectiveness || '', effectivenessDate: o.effectivenessDate || '', replacementQty: o.replacementQty || '', creditRef: o.creditRef || '', credit: o.credit?.amount ?? '', closureStatement: o.closureStatement || '' }); setEdit(true); }}>Edit</Button>} />
      {edit ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <FText label="Effectiveness check" className="md:col-span-3" rows={2} value={f.effectiveness} onChange={s('effectiveness')} />
          <FInput label="Checked on" type="date" value={f.effectivenessDate} onChange={s('effectivenessDate')} />
          <FInput label="Replacement quantity" value={f.replacementQty} onChange={s('replacementQty')} />
          <FInput label="Credit note reference" value={f.creditRef} onChange={s('creditRef')} />
          {can('commercial.view') && <FInput label="Credit value (EUR)" type="number" step="0.01" value={f.credit} onChange={s('credit')} />}
          <FText label="Closure statement" className="md:col-span-3" rows={2} value={f.closureStatement} onChange={s('closureStatement')} />
          <div className="flex justify-end gap-2 md:col-span-3"><Button variant="tertiary" onClick={() => setEdit(false)}>Cancel</Button><Button loading={busy} onClick={save}>Save</Button></div>
        </div>
      ) : (
        <Facts cols={3} rows={[['Effectiveness check', o.effectiveness, { wide: true }], ['Checked on', date(o.effectivenessDate)], ['Replacement', o.replacementQty],
          ['Credit note', o.creditRef], 'credit' in o && ['Credit value', o.credit ? money(o.credit) : null], ['Closure statement', o.closureStatement, { wide: true }],
          ['Closed', o.closedAt ? dateTime(o.closedAt) : '–'], ['Closure confirmed', o.closureConfirmedAt ? dateTime(o.closureConfirmedAt) : c.status === 'closed' ? 'Awaiting Circle K (10 working days)' : '–']]} />
      )}
    </Card>
  );
}

function Conversation({ c, onSaved }) {
  const [body, setBody] = useState(''); const [internal, setInternal] = useState(false); const [files, setFiles] = useState([]); const [busy, setBusy] = useState(false);
  const toast = useToast();
  if (!c.permissions.comment) return null;
  const send = async () => {
    if (!body.trim() && !files.length) return;
    setBusy(true);
    try {
      if (body.trim()) await api(`/complaints/${c.ref}/messages`, { method: 'POST', body: { body: body.trim(), internal } });
      if (files.length) await uploadFiles(c.ref, files);
      setBody(''); setFiles([]); setInternal(false); onSaved(); toast(internal ? 'Internal note added' : 'Message sent');
    } catch (x) { toast(x.message, 'error'); } finally { setBusy(false); }
  };
  return (
    <Card>
      <SectionHeader title="Conversation" count={c.messages.length} countTone="neutral" />
      {c.messages.length ? <div className="divide-y divide-line-soft">{c.messages.map(m => <ThreadMessage key={m.id} m={m} />)}</div> : <p className="text-body text-ink-500">No messages yet.</p>}
      <div className="mt-4 space-y-3 border-t border-line-soft pt-4">
        <label className="label" htmlFor="cmp-msg">{internal ? 'Internal note (Zeus only)' : 'Message'}</label>
        <TextArea id="cmp-msg" rows={3} value={body} onChange={e => setBody(e.target.value)} maxLength={4000} placeholder={internal ? 'Visible to Zeus users only' : 'Write to the other side…'} />
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <AttachLink files={files} setFiles={setFiles} />
            {c.permissions.internalNotes && <Checkbox label="Internal note (never shown to Circle K)" checked={internal} onChange={setInternal} />}
          </div>
          <Button icon={Send} loading={busy} onClick={send} disabled={!body.trim() && !files.length}>{internal ? 'Add note' : 'Send'}</Button>
        </div>
      </div>
    </Card>
  );
}

function Side({ c }) {
  const events = c.events.map(e => ({ ...e, title: e.kind === 'status' ? `${e.fromLabel ? `${e.fromLabel} → ` : ''}${e.toLabel || COMPLAINT_LABEL[e.to] || e.to}` : e.kind === 'note' ? 'Note' : 'Update' }));
  return (
    <>
      <Card>
        <SectionHeader title="People" />
        <Facts cols={1} rows={[['Owner (Zeus QA)', c.owner?.name || 'Not assigned'], ['Zeus account manager', c.accountManager?.name], ['Circle K contact', c.contactName || c.raisedBy?.name]]} />
      </Card>
      {c.relatedWarning && <p className="text-small font-medium text-warning-fg">{c.relatedWarning}</p>}
      <RelatedCard entity="complaint" id={c.ref} fallback={[
        c.product && { key: 'product', label: 'Product', items: [{ to: linkTo.product(c.product.sku), title: c.product.sku, sub: c.product.name }] },
        c.batch && { key: 'batches', label: 'Batch', items: [{ to: linkTo.batch(c.batch.batch), title: c.batch.batch, sub: c.batch.site, status: c.batch.result }] },
        c.order && { key: 'orders', label: 'Order', items: [{ to: linkTo.order(c.order.ref), title: c.order.ref, sub: c.order.deliveredDate ? `Delivered ${date(c.order.deliveredDate)}` : date(c.order.orderDate), status: c.order.status }] },
        { key: 'complaints', label: 'Linked complaints', items: c.related.map(r => ({ to: linkTo.complaint(r.ref), title: r.ref, sub: `${r.typeLabel} · ${date(r.raisedAt)}${r.sameBatch ? ' · same batch' : ''}`, statusEl: <span className="shrink-0 text-small text-ink-500">{COMPLAINT_LABEL[r.status] || r.status}</span> })) },
      ].filter(Boolean)} />
      <Card>
        <SectionHeader title="History" />
        <Timeline events={events} />
      </Card>
    </>
  );
}

const SEV_LABEL = { critical: 'Critical', major: 'Major', minor: 'Minor' };
const Dot = () => <span aria-hidden className="text-ink-400">·</span>;
