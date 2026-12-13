// Document detail (spec 4.14.3, DOC-020..025) with the approval workflow (5.4).
import { BASE } from '@/lib/base.js';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Download, CloudUpload } from 'lucide-react';
import {
  PageHeader, Grid, Col, Card, SectionHeader, Button, StatusBadge, DefList, Timeline, DataTable, FileTypeIcon, ConfirmDialog, Drawer,
  Field, Input, TextArea, EmptyState, ErrorState, Spinner, useToast, Menu, RecordAsync, RelatedCard,
} from '@/components/ui';
import { useApi } from '@/lib/hooks.js';
import { api } from '@/lib/api.js';
import { date, dateTime, bytes } from '@/lib/format.js';
import { DocStatus, downloadDoc, previewUrl, daysLabel, SrOnly } from '@/components/documents/common.jsx';
import UploadModal from '@/components/documents/UploadModal.jsx';
import { AskAboutButton } from '@/components/assistant/Panel.jsx';
import { linkTo } from '@/lib/links.js';

export default function Detail() {
  const { id } = useParams();
  const q = useApi(['documents', 'detail', id], `/documents/${id}`);
  return <RecordAsync q={q} section="documents" list={{ to: '/documents/browse', label: 'Browse' }} noun="Document" id={id}>{d => <DocumentView d={d} refetch={q.refetch} />}</RecordAsync>;
}

function DocumentView({ d, refetch }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [upload, setUpload] = useState(false);
  const [dialog, setDialog] = useState(null);   // 'approve' | 'reject' | 'archive' | 'restore'
  const [force, setForce] = useState(false);
  const [edit, setEdit] = useState(false);
  const approveT = d.allowedTransitions.find(t => t.to === 'approved' && !t.restore);
  const rejectT = d.allowedTransitions.find(t => t.to === 'rejected');
  const archiveT = d.allowedTransitions.find(t => t.to === 'archived');
  const restoreT = d.allowedTransitions.find(t => t.restore);
  const refresh = () => { qc.invalidateQueries({ queryKey: ['documents'] }); refetch(); };

  const transition = async (to, comment, extra = {}) => {
    try {
      await api(`/documents/${d.id}/transitions`, { method: 'POST', body: { to, comment, ...extra } });
      toast({ approved: extra.restore ? 'Document restored.' : 'Version approved — it is now current.', rejected: 'Version rejected. The uploader has been told why.', archived: 'Document archived.' }[to]);
      setForce(false); refresh();
    } catch (e) {
      if (e.code === 'evidence_in_use') { setForce(e.message); throw new Error(e.message); }
      throw e;
    }
  };
  const subscribe = async () => {
    await api('/documents/subscriptions', { method: d.subscribed ? 'DELETE' : 'PUT', body: { target: 'document', targetId: String(d.id) } });
    toast(d.subscribed ? 'You will no longer get alerts for this document.' : 'You will be alerted about new versions and expiry.'); refetch();
  };
  const copyLink = async () => { try { await navigator.clipboard.writeText(window.location.href); toast('Link copied.'); } catch { toast('Copy the address from the browser bar.', 'info'); } };

  return (
    <>
      <PageHeader section="documents" title={d.name} trail={[{ label: 'Browse', to: '/documents/browse' }, { label: d.name }]}
        actions={<>
          <AskAboutButton entity="document" refId={d.id} label={d.name} />
          <Button icon={Download} onClick={() => downloadDoc(d.id)}>Download</Button>
          {d.can.upload && <Button variant="secondary" icon={CloudUpload} onClick={() => setUpload(true)}>Upload new version</Button>}
          {approveT && <Button variant="secondary" disabled={approveT.disabled} title={approveT.reason || undefined} onClick={() => setDialog('approve')}>Approve {d.pendingVersion?.version}</Button>}
          {rejectT && <Button variant="secondary" onClick={() => setDialog('reject')}>Reject</Button>}
          <Menu items={[
            d.can.subscribe && { label: d.subscribed ? 'Unsubscribe from alerts' : 'Subscribe to alerts', onClick: subscribe },
            { label: 'Copy link', onClick: copyLink },
            { label: 'Send an enquiry', onClick: () => { window.location.href = `${BASE}/enquiries/new?contextType=document&contextId=${d.id}&subject=${encodeURIComponent(`Question about ${d.name}`)}`; } },
            d.can.edit && { label: 'Edit properties', onClick: () => setEdit(true) },
            d.can.manageAccess && { label: 'Change visibility', onClick: () => { window.location.href = `${BASE}/documents/access?doc=${d.id}`; } },
            archiveT && { divider: true }, archiveT && { label: 'Archive', danger: true, onClick: () => setDialog('archive') },
            restoreT && { label: 'Restore', onClick: () => setDialog('restore') },
          ]} />
        </>}>
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-small text-ink-500">
          <span className="tnum font-medium text-ink-900">{d.version}</span>
          <DocStatus status={d.displayStatus} />
          {d.daysRemaining != null && d.status === 'approved' && <span className={d.daysRemaining < 0 ? 'text-danger-fg' : d.daysRemaining <= 90 ? 'text-warning-fg' : ''}>{daysLabel(d.daysRemaining)}</span>}
          <span className="inline-flex items-center gap-1.5"><FileTypeIcon mime={d.mime} size={16} />{d.fileType.toUpperCase()} · {bytes(d.size)}</span>
          {d.subscribed && <span>Subscribed to alerts</span>}
        </div>
      </PageHeader>

      {d.status === 'archived' && <Banner tone="neutral">This document is <strong>archived</strong> and withdrawn from use{d.archiveReason ? `: ${d.archiveReason}` : '.'} It is kept for record.</Banner>}
      {d.pendingVersion && <Banner tone="pending">Version <strong>{d.pendingVersion.version}</strong> uploaded by {d.pendingVersion.uploadedBy} on {date(d.pendingVersion.uploadedAt)} is <strong>awaiting approval</strong>{d.pendingVersion.changeNote ? ` — “${d.pendingVersion.changeNote}”` : ''}.{approveT?.disabled ? ` ${approveT.reason}` : ''}</Banner>}
      {d.status === 'rejected' && <Banner tone="danger">This upload was <strong>rejected</strong>: {d.versions.find(v => v.lifecycle === 'rejected')?.rejectReason || 'no reason given'}. Upload a corrected file as a new version.</Banner>}

      <Grid>
        <Col span={8}>
          <Card className="mb-4">
            <SectionHeader title="Preview" actions={d.pendingVersion && <PreviewSwitch d={d} />} />
            <Preview d={d} />
          </Card>
          <Card>
            <SectionHeader title="Versions" count={d.versions.length} />
            <DataTable compact stickyFirst={false} data={d.versions} rowKey={v => v.id} columns={[
              { key: 'version', label: 'Version', render: v => <span className="tnum font-medium">{v.version}</span> },
              { key: 'issueDate', label: 'Issued', render: v => <span className="whitespace-nowrap">{date(v.issueDate)}</span> },
              { key: 'expiryDate', label: 'Expires', render: v => <span className="whitespace-nowrap">{v.expiryDate ? date(v.expiryDate) : '–'}</span> },
              { key: 'status', label: 'Status', render: v => <StatusBadge status={v.status} /> },
              { key: 'uploadedBy', label: 'Uploaded by', render: v => <span className="whitespace-nowrap">{v.uploadedBy}<span className="block text-caption text-ink-500">{date(v.uploadedAt)}</span></span> },
              { key: 'approvedBy', label: 'Approved by', render: v => v.approvedBy ? <span className="whitespace-nowrap">{v.approvedBy}<span className="block text-caption text-ink-500">{date(v.approvedAt)}</span></span> : '–' },
              { key: 'changeNote', label: 'Change note', render: v => <span className="text-small">{v.changeNote || '–'}{v.rejectReason && <span className="block text-danger-fg">Rejected: {v.rejectReason}</span>}</span> },
              { key: 'dl', label: <SrOnly>Download</SrOnly>, align: 'right', render: v => <button type="button" aria-label={`Download ${v.version}`} className="rounded p-1 text-ink-500 hover:bg-canvas-alt hover:text-ink-900" onClick={() => downloadDoc(d.id, v.id)}><Download size={16} /></button> },
            ]} />
          </Card>
        </Col>

        <Col span={4}>
          <Card className="mb-4">
            <SectionHeader title="Properties" actions={d.can.edit && <Button size="sm" variant="tertiary" onClick={() => setEdit(true)}>Edit</Button>} />
            <DefList rows={[
              ['Category', <Link key="cat" to={`/documents/browse?category=${encodeURIComponent(d.categoryId)}`} className="text-blue-600 hover:underline">{d.categoryName}</Link>], ['Document type', d.type.name], ['Family', d.familyName || '–'],
              ['Products', d.allProducts ? <Link key="all" to="/catalogue/products" className="text-blue-600 hover:underline">All products</Link> : d.products.length ? <span className="flex flex-wrap justify-end gap-x-2 gap-y-0.5">{d.products.map(p => <Link key={p.sku} to={linkTo.product(p.sku)} className="whitespace-nowrap text-blue-600 hover:text-blue-700">{p.sku}</Link>)}</span> : 'Not product-specific'],
              ['Markets', d.markets ? d.markets.join(', ') : 'All markets'],
              d.regulations.length > 0 && ['Regulations', d.regulations.join(', ')],
              ['Issue date', date(d.issueDate)],
              ['Expiry date', d.expiryDate ? <span>{date(d.expiryDate)} {d.daysRemaining != null && <span className={d.daysRemaining < 0 ? 'block text-caption text-danger-fg' : d.daysRemaining <= 90 ? 'block text-caption text-warning-fg' : 'block text-caption text-ink-500'}>{daysLabel(d.daysRemaining)}</span>}</span> : (d.noExpiry ? 'Does not expire' : '–')],
              ['Issuing body / laboratory', d.issuingBody || '–'], ['Reference number', d.referenceNo || '–'], ['Language', (d.language || 'en').toUpperCase()],
              d.tags.length > 0 && ['Tags', d.tags.join(', ')],
              ['Visibility', { all: 'All users', commercial: 'Commercial roles', zeus_internal: 'Zeus internal' }[d.visibility]],
              ['Uploaded by', d.uploadedBy ? `${d.uploadedBy}, ${date(d.createdAt)}` : '–'],
              ['Approved by', d.approvedBy ? `${d.approvedBy}, ${date(d.approvedAt)}` : '–'],
              ['Checksum (SHA-256)', <code key="c" className="text-caption">{d.checksum}</code>],
            ]} />
          </Card>
          <RelatedCard entity="document" id={d.id} className="mb-4" fallback={[
            { key: 'products', label: 'Products', items: (d.products || []).map(p => ({ to: linkTo.product(p.sku), title: p.sku, sub: p.name })) },
            { key: 'used', label: 'Used in', items: (d.usedIn || []).map(u => ({ to: u.link, title: u.label })) },
          ]} />
          <Card className="mb-4">
            <SectionHeader title="Activity" />
            <Timeline events={[...d.events].reverse()} />
          </Card>
          {d.can.seesDownloads && (
            <Card>
              <SectionHeader title="Download log" sub="Visible to Zeus only" />
              {d.downloads?.length ? (
                <ul className="divide-y divide-line-soft">{d.downloads.map((x, i) => (
                  <li key={i} className="flex items-center justify-between gap-2 py-1.5 text-small"><span>{x.user} <span className="text-ink-500">({x.org === 'zeus' ? 'Zeus' : 'Circle K'})</span></span><span className="text-ink-500">{x.version} · {dateTime(x.at)}</span></li>))}</ul>
              ) : <p className="text-body text-ink-500">No downloads yet.</p>}
            </Card>)}
        </Col>
      </Grid>

      <UploadModal open={upload} onClose={() => setUpload(false)} document={d} onDone={refresh} />
      <ConfirmDialog open={dialog === 'approve'} onClose={() => setDialog(null)} title={`Approve ${d.pendingVersion?.version || ''}`} confirmLabel="Approve"
        message={d.currentVersionId && d.status === 'approved' ? `Version ${d.pendingVersion?.version} becomes current and ${d.version} is superseded. Subscribers are notified.` : 'The document is released to everyone permitted to see it. Subscribers are notified.'}
        onConfirm={() => transition('approved', undefined, { versionId: approveT?.versionId })} />
      <ConfirmDialog open={dialog === 'reject'} onClose={() => setDialog(null)} title={`Reject ${d.pendingVersion?.version || ''}`} confirmLabel="Reject" danger reason
        message="The uploader sees your reason and can upload a corrected file." onConfirm={c => transition('rejected', c, { versionId: rejectT?.versionId })} />
      <ConfirmDialog open={dialog === 'archive'} onClose={() => { setDialog(null); setForce(false); }} title={force ? 'Archive anyway?' : 'Archive document'} confirmLabel={force ? 'Archive anyway' : 'Archive'} danger reason
        message={force || 'The document is withdrawn from use and kept for record. Subscribers are notified.'} onConfirm={c => transition('archived', c, { force: !!force })} />
      <ConfirmDialog open={dialog === 'restore'} onClose={() => setDialog(null)} title="Restore document" confirmLabel="Restore" reason
        message="The document returns to the register with its last approved version." onConfirm={c => transition('approved', c, { restore: true })} />
      <EditDrawer open={edit} onClose={() => setEdit(false)} d={d} onSaved={refresh} />
    </>
  );
}

function Banner({ tone, children }) {
  const dot = { neutral: 'bg-neutral-solid', pending: 'bg-pending-solid', danger: 'bg-danger-solid' }[tone];
  return <div className="mb-4 flex items-start gap-2.5 rounded-md border border-line bg-surface px-4 py-2.5 text-body text-ink-700" role="status"><span className={`mt-[7px] h-1.5 w-1.5 shrink-0 rounded-pill ${dot}`} aria-hidden /><p>{children}</p></div>;
}

let previewChoice = null;
function PreviewSwitch({ d }) {
  const [, force] = useState(0);
  return (
    <div className="flex gap-1 text-small">
      {[[null, `Current ${d.version}`], [d.pendingVersion.id, `Pending ${d.pendingVersion.version}`]].map(([v, l]) => (
        <button key={l} type="button" aria-pressed={previewChoice === v} className={`rounded px-2 py-1 ${previewChoice === v ? 'bg-canvas-alt font-medium text-ink-900' : 'text-ink-500 hover:bg-canvas-alt'}`}
          onClick={() => { previewChoice = v; force(x => x + 1); window.dispatchEvent(new Event('doc-preview')); }}>{l}</button>))}
    </div>
  );
}

/** DOC-021: PDF in the browser viewer (no sandbox: Edge blocks its PDF viewer in sandboxed frames); images inline; otherwise a notice. */
function Preview({ d }) {
  const [url, setUrl] = useState(null); const [err, setErr] = useState(null); const [v, setV] = useState(previewChoice);
  useEffect(() => { const h = () => setV(previewChoice); window.addEventListener('doc-preview', h); return () => window.removeEventListener('doc-preview', h); }, []);
  const mime = v ? d.pendingVersion?.mime : d.mime;
  const previewable = /pdf|image\/(png|jpeg|webp)/.test(mime || '');
  useEffect(() => {
    if (!previewable) return undefined;
    let u = null; setUrl(null); setErr(null);
    previewUrl(d.id, v || undefined).then(x => { u = x; setUrl(x); }).catch(setErr);
    return () => { if (u) URL.revokeObjectURL(u); };
  }, [d.id, d.currentVersionId, v, previewable]);
  if (!previewable) return <EmptyState compact title="Preview not available" action={<Button variant="secondary" icon={Download} onClick={() => downloadDoc(d.id)}>Download to view</Button>}>This file type cannot be shown in the browser.</EmptyState>;
  if (err) return <ErrorState compact error={err} />;
  if (!url) return <div className="h-[640px] animate-pulse rounded bg-canvas-alt" />;
  if (/image/.test(mime)) return <img src={url} alt={`Preview of ${d.name}`} className="mx-auto max-h-[640px] rounded border border-line" />;
  return <iframe title={`Preview of ${d.name}`} src={url} className="h-[640px] w-full rounded border border-line" />;
}

function EditDrawer({ open, onClose, d, onSaved }) {
  const toast = useToast();
  const [f, setF] = useState({}); const [busy, setBusy] = useState(false); const [err, setErr] = useState(null);
  useEffect(() => { if (open) { setF({ name: d.name, issuingBody: d.issuingBody || '', referenceNo: d.referenceNo || '', tags: d.tags.join(', '), productSkus: d.products.map(p => p.sku).join(', ') }); setErr(null); } }, [open, d]);
  const save = async () => {
    setBusy(true); setErr(null);
    try {
      await api(`/documents/${d.id}`, { method: 'PATCH', body: { name: f.name, issuingBody: f.issuingBody, referenceNo: f.referenceNo,
        tags: f.tags.split(',').map(s => s.trim()).filter(Boolean), productSkus: f.productSkus.split(',').map(s => s.trim().toUpperCase()).filter(Boolean) } });
      toast('Properties saved.'); onSaved(); onClose();
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <Drawer open={open} onClose={onClose} title="Edit properties" subtitle="Changes are logged. The file itself cannot be changed — upload a new version instead."
      footer={<><Button variant="tertiary" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={save}>Save</Button></>}>
      {err && <p className="mb-3 text-small text-danger-fg" role="alert">{err}</p>}
      <div className="space-y-4">
        <Field label="Name" required><Input value={f.name || ''} onChange={e => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Products (SKUs)" help="Comma-separated, e.g. CK-CUP-12, CK-CUP-08. Product checks are recalculated."><TextArea rows={2} value={f.productSkus || ''} onChange={e => setF({ ...f, productSkus: e.target.value })} /></Field>
        <Field label="Issuing body / laboratory"><Input value={f.issuingBody || ''} onChange={e => setF({ ...f, issuingBody: e.target.value })} /></Field>
        <Field label="Reference number"><Input value={f.referenceNo || ''} onChange={e => setF({ ...f, referenceNo: e.target.value })} /></Field>
        <Field label="Tags" help="Comma-separated."><Input value={f.tags || ''} onChange={e => setF({ ...f, tags: e.target.value })} /></Field>
      </div>
    </Drawer>
  );
}

