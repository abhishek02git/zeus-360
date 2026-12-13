// Audit register (spec 4.6.3, MFG-020..022): table, audit drawer (?id=) with findings, add/edit for quality.edit.
import { useState, useEffect } from 'react';
import { Factory, Plus, Pencil, CheckCircle2, RotateCcw, Download } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import {
  PageHeader, Card, DataTable, Select, Drawer, Modal, Button, DefList, Async, RelatedPanel, SectionHeader, EmptyState, SeedNote, useToast, StatusBadge, drawerSteps } from '@/components/ui';
import { useApi, useListParams, useReference } from '@/lib/hooks.js';
import { api, download } from '@/lib/api.js';
import { useAuth } from '@/lib/auth.jsx';
import { date, num } from '@/lib/format.js';
import { Link } from 'react-router-dom';
import { siteParts } from '@/components/quality/fields.jsx';
import { FilteredBy, DrawerAsync } from '@/components/supply/common.jsx';
import { linkTo } from '@/lib/links.js';
import { MfgTabs, ResultBadge } from '@/components/quality/common.jsx';
import { FInput, FText, FSelect } from '@/components/quality/form.jsx';
import { AddRecordMenu } from './Overview.jsx';

const TYPES = ['BRCGS', 'ISO 9001', 'ISO 14001', 'FSC', 'PEFC', 'Social / SMETA', 'Zeus supplier audit', 'Circle K audit'];
const RANGES = [{ value: '', label: 'All dates' }, { value: '12m', label: 'Last 12 months (and upcoming)' }, { value: 'ytd', label: 'Year to date' }];

export default function Audits() {
  const [p, set] = useListParams({});
  const ref = useReference();
  const { can, user } = useAuth();
  const sites = (ref?.sites || []).filter(s => s.kind === 'manufacturing');
  const query = { site: p.site, type: p.type, result: p.result, status: p.status, range: p.range };
  const q = useApi('audits', '/audits', query);
  const [edit, setEdit] = useState(null);
  useEffect(() => { if (p.new === '1') { setEdit({}); set({ new: undefined }); } }, [p.new]); // eslint-disable-line react-hooks/exhaustive-deps
  const canExport = ['ck_category', 'ck_compliance', 'zeus_am', 'zeus_qa', 'zeus_admin'].includes(user?.role);

  return (
    <>
      <PageHeader section="manufacturing" title="Manufacturing and QC"
        actions={<>{can('quality.edit') && <Button variant="secondary" icon={Plus} onClick={() => setEdit({})}>Add audit</Button>}<AddRecordMenu /></>} nav={<MfgTabs />} />
      <Card>
        <div className="mb-4 flex flex-wrap items-end gap-4" role="group" aria-label="Audit filters">
          <div className="w-48"><Select label="Site" value={p.site} onChange={v => set({ site: v })} placeholder="All sites" options={sites.map(s => ({ value: String(s.id), label: s.name }))} /></div>
          <div className="w-48"><Select label="Audit type" value={p.type} onChange={v => set({ type: v })} placeholder="All types" options={TYPES} /></div>
          <div className="w-44"><Select label="Result" value={p.result} onChange={v => set({ result: v })} placeholder="All results" options={[{ value: 'pass', label: 'Pass' }, { value: 'pass_with_actions', label: 'Pass with actions' }, { value: 'fail', label: 'Fail' }]} /></div>
          <div className="w-40"><Select label="Status" value={p.status} onChange={v => set({ status: v })} placeholder="All" options={[{ value: 'completed', label: 'Completed' }, { value: 'scheduled', label: 'Scheduled' }, { value: 'overdue', label: 'Overdue' }]} /></div>
          <div className="w-56"><Select label="Date range" value={p.range || ''} onChange={v => set({ range: v })} options={RANGES} /></div>
        </div>
        <FilteredBy items={[{ key: 'site', label: 'Site', value: p.site && (sites.find(s => String(s.id) === String(p.site))?.name || p.site) }]}
          onRemove={k => set({ [k]: undefined })} />
        <div className="mb-3 flex items-center justify-between gap-3">
          <p className="text-small text-ink-500">{q.data ? `${num(q.data.total ?? q.data.items?.length ?? 0)} audits` : '\u00a0'}</p>
          {canExport && <Button variant="secondary" size="sm" icon={Download} onClick={() => download('/audits', { ...query, format: 'xlsx' })}>Export</Button>}
        </div>
        <DataTable data={q.data} loading={q.isLoading} error={q.error} onRetry={q.refetch} onRow={r => set({ id: String(r.id) })} selectedKey={Number(p.id)}
          columns={[
            { key: 'site', label: 'Site', render: r => r.siteId ? <Link to={linkTo.site(r.siteId)} className="text-blue-600 hover:underline">{siteParts(r.site).short}</Link> : siteParts(r.site).short },
            { key: 'country', label: 'Country', render: r => <span className="text-ink-700">{siteParts(r.site).country || '–'}</span> },
            { key: 'auditType', label: 'Audit type' },
            { key: 'auditDate', label: 'Date', render: r => date(r.auditDate) },
            { key: 'outcome', label: 'Outcome', render: r => <ResultBadge status={r.status === 'completed' ? r.result : r.displayStatus} /> },
            { key: 'grade', label: 'Grade', render: r => r.grade || r.score || <span className="text-ink-500">–</span> },
            { key: 'nc', label: 'NCs maj / min', align: 'right', render: r => <span className="tnum">{r.majors} / {r.minors}</span> },
            { key: 'open', label: 'Open NCs', align: 'right', render: r => r.openFindings ? <span className="tnum font-medium text-warning-fg">{r.openFindings}</span> : <span className="tnum text-ink-500">0</span> },
            { key: 'nextDue', label: 'Next due', render: r => date(r.nextDue) || <span className="text-ink-500">–</span> },
            { key: 'report', label: 'Report', render: r => r.documentId ? <button type="button" className="text-blue-600 hover:underline" onClick={e => { e.stopPropagation(); download(`/documents/${r.documentId}/download`); }}>PDF</button> : <span className="text-ink-500">–</span> },
          ]} empty={<EmptyState compact title="No audits for these filters" />} />
      </Card>
      <SeedNote />
      {p.id && <AuditDrawer id={p.id} onClose={() => set({ id: undefined })} onEdit={a => setEdit(a)} steps={drawerSteps(q.data, p.id, r => r.id, v => set({ id: String(v), page: p.page }))} />}
      {edit && <AuditForm audit={edit} sites={sites} onClose={() => setEdit(null)} onSaved={a => { setEdit(null); set({ id: String(a.id) }); }} />}
    </>
  );
}

function AuditDrawer({ id, onClose, onEdit, steps }) {
  const q = useApi(['audit', id], `/audits/${id}`);
  const { can } = useAuth();
  const [finding, setFinding] = useState(null);
  const qc = useQueryClient(); const toast = useToast();
  const toggle = async f => {
    try { await api(`/audits/${id}/findings/${f.id}`, { method: 'PATCH', body: { status: f.rawStatus === 'open' ? 'closed' : 'open' } }); qc.invalidateQueries({ queryKey: ['audit', id] }); qc.invalidateQueries({ queryKey: ['audits'] }); toast(f.rawStatus === 'open' ? 'Finding closed' : 'Finding reopened'); }
    catch (e) { toast(e.message, 'error'); }
  };
  return (
    <Drawer {...steps} open onClose={onClose} width={640} title={q.data ? `${q.data.auditType} audit` : 'Audit'} subtitle={q.data?.site}
      footer={can('quality.edit') && q.data && <><Button variant="secondary" icon={Pencil} onClick={() => onEdit(q.data)}>Edit audit</Button><Button icon={Plus} onClick={() => setFinding({})}>Add finding</Button></>}>
      <DrawerAsync q={q} onClose={onClose} noun="audit" id={`Audit ${id}`}>{a => (
        <div className="space-y-5">
          <DefList cols={2} rows={[['Site', a.site], ['Audit type', a.auditType], ['Auditor / body', a.auditor], ['Date', date(a.auditDate)],
            ['Outcome', <ResultBadge key="s" status={a.status === 'completed' ? a.result : a.displayStatus} />],
            ['Grade / score', a.grade || a.score || '–'], ['Next due', date(a.nextDue) || '–'], ['Non-conformities', `${a.majors} major · ${a.minors} minor`]]} />
          {a.scope && <div><h3 className="text-subtitle text-ink-900">Scope</h3><p className="mt-1 text-body text-ink-700">{a.scope}</p></div>}
          {a.documentId && <Button variant="secondary" size="sm" onClick={() => download(`/documents/${a.documentId}/download`)}>Download audit report</Button>}
          <div>
            <SectionHeader title="Findings" count={a.findings.length} countTone="neutral" />
            {a.findings.length ? (
              <ul className="space-y-3">
                {a.findings.map(f => (
                  <li key={f.id} className="rounded-md border border-line p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-body font-semibold text-ink-900">{f.ref} {f.clause && <span className="font-normal text-ink-500">· Clause {f.clause}</span>}</p>
                      <div className="flex items-center gap-2"><StatusBadge status={f.grade === 'major' ? 'major' : f.grade === 'minor' ? 'minor' : 'info'} label={f.grade === 'observation' ? 'Observation' : undefined} /><ResultBadge status={f.status} /></div>
                    </div>
                    <p className="mt-1 text-body text-ink-700">{f.description}</p>
                    {f.action && <p className="mt-1 text-small text-ink-700"><span className="font-semibold">Corrective action:</span> {f.action}</p>}
                    <p className="mt-1 text-caption text-ink-500">Owner {f.owner || '–'} · Due {date(f.due) || '–'}{f.closedAt ? ` · Closed ${date(f.closedAt)}` : ''}</p>
                    {can('quality.edit') && <div className="mt-2 flex gap-3">
                      <Button size="sm" variant="tertiary" icon={f.rawStatus === 'open' ? CheckCircle2 : RotateCcw} onClick={() => toggle(f)}>{f.rawStatus === 'open' ? 'Close finding' : 'Reopen'}</Button>
                      <Button size="sm" variant="tertiary" icon={Pencil} onClick={() => setFinding(f)}>Edit</Button></div>}
                  </li>))}
              </ul>) : <p className="text-body text-ink-500">No findings recorded.</p>}
          </div>
          <RelatedPanel compact groups={[
            a.siteId && { key: 'site', label: 'Site', items: [{ to: linkTo.site(a.siteId), title: a.site }] },
            a.documentId && { key: 'documents', label: 'Documents', items: [{ to: linkTo.document(a.documentId), title: 'Audit report' }] },
          ]} />
        </div>
      )}</DrawerAsync>
      {finding && <FindingForm auditId={id} finding={finding} onClose={() => setFinding(null)} />}
    </Drawer>
  );
}

function AuditForm({ audit, sites, onClose, onSaved }) {
  const [f, setF] = useState({ siteId: audit.siteId ? String(audit.siteId) : '', auditType: audit.auditType || '', auditor: audit.auditor || '', auditDate: audit.auditDate || '',
    status: audit.status || 'scheduled', result: audit.status === 'completed' ? audit.result || '' : '', grade: audit.grade || '', scope: audit.scope || '', nextDue: audit.nextDue || '' });
  const [err, setErr] = useState({}); const [busy, setBusy] = useState(false);
  const qc = useQueryClient(); const toast = useToast();
  const s = k => v => setF(x => ({ ...x, [k]: v?.target ? v.target.value : v }));
  const save = async () => {
    const e = {}; if (!f.siteId) e.siteId = 'Required'; if (!f.auditType) e.auditType = 'Required'; if (f.status === 'completed' && !f.result) e.result = 'Required for a completed audit';
    setErr(e); if (Object.keys(e).length) return;
    setBusy(true);
    try {
      const body = { siteId: +f.siteId, auditType: f.auditType, auditor: f.auditor || null, auditDate: f.auditDate || null, status: f.status, result: f.status === 'completed' ? f.result : null,
        grade: f.grade || null, scope: f.scope || null, nextDue: f.nextDue || null };
      const a = await api(audit.id ? `/audits/${audit.id}` : '/audits', { method: audit.id ? 'PATCH' : 'POST', body });
      qc.invalidateQueries({ queryKey: ['audits'] }); qc.invalidateQueries({ queryKey: ['audit'] }); toast(audit.id ? 'Audit updated' : 'Audit added'); onSaved(a);
    } catch (x) { setErr(x.fields || {}); toast(x.message, 'error'); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title={audit.id ? 'Edit audit' : 'Add audit'} width={720} footer={<><Button variant="tertiary" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={save}>Save audit</Button></>}>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <FSelect label="Site" required error={err.siteId} value={f.siteId} onChange={s('siteId')} placeholder="Choose a site" options={sites.map(x => ({ value: String(x.id), label: x.name }))} />
        <FSelect label="Audit type" required error={err.auditType} value={f.auditType} onChange={s('auditType')} placeholder="Choose a type" options={TYPES} />
        <FInput label="Auditor / body" value={f.auditor} onChange={s('auditor')} />
        <FInput label="Audit date" type="date" value={f.auditDate} onChange={s('auditDate')} />
        <FSelect label="Status" value={f.status} onChange={s('status')} options={[{ value: 'scheduled', label: 'Scheduled' }, { value: 'completed', label: 'Completed' }]} />
        <FSelect label="Result" error={err.result} value={f.result} onChange={s('result')} disabled={f.status !== 'completed'} placeholder="–" options={[{ value: 'pass', label: 'Pass' }, { value: 'pass_with_actions', label: 'Pass with actions' }, { value: 'fail', label: 'Fail' }]} />
        <FInput label="Grade / score" value={f.grade} onChange={s('grade')} maxLength={10} />
        <FInput label="Next due" type="date" value={f.nextDue} onChange={s('nextDue')} />
        <FText label="Scope" className="md:col-span-2" rows={3} value={f.scope} onChange={s('scope')} />
      </div>
    </Modal>
  );
}

function FindingForm({ auditId, finding, onClose }) {
  const [f, setF] = useState({ clause: finding.clause || '', grade: finding.grade || 'minor', description: finding.description || '', action: finding.action || '', owner: finding.owner || '', due: finding.due || '' });
  const [err, setErr] = useState({}); const [busy, setBusy] = useState(false);
  const qc = useQueryClient(); const toast = useToast();
  const s = k => v => setF(x => ({ ...x, [k]: v?.target ? v.target.value : v }));
  const save = async () => {
    if (!f.description.trim()) { setErr({ description: 'Required' }); return; }
    setBusy(true);
    try {
      await api(finding.id ? `/audits/${auditId}/findings/${finding.id}` : `/audits/${auditId}/findings`, { method: finding.id ? 'PATCH' : 'POST', body: { ...f, due: f.due || null } });
      qc.invalidateQueries({ queryKey: ['audit', auditId] }); qc.invalidateQueries({ queryKey: ['audits'] }); toast('Finding saved'); onClose();
    } catch (x) { setErr(x.fields || {}); toast(x.message, 'error'); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title={finding.id ? `Edit finding ${finding.ref}` : 'Add finding'} footer={<><Button variant="tertiary" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={save}>Save finding</Button></>}>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <FInput label="Clause" value={f.clause} onChange={s('clause')} />
        <FSelect label="Grade" required value={f.grade} onChange={s('grade')} options={[{ value: 'major', label: 'Major' }, { value: 'minor', label: 'Minor' }, { value: 'observation', label: 'Observation' }]} />
        <FText label="Description" required error={err.description} className="md:col-span-2" rows={3} value={f.description} onChange={s('description')} />
        <FText label="Corrective action" className="md:col-span-2" rows={2} value={f.action} onChange={s('action')} />
        <FInput label="Owner" value={f.owner} onChange={s('owner')} />
        <FInput label="Due date" type="date" value={f.due} onChange={s('due')} />
      </div>
    </Modal>
  );
}
