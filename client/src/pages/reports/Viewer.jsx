// Report viewer (spec 4.13.2, RPT-010..014): paged print-friendly document rendered from the published snapshot.
import { useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Download, Printer, ChevronDown, ChevronUp } from 'lucide-react';
import {
  PageHeader, Card, Button, StatusBadge, Modal, Field, TextArea, Input, Select, useToast, ConfirmDialog, ThreadMessage, Spinner, ErrorState, RecordNotFound, cx, SectionHeader, Timeline,
} from '@/components/ui';
import { useApi } from '@/lib/hooks.js';
import { api, download } from '@/lib/api.js';
import { date, dateTime } from '@/lib/format.js';
import { SectionBody, Highlights, reportStatus, periodText } from '@/components/reports/SectionBody.jsx';
import { ActionsTable } from './Library.jsx';

/** Print layout (DS-156): A4 landscape, one section per page, app chrome hidden. */
export const PRINT_CSS = `
@page { size: A4 landscape; margin: 10mm; }
@media print {
  body * { visibility: hidden !important; }
  #report-print, #report-print * { visibility: visible !important; }
  #report-print { position: absolute; left: 0; top: 0; width: 100%; }
  .no-print { display: none !important; }
  .report-page { break-after: page; box-shadow: none !important; border: 0 !important; }
  .report-page:last-child { break-after: auto; }
}`;

export default function Viewer() {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const q = useApi(['report', id], `/reports/${id}`);
  const r = q.data;
  const toast = useToast(); const qc = useQueryClient();
  const [ack, setAck] = useState(false); const [addAction, setAddAction] = useState(false); const [confirm, setConfirm] = useState(null);

  useEffect(() => {                                     // ?print=1 → print fallback when the server has no PDF renderer
    if (r && params.get('print') === '1') { const t = setTimeout(() => { window.print(); const n = new URLSearchParams(params); n.delete('print'); setParams(n, { replace: true }); }, 600); return () => clearTimeout(t); }
  }, [r, params, setParams]);

  if (q.isLoading) return <Spinner />;
  if (q.isError) return [403, 404].includes(q.error?.status)
    ? <RecordNotFound section="reports" list={{ to: '/reports', label: 'Reports' }} noun="Report" id={id} />
    : <><PageHeader section="reports" title="Report" trail={[{ label: 'Report' }]} /><Card><ErrorState error={q.error} onRetry={q.refetch} /></Card></>;
  const refresh = () => { qc.invalidateQueries({ queryKey: ['report', id] }); qc.invalidateQueries({ queryKey: ['reports'] }); qc.invalidateQueries({ queryKey: ['report-actions'] }); };
  const pdf = () => r.pdfAvailable ? download(`/reports/${r.id}/pdf`).catch(() => window.print()) : window.print();
  const transition = async (to, comment) => { await api(`/reports/${r.id}/transitions`, { method: 'POST', body: { to, comment } }); refresh(); toast(`Report ${to === 'archived' ? 'archived' : to === 'draft' ? 'withdrawn to draft' : 'updated'}`); };
  const archive = r.allowedTransitions.find(t => t.to === 'archived');
  const withdraw = r.allowedTransitions.find(t => t.to === 'draft' && r.status === 'published');
  const restore = r.allowedTransitions.find(t => t.to === 'published' && r.status === 'archived');
  const sections = r.sections.filter(s => s.included);

  return (
    <>
      <style>{PRINT_CSS}</style>
      <div className="no-print">
        <PageHeader section="reports" title={r.title} trail={[{ label: r.title }]}
          description={<span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>{r.rtypeLabel} · {periodText(r)} · {r.marketsLabel}</span><StatusBadge {...reportStatus(r.status)} />
            {r.publishedAt && <span className="text-small text-ink-500">Published {date(r.publishedAt)} by {r.publishedBy}</span>}
          </span>}
          actions={<>
            {r.uploaded
              ? <Button icon={Download} onClick={() => download(`/reports/${r.id}/file`)}>Download PDF</Button>
              : <><Button icon={r.pdfAvailable ? Download : Printer} onClick={pdf}>Download PDF</Button>
                <Button variant="secondary" onClick={() => download(`/reports/${r.id}/data`)}>Data (Excel)</Button></>}
            {r.canAcknowledge && <Button variant="secondary" onClick={() => setAck(true)}>{r.acknowledgedAt ? 'Acknowledge again' : 'Acknowledge'}</Button>}
            {r.canAddAction && <Button variant="secondary" onClick={() => setAddAction(true)}>Add action</Button>}
            {r.canEdit && <Button variant="secondary" to={`/reports/builder/${r.id}`}>Edit</Button>}
            {archive && <Button variant="ghost" onClick={() => setConfirm({ to: 'archived', title: 'Archive report', message: 'The report leaves the library’s default view. It stays available under the Archived filter.' })}>Archive</Button>}
            {restore && <Button variant="ghost" onClick={() => transition('published')}>Restore</Button>}
            {withdraw && <Button variant="ghost" onClick={() => setConfirm({ to: 'draft', reason: true, title: 'Withdraw to draft', message: 'The report is withdrawn for reissue. Circle K readers are notified; on re-publication the title is marked “reissued”.' })}>Withdraw</Button>}
          </>} />
        {r.acknowledgedAt && (
          <div className="mb-4 flex items-start gap-2.5 rounded-md border border-line bg-surface px-4 py-2.5 text-small text-ink-700">
            <span className="mt-[6px] h-1.5 w-1.5 shrink-0 rounded-pill bg-success-solid" aria-hidden />
            <span>Acknowledged by <strong>{r.acknowledgedBy}</strong> (Circle K) on {dateTime(r.acknowledgedAt)}{r.ackNote && <> — “{r.ackNote}”</>}</span>
          </div>)}
        {r.status !== 'published' && r.status !== 'archived' && <p className="mb-4 rounded-md border border-line bg-surface px-4 py-2.5 text-small text-ink-700">This report is not published. Figures are live and will be frozen when it is published.</p>}
      </div>

      {r.uploaded ? <UploadedPreview r={r} /> : (
        <div className="flex items-start gap-6">
          <nav aria-label="Contents" className="no-print sticky top-20 hidden w-56 shrink-0 xl:block">
            <p className="mb-2 px-2 text-caption font-medium text-ink-500">Contents</p>
            <ol className="space-y-1">
              {sections.map((s, i) => <li key={s.id}><a href={`#s-${s.id}`} className="block rounded px-2 py-1 text-small text-ink-700 hover:bg-canvas-alt hover:text-ink-900"><span className="tnum mr-1.5 text-ink-400">{i + 1}</span>{s.title}</a></li>)}
            </ol>
          </nav>
          <div id="report-print" className="mx-auto w-full min-w-0 max-w-[1120px] space-y-6">
            {sections.map((s, i) => <ReportPage key={s.id} s={s} n={i + 1} r={r} />)}
          </div>
        </div>
      )}

      {!r.uploaded && (
        <div className="no-print mx-auto mt-6 grid max-w-[1120px] grid-cols-1 gap-4 xl:grid-cols-3">
          <Card className="xl:col-span-2"><SectionHeader title="Actions raised on this report" /><ActionsTable items={r.actions} showReport={false} onChanged={refresh} /></Card>
          <Card><SectionHeader title="History" /><Timeline events={r.events} /></Card>
        </div>)}

      <AckModal open={ack} onClose={() => setAck(false)} r={r} onDone={refresh} />
      <ActionModal open={addAction} onClose={() => setAddAction(false)} r={r} onDone={refresh} />
      <ConfirmDialog open={!!confirm} onClose={() => setConfirm(null)} title={confirm?.title} message={confirm?.message} reason={confirm?.reason}
        confirmLabel={confirm?.title} danger={confirm?.to === 'draft'} onConfirm={c => transition(confirm.to, c || undefined)} />
      {params.get('print') === '1' && <p className="no-print mt-4 text-center text-small text-ink-500">Opening the print dialog — choose “Save as PDF”.</p>}
    </>
  );
}

function ReportPage({ s, n, r }) {
  const cover = s.kind === 'cover';
  return (
    <section id={`s-${s.id}`} className={cx('report-page scroll-mt-20 rounded-lg border border-line bg-surface p-6', cover && 'overflow-hidden')} aria-label={s.title}>
      {!cover && (
        <header className="mb-4 flex items-baseline justify-between gap-4 border-b border-line pb-3">
          <h2 className="text-[18px] font-semibold text-ink-900"><span className="tnum mr-2 font-normal text-ink-400">{n}</span>{s.title}</h2>
          <span className="hidden text-caption text-ink-500 print:inline">{r.title}</span>
        </header>)}
      {!cover && <Highlights items={s.highlights} />}
      <SectionBody section={s} report={r} />
      {!cover && s.commentary && (
        <div className="mt-5 border-t border-line pt-4">
          <p className="mb-1 text-caption font-medium text-ink-500">Zeus commentary</p>
          <div className="whitespace-pre-line text-body text-ink-900">{s.commentary}</div>
        </div>)}
      {!cover && (r.status === 'published' || r.status === 'archived') && <SectionComments r={r} s={s} />}
    </section>
  );
}

function SectionComments({ r, s }) {
  const [open, setOpen] = useState(false); const [body, setBody] = useState(''); const [busy, setBusy] = useState(false);
  const q = useApi(['report-comments', s.id], `/reports/${r.id}/sections/${s.id}/comments`, undefined, { enabled: open });
  const toast = useToast(); const qc = useQueryClient();
  const post = async () => {
    if (!body.trim()) return; setBusy(true);
    try { await api(`/reports/${r.id}/sections/${s.id}/comments`, { method: 'POST', body: { body } }); setBody(''); q.refetch(); qc.invalidateQueries({ queryKey: ['report', String(r.id)] }); }
    catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  };
  return (
    <div className="no-print mt-4 border-t border-line pt-3">
      <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open} className="inline-flex items-center gap-1 text-small font-medium text-ink-700 hover:text-ink-900">
        Comments <span className="tnum text-ink-500">{s.commentCount}</span>{open ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
      </button>
      {open && (
        <div className="mt-2">
          {q.isLoading ? <Spinner /> : (q.data?.items || []).map(c => <ThreadMessage key={c.id} m={c} />)}
          {!q.isLoading && !q.data?.items?.length && <p className="py-2 text-small text-ink-500">No comments yet.</p>}
          <div className="mt-2 flex items-start gap-2">
            <TextArea rows={2} className="min-h-[60px]" value={body} onChange={e => setBody(e.target.value)} placeholder="Add a comment for Zeus and Circle K" aria-label={`Comment on ${s.title}`} />
            <Button loading={busy} onClick={post} disabled={!body.trim()}>Post</Button>
          </div>
        </div>)}
    </div>
  );
}

function UploadedPreview({ r }) {
  const [url, setUrl] = useState(null); const [err, setErr] = useState(null);
  useEffect(() => {
    let u; api(`/reports/${r.id}/file`, { query: { inline: 1 }, raw: true }).then(res => res.blob()).then(b => { u = URL.createObjectURL(b); setUrl(u); }).catch(setErr);
    return () => u && URL.revokeObjectURL(u);
  }, [r.id]);
  if (err) return <ErrorState error={err} />;
  return <Card padded={false} className="overflow-hidden">{url ? <iframe title={r.title} src={url} className="h-[80vh] w-full" /> : <Spinner />}</Card>;
}

function AckModal({ open, onClose, r, onDone }) {
  const [note, setNote] = useState(''); const [busy, setBusy] = useState(false); const toast = useToast();
  const go = async () => {
    setBusy(true);
    try { await api(`/reports/${r.id}/acknowledge`, { method: 'POST', body: { note } }); toast('Report acknowledged'); onDone(); onClose(); }
    catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title="Acknowledge report" width={520} footer={<><Button variant="tertiary" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={go}>Acknowledge</Button></>}>
      <p className="text-body text-ink-900">I confirm Circle K has reviewed <strong>{r.title}</strong>.</p>
      <Field className="mt-4" label="Note (optional)" htmlFor="ack-note"><TextArea id="ack-note" rows={3} value={note} onChange={e => setNote(e.target.value)} /></Field>
      <p className="mt-2 text-small text-ink-500">Acknowledging does not lock comments or actions. Zeus is notified.</p>
    </Modal>
  );
}

function ActionModal({ open, onClose, r, onDone }) {
  const [f, setF] = useState({ action: '', ownerId: '', ownerText: '', due: '' }); const [busy, setBusy] = useState(false); const [err, setErr] = useState({});
  const owners = useApi('report-owners', '/reports/owners', undefined, { enabled: open });
  const toast = useToast();
  const go = async () => {
    const e = {}; if (!f.action.trim()) e.action = 'Describe the action.'; if (!f.due) e.due = 'Set a due date.'; setErr(e); if (Object.keys(e).length) return;
    setBusy(true);
    try {
      await api(`/reports/${r.id}/actions`, { method: 'POST', body: { action: f.action, due: f.due, ownerId: f.ownerId ? +f.ownerId : null, ownerText: f.ownerText || null } });
      toast('Action added'); setF({ action: '', ownerId: '', ownerText: '', due: '' }); onDone(); onClose();
    } catch (x) { toast(x.message, 'error'); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title="Add action" width={560} footer={<><Button variant="tertiary" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={go}>Add action</Button></>}>
      <div className="space-y-4">
        <Field label="Action" required error={err.action} htmlFor="act-text"><TextArea id="act-text" rows={3} value={f.action} onChange={e => setF({ ...f, action: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-4">
          <Select label="Owner" value={f.ownerId} onChange={v => setF({ ...f, ownerId: v })} placeholder="Named below" options={(owners.data?.items || []).map(u => ({ value: String(u.id), label: `${u.name} (${u.org === 'zeus' ? 'Zeus' : 'Circle K'})` }))} />
          <Field label="Due date" required error={err.due} htmlFor="act-due"><Input id="act-due" type="date" value={f.due} onChange={e => setF({ ...f, due: e.target.value })} /></Field>
        </div>
        {!f.ownerId && <Field label="Owner (name or team)" htmlFor="act-owner"><Input id="act-owner" value={f.ownerText} onChange={e => setF({ ...f, ownerText: e.target.value })} placeholder="e.g. Circle K Ireland ops" /></Field>}
      </div>
    </Modal>
  );
}
