// Administration → Audit Log (spec 4.19.2 ADM-010, 7.3). Read-only; rows expand to a before/after difference; CSV export.
import { Fragment } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, ChevronDown, ChevronLeft, Download } from 'lucide-react';
import { Card, Select, SearchInput, Button, Skeleton, ErrorState, EmptyState, cx, useToast } from '@/components/ui';
import { download } from '@/lib/api.js';
import { useApi, useListParams } from '@/lib/hooks.js';
import { num } from '@/lib/format.js';
import { useAuth } from '@/lib/auth.jsx';
import { AdminHeader, AdminFooter } from '@/components/platform/AdminShell.jsx';
import { entityLink } from '@/components/platform/common.jsx';
import { linkTo } from '@/lib/links.js';

const ts = d => { const x = new Date(d); const p = n => String(n).padStart(2, '0'); return `${x.getFullYear()}-${p(x.getMonth() + 1)}-${p(x.getDate())} ${p(x.getHours())}:${p(x.getMinutes())}:${p(x.getSeconds())}`; };
const label = s => String(s || '').replace(/[._]/g, ' ').replace(/^\w/, c => c.toUpperCase());

export default function AuditLog() {
  const { can } = useAuth();
  const [p, setP] = useListParams({ from: '', to: '', user: '', action: '', entity: '', q: '', page: '', open: '' });
  const facets = useApi(['admin', 'audit', 'facets'], '/admin/audit-log/facets', undefined, { staleTime: 60_000 });
  const query = { from: p.from || undefined, to: p.to || undefined, user: p.user || undefined, action: p.action || undefined, entity: p.entity || undefined, q: p.q || undefined };
  const q = useApi(['admin', 'audit', 'list'], '/admin/audit-log', { ...query, page: p.page || undefined }, { placeholderData: prev => prev });
  const toast = useToast();
  const items = q.data?.items || []; const total = q.data?.total || 0; const page = q.data?.page || 1; const pages = Math.max(1, Math.ceil(total / (q.data?.pageSize || 25)));
  const filtered = Object.values(query).some(Boolean);
  const toggle = id => setP({ open: p.open === String(id) ? '' : String(id), page: p.page });

  return (
    <>
      <AdminHeader active="audit" />
      <Card>
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <input aria-label="From date" title="From" type="date" className="field h-8 w-40 text-small" value={p.from} onChange={e => setP({ from: e.target.value })} />
          <span className="text-small text-ink-400">to</span>
          <input aria-label="To date" title="To" type="date" className="field h-8 w-40 text-small" value={p.to} onChange={e => setP({ to: e.target.value })} />
          <div className="w-48"><Select aria-label="User" value={p.user} onChange={v => setP({ user: v })} placeholder="All users" options={(facets.data?.users || []).map(u => ({ value: String(u.id), label: u.name }))} className="h-8" /></div>
          <div className="w-44"><Select aria-label="Action" value={p.action} onChange={v => setP({ action: v })} placeholder="All actions" options={(facets.data?.actions || []).map(a => ({ value: a, label: label(a) }))} className="h-8" /></div>
          <div className="w-44"><Select aria-label="Entity type" value={p.entity} onChange={v => setP({ entity: v })} placeholder="All entities" options={(facets.data?.entities || []).map(a => ({ value: a, label: label(a) }))} className="h-8" /></div>
          <SearchInput key={p.q} value={p.q} onChange={v => setP({ q: v })} placeholder="Summary, reference, e-mail or IP" className="w-60 [&_.field]:h-8 [&_.field]:text-small" />
          {filtered && <Button variant="ghost" size="sm" onClick={() => setP({ from: '', to: '', user: '', action: '', entity: '', q: '' })}>Reset</Button>}
          <Button className="ml-auto" variant="secondary" size="sm" icon={Download} onClick={() => download('/admin/audit-log', { ...query, format: 'csv' }).catch(e => toast(e.message, 'error'))}>Export CSV</Button>
        </div>
        <div className="relative overflow-x-auto rounded-md border border-line scrollbar-thin">
          <table className="w-full border-collapse">
            <thead>
              <tr className="border-b border-line bg-canvas text-left text-caption font-medium text-ink-500">
                <th scope="col" className="w-8" aria-label="Expand" />
                {['Time', 'User', 'Organisation', 'Action', 'Entity type', 'Entity reference', 'Summary', 'IP address'].map(h => <th key={h} scope="col" className="h-9 whitespace-nowrap px-3">{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {q.isLoading && Array.from({ length: 8 }).map((_, i) => <tr key={i} className="h-10 border-b border-line-soft"><td colSpan={9} className="px-3"><Skeleton className="h-4 w-full" /></td></tr>)}
              {q.isError && <tr><td colSpan={9}><ErrorState error={q.error} onRetry={q.refetch} compact /></td></tr>}
              {!q.isLoading && !q.isError && !items.length && <tr><td colSpan={9}><EmptyState compact title={filtered ? 'No entries for these filters' : 'No audit entries yet'} /></td></tr>}
              {items.map(a => {
                const open = p.open === String(a.id); const link = entityLink(a.entity, a.entityId); const has = a.before || a.after;
                return (
                  <Fragment key={a.id}>
                    <tr className={cx('h-10 border-b border-line-soft text-body text-ink-700', has && 'cursor-pointer hover:bg-canvas', open && 'bg-canvas')} onClick={has ? () => toggle(a.id) : undefined}>
                      <td className="pl-2">{has && <button type="button" aria-expanded={open} aria-label={open ? 'Hide changes' : 'Show changes'} onClick={e => { e.stopPropagation(); toggle(a.id); }} className="rounded p-1 hover:bg-white">{open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}</button>}</td>
                      <td className="whitespace-nowrap px-3 tnum text-small">{ts(a.at)}</td>
                      <td className="px-3">{a.userId && can('users.manage') ? <Link to={linkTo.user(a.userId)} onClick={e => e.stopPropagation()} className="block whitespace-nowrap text-blue-600 hover:underline">{a.user}</Link> : <span className="block whitespace-nowrap">{a.user}</span>}{a.userEmail && a.userEmail !== a.user && <span className="block text-caption text-ink-500">{a.userEmail}</span>}</td>
                      <td className="whitespace-nowrap px-3">{a.org ? (a.org === 'zeus' ? 'Zeus' : 'Circle K') : '–'}</td>
                      <td className="whitespace-nowrap px-3">{label(a.action)}</td>
                      <td className="whitespace-nowrap px-3">{label(a.entity) || '–'}</td>
                      <td className="whitespace-nowrap px-3">{a.entityId ? (link ? <Link to={link} onClick={e => e.stopPropagation()} className="link">{a.entityId}</Link> : a.entityId) : '–'}</td>
                      <td className="max-w-[420px] px-3"><span className="line-clamp-2">{a.summary}</span></td>
                      <td className="whitespace-nowrap px-3 text-small text-ink-700">{a.ip || '–'}</td>
                    </tr>
                    {open && <tr className="border-b border-line bg-canvas"><td /><td colSpan={8} className="px-3 py-3"><Diff before={a.before} after={a.after} meta={a} /></td></tr>}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
        {total > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3 text-small text-ink-700">
            <span>{num((page - 1) * 25 + 1)}–{num(Math.min(total, page * 25))} of {num(total)}</span>
            <div className="flex items-center gap-3">
              <button type="button" className="rounded p-1.5 hover:bg-canvas-alt disabled:opacity-40" disabled={page <= 1} onClick={() => setP({ page: String(page - 1) })} aria-label="Previous page"><ChevronLeft size={18} /></button>
              <span>Page {page} of {pages}</span>
              <button type="button" className="rounded p-1.5 hover:bg-canvas-alt disabled:opacity-40" disabled={page >= pages} onClick={() => setP({ page: String(page + 1) })} aria-label="Next page"><ChevronRight size={18} /></button>
            </div>
          </div>
        )}
      </Card>
      <AdminFooter />
    </>
  );
}

const show = v => v == null ? <span className="text-ink-400">—</span> : typeof v === 'object' ? <code className="whitespace-pre-wrap break-all text-caption">{JSON.stringify(v, null, 1)}</code> : String(v);

function Diff({ before, after, meta }) {
  const keys = [...new Set([...Object.keys(before || {}), ...Object.keys(after || {})])];
  return (
    <div>
      <table className="w-full max-w-4xl border-collapse text-small">
        <thead><tr className="text-left text-caption font-medium text-ink-500"><th scope="col" className="w-48 py-1 pr-3">Field</th><th scope="col" className="py-1 pr-3">Before</th><th scope="col" className="py-1">After</th></tr></thead>
        <tbody>
          {keys.map(k => (
            <tr key={k} className="border-t border-line-soft align-top">
              <th scope="row" className="py-1.5 pr-3 text-left font-medium text-ink-900">{k}</th>
              <td className="bg-danger-bg/40 px-2 py-1.5 text-ink-700">{show(before?.[k])}</td>
              <td className="bg-success-bg/60 px-2 py-1.5 text-ink-900">{show(after?.[k])}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-caption text-ink-500">Request {meta.requestId || '–'}{meta.userAgent ? ` · ${meta.userAgent.slice(0, 120)}` : ''}</p>
    </div>
  );
}
