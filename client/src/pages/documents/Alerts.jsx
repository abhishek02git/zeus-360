// Document Alerts (spec DOC-042, DOC-043): needs action, expiring soon, pending approval, my subscriptions.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { CloudUpload } from 'lucide-react';
import { PageHeader, Card, Tabs, DataTable, Button, Select, EmptyState, SeedNote, useToast } from '@/components/ui';
import { useApi, useParam, useReference } from '@/lib/hooks.js';
import { api } from '@/lib/api.js';
import { date } from '@/lib/format.js';
import { DocStatus, daysLabel, SrOnly } from '@/components/documents/common.jsx';
import UploadModal from '@/components/documents/UploadModal.jsx';
import { linkTo } from '@/lib/links.js';

const TABS = [['needs', 'Needs action', 'needsAction'], ['soon', 'Expiring soon', 'expiringSoon'], ['pending', 'Pending approval', 'pendingApproval'], ['subs', 'My subscriptions', null]];

export default function Alerts() {
  const [tab, setTab] = useParam('tab', 'needs');
  const q = useApi(['documents', 'alerts'], '/documents/alerts');
  const d = q.data;
  const [upload, setUpload] = useState(null);

  const cols = [
    { key: 'name', label: 'Document', render: r => r.id ? <Link to={linkTo.document(r.id)} className="hover:text-blue-600">{r.name}</Link> : <span>{r.name}</span> },
    { key: 'sku', label: 'SKU', render: r => r.skus?.length ? <span className="whitespace-nowrap">{r.skus.slice(0, 2).join(', ')}{r.skus.length > 2 && <span className="text-ink-500"> +{r.skus.length - 2}</span>}</span> : <span className="text-ink-400">–</span> },
    { key: 'reason', label: 'Reason', render: r => <span className="whitespace-nowrap">{r.reason}</span> },
    { key: 'date', label: 'Date', render: r => <span className="whitespace-nowrap">{tab === 'pending' ? date(r.uploadedAt) : r.expiryDate ? date(r.expiryDate) : '–'}</span> },
    { key: 'days', label: 'Days remaining', align: 'right', render: r => r.daysRemaining != null ? <span className={r.daysRemaining < 0 ? 'whitespace-nowrap text-danger-fg' : 'whitespace-nowrap'}>{daysLabel(r.daysRemaining)}</span> : <span className="text-ink-400">–</span> },
    { key: 'status', label: 'Status', render: r => <DocStatus status={tab === 'pending' ? 'pending' : r.displayStatus} /> },
    { key: 'owner', label: 'Owner', render: r => <span className="whitespace-nowrap">{r.owner || r.uploadedBy || 'Zeus QA'}</span> },
    { key: 'action', label: <SrOnly>Action</SrOnly>, align: 'right', render: r => (
      r.action === 'upload' ? (r.id
        ? <Button size="sm" variant="secondary" to={linkTo.document(r.id)}>Upload new version</Button>
        : <Button size="sm" variant="secondary" icon={CloudUpload} onClick={() => setUpload({ categoryId: r.categoryId, productSkus: r.skus })}>Upload</Button>)
        : r.action === 'review' ? <Button size="sm" variant="secondary" to={linkTo.document(r.id)}>Review</Button>
        : <Button size="sm" variant="ghost" to={linkTo.document(r.id)}>Open</Button>) },
  ];

  const tabs = TABS.map(([value, label, key]) => ({ value, label, count: d ? (key ? d.counts[key] : d.subscriptions.length) : undefined }));
  const key = TABS.find(t => t[0] === tab)?.[2];

  return (
    <>
      <PageHeader section="documents" title="Documents" nav
        tabs={<Tabs tabs={tabs} value={tab} onChange={setTab} />} />
      <Card>
        {tab === 'subs' ? <Subscriptions items={d?.subscriptions} /> : (
          <DataTable columns={cols} data={d ? d[key].map((r, i) => ({ ...r, _k: `${r.id ?? 'm'}-${r.pendingVersionId ?? ''}-${r.typeId}-${r.skus?.[0] ?? ''}-${i}` })) : []}
            rowKey={r => r._k} loading={q.isLoading} error={q.error} onRetry={q.refetch} stickyFirst={false}
            empty={<EmptyState compact title="Nothing here">{{ needs: 'No documents need action.', soon: 'No documents expire in the next 31–90 days.', pending: 'Nothing is awaiting approval.' }[tab]}</EmptyState>} />)}
      </Card>
      <SeedNote />
      <UploadModal open={!!upload} onClose={() => setUpload(null)} defaults={upload || {}} />
    </>
  );
}

function Subscriptions({ items }) {
  const ref = useReference();
  const qc = useQueryClient();
  const toast = useToast();
  const [target, setTarget] = useState('category');
  const [id, setId] = useState('');
  const options = target === 'category' ? (ref?.docCategories || []).map(c => ({ value: c.id, label: c.name }))
    : (ref?.families || []).map(f => ({ value: f.id, label: f.name }));
  const change = async (method, body) => {
    try { await api('/documents/subscriptions', { method, body }); qc.invalidateQueries({ queryKey: ['documents', 'alerts'] }); toast(method === 'PUT' ? 'Subscribed.' : 'Subscription removed.'); }
    catch (e) { toast(e.message, 'error'); }
  };
  return (
    <div>
      <p className="mb-4 max-w-3xl text-small text-ink-500">You are notified when a subscribed document, product, category or family gets a new version or approaches expiry. Subscribe to a single document from its page.</p>
      <div className="mb-5 flex flex-wrap items-end gap-3">
        <div className="w-40"><Select label="Subscribe to" value={target} onChange={v => { setTarget(v); setId(''); }} options={[{ value: 'category', label: 'Category' }, { value: 'family', label: 'Family' }]} /></div>
        <div className="w-72"><Select label={target === 'category' ? 'Category' : 'Family'} value={id} onChange={setId} placeholder="Choose…" options={options} /></div>
        <Button variant="secondary" disabled={!id} onClick={() => { change('PUT', { target, targetId: id }); setId(''); }}>Subscribe</Button>
      </div>
      {!items?.length ? <EmptyState compact title="No subscriptions yet" /> : (
        <ul className="divide-y divide-line-soft rounded-md border border-line">
          {items.map(s => (
            <li key={s.id} className="flex items-center gap-3 px-3 py-2">
              <span className="w-20 shrink-0 text-small text-ink-500">{s.target.charAt(0).toUpperCase() + s.target.slice(1)}</span>
              {s.target === 'document' ? <Link to={linkTo.document(s.targetId)} className="flex-1 text-body hover:text-blue-600">{s.label}</Link> : <span className="flex-1 text-body">{s.label}</span>}
              <Button size="sm" variant="ghost" onClick={() => change('DELETE', { target: s.target, targetId: s.targetId })}>Remove</Button>
            </li>))}
        </ul>)}
    </div>
  );
}
