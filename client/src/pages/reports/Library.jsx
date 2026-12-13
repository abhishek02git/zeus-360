// Reports & QBR library (spec 4.13.1, RPT-001..004).
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Plus, Upload, Download } from 'lucide-react';
import {
  PageHeader, GlobalFilters, useFilters, Grid, Col, Card, SectionHeader, Button, StatusBadge, DataTable, Select, SearchInput,
  Modal, Field, Input, useToast, EmptyState, SeedNote, Menu, TC,
} from '@/components/ui';
import { useApi, useListParams } from '@/lib/hooks.js';
import { useAuth } from '@/lib/auth.jsx';
import { api, download } from '@/lib/api.js';
import { date } from '@/lib/format.js';
import { RTYPE_OPTIONS, STATUS_OPTIONS, reportStatus, periodText } from '@/components/reports/SectionBody.jsx';
import { linkTo } from '@/lib/links.js';

export function downloadPdf(r, navigate) {
  return download(`/reports/${r.id}/pdf`).catch(() => navigate(`${linkTo.report(r.id)}?print=1`));
}

export default function Library() {
  const { can } = useAuth();
  const navigate = useNavigate();
  const gf = useFilters(['market', 'range']);
  const [lp, setLp] = useListParams({ page: '1', sort: '', type: '', status: '', q: '' });
  const query = { ...gf.query, type: lp.type || undefined, status: lp.status || undefined, q: lp.q || undefined, page: lp.page, sort: lp.sort || undefined };
  const lib = useApi('reports', '/reports', query);
  const [upload, setUpload] = useState(false);
  const builder = can('reports.build');
  const allMarketsOnly = (lib.data?.items || []).every(r => r.marketsLabel === 'All markets');

  return (
    <>
      <PageHeader section="reports" title="Reports"
        filters={<GlobalFilters gf={gf} show={['market', 'range']} extra={
          <Select aria-label="Report type" className="h-8 w-auto min-w-[150px] text-small" value={lp.type} onChange={v => setLp({ type: v })} placeholder="All report types" options={RTYPE_OPTIONS} />} />}
        actions={builder && <>
          <Button variant="secondary" icon={Upload} onClick={() => setUpload(true)}>Upload PDF</Button>
          <Button icon={Plus} to="/reports/builder">New report</Button></>} />

      <Grid>
        <Col span={4}><NextQbr meta={lib.data?.meta} builder={builder} loading={lib.isLoading} /></Col>
        <Col span={8}>
          <Card className="h-full">
            <SectionHeader title="Latest published" />
            {lib.isLoading ? <div className="h-32" /> : !lib.data?.meta?.latest?.length ? <EmptyState compact title="No published reports yet" /> : (
              <ul className="divide-y divide-line-soft">
                {lib.data.meta.latest.map(r => (
                  <li key={r.id} className="flex items-center gap-4 py-2.5 first:pt-0 last:pb-0">
                    <div className="min-w-0 flex-1">
                      <Link to={linkTo.report(r.id)} className="text-body font-medium text-ink-900 hover:text-blue-600">{r.title}</Link>
                      {r.isNew && <span className="ml-2 text-caption font-medium text-blue-600">New</span>}
                      <p className="text-caption text-ink-500">{r.rtypeLabel} · {periodText(r)} · Published {date(r.publishedAt)}</p>
                    </div>
                    <Button size="sm" variant="secondary" icon={Download} onClick={() => r.uploaded ? download(`/reports/${r.id}/file`) : downloadPdf(r, navigate)}>Download</Button>
                  </li>))}
              </ul>)}
          </Card>
        </Col>

        <Col span={12}>
          <Card>
            <DataTable title="All reports" data={lib.data} loading={lib.isLoading} error={lib.error} onRetry={lib.refetch}
              toolbar={<>
                <div className="w-48"><Select className="h-8 text-small" value={lp.status} onChange={v => setLp({ status: v })} placeholder="Current (not archived)" options={builder ? STATUS_OPTIONS : STATUS_OPTIONS.filter(s => ['published', 'archived'].includes(s.value))} aria-label="Status" /></div>
                <SearchInput className="w-56" value={lp.q} onChange={v => setLp({ q: v })} placeholder="Search reports" />
              </>}
              onExport={() => download('/reports', { ...query, format: 'xlsx', page: undefined })}
              sort={lp.sort} onSort={s => setLp({ sort: s })} onPage={n => setLp({ page: String(n) })}
              compact rowTo={r => r.status === 'draft' || r.status === 'in_review' ? `/reports/builder/${r.id}` : linkTo.report(r.id)}
              empty={<EmptyState compact title="No reports match these filters" />}
              columns={[
                { key: 'title', label: 'Title', sortable: true, render: r => <span className="whitespace-nowrap font-medium">{r.title}{r.isNew && <span className="ml-2 whitespace-nowrap text-caption font-medium text-blue-600">New</span>}</span> },
                { key: 'period', label: 'Period', sortable: true, render: r => <span className="whitespace-nowrap">{periodText(r)}</span> },
                !allMarketsOnly && { key: 'marketsLabel', label: 'Markets', render: r => <span className="whitespace-nowrap">{r.marketsLabel}</span> },
                { key: 'status', label: 'Status', sortable: true, render: r => <span className="whitespace-nowrap text-ink-700">{STATUS_OPTIONS.find(o => o.value === r.status)?.label || r.status}</span> },
                { key: 'publishedAt', label: 'Published', sortable: true, render: r => <span className="whitespace-nowrap">{r.publishedAt ? date(r.publishedAt) : '–'}</span> },
                { key: 'ack', label: 'Acknowledged', render: r => r.acknowledgedAt ? <span className="whitespace-nowrap">{r.acknowledgedBy}<span className="text-ink-500"> · {date(r.acknowledgedAt)}</span></span> : <span className="text-ink-400">–</span> },
                { key: 'actions', label: <span className="relative block"><span className="sr-only">Actions</span></span>, align: 'right', render: r => (
                  <Menu label={`Actions for ${r.title}`} items={[
                    { label: 'Open', onClick: () => navigate(linkTo.report(r.id)) },
                    r.uploaded ? { label: 'Download file', onClick: () => download(`/reports/${r.id}/file`) } : { label: 'Download PDF', onClick: () => downloadPdf(r, navigate) },
                    !r.uploaded && { label: 'Download data (Excel)', onClick: () => download(`/reports/${r.id}/data`) },
                  ]} />) },
              ].filter(Boolean)} />
          </Card>
        </Col>

        <Col span={12}><OpenActions /></Col>
      </Grid>
      <UploadModal open={upload} onClose={() => setUpload(false)} />
      <SeedNote />
    </>
  );
}

function NextQbr({ meta, builder, loading }) {
  const n = meta?.nextQbr;
  const navigate = useNavigate(); const toast = useToast(); const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const start = async () => {
    setBusy(true);
    try {
      const r = await api('/reports', { method: 'POST', body: { rtype: 'qbr', periodFrom: n.periodFrom, periodTo: n.periodTo, title: `QBR Pack – ${n.quarter}` } });
      qc.invalidateQueries({ queryKey: ['reports'] }); navigate(`/reports/builder/${r.id}`);
    } catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  };
  return (
    <Card className="flex h-full flex-col">
      <SectionHeader title="Next QBR" />
      {loading || !n ? <p className="text-body text-ink-500">{loading ? 'Loading…' : 'No QBR scheduled.'}</p> : <>
        <p className="text-kpi-sm text-ink-900">{n.quarter}</p>
        {n.periodFrom && n.periodTo && <p className="tnum text-small text-ink-500">{date(n.periodFrom)} – {date(n.periodTo)}</p>}
        <p className="tnum mt-1 text-body text-ink-700">Meeting {date(n.date)}</p>
        <dl className="mt-4 space-y-1.5 text-small">
          <div className="flex justify-between gap-4"><dt className="text-ink-500">Pack</dt><dd className="text-ink-900">{n.status === 'not_started' ? 'Not started' : { draft: 'Draft', in_review: 'In review', published: 'Published', archived: 'Archived' }[n.status]}</dd></div>
          {n.packDue && <div className="flex justify-between gap-4"><dt className="text-ink-500">Pack due</dt><dd className="tnum text-ink-900">{date(n.packDue)}</dd></div>}
          {n.owner && <div className="flex justify-between gap-4"><dt className="text-ink-500">Owner</dt><dd className="text-ink-900">{n.owner}</dd></div>}
        </dl>
      </>}
      {n && <div className="mt-auto flex gap-2 pt-4">
        {n.reportId && n.status === 'published' && <Button variant="secondary" size="sm" to={linkTo.report(n.reportId)}>Open pack</Button>}
        {builder && n.reportId && n.status !== 'published' && <Button variant="secondary" size="sm" to={`/reports/builder/${n.reportId}`}>Continue pack</Button>}
        {builder && !n.reportId && <Button size="sm" loading={busy} onClick={start}>Start {n.quarter} pack</Button>}
      </div>}
    </Card>
  );
}

const ACTION_STATUS = [{ value: 'open', label: 'Open' }, { value: 'in_progress', label: 'In progress' }, { value: 'done', label: 'Done' }];
export function ActionsTable({ items, loading, error, onRetry, showReport = true, onChanged }) {
  const toast = useToast();
  const set = async (a, status) => {
    try { await api(`/report-actions/${a.id}`, { method: 'PATCH', body: { status } }); toast('Action updated'); onChanged?.(); }
    catch (e) { toast(e.message, 'error'); }
  };
  return (
    <DataTable data={items || []} loading={loading} error={error} onRetry={onRetry} compact
      empty={<EmptyState compact title="No open actions" />}
      columns={[
        { key: 'action', label: 'Action', wrap: true, className: 'min-w-[280px]' },
        showReport && { key: 'reportTitle', label: 'Raised in', render: a => <Link className="whitespace-nowrap text-blue-600 hover:text-blue-700" to={linkTo.report(a.reportId)} onClick={e => e.stopPropagation()}>{a.reportTitle}</Link> },
        { key: 'owner', label: 'Owner', render: a => a.owner ? <span className="whitespace-nowrap">{a.owner}{a.ownerOrg && <span className="text-ink-500"> · {a.ownerOrg === 'zeus' ? 'Zeus' : 'Circle K'}</span>}</span> : <TC value={null} /> },
        { key: 'due', label: 'Due', render: a => <span className="tnum inline-flex items-center gap-2 whitespace-nowrap">{date(a.due)}
          {a.displayStatus === 'overdue' && <span className="rounded bg-danger-bg px-1.5 py-px text-[11px] font-medium leading-4 text-danger-fg">Overdue</span>}</span> },
        { key: 'status', label: 'Status', render: a => <span className="whitespace-nowrap text-ink-700">{ACTION_STATUS.find(s => s.value === a.status)?.label || a.status}</span> },
        { key: 'menu', label: <span className="sr-only">Actions</span>, align: 'right', render: a => a.canUpdate
          ? <Menu label={`Actions for ${a.action}`} items={ACTION_STATUS.filter(s => s.value !== a.status).map(s => ({ label: `Mark as ${s.label.toLowerCase()}`, onClick: () => set(a, s.value) }))} />
          : null },
      ].filter(Boolean)} />
  );
}

function OpenActions() {
  const q = useApi('report-actions', '/report-actions', { status: 'open,in_progress,overdue' });
  return (
    <Card>
      <SectionHeader title="Open actions from reviews" count={q.data?.total} />
      <ActionsTable items={q.data?.items} loading={q.isLoading} error={q.error} onRetry={q.refetch} onChanged={q.refetch} />
    </Card>
  );
}

function UploadModal({ open, onClose }) {
  const [f, setF] = useState({ rtype: 'sustainability', title: '', periodFrom: '', periodTo: '' }); const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState({});
  const toast = useToast(); const qc = useQueryClient(); const navigate = useNavigate();
  const go = async () => {
    const e = {}; if (!file) e.file = 'Choose a PDF file.'; if (!f.title.trim()) e.title = 'Enter a title.'; setErr(e); if (Object.keys(e).length) return;
    const fd = new FormData(); fd.append('file', file); Object.entries(f).forEach(([k, v]) => v && fd.append(k, v));
    setBusy(true);
    try { const r = await api('/reports/upload', { method: 'POST', body: fd }); qc.invalidateQueries({ queryKey: ['reports'] }); toast('Report published'); onClose(); navigate(linkTo.report(r.id)); }
    catch (x) { toast(x.message, 'error'); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title="Upload a finished report" width={560} footer={<><Button variant="tertiary" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={go} icon={Upload}>Upload and publish</Button></>}>
      <p className="mb-4 text-small text-ink-500">Publish a PDF produced elsewhere. It appears in the library and is registered in the document centre under “Other (Audits, Policies, QBRs)”.</p>
      <div className="space-y-4">
        <Select label="Report type" value={f.rtype} onChange={v => setF({ ...f, rtype: v })} options={RTYPE_OPTIONS} />
        <Field label="Title" required error={err.title} htmlFor="up-title"><Input id="up-title" value={f.title} onChange={e => setF({ ...f, title: e.target.value })} placeholder="Sustainability Report (Q3)" /></Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Period from" htmlFor="up-from"><Input id="up-from" type="date" value={f.periodFrom} onChange={e => setF({ ...f, periodFrom: e.target.value })} /></Field>
          <Field label="Period to" htmlFor="up-to"><Input id="up-to" type="date" value={f.periodTo} onChange={e => setF({ ...f, periodTo: e.target.value })} /></Field>
        </div>
        <Field label="PDF file" required error={err.file} htmlFor="up-file"><input id="up-file" type="file" accept="application/pdf" onChange={e => setFile(e.target.files?.[0] || null)} className="text-body" /></Field>
      </div>
    </Modal>
  );
}

