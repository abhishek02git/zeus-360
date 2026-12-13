// Regulation detail (spec 4.8.2, REG-010..015).
import { useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { ExternalLink, Pencil, Download, MessageCircleQuestion } from 'lucide-react';
import {
  Card, SectionHeader, Grid, Col, Async, RecordNotFound, RelatedCard, StatusBadge, DataTable, Button, FileTypeIcon, Modal, Field, TextArea, Input, Select, useToast, Segmented, EmptyState, TextLink, cx,
} from '@/components/ui';
import { useApi, useListParams } from '@/lib/hooks.js';
import { api, download } from '@/lib/api.js';
import { date, num } from '@/lib/format.js';
import { AskAboutButton } from '@/components/assistant/Panel.jsx';
import { ComplianceHeader, LegalFooter, regLabel, PR_LABEL, cellTone, cellText } from '@/components/compliance/Section.jsx';
import { RecordDrawer } from '@/components/compliance/RecordDrawer.jsx';
import { linkTo } from '@/lib/links.js';

const REG_STATUSES = [
  { value: 'compliant', label: 'Compliant' }, { value: 'registered_reporting', label: 'Registered & reporting' },
  { value: 'compliant_where_applicable', label: 'Compliant (where applicable)' }, { value: 'review_required', label: 'Review required' },
  { value: 'action_required', label: 'Action required' }, { value: 'not_applicable', label: 'Not applicable' },
];

export default function Regulation() {
  const { code } = useParams();
  const q = useApi(['regulation', code], `/regulations/${encodeURIComponent(code)}`);
  const [p, set] = useListParams({ status: '', cell: '' });
  const [edit, setEdit] = useState(false);
  const r = q.data;
  if (q.isError && [403, 404].includes(q.error?.status)) return <RecordNotFound section="compliance" list={{ to: '/compliance', label: 'Regulatory' }} noun="Regulation" id={code} />;
  return (
    <>
      <ComplianceHeader title={r ? `${r.code} — ${r.name}` : code} trail={[{ label: r?.code || code }]}
        description={r ? <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {r.reference && (r.referenceUrl
            ? <a href={r.referenceUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-blue-600 hover:underline">{r.reference}<ExternalLink size={14} aria-label="(opens in a new tab)" /></a>
            : <span>{r.reference}</span>)}
          <StatusBadge tone={r.tone} label={regLabel(r)} />
          {r.reviewedAt && <span className="text-small text-ink-500">Last reviewed {date(r.reviewedAt)}{r.reviewedBy ? ` by ${r.reviewedBy}` : ''}</span>}
        </span> : ''}
        packQuery={{ regulation: code }}
        extraActions={r && <><AskAboutButton entity="regulation" refId={code} label={r.name} />{r.canEdit && <Button variant="secondary" icon={Pencil} onClick={() => setEdit(true)}>Edit regulation</Button>}</>} />
      <Async q={q}>{reg => (
        <div className="space-y-5">
          <Grid className="items-start">
            <Col span={8}>
              <Card>
                <SectionHeader title="Summary" />
                <div className="grid gap-5 md:grid-cols-2">
                  <Text title="What it requires" body={reg.whatRequires} />
                  <Text title="What it means for Circle K packaging" body={reg.whatMeans} />
                  <Text title="How Zeus complies" body={reg.howComplies} />
                  <Text title="Evidence available" body={reg.evidenceNote} />
                </div>
              </Card>
            </Col>
            <Col span={4} className="space-y-5">
              <Card>
                <SectionHeader title="Scope" />
                <dl className="space-y-3">
                  <div><dt className="text-small text-ink-500">Markets</dt><dd className="mt-0.5 text-body text-ink-900">{reg.markets?.length ? reg.markets.join(', ') : 'All markets'}</dd></div>
                  {reg.scope && <div><dt className="text-small text-ink-500">Packaging</dt><dd className="mt-0.5 text-body text-ink-900">{reg.scope}</dd></div>}
                  <div><dt className="text-small text-ink-500">Zeus owner</dt><dd className="mt-0.5 text-body text-ink-900">{reg.owner ? <>{reg.owner.name}<span className="text-ink-500"> · {reg.owner.jobTitle}</span></> : 'Zeus QA & Compliance'}</dd></div>
                </dl>
                <Button className="mt-4" variant="secondary" size="sm" icon={MessageCircleQuestion}
                  to={`/enquiries/new?regulation=${encodeURIComponent(reg.code)}&subject=${encodeURIComponent(`Question about ${reg.code}`)}`}>Send an enquiry</Button>
              </Card>
              <RelatedCard entity="regulation" id={reg.code} fallback={[
                { key: 'documents', label: 'Documents', total: reg.documents.total, allTo: `/documents/browse?regulation=${encodeURIComponent(reg.code)}`,
                  items: reg.documents.items.map(d => ({ to: linkTo.document(d.id), title: d.name, sub: d.typeName || d.typeShort, status: d.displayStatus })) },
              ]} />
            </Col>
          </Grid>
          <Products reg={reg} status={p.status} setStatus={v => set({ status: v })} onRow={sku => set({ cell: `${sku}:${reg.slug}` })} />
          <Milestones reg={reg} />
        </div>
      )}</Async>
      <RecordDrawer value={p.cell} onClose={() => set({ cell: '' })} />
      {edit && r && <EditModal reg={r} onClose={() => setEdit(false)} />}
      <LegalFooter seed={false} />
    </>
  );
}


function Text({ title, body }) {
  return (
    <div>
      <h3 className="mb-1 text-subtitle text-ink-900">{title}</h3>
      {body ? <p className="whitespace-pre-line text-body text-ink-700">{body}</p> : <p className="text-body text-ink-500">To confirm</p>}
    </div>
  );
}

function DocItem({ d }) {
  return (
    <li className="flex items-start gap-3 border-b border-line-soft py-2 last:border-0">
      <span className="mt-0.5"><FileTypeIcon mime={d.mime || d.fileType} name={d.name} size={18} /></span>
      <div className="min-w-0 flex-1">
        <Link to={linkTo.document(d.id)} className="block text-body text-ink-900 hover:text-blue-600 hover:underline">{d.name}</Link>
        <StatusBadge status={d.displayStatus} className="mt-0.5" />
      </div>
      <button type="button" onClick={() => download(`/documents/${d.id}/download`)} aria-label={`Download ${d.name}`} className="rounded-md p-1.5 text-ink-400 hover:bg-canvas-alt hover:text-ink-900"><Download size={16} /></button>
    </li>
  );
}

function Products({ reg, status, setStatus, onRow }) {
  const counts = Object.fromEntries(Object.keys(PR_LABEL).map(s => [s, reg.products.filter(p => p.status === s).length]));
  const rows = status ? reg.products.filter(p => p.status === status) : reg.products;
  const bases = [...new Set(reg.products.map(p => p.basis).filter(Boolean))];
  const commonBasis = bases.length === 1 ? bases[0] : null;
  return (
    <Card>
      <SectionHeader title="Products in scope" count={num(reg.productsInScope)} actions={
        <Button variant="secondary" size="sm" icon={Download} onClick={() => download('/compliance/matrix', { regulation: reg.slug, format: 'xlsx' })}>Export</Button>} />
      <div className="mb-3">
        <Segmented label="Filter by status" value={status} onChange={setStatus}
          options={[{ value: '', label: `All ${reg.products.length}` }, ...Object.entries(PR_LABEL).filter(([s]) => counts[s]).map(([s, l]) => ({ value: s, label: `${l} ${counts[s]}` }))]} />
      </div>
      <DataTable compact data={rows} rowKey={r => r.sku} onRow={r => onRow(r.sku)} columns={[
        { key: 'sku', label: 'SKU' },
        { key: 'name', label: 'Product', wrap: true, render: r => <span className="line-clamp-2 min-w-[160px]">{r.name}</span> },
        { key: 'material', label: 'Material', wrap: true, render: r => <span className="line-clamp-2 min-w-[120px]">{r.material || '–'}</span> },
        { key: 'status', label: 'Status', render: r => <StatusBadge inline tone={cellTone(r)} label={cellText(r)} /> },
        { key: 'documentName', label: 'Evidence', render: r => r.documentId ? (r.evidence === 'expiring' ? <span className="text-warning-fg">Expiring</span> : r.evidence === 'action_required' ? <span className="text-danger-fg">Expired</span> : <span className="text-ink-500">On file</span>) : <span className="font-medium text-ink-900">Missing</span> },
        { key: 'nextReview', label: 'Next review', render: r => r.nextReview ? <span className={r.reviewDue ? 'font-medium text-danger-fg' : ''}>{date(r.nextReview)}{r.reviewDue ? ' · due' : ''}</span> : <span className="text-ink-500">–</span> },
      ]} />
      <p className="mt-3 text-caption text-ink-500">{commonBasis ? `Basis for all products: ${commonBasis} ` : ''}Select a row for the basis, evidence and review history.</p>
    </Card>
  );
}

function Milestones({ reg }) {
  const unverified = reg.milestones.filter(m => !m.verified).length;
  const allUnverified = unverified && unverified === reg.milestones.length;
  return (
    <Card>
      <SectionHeader title="Milestones" link={`/compliance/updates?regulation=${reg.slug}`} linkLabel={`${reg.code} updates`}
        sub={allUnverified ? 'Dates to be verified by Zeus QA' : undefined} />
      {reg.milestones.length ? (
        <ol className="divide-y divide-line-soft">
          {reg.milestones.map(m => (
            <li key={m.id} className="grid grid-cols-[96px_1fr_auto] items-baseline gap-4 py-2.5">
              <span className="whitespace-nowrap text-body font-medium text-ink-900">{m.dueLabel || date(m.due)}</span>
              <div className="min-w-0">
                <p className="text-body text-ink-900">{m.title}{!m.verified && !allUnverified && <span className="ml-2 text-caption text-ink-500">To verify</span>}</p>
                {m.description && <p className="text-small text-ink-500">{m.description}</p>}
              </div>
              <StatusBadge status={m.status} />
            </li>
          ))}
        </ol>
      ) : <EmptyState compact title="No milestones recorded" />}
    </Card>
  );
}

function EditModal({ reg, onClose }) {
  const [f, setF] = useState({ status: reg.status, statusLabel: reg.statusLabel || '', scope: reg.scope || '', whatRequires: reg.whatRequires || '',
    whatMeans: reg.whatMeans || '', howComplies: reg.howComplies || '', evidenceNote: reg.evidenceNote || '' });
  const [err, setErr] = useState(null); const [busy, setBusy] = useState(false);
  const qc = useQueryClient(); const toast = useToast();
  const set = (k, v) => setF(x => ({ ...x, [k]: v }));
  const save = async () => {
    setBusy(true); setErr(null);
    try {
      await api(`/regulations/${reg.slug}`, { method: 'PATCH', body: f });
      qc.invalidateQueries({ queryKey: ['regulation'] }); qc.invalidateQueries({ queryKey: ['compliance-overview'] });
      toast(`${reg.code} saved`); onClose();
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title={`Edit ${reg.code}`} width={760} footer={<>
      <Button variant="tertiary" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={save}>Save</Button></>}>
      <div className="grid gap-4 md:grid-cols-2">
        <Select label="Status" value={f.status} onChange={v => set('status', v)} options={REG_STATUSES.some(s => s.value === f.status) ? REG_STATUSES : [{ value: f.status, label: f.status }, ...REG_STATUSES]} />
        <Field label="Status label" help="Shown on cards, e.g. “Compliant (where applicable)”." htmlFor="reg-sl"><Input id="reg-sl" value={f.statusLabel} onChange={e => set('statusLabel', e.target.value)} /></Field>
        <Field className="md:col-span-2" label="Scope" htmlFor="reg-scope"><Input id="reg-scope" value={f.scope} onChange={e => set('scope', e.target.value)} /></Field>
        {[['whatRequires', 'What it requires'], ['whatMeans', 'What it means for Circle K packaging'], ['howComplies', 'How Zeus complies'], ['evidenceNote', 'Evidence available']].map(([k, l]) => (
          <Field key={k} label={l} htmlFor={`reg-${k}`}><TextArea id={`reg-${k}`} rows={5} value={f[k]} onChange={e => set(k, e.target.value)} /></Field>
        ))}
      </div>
      {err && <p className="mt-3 text-small text-danger-fg" role="alert">{err}</p>}
    </Modal>
  );
}
