// Notifications (spec 4.17 NTF-001..006): "For me" (personal notifications) and "Programme alerts" (alerts table).
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { PageHeader, Card, Tabs, Button, Checkbox, Select, Segmented, DataTable, EmptyState, StatusBadge, useToast, cx } from '@/components/ui';
import { api } from '@/lib/api.js';
import { useApi, useListParams } from '@/lib/hooks.js';
import { ago, dateTime, num, date } from '@/lib/format.js';
import { GROUP_LABEL } from '@/components/platform/common.jsx';

export default function Notifications() {
  const [p, setP] = useListParams({ tab: 'me', unread: '', type: '', page: '', state: 'open', level: '' });
  return (
    <>
      <PageHeader title="Notifications"
        actions={<Button variant="secondary" to="/profile?tab=notifications">Settings</Button>}
        tabs={<Tabs value={p.tab} onChange={v => setP({ tab: v, page: '' })} tabs={[{ value: 'me', label: 'For me' }, { value: 'alerts', label: 'Programme alerts' }]} />} />
      {p.tab === 'alerts' ? <Alerts p={p} setP={setP} /> : <ForMe p={p} setP={setP} />}
      <p className="mt-4 text-caption text-ink-500">Notifications are kept for 180 days once read and 365 days unread.</p>
    </>
  );
}


function ForMe({ p, setP }) {
  const qc = useQueryClient(); const toast = useToast(); const navigate = useNavigate();
  const q = useApi(['notifications', 'page'], '/notifications', { unread: p.unread || undefined, type: p.type || undefined, page: p.page || undefined, pageSize: 25 }, { placeholderData: prev => prev });
  const [sel, setSel] = useState(new Set());
  const items = q.data?.items || []; const meta = q.data?.meta || {};
  const refresh = () => { qc.invalidateQueries({ queryKey: ['notifications'] }); qc.invalidateQueries({ queryKey: ['me'] }); };
  const markRead = async ids => {
    try { await api('/notifications/read', { method: 'POST', body: ids ? { ids } : { all: true } }); setSel(new Set()); refresh(); toast(ids ? `${ids.length} marked as read` : 'All marked as read'); }
    catch (e) { toast(e.message, 'error'); }
  };
  const open = n => { if (!n.readAt) api(`/notifications/${n.id}/read`, { method: 'POST' }).then(refresh); if (n.link) navigate(n.link); };
  const toggle = id => setSel(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const unreadOnPage = items.filter(n => !n.readAt).map(n => n.id);
  const groups = (meta.groups || []).filter(g => g.total > 0 || g.id === p.type);
  const total = q.data?.total || 0; const page = q.data?.page || 1; const pages = Math.max(1, Math.ceil(total / 25));

  return (
    <Card padded={false}>
      <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3">
        <Checkbox checked={p.unread === '1'} onChange={v => setP({ unread: v ? '1' : '' })} label="Unread only" />
        <div className="w-56"><Select className="h-8 text-small" aria-label="Type" value={p.type} onChange={v => setP({ type: v })} placeholder="All types"
          options={groups.map(g => ({ value: g.id, label: `${g.label} (${g.unread ? `${g.unread} unread` : num(g.total)})` }))} /></div>
        <span className="text-small text-ink-500">{num(meta.unread || 0)} unread</span>
        <div className="ml-auto flex items-center gap-2">
          {sel.size > 0 && <Button size="sm" variant="secondary" onClick={() => markRead([...sel])}>Mark {sel.size} as read</Button>}
          <Button size="sm" variant="ghost" disabled={!meta.unread} onClick={() => markRead(null)}>Mark all as read</Button>
        </div>
      </div>
      {q.isLoading ? <div className="p-6 text-small text-ink-500">Loading…</div> : !items.length ? (
        <EmptyState title={p.unread || p.type ? 'Nothing matches these filters' : 'You are up to date'}>{p.unread || p.type ? 'Clear the filters to see everything.' : 'New notifications appear here and in the bell.'}</EmptyState>
      ) : (
        <ul>
          <li className="flex items-center gap-3 border-b border-line-soft bg-canvas px-4 py-2 text-caption text-ink-500">
            <input type="checkbox" className="h-4 w-4 accent-blue-600" aria-label="Select all unread on this page" disabled={!unreadOnPage.length}
              checked={unreadOnPage.length > 0 && unreadOnPage.every(id => sel.has(id))} onChange={e => setSel(e.target.checked ? new Set(unreadOnPage) : new Set())} />
            Select unread on this page
          </li>
          {items.map(n => {
            return (
              <li key={n.id} className="flex items-start gap-3 border-b border-line-soft px-4 py-3 last:border-0 hover:bg-canvas">
                <input type="checkbox" className="mt-1 h-4 w-4 accent-blue-600" aria-label={`Select ${n.title}`} disabled={!!n.readAt} checked={sel.has(n.id)} onChange={() => toggle(n.id)} />
                <span className="mt-[7px] flex w-2 shrink-0 justify-center">{!n.readAt && <span className="h-2 w-2 rounded-pill bg-blue-600" role="img" aria-label="Unread" />}</span>
                <button type="button" onClick={() => open(n)} className="min-w-0 flex-1 text-left">
                  <p className={cx('flex items-center gap-2 text-body', n.readAt ? 'text-ink-700' : 'font-medium text-ink-900')}>
                    {n.title}
                    {n.priority === 'critical' && <StatusBadge status="critical" label="Critical" />}
                  </p>
                  {n.detail && <p className="mt-0.5 line-clamp-2 text-small text-ink-500">{n.detail}</p>}
                </button>
                <span className="w-24 shrink-0 text-caption text-ink-500">{GROUP_LABEL[n.typeGroup] || ''}</span>
                <span className="w-20 shrink-0 text-right text-caption text-ink-500" title={dateTime(n.createdAt)}>{relative(n.createdAt)}</span>
              </li>
            );
          })}
        </ul>
      )}
      {pages > 1 && (
        <div className="flex items-center justify-between border-t border-line px-4 py-2 text-small text-ink-700">
          <Button size="sm" variant="ghost" disabled={page <= 1} onClick={() => setP({ page: String(page - 1) })}>Previous</Button>
          <span>Page {page} of {pages} · {num(total)} notifications</span>
          <Button size="sm" variant="ghost" disabled={page >= pages} onClick={() => setP({ page: String(page + 1) })}>Next</Button>
        </div>
      )}
    </Card>
  );
}

/** NTF-001: relative time, then the date after 7 days. */
const relative = d => (Date.now() - new Date(d)) > 7 * 864e5 ? date(d) : ago(d);

const LEVEL = { danger: ['danger', 'Action'], warning: ['warning', 'Warning'], info: ['info', 'Info'] };
const PILLAR = p => String(p || '').replace(/_/g, ' ').replace(/^\w/, c => c.toUpperCase());

function Alerts({ p, setP }) {
  const q = useApi(['notifications', 'alerts'], '/notifications/alerts', { state: p.state, level: p.level || undefined, page: p.page || undefined }, { placeholderData: prev => prev });
  const counts = q.data?.meta?.counts || {};
  const age = a => { const days = Math.floor((new Date(a.resolvedAt || Date.now()) - new Date(a.createdAt)) / 864e5); return days <= 0 ? 'Today' : `${days} d`; };
  const columns = [
    { key: 'level', label: 'Level', render: a => { const [tone, label] = LEVEL[a.level] || ['neutral', a.level]; return <StatusBadge tone={tone} label={label} status={a.level} />; } },
    { key: 'title', label: 'Alert', render: a => <div className="max-w-[460px]"><p className="font-medium">{a.title}</p>{a.detail && <p className="truncate text-small text-ink-500">{a.detail}</p>}</div> },
    { key: 'pillar', label: 'Area', render: a => PILLAR(a.pillar) },
    { key: 'market', label: 'Market', render: a => <span className="whitespace-nowrap">{a.market || 'All'}</span> },
    { key: 'ownerSide', label: 'Owner', render: a => a.ownerSide === 'zeus' ? 'Zeus' : a.ownerSide === 'circle_k' ? 'Circle K' : a.ownerSide ? PILLAR(a.ownerSide) : '–' },
    { key: 'createdAt', label: 'Raised', render: a => <span className="whitespace-nowrap">{date(a.createdAt)}</span> },
    { key: 'age', label: p.state === 'resolved' ? 'Open for' : 'Age', align: 'right', render: a => <span className="tnum whitespace-nowrap">{age(a)}</span> },
    { key: 'resolvedAt', label: 'Resolved', render: a => a.resolvedAt ? <span className="whitespace-nowrap">{date(a.resolvedAt)}</span> : <span className="text-ink-400">–</span> },
  ];
  return (
    <Card>
      <DataTable columns={columns} data={q.data} loading={q.isLoading} error={q.error} onRetry={q.refetch} rowTo={a => a.link || null}
        onPage={n => setP({ page: String(n) })}
        toolbar={<>
          <Segmented label="State" value={p.state} onChange={v => setP({ state: v })} options={[{ value: 'open', label: <span className="whitespace-nowrap">Open <span className="tnum font-normal text-ink-400">{counts.open ?? 0}</span></span> }, { value: 'resolved', label: <span className="whitespace-nowrap">Resolved <span className="tnum font-normal text-ink-400">{counts.resolved ?? 0}</span></span> }, { value: 'all', label: 'All' }]} />
          <div className="w-40"><Select aria-label="Level" value={p.level} onChange={v => setP({ level: v })} placeholder="All levels" options={[{ value: 'danger', label: 'Action' }, { value: 'warning', label: 'Warning' }, { value: 'info', label: 'Info' }]} className="h-8 text-small" /></div>
        </>}
        empty={<EmptyState compact title={p.state === 'open' ? 'No open programme alerts' : 'No alerts'}>Programme alerts are raised by the portal rules (low stock, expiring certificates, regulatory updates) and by Zeus.</EmptyState>} />
    </Card>
  );
}
