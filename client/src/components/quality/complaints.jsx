// Complaints & CAPA shared pieces: lifecycle stepper + SLA strip (CAP-031), transition dialog (5.3), attachments, CAPA action form.
import { useState, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { Stepper, Modal, Button, useToast, cx } from '@/components/ui';
import { api, download } from '@/lib/api.js';
import { useApi } from '@/lib/hooks.js';
import { useAuth } from '@/lib/auth.jsx';
import { bytes, date } from '@/lib/format.js';
import { AuthImage } from './common.jsx';
import { FInput, FSelect, FText } from './form.jsx';

export const STEPS = [
  { key: 'raised', label: 'Raised' }, { key: 'acknowledged', label: 'Acknowledged' }, { key: 'investigation', label: 'Investigation' },
  { key: 'capa', label: 'CAPA plan' }, { key: 'implementation', label: 'Implementation' }, { key: 'verification', label: 'Verification' }, { key: 'closed', label: 'Closed' },
];
const CURRENT = { draft: 'raised', new: 'acknowledged', acknowledged: 'investigation', investigating: 'investigation', capa_proposed: 'capa', implementing: 'implementation', verifying: 'verification' };

export function ComplaintStepper({ c }) {
  if (c.status === 'closed') return <Stepper steps={STEPS} doneKeys={STEPS.map(s => s.key)} current="none" />;
  if (c.status === 'not_justified') {
    const steps = [...STEPS.slice(0, 3), { key: 'nj', label: 'Not justified' }];
    return <Stepper steps={steps} doneKeys={steps.map(s => s.key)} current="none" />;
  }
  if (c.status === 'withdrawn') {
    const reached = c.acknowledgedAt ? 2 : 1;
    const steps = [...STEPS.slice(0, reached), { key: 'wd', label: 'Withdrawn' }];
    return <Stepper steps={steps} doneKeys={steps.slice(0, reached).map(s => s.key)} current="wd" />;
  }
  return <Stepper steps={STEPS} current={CURRENT[c.status]} />;
}

export function SlaStrip({ sla }) {
  if (!sla?.summary?.length) return null;
  return (
    <ul className="mt-3 grid gap-x-8 gap-y-0.5 text-small text-ink-700 md:grid-cols-2" aria-label="Service levels">
      {sla.summary.map((s, i) => <li key={i} className={cx(s.breached && 'font-medium text-danger-fg')}>{s.text}</li>)}
    </ul>
  );
}

// ───────── transition dialog ─────────
const LABELS = { comment: 'Comment' };
export function TransitionDialog({ c, t, onClose, onDone }) {
  const opts = useApi('complaint-form-options', '/complaints/form-options');
  const { can } = useAuth();
  const inv = c.investigation || {};
  const [f, setF] = useState({
    comment: '', ownerId: c.owner?.id ? String(c.owner.id) : '', containment: inv.containment || '',
    rootCauseCategory: inv.rootCauseCategory || '', rootCause: inv.rootCause || '',
    effectiveness: c.outcome?.effectiveness || '', effectivenessDate: c.outcome?.effectivenessDate || '', closureStatement: c.outcome?.closureStatement || '',
    replacementQty: c.outcome?.replacementQty || '', creditRef: c.outcome?.creditRef || '', credit: c.outcome?.credit?.amount ?? '',
  });
  const [err, setErr] = useState({}); const [busy, setBusy] = useState(false);
  const toast = useToast();
  const s = k => v => setF(x => ({ ...x, [k]: v?.target ? v.target.value : v }));
  const needs = k => t.requires?.includes(k);
  const go = async () => {
    const e = {};
    if (needs('comment') && !f.comment.trim()) e.comment = t.to === 'not_justified' ? 'Give the reasons' : 'Required';
    if (needs('ownerId') && !f.ownerId) e.ownerId = 'Choose an owner';
    if (needs('containment') && !f.containment.trim()) e.containment = 'Required for Critical and Major complaints';
    setErr(e); if (Object.keys(e).length) return;
    const body = { to: t.to, comment: f.comment.trim() || null, expectedUpdatedAt: c.updatedAt };
    if (t.to === 'acknowledged') Object.assign(body, { ownerId: +f.ownerId, containment: f.containment || null });
    if (t.to === 'not_justified') Object.assign(body, { conclusion: 'not_justified', rootCauseCategory: f.rootCauseCategory || null, rootCause: f.rootCause || null });
    if (t.to === 'closed') Object.assign(body, { effectiveness: f.effectiveness || null, effectivenessDate: f.effectivenessDate || null, closureStatement: f.closureStatement || null,
      replacementQty: f.replacementQty || null, creditRef: f.creditRef || null, ...(can('commercial.view') && f.credit !== '' ? { credit: { amount: +f.credit, currency: 'EUR' } } : {}) });
    setBusy(true);
    try { const r = await api(`/complaints/${c.ref}/transitions`, { method: 'POST', body }); toast(`${t.label}: done`); onDone(r); onClose(); }
    catch (x) { setErr(x.fields || {}); toast(x.message, 'error'); } finally { setBusy(false); }
  };
  const intro = {
    acknowledged: 'Assign a Zeus QA owner. For Critical and Major complaints, state the containment action taken.',
    investigating: c.status === 'capa_proposed' ? 'Explain what should change in the investigation or CAPA plan. Zeus will revise and share it again.' : t.reopen ? 'Explain why the complaint is being reopened. The owner and account manager are notified.' : 'Start the root-cause investigation.',
    capa_proposed: 'Share the investigation and the CAPA plan with Circle K for acceptance. Root cause, a Justified or Partly justified conclusion and at least one corrective action with owner and due date are required.',
    not_justified: 'Close the investigation as not justified. The reasons and evidence are shared with Circle K.',
    implementing: 'Accept the CAPA plan. Zeus will carry out the actions and report progress here.',
    verifying: 'All correction and corrective actions are done with evidence (or not applicable with a reason). Start the effectiveness check.',
    closed: 'Record the effectiveness check and the closure statement. The requester has 10 working days to confirm closure or reopen.',
    withdrawn: 'Withdraw this complaint. Zeus will be notified.', new: 'Submit this complaint to Zeus.',
    confirm_closure: c.status === 'closed' ? 'Confirm that the complaint is resolved.' : 'Accept the outcome of the investigation.',
  }[t.to];
  return (
    <Modal open onClose={onClose} title={t.label} width={t.to === 'closed' || t.to === 'not_justified' ? 720 : 560}
      footer={<><Button variant="tertiary" onClick={onClose}>Cancel</Button><Button variant={t.variant === 'danger' ? 'danger' : 'primary'} loading={busy} onClick={go}>{t.label}</Button></>}>
      {intro && <p className="mb-4 text-body text-ink-700">{intro}</p>}
      <div className="grid grid-cols-1 gap-4">
        {t.to === 'acknowledged' && <>
          <FSelect label="Owner (Zeus QA)" required error={err.ownerId} value={f.ownerId} onChange={s('ownerId')} placeholder="Choose" options={(opts.data?.owners || []).map(o => ({ value: String(o.id), label: o.name }))} />
          <FText label="Containment action" required={needs('containment')} error={err.containment} rows={3} value={f.containment} onChange={s('containment')} help="For example: stock isolated at the DC, stores asked to quarantine the batch" />
        </>}
        {t.to === 'not_justified' && <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <FSelect label="Root cause category" value={f.rootCauseCategory} onChange={s('rootCauseCategory')} placeholder="Choose" options={opts.data?.rootCauses || []} />
          <FInput label="Finding" value={f.rootCause} onChange={s('rootCause')} />
        </div>}
        {t.to === 'closed' && <>
          <FText label="Effectiveness check (what was checked and the result)" required error={err.effectiveness} rows={3} value={f.effectiveness} onChange={s('effectiveness')} />
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <FInput label="Checked on" type="date" required error={err.effectivenessDate} value={f.effectivenessDate} onChange={s('effectivenessDate')} />
            <FInput label="Replacement quantity" value={f.replacementQty} onChange={s('replacementQty')} />
            <FInput label="Credit note reference" value={f.creditRef} onChange={s('creditRef')} />
            {can('commercial.view') && <FInput label="Credit value (EUR)" type="number" step="0.01" value={f.credit} onChange={s('credit')} />}
          </div>
          <FText label="Closure statement" required error={err.closureStatement} rows={3} value={f.closureStatement} onChange={s('closureStatement')} />
        </>}
        {t.to !== 'new' && <FText label={t.to === 'not_justified' ? 'Reasons and evidence' : LABELS.comment} required={needs('comment')} error={err.comment} rows={3} value={f.comment} onChange={s('comment')} />}
        {(err.actions || err.rootCause || err.conclusion || err.rootCauseCategory) && t.to === 'capa_proposed' && (
          <ul className="list-disc space-y-1 rounded-md bg-danger-bg p-3 pl-7 text-small text-danger-fg" role="alert">
            {Object.entries(err).map(([k, v]) => <li key={k}>{{ rootCauseCategory: 'Root cause category', rootCause: 'Root cause', conclusion: 'Conclusion', actions: 'CAPA plan' }[k] || k}: {v}</li>)}
          </ul>)}
      </div>
    </Modal>
  );
}

// ───────── attachments ─────────
export function AttachmentGallery({ files, emptyText = 'No files attached.' }) {
  const [open, setOpen] = useState(null);
  if (!files?.length) return <p className="text-body text-ink-500">{emptyText}</p>;
  const imgs = files.filter(f => /^image\/(png|jpe?g|webp)/.test(f.mime));
  const other = files.filter(f => !imgs.includes(f));
  return (
    <>
      {imgs.length > 0 && <ul className="flex flex-wrap gap-2">
        {imgs.map(f => <li key={f.id}><button type="button" onClick={() => setOpen(f)} className="block overflow-hidden rounded-md border border-line hover:shadow-raised focus-visible:shadow-focus" aria-label={`Open photo ${f.fileName}`}>
          <AuthImage path={f.url} alt={f.fileName} className="h-24 w-24 object-cover" /></button></li>)}
      </ul>}
      {other.length > 0 && <ul className="mt-2 space-y-1">{other.map(f => (
        <li key={f.id}><button type="button" onClick={() => download(f.url)} className="inline-flex items-center gap-2 text-body text-blue-600 hover:underline">
          {f.fileName}<span className="text-caption text-ink-500">{bytes(f.size)}</span></button></li>))}</ul>}
      {open && (
        <Modal open onClose={() => setOpen(null)} title={open.fileName} width={960} footer={<Button variant="secondary" onClick={() => download(open.url)}>Download</Button>}>
          <AuthImage path={open.url} alt={open.fileName} className="mx-auto max-h-[70vh] w-auto" />
          <p className="mt-2 text-caption text-ink-500">Added {date(open.createdAt)}</p>
        </Modal>
      )}
    </>
  );
}

export function FilePicker({ files, setFiles, max = 10, accept = 'image/jpeg,image/png,image/heic,image/webp,application/pdf,video/mp4', label = 'Photographs and files', help }) {
  const ref = useRef(null);
  const add = list => {
    const next = [...files];
    for (const f of list) if (next.length < max) next.push(f);
    setFiles(next);
  };
  return (
    <div>
      <p className="label" id="files-label">{label}</p>
      <div className="rounded-md border border-dashed border-ink-400 p-4 text-center"
        onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); add(e.dataTransfer.files); }}>
        <p className="text-body text-ink-700">Drag files here or <button type="button" className="font-semibold text-blue-600 hover:underline" onClick={() => ref.current?.click()}>choose files</button></p>
        <p className="text-caption text-ink-500">{help || `Up to ${max} files · photos (JPEG, PNG, HEIC, WebP) or PDF up to 20 MB · MP4 video up to 100 MB`}</p>
        <input ref={ref} type="file" multiple accept={accept} capture="environment" className="sr-only" aria-labelledby="files-label" onChange={e => { add(e.target.files); e.target.value = ''; }} />
      </div>
      {files.length > 0 && <ul className="mt-2 space-y-1">{files.map((f, i) => (
        <li key={i} className="flex items-center justify-between gap-2 rounded bg-canvas px-3 py-1.5 text-small">
          <span className="flex min-w-0 items-center gap-2"><span className="truncate">{f.name}</span><span className="text-ink-500">{bytes(f.size)}</span></span>
          <button type="button" aria-label={`Remove ${f.name}`} className="rounded p-1 text-ink-500 hover:bg-canvas-alt" onClick={() => setFiles(files.filter((_, j) => j !== i))}><X size={14} /></button>
        </li>))}</ul>}
    </div>
  );
}

export async function uploadFiles(ref, files, actionId) {
  if (!files.length) return [];
  const fd = new FormData();
  for (const f of files) fd.append('files', f);
  if (actionId) fd.append('actionId', String(actionId));
  return api(`/complaints/${ref}/attachments`, { method: 'POST', body: fd });
}

/** Compact "Attach files" text button with the chosen files listed below (used where a dropzone would be noise). */
export function AttachLink({ files, setFiles, max = 10, accept = 'image/jpeg,image/png,image/heic,image/webp,application/pdf,video/mp4', label = 'Attach files' }) {
  const ref = useRef(null);
  const add = list => { const next = [...files]; for (const f of list) if (next.length < max) next.push(f); setFiles(next); };
  return (
    <div>
      <button type="button" className="text-small font-medium text-blue-600 hover:underline" onClick={() => ref.current?.click()}>{label}</button>
      <input ref={ref} type="file" multiple accept={accept} className="sr-only" aria-label={label} onChange={e => { add(e.target.files); e.target.value = ''; }} />
      {files.length > 0 && <ul className="mt-2 space-y-1">{files.map((f, i) => (
        <li key={i} className="flex items-center justify-between gap-2 rounded bg-canvas px-3 py-1.5 text-small">
          <span className="flex min-w-0 items-center gap-2"><span className="truncate">{f.name}</span><span className="text-ink-500">{bytes(f.size)}</span></span>
          <button type="button" aria-label={`Remove ${f.name}`} className="rounded p-1 text-ink-500 hover:bg-canvas-alt" onClick={() => setFiles(files.filter((_, j) => j !== i))}><X size={14} /></button>
        </li>))}</ul>}
    </div>
  );
}

/** Label-above-value facts for detail panels; prose values stay left-aligned. rows: [label, value, { wide }?] */
export function Facts({ rows, cols = 2, className }) {
  const grid = { 1: 'grid-cols-1', 2: 'grid-cols-1 md:grid-cols-2', 3: 'grid-cols-1 md:grid-cols-3' }[cols];
  return (
    <dl className={cx('grid gap-x-6 gap-y-4', grid, className)}>
      {rows.filter(Boolean).map(([k, v, o], i) => (
        <div key={i} className={cx('min-w-0', o?.wide && 'md:col-span-full')}>
          <dt className="text-small text-ink-500">{k}</dt>
          <dd className="mt-0.5 whitespace-pre-line text-body text-ink-900">{v == null || v === '' ? <span className="text-ink-400">–</span> : v}</dd>
        </div>
      ))}
    </dl>
  );
}

// ───────── CAPA action form ─────────
export function ActionForm({ c, action, onClose }) {
  const opts = useApi('complaint-form-options', '/complaints/form-options');
  const [f, setF] = useState({ kind: action?.kind || 'corrective', description: action?.description || '', ownerId: action?.ownerId ? String(action.ownerId) : '',
    ownerText: action?.ownerText || '', due: action?.due || '', status: action?.status || 'open', naReason: action?.naReason || '' });
  const [files, setFiles] = useState([]);
  const [err, setErr] = useState({}); const [busy, setBusy] = useState(false);
  const qc = useQueryClient(); const toast = useToast();
  const s = k => v => setF(x => ({ ...x, [k]: v?.target ? v.target.value : v }));
  const save = async () => {
    const e = {};
    if (!f.description.trim()) e.description = 'Required'; if (!f.due) e.due = 'Required'; if (!f.ownerId && !f.ownerText.trim()) e.ownerId = 'Choose a person or name an owner';
    if (f.status === 'na' && !f.naReason.trim()) e.naReason = 'Give a reason';
    setErr(e); if (Object.keys(e).length) return;
    setBusy(true);
    try {
      const body = { kind: f.kind, description: f.description.trim(), ownerId: f.ownerId ? +f.ownerId : null, ownerText: f.ownerId ? null : f.ownerText.trim() || null, due: f.due, status: f.status, naReason: f.naReason || null };
      const a = await api(action ? `/complaints/${c.ref}/actions/${action.id}` : `/complaints/${c.ref}/actions`, { method: action ? 'PATCH' : 'POST', body });
      if (files.length) await uploadFiles(c.ref, files, a.id);
      qc.invalidateQueries({ queryKey: ['complaint', c.ref] }); toast(action ? 'Action updated' : 'Action added'); onClose();
    } catch (x) { setErr(x.fields || {}); toast(x.message, 'error'); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title={action ? `Action ${action.seq}` : 'Add CAPA action'} width={720} footer={<><Button variant="tertiary" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={save}>Save action</Button></>}>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <FSelect label="Type" required value={f.kind} onChange={s('kind')} options={[{ value: 'correction', label: 'Correction' }, { value: 'corrective', label: 'Corrective' }, { value: 'preventive', label: 'Preventive' }]} />
        <FSelect label="Status" value={f.status} onChange={s('status')} options={[{ value: 'open', label: 'Open' }, { value: 'in_progress', label: 'In progress' }, { value: 'done', label: 'Done' }, { value: 'verified', label: 'Verified' }, { value: 'na', label: 'Not applicable' }]} />
        <FText label="Description" required error={err.description} className="md:col-span-2" rows={2} value={f.description} onChange={s('description')} />
        <FSelect label="Owner (Zeus user)" error={err.ownerId} value={f.ownerId} onChange={s('ownerId')} placeholder="Other – name below" options={(opts.data?.zeusUsers || []).map(u => ({ value: String(u.id), label: u.name }))} />
        <FInput label="Or owner name / team" value={f.ownerText} onChange={s('ownerText')} disabled={!!f.ownerId} help="For example: Site A maintenance" />
        <FInput label="Due date" type="date" required error={err.due} value={f.due} onChange={s('due')} />
        {f.status === 'na' && <FInput label="Reason not applicable" required error={err.naReason} value={f.naReason} onChange={s('naReason')} />}
        <div className="md:col-span-2"><FilePicker files={files} setFiles={setFiles} label="Evidence" help="Photos or PDF that show the action was completed" /></div>
      </div>
    </Modal>
  );
}
