// NPD project detail (spec 4.11, NPD-010..017; workflow 5.6).
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { X, Plus, ChevronDown, Download } from 'lucide-react';
import {
  PageHeader, Card, Grid, Col, SectionHeader, Button, RecordAsync, RelatedCard, Stepper, Timeline, ThreadMessage, DefList, StatusBadge, OrgBadge, Modal, Field, Input, TextArea,
  Select, Checkbox, ConfirmDialog, useToast, EmptyState, FileTypeIcon, Progress, cx,
} from '@/components/ui';
import { useApi, useReference } from '@/lib/hooks.js';
import { useAuth } from '@/lib/auth.jsx';
import { api, download } from '@/lib/api.js';
import { date, dateTime, num, money, bytes, sentence } from '@/lib/format.js';
import { STAGES, STAGE_LABEL, BENEFITS, BENEFIT_LABEL, ZoneChip, StageBadge, TransitionDialog, MoveMenu } from '@/components/innovation/shared.jsx';
import { linkTo } from '@/lib/links.js';

const GATE_STATUS = { open: 'Open', submitted: 'Awaiting decision', changes_requested: 'Changes requested', passed: 'Passed', reset: 'Reset' };
const DECISION = { approve: ['Approved', 'success'], changes: ['Changes requested', 'warning'], reject: ['Rejected', 'danger'] };
const side = s => s === 'zeus' ? 'Zeus' : s === 'circle_k' ? 'Circle K' : 'Both';

export default function Detail() {
  const { ref } = useParams();
  const q = useApi(['npd', 'detail', ref], `/npd/${ref}`);
  return <RecordAsync q={q} section="innovation" list={{ to: '/innovation', label: 'Innovation' }} noun="Project" id={ref}>{p => <Project p={p} />}</RecordAsync>;
}

function Project({ p }) {
  const { can, user } = useAuth(); const reference = useReference();
  const qc = useQueryClient(); const toast = useToast();
  const refresh = () => qc.invalidateQueries({ queryKey: ['npd'] });
  const [move, setMove] = useState(null); const [edit, setEdit] = useState(false); const [decide, setDecide] = useState(null);
  const manage = can('npd.manage');
  const curGate = p.gates.find(g => g.gate === p.gate);
  const pastGates = p.gates.filter(g => g.gate !== p.gate);
  const activeStage = ['on_hold', 'rejected'].includes(p.stage) ? p.priorStage : p.stage;
  const entered = Object.fromEntries(p.history.map(h => [h.stage, h.at]));

  const run = async (fn, msg) => { try { await fn(); toast(msg); refresh(); } catch (e) { toast(e.message, 'error'); } };
  const follow = () => run(() => api(`/npd/${p.ref}/follow`, { method: p.following ? 'DELETE' : 'PUT' }), p.following ? 'You no longer follow this project.' : 'You will be notified of changes.');
  const submitGate = () => run(() => api(`/npd/${p.ref}/gates/${p.gate}/submit`, { method: 'POST' }), `${curGate.label} submitted for decision.`);
  const tr = to => p.allowedTransitions.find(t => t.to === to);

  return (
    <>
      <PageHeader section="innovation" title={p.title} trail={[{ label: p.ref }]}
        description={<span className="flex flex-wrap items-center gap-x-3 gap-y-1"><span className="tnum">{p.ref}</span>{p.zoneId && <ZoneChip zoneId={p.zoneId} zones={reference?.zones} />}
          {p.awaitingDecision && <StatusBadge status="pending" label={`Awaiting ${p.gate} decision`} />}</span>}
        actions={<>
          <Button variant="secondary" onClick={follow}>{p.following ? 'Unfollow' : 'Follow'}</Button>
          {manage && <Button variant="secondary" onClick={() => setEdit(true)}>Edit</Button>}
          {manage && curGate?.canSubmit && <Button onClick={submitGate} disabled={!!curGate.submitBlocked} title={curGate.submitBlocked || undefined}>Submit gate for decision</Button>}
          {curGate?.canDecide && <>
            <Button onClick={() => setDecide('approve')}>Approve gate</Button>
            <Button variant="secondary" onClick={() => setDecide('changes')}>Request changes</Button>
            <Button variant="danger" onClick={() => setDecide('reject')}>Reject</Button>
          </>}
          {manage && tr('on_hold') && <Button variant="ghost" onClick={() => setMove({ project: p, to: 'on_hold' })}>Put on hold</Button>}
          {manage && tr('rejected') && <Button variant="ghost" onClick={() => setMove({ project: p, to: 'rejected' })}>Reject</Button>}
          {manage && p.allowedTransitions.filter(t => t.resume || t.reopen).map(t => <Button key={t.to} onClick={() => setMove({ project: p, to: t.to })}>{t.label}</Button>)}
          {manage && <MoveMenu project={p} onPick={setMove} />}
        </>} />

      {p.stage === 'on_hold' && <Banner tone="warning">On hold: {p.holdReason}. Review on {date(p.holdReview)}.</Banner>}
      {p.stage === 'rejected' && <Banner tone="danger">Rejected: {p.rejectReason}</Banner>}

      <Card className="mb-4">
        <Stepper steps={STAGES.map(s => ({ key: s.key, label: <>{s.label}{entered[s.key] && <span className="block text-ink-500">{date(entered[s.key])}</span>}</> }))}
          current={activeStage} doneKeys={p.stage === 'launched' ? STAGES.map(s => s.key) : STAGES.slice(0, STAGES.findIndex(s => s.key === activeStage)).map(s => s.key)} />
      </Card>

      <Grid>
        <Col span={8} className="space-y-4">
          <Card>
            <SectionHeader title="Overview" />
            <h3 className="text-subtitle text-ink-900">Problem or opportunity</h3>
            <p className="mt-1 whitespace-pre-line text-body text-ink-700">{p.problem || '–'}</p>
            <h3 className="mt-4 text-subtitle text-ink-900">Proposed solution</h3>
            <p className="mt-1 whitespace-pre-line text-body text-ink-700">{p.proposal || 'Not stated yet.'}</p>
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              <div><h3 className="text-subtitle text-ink-900">Current products affected</h3>
                <p className="mt-1 flex flex-wrap gap-2">{p.products.length ? p.products.map(x => <Link key={x.sku} to={linkTo.product(x.sku)} className="text-body text-blue-600 hover:text-blue-700"><span className="whitespace-nowrap">{x.sku}</span> – {x.name}</Link>) : <span className="text-body text-ink-500">None linked</span>}</p></div>
              <div><h3 className="text-subtitle text-ink-900">Target markets</h3>
                <p className="mt-1 text-body text-ink-700">{p.markets.length ? p.markets.map(m => reference?.markets?.find(x => x.code === m)?.name || m).join(', ') : 'All markets'}</p></div>
            </div>
            <h3 className="mt-4 text-subtitle text-ink-900">Benefits</h3>
            {p.benefitTable.length ? (
              <table className="mt-2 w-full text-body"><thead><tr className="border-b border-line text-left text-caption font-medium text-ink-500">
                {['Benefit type', 'Measure', 'Baseline', 'Target', 'Evidence'].map(h => <th key={h} scope="col" className="px-3 py-2">{h}</th>)}</tr></thead>
                <tbody>{p.benefitTable.map((b, i) => <tr key={i} className="border-b border-line-soft last:border-0">
                  <td className="px-3 py-2">{BENEFIT_LABEL[b.type] || b.type}</td><td className="px-3 py-2">{b.measure || '–'}</td><td className="tnum px-3 py-2">{b.baseline || '–'}</td>
                  <td className="tnum px-3 py-2">{b.target || '–'}</td><td className="px-3 py-2">{b.evidence || '–'}</td></tr>)}</tbody></table>
            ) : <p className="mt-1 text-body text-ink-500">Expected: {p.benefits.map(b => BENEFIT_LABEL[b]).join(', ')}. Measures are added at feasibility.</p>}
          </Card>

          <Card>
            <SectionHeader title="Gate checklist" sub={curGate ? `${curGate.label} — leaving ${STAGE_LABEL[activeStage]}. Decided by ${curGate.deciders.map(side).join(' and ')}.` : p.stage === 'launched' ? 'All gates passed.' : 'No gate between Launch and Launched: link the catalogue product to complete.'}
              actions={curGate && !p.awaitingDecision && <span className="whitespace-nowrap text-small text-ink-700">{GATE_STATUS[curGate.status]}</span>} />
            {curGate && <GateChecklist p={p} g={curGate} editable={!['on_hold', 'rejected'].includes(p.stage)} onChange={refresh} />}
            {curGate?.submitBlocked && manage && ['open', 'changes_requested'].includes(curGate.status) && <p className="mt-3 text-small text-ink-500">Submit is available when every Zeus item is done: {curGate.submitBlocked}</p>}
            {curGate?.awaiting?.length > 0 && <p className="mt-3 text-small text-ink-700">Waiting for {curGate.awaiting.map(side).join(' and ')} to decide.</p>}
            {curGate?.decisions?.length > 0 && <Decisions list={curGate.decisions} />}
            {pastGates.length > 0 && <div className="mt-4 space-y-2">{pastGates.map(g => (
              <details key={g.gate} className="group rounded-md border border-line">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-3 py-2 text-body">
                  <span className="flex items-center gap-2 font-medium text-ink-900"><ChevronDown size={16} className="-rotate-90 transition-transform group-open:rotate-0" aria-hidden />{g.label}</span>
                  <span className="whitespace-nowrap text-small text-ink-500"><span className="text-ink-700">{GATE_STATUS[g.status]}</span>{lastDecision(g) && ` · ${lastDecision(g)}`}</span>
                </summary>
                <div className="border-t border-line px-3 py-2"><GateChecklist p={p} g={g} editable={false} /><Decisions list={g.decisions} /></div>
              </details>))}</div>}
          </Card>

          <TrialsCard p={p} manage={manage} onChange={refresh} />
          <Discussion p={p} onChange={refresh} isZeus={user?.org === 'zeus'} />
        </Col>

        <Col span={4} className="space-y-4">
          <Card>
            <SectionHeader title="Details" />
            <DefList rows={[
              ['Owner (Zeus)', p.owner?.name], ['Circle K sponsor', p.sponsor?.name || 'Not named'], ['Submitted by', p.submittedBy?.name],
              ['Started', date(p.started)], ['Target launch', date(p.targetDate) || 'Not set'], p.stage !== 'launched' && ['Days in current stage', num(p.daysInStage)],
              p.launched && ['Launched', date(p.launched)],
              p.launchedProduct && ['Catalogue product', <Link key="l" to={linkTo.product(p.launchedProduct.sku)} className="text-blue-600 hover:text-blue-700">{p.launchedProduct.sku}</Link>],
            ]} />
          </Card>
          <RelatedCard entity="npd" id={p.ref} fallback={[
            { key: 'products', label: 'Products', items: [...p.products, ...(p.launchedProduct && !p.products.some(x => x.sku === p.launchedProduct.sku) ? [p.launchedProduct] : [])].map(x => ({ to: linkTo.product(x.sku), title: x.sku, sub: x.name })) },
            { key: 'samples', label: 'Sample requests', items: p.samples.map(x => ({ to: `/catalogue/samples?id=${encodeURIComponent(x.ref)}`, title: x.ref, status: x.status })) },
            { key: 'documents', label: 'Documents', items: p.documents.map(d => ({ to: linkTo.document(d.id), title: d.name })) },
          ]} />
          <Card>
            <SectionHeader title="Projected impact" sub="Per year, at full roll-out" />
            <DefList rows={[
              ['Material saving', p.impact.tonnesPa != null ? `${num(p.impact.tonnesPa, 1)} t` : null],
              ['CO₂e reduction', p.impact.tco2ePa != null ? `${num(p.impact.tco2ePa, 1)} tCO₂e` : null],
              'savingPa' in p.impact && ['Cost saving', money(p.impact.savingPa, { compact: true })],
            ]} />
          </Card>
          {(p.documents.length > 0 || p.attachments.length > 0) && <Card>
            <SectionHeader title="Documents and files" />
            <ul>{p.documents.map(d => <li key={`d${d.id}`} className="flex h-9 items-center gap-2 border-b border-line-soft"><FileTypeIcon name=".pdf" /><Link to={linkTo.document(d.id)} className="truncate text-body hover:text-blue-600">{d.name}</Link></li>)}
              {p.attachments.map(a => <li key={`a${a.id}`} className="flex h-9 items-center gap-2 border-b border-line-soft last:border-0"><FileTypeIcon mime={a.mime} />
                <span className="min-w-0 flex-1 truncate text-body">{a.fileName}</span><span className="text-caption text-ink-500">{bytes(a.size)}</span>
                <button type="button" aria-label={`Download ${a.fileName}`} className="rounded p-1 text-ink-500 hover:bg-canvas-alt hover:text-ink-900" onClick={() => download(`/npd/${p.ref}/attachments/${a.id}`)}><Download size={16} /></button></li>)}</ul>
          </Card>}
          <Card>
            <SectionHeader title="History" />
            <Timeline events={p.events.map(e => ({ ...e, from: undefined, to: undefined, title: e.to ? `${e.from ? `${STAGE_LABEL[e.from] || e.from} → ` : ''}${STAGE_LABEL[e.to] || e.to}` : (e.title || (e.kind ? e.kind.charAt(0).toUpperCase() + e.kind.slice(1).replace(/_/g, ' ') : '')) }))} />
          </Card>
        </Col>
      </Grid>

      <TransitionDialog target={move} onClose={() => setMove(null)} />
      {edit && <EditModal p={p} onClose={() => setEdit(false)} onSaved={refresh} />}
      <ConfirmDialog open={!!decide} onClose={() => setDecide(null)} danger={decide === 'reject'} reason={decide !== 'approve'} reasonLabel="Comment"
        title={decide === 'approve' ? `Approve ${curGate?.label}` : decide === 'changes' ? 'Request changes' : `Reject ${p.ref}`}
        message={decide === 'approve' ? `You are recording the ${side(curGate?.mySide)} approval. When every required party has approved, the project moves to the next stage.`
          : decide === 'reject' ? 'The project will be closed as Rejected. Your comment is shown to everyone on the project.' : 'The project stays in its stage and Zeus is notified.'}
        confirmLabel={decide === 'approve' ? 'Approve' : decide === 'changes' ? 'Request changes' : 'Reject'}
        onConfirm={async comment => { await api(`/npd/${p.ref}/gates/${p.gate}/decision`, { method: 'POST', body: { decision: decide, comment } }); toast('Decision recorded.'); refresh(); }} />
    </>
  );
}

const lastDecision = g => { const d = g.decisions[g.decisions.length - 1]; return d ? `${d.user}, ${date(d.at)}` : ''; };

function Banner({ tone, children }) {
  return <div className="mb-4 flex items-start gap-2.5 rounded-md border border-line bg-surface px-4 py-2.5 text-body text-ink-700" role="status"><span className={cx('mt-[7px] h-1.5 w-1.5 shrink-0 rounded-pill', tone === 'danger' ? 'bg-danger-solid' : 'bg-warning-solid')} aria-hidden /><p>{children}</p></div>;
}

function Decisions({ list }) {
  if (!list?.length) return null;
  return (
    <div className="mt-3"><h4 className="mb-1 text-caption font-medium text-ink-500">Decisions</h4>
      <ul className="space-y-1.5">{list.map(d => (
        <li key={d.id} className="flex flex-wrap items-center gap-2 text-small"><StatusBadge tone={DECISION[d.decision][1]} label={DECISION[d.decision][0]} />
          <span className="text-ink-900">{d.user}</span><OrgBadge org={d.side === 'zeus' ? 'zeus' : 'circle_k'} /><span className="text-ink-500">{dateTime(d.at)}</span>
          {d.comment && <span className="w-full pl-1 text-ink-700">“{d.comment}”</span>}</li>))}</ul></div>
  );
}

function GateChecklist({ p, g, editable, onChange }) {
  const toast = useToast();
  const [na, setNa] = useState(null);
  const set = async (item, status, naReason) => {
    try { await api(`/npd/${p.ref}/gates/${g.gate}/items/${item.id}`, { method: 'PATCH', body: { status, naReason } }); onChange?.(); }
    catch (e) { toast(e.message, 'error'); }
  };
  return (
    <>
      <div className="mb-2 flex items-center gap-3"><Progress value={g.progress.total ? 100 * g.progress.done / g.progress.total : 0} tone={g.progress.done === g.progress.total ? 'success' : 'info'} label="Checklist progress" className="max-w-[200px]" />
        <span className="text-caption text-ink-500">{g.progress.done} of {g.progress.total} complete</span></div>
      <table className="w-full text-body">
        <thead><tr className="border-b border-line text-left text-caption font-medium text-ink-500"><th scope="col" className="py-2 pr-2">Criterion</th><th scope="col" className="px-2">Owner</th><th scope="col" className="px-2">Status</th><th scope="col" className="px-2">Completed</th></tr></thead>
        <tbody>{g.items.map(i => {
          const can = editable && i.canEdit && g.status !== 'passed';
          return (
            <tr key={i.id} className="border-b border-line-soft align-top last:border-0">
              <td className="py-2 pr-2"><span className={cx(i.status === 'done' && 'text-ink-700')}>{i.item}</span>{i.commercial && <span className="ml-2 text-caption text-ink-500">Commercial</span>}
                {i.naReason && <p className="text-caption text-ink-500">N/A: {i.naReason}</p>}
                {i.evidenceNote && <p className="text-caption text-ink-500">Evidence: {i.evidenceNote}</p>}
                {i.evidenceDocumentId && <Link className="text-caption text-blue-600 hover:text-blue-700" to={linkTo.document(i.evidenceDocumentId)}>Evidence document</Link>}</td>
              <td className="whitespace-nowrap px-2 py-2"><span className="text-small text-ink-700">{side(i.ownerSide)}</span></td>
              <td className="px-2 py-1.5">{can ? (
                <select aria-label={`Status of ${i.item}`} className="field h-8 w-36 text-small" value={i.status}
                  onChange={e => e.target.value === 'na' ? setNa(i) : set(i, e.target.value)}>
                  <option value="open">Open</option><option value="done">Done</option><option value="na">Not applicable</option></select>
              ) : <StatusBadge status={i.status === 'na' ? 'not_applicable' : i.status} label={{ open: 'Open', done: 'Done', na: 'Not applicable' }[i.status]} />}</td>
              <td className="whitespace-nowrap px-2 py-2 text-small text-ink-500">{i.doneBy ? <>{i.doneBy.name}<br />{date(i.doneAt)}</> : '–'}</td>
            </tr>);
        })}</tbody>
      </table>
      <ConfirmDialog open={!!na} onClose={() => setNa(null)} reason reasonLabel="Why is this not applicable?" title="Mark as not applicable" confirmLabel="Save"
        onConfirm={async r => { await api(`/npd/${p.ref}/gates/${g.gate}/items/${na.id}`, { method: 'PATCH', body: { status: 'na', naReason: r } }); onChange?.(); }} />
    </>
  );
}

function TrialsCard({ p, manage, onChange }) {
  const ref = useReference(); const toast = useToast();
  const [open, setOpen] = useState(false); const [f, setF] = useState({}); const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try { await api(`/npd/${p.ref}/trials`, { method: 'POST', body: f }); toast('Trial recorded.'); setOpen(false); setF({}); onChange(); }
    catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  };
  return (
    <Card>
      <SectionHeader title="Samples and trials" actions={<>
        {p.products[0] && <Button size="sm" variant="secondary" to={`${linkTo.product(p.products[0].sku)}?sample=1`}>Request sample</Button>}
        {manage && <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>Add trial</Button>}</>} />
      <h3 className="text-subtitle text-ink-900">Sample requests</h3>
      {p.samples.length ? <ul className="mt-1">{p.samples.map(s => <li key={s.id} className="flex h-9 items-center gap-3 border-b border-line-soft last:border-0">
        <Link to={`/catalogue/samples?id=${encodeURIComponent(s.ref)}`} className="whitespace-nowrap font-medium text-blue-600 hover:text-blue-700">{s.ref}</Link><StatusBadge status={s.status} />
        <span className="text-small text-ink-500">{s.feedbackOutcome ? sentence(s.feedbackOutcome) : 'No feedback yet'}</span></li>)}</ul>
        : <p className="mt-1 text-body text-ink-500">No sample requests linked.</p>}
      <h3 className="mt-4 text-subtitle text-ink-900">Trials</h3>
      {p.trials.length ? (
        <table className="mt-1 w-full text-body"><thead><tr className="border-b border-line text-left text-caption font-medium text-ink-500">
          {['Market', 'Stores', 'Start', 'End', 'Result'].map(h => <th key={h} scope="col" className="py-2 pr-3">{h}</th>)}</tr></thead>
          <tbody>{p.trials.map(t => <tr key={t.id} className="border-b border-line-soft align-top last:border-0"><td className="py-2 pr-3">{t.marketName || t.market || '–'}</td>
            <td className="py-2 pr-3">{t.stores || '–'}</td><td className="whitespace-nowrap py-2 pr-3">{date(t.startDate) || '–'}</td><td className="whitespace-nowrap py-2 pr-3">{date(t.endDate) || '–'}</td>
            <td className="py-2 pr-3">{t.result || 'In progress'}{t.documentId && <> · <Link to={linkTo.document(t.documentId)} className="text-blue-600 hover:text-blue-700">Report</Link></>}</td></tr>)}</tbody></table>
      ) : <p className="mt-1 text-body text-ink-500">No trials recorded.</p>}
      <Modal open={open} onClose={() => setOpen(false)} title="Add trial" width={560}
        footer={<><Button variant="tertiary" onClick={() => setOpen(false)}>Cancel</Button><Button loading={busy} onClick={save}>Save trial</Button></>}>
        <div className="grid gap-4 md:grid-cols-2">
          <Select label="Market" value={f.market} onChange={v => setF({ ...f, market: v })} placeholder="Select" options={(ref?.markets || []).map(m => ({ value: m.code, label: m.name }))} />
          <Field label="Stores" htmlFor="tr-stores"><Input id="tr-stores" value={f.stores || ''} onChange={e => setF({ ...f, stores: e.target.value })} placeholder="e.g. 12 stores, Dublin" /></Field>
          <Field label="Start date" htmlFor="tr-start"><Input id="tr-start" type="date" value={f.startDate || ''} onChange={e => setF({ ...f, startDate: e.target.value })} /></Field>
          <Field label="End date" htmlFor="tr-end"><Input id="tr-end" type="date" value={f.endDate || ''} onChange={e => setF({ ...f, endDate: e.target.value })} /></Field>
        </div>
        <Field className="mt-4" label="Result summary" htmlFor="tr-res"><TextArea id="tr-res" rows={3} value={f.result || ''} onChange={e => setF({ ...f, result: e.target.value })} /></Field>
      </Modal>
    </Card>
  );
}

function Discussion({ p, onChange, isZeus }) {
  const toast = useToast();
  const [body, setBody] = useState(''); const [files, setFiles] = useState([]); const [internal, setInternal] = useState(false); const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const send = async () => {
    if (!body.trim()) return;
    const fd = new FormData(); fd.append('meta', JSON.stringify({ body, internal })); files.forEach(f => fd.append('files', f));
    setBusy(true);
    try { await api(`/npd/${p.ref}/comments`, { method: 'POST', body: fd }); setBody(''); setFiles([]); setInternal(false); onChange(); }
    catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  };
  return (
    <Card>
      <SectionHeader title="Discussion" count={p.comments.length || null} className={!p.comments.length && !open ? '!mb-0' : undefined}
        actions={!p.comments.length && !open && <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>Start a discussion</Button>} />
      {p.comments.length > 0 && <div className="divide-y divide-line-soft">{p.comments.map(m => <ThreadMessage key={m.id} m={m} />)}</div>}
      {(p.comments.length > 0 || open) && <div className={cx(p.comments.length > 0 && 'mt-3 border-t border-line pt-3')}>
        <label htmlFor="npd-msg" className="sr-only">Message</label>
        <TextArea id="npd-msg" rows={3} value={body} onChange={e => setBody(e.target.value)} placeholder="Write a message…" />
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex cursor-pointer items-center text-small font-medium text-blue-600 hover:text-blue-700">Attach files
              <input type="file" multiple className="sr-only" accept=".pdf,.png,.jpg,.jpeg,.webp,.docx,.xlsx,.pptx,.csv" onChange={e => setFiles([...e.target.files].slice(0, 5))} /></label>
            {files.map(f => <span key={f.name} className="text-caption text-ink-500">{f.name}</span>)}
            {isZeus && <Checkbox label="Internal note (Zeus only)" checked={internal} onChange={setInternal} />}
          </div>
          <Button loading={busy} disabled={!body.trim()} onClick={send}>Send</Button>
        </div>
      </div>}
    </Card>
  );
}

function EditModal({ p, onClose, onSaved }) {
  const { can } = useAuth(); const ref = useReference(); const toast = useToast();
  const [f, setF] = useState({
    title: p.title, problem: p.problem || '', proposal: p.proposal || '', zoneId: p.zoneId || '', targetDate: p.targetDate || '',
    tonnesPa: p.impact.tonnesPa ?? '', tco2ePa: p.impact.tco2ePa ?? '', savingPa: p.impact.savingPa?.amount ?? '',
    benefits: p.benefits, benefitTable: p.benefitTable.length ? p.benefitTable : [], products: p.products.map(x => x.sku).join(', '),
  });
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(null);
  const n = v => v === '' || v == null ? null : Number(v);
  const save = async () => {
    setBusy(true); setErr(null);
    try {
      await api(`/npd/${p.ref}`, { method: 'PATCH', body: {
        title: f.title, problem: f.problem, proposal: f.proposal || null, zoneId: f.zoneId || null, targetDate: f.targetDate || null,
        tonnesPa: n(f.tonnesPa), tco2ePa: n(f.tco2ePa), benefits: f.benefits, benefitTable: f.benefitTable.filter(b => b.type),
        products: f.products.split(',').map(s => s.trim().toUpperCase()).filter(Boolean), expectedUpdatedAt: p.updatedAt,
        ...(can('commercial.view') ? { savingPa: f.savingPa === '' ? null : { amount: Number(f.savingPa), currency: 'EUR' } } : {}),
      } });
      toast('Project updated.'); onSaved(); onClose();
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  const row = (i, k, v) => setF({ ...f, benefitTable: f.benefitTable.map((b, j) => j === i ? { ...b, [k]: v } : b) });
  return (
    <Modal open onClose={onClose} title={`Edit ${p.ref}`} width={820}
      footer={<><Button variant="tertiary" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={save}>Save</Button></>}>
      <div className="space-y-4">
        <Field label="Title" required htmlFor="e-title"><Input id="e-title" maxLength={120} value={f.title} onChange={e => setF({ ...f, title: e.target.value })} /></Field>
        <Field label="Problem or opportunity" htmlFor="e-prob"><TextArea id="e-prob" rows={3} value={f.problem} onChange={e => setF({ ...f, problem: e.target.value })} /></Field>
        <Field label="Proposed solution" htmlFor="e-prop"><TextArea id="e-prop" rows={3} value={f.proposal} onChange={e => setF({ ...f, proposal: e.target.value })} /></Field>
        <div className="grid gap-4 md:grid-cols-3">
          <Select label="Store zone" value={f.zoneId} onChange={v => setF({ ...f, zoneId: v })} placeholder="None" options={(ref?.zones || []).map(z => ({ value: z.id, label: z.name }))} />
          <Field label="Target launch" htmlFor="e-tgt"><Input id="e-tgt" type="date" value={f.targetDate} onChange={e => setF({ ...f, targetDate: e.target.value })} /></Field>
          <Field label="Products (SKUs, comma-separated)" htmlFor="e-sku"><Input id="e-sku" value={f.products} onChange={e => setF({ ...f, products: e.target.value })} /></Field>
          <Field label="Material saving (t p.a.)" htmlFor="e-t"><Input id="e-t" type="number" step="0.1" value={f.tonnesPa} onChange={e => setF({ ...f, tonnesPa: e.target.value })} /></Field>
          <Field label="CO₂e reduction (t p.a.)" htmlFor="e-c"><Input id="e-c" type="number" step="0.1" value={f.tco2ePa} onChange={e => setF({ ...f, tco2ePa: e.target.value })} /></Field>
          {can('commercial.view') && <Field label="Cost saving (€ p.a.)" htmlFor="e-s"><Input id="e-s" type="number" value={f.savingPa} onChange={e => setF({ ...f, savingPa: e.target.value })} /></Field>}
        </div>
        <fieldset><legend className="label">Benefit types</legend>
          <div className="flex flex-wrap gap-x-6 gap-y-2">{BENEFITS.map(b => <Checkbox key={b.value} label={b.label} checked={f.benefits.includes(b.value)}
            onChange={() => setF({ ...f, benefits: f.benefits.includes(b.value) ? f.benefits.filter(x => x !== b.value) : [...f.benefits, b.value] })} />)}</div></fieldset>
        <fieldset><legend className="label">Benefit measures</legend>
          {f.benefitTable.map((b, i) => (
            <div key={i} className="mb-2 grid grid-cols-[140px_1fr_100px_100px_1fr_auto] gap-2">
              <select aria-label="Benefit type" className="field" value={b.type} onChange={e => row(i, 'type', e.target.value)}>{BENEFITS.map(x => <option key={x.value} value={x.value}>{x.label}</option>)}</select>
              <Input aria-label="Measure" placeholder="Measure" value={b.measure || ''} onChange={e => row(i, 'measure', e.target.value)} />
              <Input aria-label="Baseline" placeholder="Baseline" value={b.baseline || ''} onChange={e => row(i, 'baseline', e.target.value)} />
              <Input aria-label="Target" placeholder="Target" value={b.target || ''} onChange={e => row(i, 'target', e.target.value)} />
              <Input aria-label="Evidence" placeholder="Evidence" value={b.evidence || ''} onChange={e => row(i, 'evidence', e.target.value)} />
              <button type="button" aria-label="Remove row" className="rounded p-2 text-ink-500 hover:bg-canvas-alt" onClick={() => setF({ ...f, benefitTable: f.benefitTable.filter((_, j) => j !== i) })}><X size={16} /></button>
            </div>))}
          <Button size="sm" variant="tertiary" icon={Plus} onClick={() => setF({ ...f, benefitTable: [...f.benefitTable, { type: f.benefits[0] || 'sustainability' }] })}>Add measure</Button>
        </fieldset>
        {err && <p className="text-small text-danger-fg" role="alert">{err}</p>}
      </div>
    </Modal>
  );
}
