// Report builder wizard (spec 4.13.3, RPT-020..023; workflow 5.7).
import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { backIfPrevious } from '@/lib/nav.js';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowUp, ArrowDown, Plus, RefreshCw } from 'lucide-react';
import {
  PageHeader, Card, Button, Tabs, Steps, RecordNotFound, Select, Field, Input, TextArea, Checkbox, Segmented, useToast, ConfirmDialog, Spinner, ErrorState, StatusBadge, cx, SectionHeader, IconButton,
  useLeaveGuard,
} from '@/components/ui';
import { useApi, useParam, useReference } from '@/lib/hooks.js';
import { useAuth } from '@/lib/auth.jsx';
import { api } from '@/lib/api.js';
import { SectionBody, Highlights, RTYPE_OPTIONS, reportStatus, periodText } from '@/components/reports/SectionBody.jsx';
import { linkTo } from '@/lib/links.js';


const STEPS = [{ key: '1', label: 'Set-up' }, { key: '2', label: 'Sections' }, { key: '3', label: 'Content' }, { key: '4', label: 'Review and publish' }];
const MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const lastDay = ym => { const [y, m] = ym.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); };

function quarters(asAt) {
  const [y, m] = asAt.split('-').map(Number); let q = Math.floor((m - 1) / 3); let yy = y; const out = [];
  for (let i = 0; i < 8; i++) {                                   // current quarter, then the seven before it
    const from = `${yy}-${String(q * 3 + 1).padStart(2, '0')}-01`;
    out.push({ value: from, label: `Q${q + 1} ${yy}${i === 0 ? ' (in progress)' : ''}`, from, to: lastDay(`${yy}-${String(q * 3 + 3).padStart(2, '0')}`), short: `Q${q + 1} ${yy}` });
    q--; if (q < 0) { q = 3; yy--; }
  }
  return out;
}
function defaultPeriod(rtype, asAt) {
  if (rtype === 'monthly') { const d = new Date(asAt + 'T00:00:00Z'); d.setUTCDate(0); const ym = d.toISOString().slice(0, 7); return { periodFrom: `${ym}-01`, periodTo: lastDay(ym), label: `${MON[+ym.slice(5) - 1]} ${ym.slice(0, 4)}` }; }
  const q = quarters(asAt)[1];                                    // WF-711: last complete calendar quarter
  return { periodFrom: q.from, periodTo: q.to, label: q.short };
}
const typeLabel = v => RTYPE_OPTIONS.find(o => o.value === v)?.label || v;
const titleFor = (rtype, label) => rtype === 'qbr' ? `QBR Pack – ${label}` : rtype === 'monthly' ? `Monthly Performance Pack – ${label}` : `${typeLabel(rtype)} – ${label}`;

export default function Builder() {
  const { id } = useParams();
  const q = useApi(['report', id], `/reports/${id}`, undefined, { enabled: !!id });
  const [step, setStep] = useParam('step', '1');
  const navigate = useNavigate(); const loc = useLocation();
  if (id && q.isLoading) return <Spinner />;
  if (id && q.isError) return [403, 404].includes(q.error?.status)
    ? <RecordNotFound section="reports" list={{ to: '/reports', label: 'Reports' }} noun="Report" id={id} />
    : <><PageHeader section="reports" title="Report" trail={[{ label: 'Edit' }]} /><ErrorState error={q.error} onRetry={q.refetch} /></>;
  const go = v => { if (!r) return; if (!backIfPrevious(navigate, `${loc.pathname}${v === '1' ? '' : `?step=${v}`}`)) setStep(v, { replace: false }); };
  const next = v => setStep(v, { replace: false });
  const r = q.data;
  const editable = !r || r.canEdit;
  return (
    <>
      <PageHeader section="reports" title={r ? r.title : 'New report'}
        trail={r ? [{ label: r.title, to: r.status === 'published' ? linkTo.report(r.id) : undefined }, { label: 'Edit' }] : [{ label: 'New report' }]}
        description={r && <span className="flex items-center gap-3">{r.rtypeLabel} · {periodText(r)} · {r.marketsLabel} <StatusBadge {...reportStatus(r.status)} /></span>}
        actions={r && <Button variant="secondary" to={linkTo.report(r.id)}>Open viewer</Button>}
        tabs={<nav aria-label="Builder steps"><Steps value={step} onChange={v => r && go(v)}
          steps={STEPS.map(s => ({ value: s.key, label: s.label }))} /></nav>} />
      {!editable && <p className="mb-4 rounded-md border border-line bg-surface px-4 py-2.5 text-small text-ink-700">This report is {r.statusLabel.toLowerCase()} and cannot be edited here. Open the viewer to read it.</p>}
      {step === '1' && <SetupStep r={r} editable={editable} onNext={() => next('2')} />}
      {step === '2' && r && <SectionsStep r={r} editable={editable} onBack={() => go('1')} onNext={() => next('3')} />}
      {step === '3' && r && <ContentStep r={r} editable={editable} onBack={() => go('2')} onNext={() => next('4')} />}
      {step === '4' && r && <ReviewStep r={r} onBack={() => go('3')} />}
    </>
  );
}

function useRefresh(r) {
  const qc = useQueryClient();
  return () => { qc.invalidateQueries({ queryKey: ['report', String(r?.id)] }); qc.invalidateQueries({ queryKey: ['reports'] }); };
}

function StepFooter({ onBack, onNext, nextLabel = 'Next', busy, extra, saveDraft }) {
  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
      <div>{onBack && <Button variant="secondary" onClick={onBack}>Back</Button>}</div>
      <div className="flex flex-wrap gap-3">{saveDraft && <Button variant="secondary" loading={busy === 'save'} onClick={saveDraft}>Save draft</Button>}{extra}{onNext && <Button loading={busy === 'next'} onClick={onNext}>{nextLabel}</Button>}</div>
    </div>
  );
}

// ───────── Step 1: set-up (RPT-020) ─────────
function SetupStep({ r, editable, onNext }) {
  const ref = useReference(); const asAt = ref?.asAt || new Date().toISOString().slice(0, 10);
  const navigate = useNavigate(); const toast = useToast(); const refresh = useRefresh(r);
  const [f, setF] = useState(null); const [busy, setBusy] = useState(null); const [err, setErr] = useState({});
  const qs = useMemo(() => quarters(asAt), [asAt]);
  // Unsaved-changes guard (UI-FLOW 3.9.6) for the set-up fields.
  const dirty = !!f && (r
    ? f.title !== r.title || f.periodFrom !== r.periodFrom || f.periodTo !== r.periodTo || f.comparison !== (r.comparison || 'previous') || JSON.stringify(f.markets || []) !== JSON.stringify(r.markets || [])
    : !!f.titleTouched);
  const guard = useLeaveGuard(dirty);
  useEffect(() => {
    if (f) return;
    if (r) setF({ rtype: r.rtype, title: r.title, periodFrom: r.periodFrom, periodTo: r.periodTo, periodLabel: r.periodLabel, markets: r.markets || [], comparison: r.comparison || 'previous', titleTouched: true });
    else if (ref) { const p = defaultPeriod('qbr', asAt); setF({ rtype: 'qbr', periodFrom: p.periodFrom, periodTo: p.periodTo, periodLabel: p.label, title: titleFor('qbr', p.label), markets: [], comparison: 'previous', titleTouched: false }); }
  }, [r, ref, asAt, f]);
  if (!f) return <Spinner />;
  const set = patch => setF(prev => {
    const n = { ...prev, ...patch };
    if (!n.titleTouched && !('title' in patch)) n.title = titleFor(n.rtype, n.periodLabel);
    return n;
  });
  const changeType = rtype => { const p = defaultPeriod(rtype, asAt); set({ rtype, periodFrom: p.periodFrom, periodTo: p.periodTo, periodLabel: p.label }); };
  const lockedType = !!r;
  const save = async (which) => {
    const e = {}; if (!f.title?.trim()) e.title = 'Enter a title.'; if (!f.periodFrom || !f.periodTo || f.periodTo < f.periodFrom) e.period = 'Choose a valid period.'; setErr(e); if (Object.keys(e).length) return;
    setBusy(which);
    const body = { title: f.title, periodFrom: f.periodFrom, periodTo: f.periodTo, periodLabel: f.periodLabel, markets: f.markets.length ? f.markets : null, comparison: f.comparison };
    try {
      if (!r) { const x = await api('/reports', { method: 'POST', body: { ...body, rtype: f.rtype } }); toast('Draft created'); guard.release(); navigate(`/reports/builder/${x.id}?step=${which === 'next' ? '2' : '1'}`); return; }
      if (editable && r.status === 'draft') { await api(`/reports/${r.id}`, { method: 'PATCH', body: { ...body, expectedUpdatedAt: r.updatedAt } }); refresh(); if (which === 'save') toast('Draft saved'); }
      if (which === 'next') onNext();
    } catch (x) { toast(x.message, 'error'); } finally { setBusy(null); }
  };
  const markets = ref?.markets || [];
  const ro = !editable || (r && r.status !== 'draft');
  return (
    <Card className="mx-auto max-w-3xl">
      <SectionHeader title="Set-up" sub="The period drives every widget in the report." />
      <fieldset disabled={ro} className="space-y-4">
        <Select label="Report type (required)" value={f.rtype} onChange={changeType} options={RTYPE_OPTIONS} disabled={lockedType || ro} />
        <Field label="Title" required error={err.title} htmlFor="b-title"><Input id="b-title" value={f.title} maxLength={200} onChange={e => set({ title: e.target.value, titleTouched: true })} /></Field>
        <Field label="Period" required error={err.period}>
          {f.rtype === 'qbr' ? (
            <Select value={f.periodFrom} onChange={v => { const x = qs.find(o => o.value === v); set({ periodFrom: x.from, periodTo: x.to, periodLabel: x.short }); }} options={qs} aria-label="Quarter" />
          ) : f.rtype === 'monthly' ? (
            <Input type="month" aria-label="Month" value={f.periodFrom?.slice(0, 7)} max={asAt.slice(0, 7)} onChange={e => { const ym = e.target.value; if (!ym) return; set({ periodFrom: `${ym}-01`, periodTo: lastDay(ym), periodLabel: `${MON[+ym.slice(5) - 1]} ${ym.slice(0, 4)}` }); }} />
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <Input type="date" aria-label="From" value={f.periodFrom} onChange={e => set({ periodFrom: e.target.value, periodLabel: `${e.target.value} – ${f.periodTo}` })} />
              <Input type="date" aria-label="To" value={f.periodTo} onChange={e => set({ periodTo: e.target.value, periodLabel: `${f.periodFrom} – ${e.target.value}` })} />
            </div>)}
        </Field>
        <Field label="Markets" help="Leave all unticked for all markets.">
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            {markets.map(m => <Checkbox key={m.code} label={m.name} checked={f.markets.includes(m.code)} onChange={c => set({ markets: c ? [...f.markets, m.code] : f.markets.filter(x => x !== m.code) })} />)}
          </div>
        </Field>
        <div><p className="label">Comparison</p>
          <Segmented label="Comparison" value={f.comparison} onChange={v => set({ comparison: v })} options={[{ value: 'previous', label: 'Previous period' }, { value: 'last_year', label: 'Same period last year' }]} /></div>
      </fieldset>
      <StepFooter busy={busy} saveDraft={!ro ? () => save('save') : null} onNext={() => (ro ? onNext() : save('next'))} nextLabel={r ? 'Next' : 'Create draft'} />
      {guard.dialog}
    </Card>
  );
}

// ───────── Step 2: sections (RPT-021) ─────────
function SectionsStep({ r, editable, onBack, onNext }) {
  const [list, setList] = useState(() => r.sections.map(s => ({ id: s.id, kind: s.kind, title: s.title, included: s.included })));
  const [custom, setCustom] = useState({ title: '', commentary: '' }); const [busy, setBusy] = useState(null);
  const toast = useToast(); const refresh = useRefresh(r);
  const move = (i, d) => setList(l => { const n = [...l]; const [x] = n.splice(i, 1); n.splice(i + d, 0, x); return n; });
  const save = async which => {
    setBusy(which);
    try { await api(`/reports/${r.id}`, { method: 'PATCH', body: { sections: list } }); refresh(); if (which === 'save') toast('Sections saved'); if (which === 'next') onNext(); }
    catch (e) { toast(e.message, 'error'); } finally { setBusy(null); }
  };
  const ro = !editable || r.status !== 'draft';
  return (
    <Card className="mx-auto max-w-3xl">
      <SectionHeader title="Sections" sub="Switch sections on or off and set their order. The commercial section is shown only to readers who may see prices." />
      <ol className="divide-y divide-line-soft rounded-md border border-line">
        {list.map((s, i) => (
          <li key={s.id || `n${i}`} className="flex items-center gap-3 px-3 py-2">
            <span className="tnum w-6 text-caption text-ink-400">{i + 1}</span>
            <Checkbox className="flex-1" label={<span className={cx(!s.included && 'text-ink-500')}>{s.title}{s.kind === 'custom' && <span className="ml-2 text-caption text-ink-500">(custom)</span>}</span>} checked={s.included} disabled={ro}
              onChange={c => setList(l => l.map((x, j) => j === i ? { ...x, included: c } : x))} />
            <IconButton icon={ArrowUp} label={`Move ${s.title} up`} size={32} disabled={ro || i === 0} onClick={() => move(i, -1)} />
            <IconButton icon={ArrowDown} label={`Move ${s.title} down`} size={32} disabled={ro || i === list.length - 1} onClick={() => move(i, 1)} />
          </li>))}
      </ol>
      {!ro && (
        <div className="mt-4 rounded-md border border-line p-4">
          <p className="mb-2 text-subtitle text-ink-900">Custom section</p>
          <div className="space-y-3">
            <Input aria-label="Custom section title" placeholder="Section title" value={custom.title} onChange={e => setCustom({ ...custom, title: e.target.value })} />
            <TextArea aria-label="Custom section text" rows={3} placeholder="Text (you can edit it in step 3)" value={custom.commentary} onChange={e => setCustom({ ...custom, commentary: e.target.value })} />
            <Button variant="secondary" icon={Plus} disabled={!custom.title.trim()} onClick={() => { setList(l => [...l, { kind: 'custom', title: custom.title.trim(), commentary: custom.commentary, included: true }]); setCustom({ title: '', commentary: '' }); }}>Add section</Button>
          </div>
        </div>)}
      <StepFooter onBack={onBack} busy={busy} saveDraft={!ro ? () => save('save') : null} onNext={() => (ro ? onNext() : save('next'))} />
    </Card>
  );
}

// ───────── Step 3: content (RPT-022) ─────────
function ContentStep({ r, editable, onBack, onNext }) {
  const sections = r.sections.filter(s => s.included && s.kind !== 'cover');
  return (
    <div className="space-y-4">
      {sections.map(s => <SectionEditor key={s.id} r={r} s={s} editable={editable} />)}
      <StepFooter onBack={onBack} onNext={onNext} nextLabel="Review" />
    </div>
  );
}

function SectionEditor({ r, s, editable }) {
  const [commentary, setCommentary] = useState(s.commentary || ''); const [hl, setHl] = useState(() => [...(s.highlights || []), '', '', '', '', ''].slice(0, 5));
  const [noComm, setNoComm] = useState(s.noCommentary); const [live, setLive] = useState(null); const [busy, setBusy] = useState(false); const [saved, setSaved] = useState(null);
  const toast = useToast(); const refresh = useRefresh(r);
  const patch = async body => {
    try { await api(`/reports/${r.id}/sections/${s.id}`, { method: 'PATCH', body }); setSaved(new Date()); refresh(); }
    catch (e) { toast(e.message, 'error'); }
  };
  const reload = async () => { setBusy(true); try { setLive(await api(`/reports/${r.id}/sections/${s.id}/preview`)); toast('Data refreshed'); } catch (e) { toast(e.message, 'error'); } finally { setBusy(false); } };
  const sec = live || s;
  return (
    <Card id={`s-${s.id}`}>
      <SectionHeader title={s.title} sub={sec.hasData === false ? 'No data for this period — you can switch this section off in step 2.' : 'Live preview for the chosen period and markets'}
        actions={<>{s.kind !== 'custom' && <Button size="sm" variant="secondary" icon={RefreshCw} loading={busy} onClick={reload}>Refresh data</Button>}
          {editable && <Button size="sm" variant="ghost" onClick={() => patch({ included: false })}>Switch off</Button>}</>} />
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-5">
        <div className="min-w-0 xl:col-span-3"><div className="rounded-md border border-line-soft p-4">{s.kind === 'custom' ? <p className="text-small text-ink-500">Custom section: the text on the right is the content.</p> : <SectionBody section={sec} report={r} />}</div></div>
        <div className="space-y-3 xl:col-span-2">
          <Field label="Zeus commentary" help={`${commentary.length.toLocaleString('en-GB')} / 5,000 characters. Blank lines start new paragraphs.`} htmlFor={`c-${s.id}`}>
            <TextArea id={`c-${s.id}`} rows={8} maxLength={5000} value={commentary} disabled={!editable || noComm} onChange={e => setCommentary(e.target.value)}
              onBlur={() => commentary !== (s.commentary || '') && patch({ commentary })} />
          </Field>
          {s.needsCommentary && <Checkbox label="No commentary needed" checked={noComm} disabled={!editable} onChange={c => { setNoComm(c); patch({ noCommentary: c }); }} />}
          <fieldset><legend className="label">Highlights (up to 5, shown at the top)</legend>
            <div className="space-y-2">{hl.map((h, i) => <Input key={i} aria-label={`Highlight ${i + 1}`} value={h} maxLength={140} disabled={!editable} placeholder={`Highlight ${i + 1}`}
              onChange={e => setHl(x => x.map((y, j) => j === i ? e.target.value : y))} onBlur={() => patch({ highlights: hl.filter(Boolean) })} />)}</div>
          </fieldset>
          {saved && <p className="text-caption text-success-fg">Saved {saved.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</p>}
        </div>
      </div>
    </Card>
  );
}

// ───────── Step 4: review and publish (RPT-023) ─────────
function ReviewStep({ r, onBack }) {
  const { can } = useAuth(); const toast = useToast(); const refresh = useRefresh(r); const navigate = useNavigate();
  const [confirm, setConfirm] = useState(null);
  const included = r.sections.filter(s => s.included);
  const missing = included.filter(s => s.needsCommentary && !s.noCommentary && !s.commentary?.trim());
  const [actionsReviewed, setActionsReviewed] = useState(false); const [commercialChecked, setCommercialChecked] = useState(false);
  const hasCommercial = included.some(s => s.commercial);
  const checks = [
    { ok: !missing.length, label: 'Every section has commentary', detail: missing.length ? `Missing: ${missing.map(s => s.title).join(', ')}` : null },
    { ok: actionsReviewed, label: 'Actions reviewed', toggle: setActionsReviewed },
    hasCommercial && { ok: commercialChecked, label: 'Commercial section checked', toggle: setCommercialChecked },
  ].filter(Boolean);
  const ready = checks.every(c => c.ok);
  const T = to => r.allowedTransitions.find(t => t.to === to);
  const go = async (to, comment) => {
    const x = await api(`/reports/${r.id}/transitions`, { method: 'POST', body: { to, comment } });
    refresh(); toast(to === 'published' ? 'Report published' : to === 'in_review' ? 'Submitted for review' : 'Returned for changes');
    if (to === 'published') navigate(linkTo.report(x.id));
  };
  return (
    <>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-4">
        <div className="space-y-4 xl:col-span-3">
          {included.map((s, i) => (
            <section key={s.id} className="rounded-lg border border-line bg-surface p-6">
              {s.kind !== 'cover' && <h2 className="mb-4 border-b border-line pb-3 text-[18px] font-semibold text-ink-900"><span className="tnum mr-2 font-normal text-ink-400">{i + 1}</span>{s.title}</h2>}
              {s.kind !== 'cover' && <Highlights items={s.highlights} />}
              <SectionBody section={s} report={r} />
              {s.kind !== 'cover' && s.commentary && <div className="mt-5 border-t border-line pt-4"><p className="mb-1 text-caption font-medium text-ink-500">Zeus commentary</p><p className="whitespace-pre-line text-body text-ink-900">{s.commentary}</p></div>}
            </section>))}
        </div>
        <div className="xl:col-span-1">
          <Card className="sticky top-20">
            <SectionHeader title="Before publishing" />
            <ul className="space-y-3">
              {checks.map(c => (
                <li key={c.label} className="flex items-start gap-2">
                  {c.toggle ? <Checkbox checked={c.ok} onChange={c.toggle} label={c.label} />
                    : <><span className={cx('mt-[7px] h-2 w-2 shrink-0 rounded-pill', c.ok ? 'bg-success-solid' : 'border border-ink-400')} role="img" aria-label={c.ok ? 'Done' : 'Not done'} />
                      <span className="text-body text-ink-900">{c.label}{c.detail && <span className="block text-small text-danger-fg">{c.detail}</span>}</span></>}
                </li>))}
            </ul>
            <div className="mt-5 flex flex-col gap-2">
              {T('in_review') && <Button variant="secondary" disabled={!ready} onClick={() => setConfirm({ to: 'in_review', title: 'Submit for review', message: 'The report moves to In review. Zeus users who can publish (account manager, administrator) are notified.' })}>Submit for review</Button>}
              {T('published') && can('reports.publish') && <Button disabled={!ready} onClick={() => setConfirm({ to: 'published', title: 'Publish report', message: `Publishing freezes the data snapshot for ${periodText(r)}. Circle K users permitted to see this report (${r.marketsLabel}) and Zeus users are notified.` })}>Publish</Button>}
              {T('draft') && <Button variant="ghost" onClick={() => setConfirm({ to: 'draft', reason: true, title: 'Return for changes', message: 'The author is notified with your comment.' })}>Return for changes</Button>}
              {!r.allowedTransitions.length && <p className="text-small text-ink-500">No actions available for this report.</p>}
            </div>
          </Card>
        </div>
      </div>
      <StepFooter onBack={onBack} />
      <ConfirmDialog open={!!confirm} onClose={() => setConfirm(null)} title={confirm?.title} message={confirm?.message} reason={confirm?.reason} confirmLabel={confirm?.title} onConfirm={c => go(confirm.to, c || undefined)} />
    </>
  );
}
