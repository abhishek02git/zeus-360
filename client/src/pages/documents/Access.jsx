// Manage Access (spec 4.14.6, DOC-050..052): category matrix, document visibility, people who can see.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { PageHeader, Card, SectionHeader, Grid, Col, Select, Modal, Button, Field, TextArea, Checkbox, SearchInput, EmptyState, ErrorState, Spinner, OrgBadge, useToast, cx } from '@/components/ui';
import { useApi, useParam, useReference } from '@/lib/hooks.js';
import { api } from '@/lib/api.js';
import { DocStatus } from '@/components/documents/common.jsx';
import { linkTo } from '@/lib/links.js';

const LEVELS = { none: 'None', view: 'View', upload: 'View and upload', approve: 'Approve' };
const LEVEL_CLS = { none: 'text-ink-400', view: 'text-ink-700', upload: 'text-ink-900', approve: 'text-ink-900 font-medium' };

export default function Access() {
  const q = useApi(['documents', 'access'], '/documents/access');
  const [cat, setCat] = useParam('category', '');
  const [docId, setDocId] = useParam('doc', '');
  const [change, setChange] = useState(null);
  return (
    <>
      <PageHeader section="documents" title="Documents" nav />
      <Card className="mb-4">
        <SectionHeader title="By category" sub="Circle K view and upload rights can be changed per category; a reason is required and the change is logged. Zeus rights and approve rights follow the permission table." />
        {q.isLoading ? <Spinner /> : q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : (
          <div className="relative overflow-x-auto rounded-md border border-line scrollbar-thin">
            <table className="w-full border-collapse text-body">
              <thead>
                <tr className="border-b border-line bg-canvas text-caption font-medium text-ink-500">
                  <th scope="col" className="h-11 px-3 text-left">Category</th>
                  {q.data.roles.map(r => <th key={r.role} scope="col" className="px-2 text-left"><span className="block">{r.label}</span><span className="font-normal text-ink-400">{r.org === 'zeus' ? 'Zeus' : 'Circle K'}</span></th>)}
                </tr>
              </thead>
              <tbody>
                {q.data.categories.map(c => (
                  <tr key={c.id} className={cx('h-10 border-b border-line-soft last:border-0', cat === c.id && 'bg-blue-50')}>
                    <th scope="row" className="whitespace-nowrap px-3 text-left font-normal">
                      <button type="button" className="text-ink-900 hover:text-blue-600" onClick={() => { setCat(c.id); setDocId(''); }}>{c.name}</button>
                    </th>
                    {q.data.roles.map(r => {
                      const m = q.data.matrix.find(x => x.categoryId === c.id && x.role === r.role);
                      return (
                        <td key={r.role} className="px-2">
                          {m.editable ? (
                            <select aria-label={`${r.label} access to ${c.name}`} value={m.level} className={cx('field h-8 w-32 text-small', m.overridden && '!border-blue-500')}
                              onChange={e => setChange({ categoryId: c.id, categoryName: c.name, role: r.role, roleLabel: r.label, level: e.target.value, from: m.level })}>
                              {['none', 'view', 'upload'].map(l => <option key={l} value={l} disabled={(c.commercial && l !== 'none' && m.default === 'none') || (l === 'upload' && r.role === 'ck_ops') || (l === 'upload' && r.role === 'ck_viewer')}>{LEVELS[l]}</option>)}
                            </select>
                          ) : <span className={cx('whitespace-nowrap text-small', LEVEL_CLS[m.level])} title="Fixed by the permission table">{LEVELS[m.level]}</span>}
                        </td>);
                    })}
                  </tr>))}
              </tbody>
            </table>
            </div>)}
        {q.data && <p className="mt-2 text-caption text-ink-500">Plain text = fixed by the permission table. A blue outline marks a right changed from the default. Commercial documents are only available to commercial roles.</p>}
      </Card>
      <Grid>
        <Col span={7}><DocumentVisibility docId={docId} setDocId={id => { setDocId(id); setCat(''); }} /></Col>
        <Col span={5}><People categoryId={cat} documentId={docId} categories={q.data?.categories} /></Col>
      </Grid>
      <ChangeModal change={change} onClose={() => setChange(null)} />
    </>
  );
}

function ChangeModal({ change, onClose }) {
  const [reason, setReason] = useState(''); const [busy, setBusy] = useState(false); const [err, setErr] = useState(null);
  const qc = useQueryClient(); const toast = useToast();
  useEffect(() => { setReason(''); setErr(null); }, [change]);
  if (!change) return null;
  const save = async () => {
    if (!reason.trim()) { setErr('Enter a reason.'); return; }
    setBusy(true);
    try {
      await api('/documents/access', { method: 'PUT', body: { categoryId: change.categoryId, role: change.role, level: change.level, reason } });
      toast('Access changed.'); qc.invalidateQueries({ queryKey: ['documents'] }); onClose();
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title="Change category access" width={520} footer={<><Button variant="tertiary" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={save}>Save change</Button></>}>
      <p className="text-body text-ink-700"><strong>{change.roleLabel}</strong> on <strong>{change.categoryName}</strong>: {LEVELS[change.from]} → <strong>{LEVELS[change.level]}</strong>. All users with this role are affected.</p>
      <Field className="mt-4" label="Reason" required error={err}><TextArea rows={3} value={reason} onChange={e => setReason(e.target.value)} /></Field>
    </Modal>
  );
}

function DocumentVisibility({ docId, setDocId }) {
  const ref = useReference();
  const [search, setSearch] = useState('');
  const results = useApi(['documents', 'list', 'access-search'], '/documents', { q: search || undefined, pageSize: 8 }, { enabled: !!search });
  const doc = useApi(['documents', 'detail', docId], `/documents/${docId}`, undefined, { enabled: !!docId });
  const [f, setF] = useState({ visibility: 'all', markets: [], reason: '' });
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(null);
  const qc = useQueryClient(); const toast = useToast();
  useEffect(() => { if (doc.data) setF({ visibility: doc.data.visibility, markets: doc.data.markets || [], reason: '' }); setErr(null); }, [doc.data]);
  const save = async () => {
    if (!f.reason.trim()) { setErr('Enter a reason.'); return; }
    setBusy(true);
    try { await api(`/documents/${docId}/visibility`, { method: 'PUT', body: f }); toast('Visibility changed.'); qc.invalidateQueries({ queryKey: ['documents'] }); }
    catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <Card className="h-full">
      <SectionHeader title="By document" sub="Set who can see one document, and optionally restrict it to named markets." />
      <SearchInput value={search} onChange={setSearch} placeholder="Search a document by name or SKU…" />
      {search && (
        <ul className="mt-2 divide-y divide-line-soft rounded-md border border-line">
          {(results.data?.items || []).map(r => (
            <li key={r.id}><button type="button" onClick={() => { setDocId(String(r.id)); setSearch(''); }} className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-canvas">
              <span className="flex-1 truncate text-body">{r.name}</span><span className="whitespace-nowrap text-caption text-ink-500">{r.skus[0]}</span><DocStatus status={r.displayStatus} /></button></li>))}
          {results.data && !results.data.items.length && <li className="px-3 py-2 text-small text-ink-500">No documents found.</li>}
        </ul>)}
      {docId && doc.data && (
        <div className="mt-4 space-y-4">
          <p className="text-body"><Link to={linkTo.document(docId)} className="font-medium text-blue-600 hover:text-blue-700">{doc.data.name}</Link> <span className="text-ink-500">· {doc.data.categoryName} · {doc.data.version}</span></p>
          <Select label="Visibility" value={f.visibility} onChange={v => setF({ ...f, visibility: v })} options={[{ value: 'all', label: 'All users (by category access)' }, { value: 'commercial', label: 'Commercial roles only' }, { value: 'zeus_internal', label: 'Zeus internal' }]} />
          <Field label="Markets" help="None ticked = all markets.">
            <div className="flex flex-wrap gap-x-4 gap-y-1">{(ref?.markets || []).map(m => <Checkbox key={m.code} label={m.name} checked={f.markets.includes(m.code)} onChange={on => setF({ ...f, markets: on ? [...f.markets, m.code] : f.markets.filter(x => x !== m.code) })} />)}</div>
          </Field>
          <Field label="Reason" required error={err}><TextArea rows={2} value={f.reason} onChange={e => setF({ ...f, reason: e.target.value })} /></Field>
          <Button loading={busy} onClick={save}>Save visibility</Button>
        </div>)}
      {!docId && !search && <EmptyState compact title="No document selected">Search above, or open “Change visibility” from a document page.</EmptyState>}
    </Card>
  );
}

function People({ categoryId, documentId, categories }) {
  const q = useApi(['documents', 'access', 'people'], '/documents/access/people', { categoryId: categoryId || undefined, documentId: documentId || undefined }, { enabled: !!(categoryId || documentId) });
  const name = categoryId ? categories?.find(c => c.id === categoryId)?.name : documentId ? 'the selected document' : null;
  return (
    <Card className="h-full">
      <SectionHeader title="People with access" sub={name ? `Users who can see ${name}` : 'Select a category or a document'} link="/admin/users" linkLabel="Users" />
      {!name ? <EmptyState compact title="Nothing selected">Click a category name in the matrix, or choose a document.</EmptyState> : q.isLoading ? <Spinner /> : (
        <ul className="divide-y divide-line-soft">
          {(q.data?.items || []).map(u => (
            <li key={u.id} className="flex items-center gap-3 py-2">
              <span className="flex-1"><span className="block text-body font-medium text-ink-900">{u.name}</span><span className="text-caption text-ink-500">{u.roleLabel}</span></span>
              <OrgBadge org={u.org} />
            </li>))}
        </ul>)}
    </Card>
  );
}
