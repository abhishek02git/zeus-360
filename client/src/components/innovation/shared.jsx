// Innovation & NPD private components: stage constants, chips, transition dialog (spec 4.11, 5.6).
import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowRightLeft } from 'lucide-react';
import { cx, Modal, Button, Field, TextArea, Input, Select, Menu, useToast, StatusBadge } from '@/components/ui';
import { api } from '@/lib/api.js';

export const STAGES = [
  { key: 'idea', label: 'Idea' }, { key: 'feasibility', label: 'Feasibility' }, { key: 'development', label: 'Development' },
  { key: 'trial', label: 'Sampling and trial' }, { key: 'approval', label: 'Approval' }, { key: 'launch', label: 'Launch' }, { key: 'launched', label: 'Launched' },
];
export const SIDE = [{ key: 'on_hold', label: 'On hold' }, { key: 'rejected', label: 'Rejected' }];
export const STAGE_LABEL = Object.fromEntries([...STAGES, ...SIDE].map(s => [s.key, s.label]));
export const STAGE_INDEX = Object.fromEntries(STAGES.map((s, i) => [s.key, i]));
export const GATE_OF = { idea: 'G1', feasibility: 'G2', development: 'G3', trial: 'G4', approval: 'G5' };
export const BENEFITS = [
  { value: 'cost', label: 'Cost' }, { value: 'sustainability', label: 'Sustainability' }, { value: 'performance', label: 'Performance' },
  { value: 'regulatory', label: 'Regulatory' }, { value: 'range', label: 'Range' },
];
export const BENEFIT_LABEL = Object.fromEntries(BENEFITS.map(b => [b.value, b.label]));

export const StageBadge = ({ stage }) => <StatusBadge status={stage} label={STAGE_LABEL[stage]} />;

/** Store zone as plain text (zone colours are not used decoratively). */
export function ZoneChip({ zoneId, zones, className }) {
  if (!zoneId) return null;
  const z = zones?.find(x => x.id === zoneId);
  return <span className={cx('whitespace-nowrap', className)}>{z?.name || zoneId}</span>;
}
/** Benefits as a plain, dot-separated list. */
export function BenefitChips({ benefits = [], max = 2 }) {
  if (!benefits.length) return null;
  return <span className="whitespace-nowrap">{benefits.slice(0, max).map(b => BENEFIT_LABEL[b] || b).join(' · ')}{benefits.length > max && <span className="text-ink-400"> +{benefits.length - max}</span>}</span>;
}

/** Which fields a target needs (mirrors the server rules, which stay authoritative). */
export function requirementsFor(project, to) {
  const from = project.stage;
  if (to === 'on_hold') return ['reason', 'holdReview'];
  if (to === 'rejected') return ['reason'];
  if (to === 'launched') return ['productSku', 'launched'];
  if (from === 'rejected') return ['reason'];
  if (STAGE_INDEX[to] === STAGE_INDEX[from] - 1) return ['reason'];
  return [];
}

/** Modal that collects what a transition needs and posts it. target = { project, to } */
export function TransitionDialog({ target, onClose, onDone }) {
  const toast = useToast(); const qc = useQueryClient();
  const [f, setF] = useState({}); const [busy, setBusy] = useState(false); const [err, setErr] = useState(null);
  useEffect(() => { setF({ launched: '' }); setErr(null); }, [target]);
  if (!target) return null;
  const { project, to } = target;
  const req = requirementsFor(project, to);
  const go = async () => {
    setBusy(true); setErr(null);
    try {
      const r = await api(`/npd/${project.ref}/transitions`, { method: 'POST', body: { to, ...f } });
      toast(`${project.ref} is now ${STAGE_LABEL[r.stage]}.`);
      qc.invalidateQueries({ queryKey: ['npd'] });
      onDone?.(r); onClose();
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title={`${project.ref}: move to ${STAGE_LABEL[to]}`} width={520}
      footer={<><Button variant="tertiary" onClick={onClose}>Cancel</Button><Button variant={to === 'rejected' ? 'danger' : 'primary'} loading={busy} onClick={go}>Confirm</Button></>}>
      <p className="text-body text-ink-700">“{project.title}” is in <strong>{STAGE_LABEL[project.stage]}</strong>.
        {!req.length && ' Moving forward needs the current gate to be passed; the server checks this.'}</p>
      <div className="mt-4 space-y-4">
        {req.includes('reason') && <Field label="Reason" required><TextArea rows={3} value={f.reason || ''} onChange={e => setF({ ...f, reason: e.target.value })} /></Field>}
        {req.includes('holdReview') && <Field label="Review date" required><Input type="date" value={f.holdReview || ''} onChange={e => setF({ ...f, holdReview: e.target.value })} /></Field>}
        {req.includes('productSku') && <Field label="Catalogue product (SKU)" required help="Moving to Launched needs a catalogue product (NPD-017)."><Input value={f.productSku || ''} placeholder="e.g. CK-LID-DOME-1220" onChange={e => setF({ ...f, productSku: e.target.value.trim().toUpperCase() })} /></Field>}
        {req.includes('launched') && <Field label="Launch date" help="Defaults to today."><Input type="date" value={f.launched || ''} onChange={e => setF({ ...f, launched: e.target.value })} /></Field>}
      </div>
      {err && <p className="mt-4 text-small text-danger-fg" role="alert">{err}</p>}
    </Modal>
  );
}

/** "Move to…" menu (DS-167): every stage plus side states; the dialog explains what is needed. */
export function MoveMenu({ project, onPick, align = 'right' }) {
  const opts = project.stage === 'on_hold' || project.stage === 'rejected'
    ? [{ key: project.priorStage || 'idea', label: `${project.stage === 'on_hold' ? 'Resume' : 'Reopen'} in ${STAGE_LABEL[project.priorStage || 'idea']}` }]
    : project.stage === 'launched' ? [] : [...STAGES.filter(s => s.key !== project.stage), ...SIDE];
  if (!opts.length) return null;
  return <Menu label={`Move ${project.ref} to…`} icon={ArrowRightLeft} align={align}
    items={opts.map(o => ({ label: o.label, danger: o.key === 'rejected', onClick: () => onPick({ project, to: o.key }) }))} />;
}

export function OwnerSelect({ owners, value, onChange }) {
  return <Select label="Owner" value={value} onChange={onChange} placeholder="All owners" options={owners.map(o => ({ value: String(o.id), label: o.name }))} />;
}
