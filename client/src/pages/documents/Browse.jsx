// Document Centre browse (spec 4.14.2, DOC-010..013): filter panel, keyword, chips, table / grid, bulk actions.
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CloudUpload, Download, SlidersHorizontal } from 'lucide-react';
import {
  PageHeader, Card, Grid, Col, DataTable, SearchInput, Select, Input, Checkbox, Chip, Segmented, Button, FileTypeIcon, FilterEmpty, EmptyState,
  ConfirmDialog, useToast, SeedNote, Skeleton, cx,
} from '@/components/ui';
import { useApi, useListParams, useReference } from '@/lib/hooks.js';
import { useAuth } from '@/lib/auth.jsx';
import { api, download } from '@/lib/api.js';
import { num, date } from '@/lib/format.js';
import { DocStatus, STATUS_OPTIONS, downloadDoc, SrOnly, shortCategory } from '@/components/documents/common.jsx';
import UploadModal from '@/components/documents/UploadModal.jsx';
import { useQueryClient } from '@tanstack/react-query';
import { linkTo } from '@/lib/links.js';

const FILTER_KEYS = ['category', 'family', 'sku', 'regulation', 'type', 'status', 'market', 'group', 'issuedFrom', 'issuedTo', 'expiresFrom', 'expiresTo', 'org', 'q'];

export default function Browse() {
  const [p, setP] = useListParams({ page: '1', sort: 'issueDate:desc', view: 'table' });
  const { can, user } = useAuth();
  const ref = useReference();
  const qc = useQueryClient();
  const toast = useToast();
  const zeus = user?.org === 'zeus';
  const [upload, setUpload] = useState(false);
  const [sel, setSel] = useState(new Set());
  const [confirm, setConfirm] = useState(null);
  const [showFilters, setShowFilters] = useState(() => localStorage.getItem('docs.filters') !== 'hidden');
  const toggleFilters = () => setShowFilters(v => { localStorage.setItem('docs.filters', v ? 'hidden' : 'shown'); return !v; });
  const query = useMemo(() => ({ ...Object.fromEntries(FILTER_KEYS.map(k => [k, p[k] || undefined])), page: p.page, pageSize: p.pageSize, sort: p.sort }), [p]);
  const list = useApi(['documents', 'list'], '/documents', query, { placeholderData: x => x });
  const facets = useApi(['documents', 'facets'], '/documents/facets', { market: p.market || undefined });
  const products = useApi(['documents', 'products'], '/documents/products');
  const statuses = (p.status || '').split(',').filter(Boolean);
  const active = FILTER_KEYS.filter(k => p[k] && k !== 'q');
  const items = list.data?.items || [];
  const allSel = items.length > 0 && items.every(i => sel.has(i.id));
  const toggle = id => setSel(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const typeOptions = (ref?.docTypes || []).filter(t => !p.category || t.categoryId === p.category).map(t => ({ value: t.id, label: t.name }));
  const canExport = list.data?.meta?.canExport;

  const chipLabel = k => {
    const v = p[k];
    if (k === 'category') return shortCategory(ref?.docCategories?.find(c => c.id === v)?.name || v);
    if (k === 'family') return ref?.families?.find(f => f.id === v)?.name || v;
    if (k === 'type') return ref?.docTypes?.find(t => t.id === v)?.name || v;
    if (k === 'status') return v.split(',').map(s => STATUS_OPTIONS.find(o => o.value === s)?.label || s).join(', ');
    if (k === 'market') return ref?.markets?.find(m => m.code === v)?.name || v;
    if (k === 'org') return v === 'zeus' ? 'Uploaded by Zeus' : 'Uploaded by Circle K';
    if (k === 'group') return `${v} group`;
    return `${{ issuedFrom: 'Issued from', issuedTo: 'Issued to', expiresFrom: 'Expires from', expiresTo: 'Expires to', sku: 'Product', regulation: 'Regulation' }[k] || k} ${v}`;
  };

  const bulk = async (action, reason) => {
    const ids = [...sel];
    try {
      if (action === 'zip') {
        const res = await api('/documents/zip', { method: 'POST', body: { ids }, raw: true });
        const blob = await res.blob(); const url = URL.createObjectURL(blob);
        Object.assign(document.createElement('a'), { href: url, download: 'zeus360-documents.zip' }).click();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
        return;
      }
      let ok = 0; const errs = [];
      for (const id of ids) {
        try {
          await api(`/documents/${id}/transitions`, { method: 'POST', body: action === 'approve' ? { to: 'approved' } : { to: 'archived', comment: reason } });
          ok++;
        } catch (e) { errs.push(`#${id}: ${e.message}`); }
      }
      toast(`${ok} document${ok === 1 ? '' : 's'} ${action === 'approve' ? 'approved' : 'archived'}.${errs.length ? ` ${errs.length} not changed.` : ''}`, errs.length ? 'warning' : 'success');
      setSel(new Set()); qc.invalidateQueries({ queryKey: ['documents'] });
    } catch (e) { toast(e.message, 'error'); }
  };

  const columns = [
    { key: 'sel', label: <input type="checkbox" aria-label="Select all on this page" className="h-4 w-4 accent-blue-600" checked={allSel}
      onChange={e => setSel(s => { const n = new Set(s); items.forEach(i => e.target.checked ? n.add(i.id) : n.delete(i.id)); return n; })} />, width: 36, link: false,
      render: r => <input type="checkbox" aria-label={`Select ${r.name}`} className="h-4 w-4 accent-blue-600" checked={sel.has(r.id)} onClick={e => e.stopPropagation()} onChange={() => toggle(r.id)} /> },
    { key: 'file', label: <SrOnly>File type</SrOnly>, width: 32, render: r => <FileTypeIcon mime={r.mime} size={16} /> },
    { key: 'name', label: 'Document', sortable: true, wrap: true, className: 'min-w-[280px] w-full', render: r => (
      <>
        <Link to={linkTo.document(r.id)} onClick={e => e.stopPropagation()} className="line-clamp-2 leading-5 text-ink-900 hover:text-blue-600" title={r.name}>{r.name}</Link>
        <span className="flex flex-wrap items-center gap-x-2 text-caption font-normal text-ink-500">
          <span className="whitespace-nowrap">{r.typeShort} · {r.version}{r.expiryDate ? ` · expires ${date(r.expiryDate)}` : ''}</span>
          {r.displayStatus !== 'current' && <DocStatus status={r.displayStatus} inline />}
        </span>
      </>) },
    { key: 'sku', label: 'SKU', sortable: true, render: r => r.skus.length ? <span className="inline-flex items-center gap-1.5 whitespace-nowrap"><Link to={linkTo.product(r.skus[0])} onClick={e => e.stopPropagation()} className="text-blue-600 hover:underline">{r.skus[0]}</Link>{r.skus.length > 1 && (
      <span className="tnum rounded bg-canvas-alt px-1.5 text-caption font-normal leading-5 text-ink-500" title={r.skus.slice(1).join(', ')} aria-label={`and ${r.skus.length - 1} more: ${r.skus.slice(1).join(', ')}`}>+{r.skus.length - 1}</span>)}</span> : <span className="text-ink-400">–</span> },
    { key: 'issueDate', label: 'Issued', sortable: true, align: 'right', render: r => <span className="tnum">{date(r.issueDate)}</span> },
    { key: 'dl', label: <SrOnly>Download</SrOnly>, width: 36, render: r => <button type="button" aria-label={`Download ${r.name}`} className="rounded p-1 text-ink-500 hover:bg-canvas-alt hover:text-ink-900" onClick={e => { e.stopPropagation(); downloadDoc(r.id); }}><Download size={16} /></button> },
  ];

  return (
    <>
      <PageHeader section="documents" title="Documents" nav
        actions={can('documents.upload') && <Button icon={CloudUpload} onClick={() => setUpload(true)}>Upload</Button>} />
      <Grid>
        {/* DOC-010 filter panel */}
        {showFilters && <Col span={3}>
          <Card as="aside" aria-label="Filters" className="sticky top-20 space-y-5">
            <div>
              <p className="label">Category</p>
              {!facets.data ? <Skeleton className="h-40" /> : (
                <ul className="-mx-2 space-y-0.5">
                  {facets.data.categories.map(c => (
                    <li key={c.id}>
                      <button type="button" aria-pressed={p.category === c.id} onClick={() => setP({ category: p.category === c.id ? '' : c.id, type: '' })}
                        className={cx('flex w-full items-center gap-2 rounded px-2 py-1 text-left text-small', p.category === c.id ? 'bg-blue-50 font-medium text-ink-900' : 'text-ink-700 hover:bg-canvas')}>
                        <span className="min-w-0 flex-1 truncate" title={c.name}>{shortCategory(c.name)}</span><span className="tnum text-caption text-ink-500">{num(c.count)}</span>
                      </button>
                    </li>))}
                </ul>)}
            </div>
            <Select label="Family" value={p.family || ''} onChange={v => setP({ family: v })} placeholder="All families" options={(ref?.families || []).map(f => ({ value: f.id, label: f.name }))} />
            <Select label="Product" value={p.sku || ''} onChange={v => setP({ sku: v })} placeholder="All products"
              options={(products.data?.items || []).filter(x => !p.family || x.familyId === p.family).map(x => ({ value: x.sku, label: `${x.sku} – ${x.name}` }))} />
            <Select label="Document type" value={p.type || ''} onChange={v => setP({ type: v })} placeholder="All types" options={typeOptions} />
            <fieldset>
              <legend className="label">Status</legend>
              <div className="space-y-1">
                {STATUS_OPTIONS.filter(o => zeus || !o.zeus).map(o => (
                  <Checkbox key={o.value} label={o.label} checked={statuses.includes(o.value)}
                    onChange={on => setP({ status: (on ? [...statuses, o.value] : statuses.filter(s => s !== o.value)).join(',') })} />))}
              </div>
            </fieldset>
            <Select label="Market" value={p.market || ''} onChange={v => setP({ market: v })} placeholder="All markets" options={(ref?.markets || []).map(m => ({ value: m.code, label: m.name }))} />
            <div>
              <p className="label">Issued between</p>
              <div className="grid grid-cols-1 gap-2"><Input type="date" aria-label="Issued from" value={p.issuedFrom || ''} onChange={e => setP({ issuedFrom: e.target.value })} /><Input type="date" aria-label="Issued to" value={p.issuedTo || ''} onChange={e => setP({ issuedTo: e.target.value })} /></div>
            </div>
            <div>
              <p className="label">Expires between</p>
              <div className="grid grid-cols-1 gap-2"><Input type="date" aria-label="Expires from" value={p.expiresFrom || ''} onChange={e => setP({ expiresFrom: e.target.value })} /><Input type="date" aria-label="Expires to" value={p.expiresTo || ''} onChange={e => setP({ expiresTo: e.target.value })} /></div>
            </div>
            <Select label="Uploaded by" value={p.org || ''} onChange={v => setP({ org: v })} placeholder="Any organisation" options={[{ value: 'zeus', label: 'Zeus' }, { value: 'circle_k', label: 'Circle K' }]} />
          </Card>
        </Col>}

        <Col span={showFilters ? 9 : 12}>
          <Card>
            <div className="mb-3 flex flex-wrap items-center gap-3">
              <Button variant="secondary" size="sm" icon={SlidersHorizontal} onClick={toggleFilters} aria-expanded={showFilters}>
                {showFilters ? 'Hide filters' : 'Filters'}{!showFilters && active.length > 0 && <span className="tnum font-normal text-ink-500">{active.length}</span>}
              </Button>
              <SearchInput className="min-w-[220px] flex-1" value={p.q || ''} onChange={v => setP({ q: v })} placeholder="Search name, SKU, tags or reference…" />
              <Segmented label="View" value={p.view} onChange={v => setP({ view: v, page: p.page })} options={[{ value: 'table', label: 'Table' }, { value: 'grid', label: 'Grid' }]} />
              {canExport && <Button variant="secondary" size="sm" icon={Download} onClick={() => download('/documents', { ...query, page: undefined, pageSize: undefined, format: 'xlsx' })}>Export</Button>}
            </div>
            {active.length > 0 && (
              <div className="mb-3 flex flex-wrap items-center gap-2">
                {active.map(k => <Chip key={k} onRemove={() => setP({ [k]: '' })}>{chipLabel(k)}</Chip>)}
                <button type="button" className="text-small font-medium text-blue-600 hover:text-blue-700" onClick={() => setP(Object.fromEntries(FILTER_KEYS.map(k => [k, ''])))}>Clear all</button>
              </div>)}
            {sel.size > 0 && (
              <div className="mb-3 flex flex-wrap items-center gap-3 rounded-md border border-line bg-canvas px-3 py-2 text-body" role="region" aria-label="Bulk actions">
                <span className="font-medium">{sel.size} selected</span>
                {canExport && <Button size="sm" variant="secondary" icon={Download} onClick={() => bulk('zip')} disabled={sel.size > 50}>Download as ZIP</Button>}
                {can('documents.approve') && <Button size="sm" variant="secondary" onClick={() => bulk('approve')}>Approve</Button>}
                {can('documents.archive') && <Button size="sm" variant="secondary" onClick={() => setConfirm({ reason: '' })}>Archive</Button>}
                <button type="button" className="text-small font-medium text-blue-600 hover:text-blue-700" onClick={() => setSel(new Set())}>Clear selection</button>
              </div>)}
            {p.view === 'grid' ? <GridView data={list.data} loading={list.isLoading} onPage={n => setP({ page: String(n) })} /> : (
              <DataTable columns={columns} data={list.data} loading={list.isLoading} error={list.error} onRetry={list.refetch}
                sort={p.sort} onSort={s => setP({ sort: s })} onPage={n => setP({ page: String(n) })} onPageSize={n => setP({ pageSize: String(n) })}
                rowTo={r => linkTo.document(r.id)} stickyFirst={false} compact
                empty={active.length || p.q ? <FilterEmpty onReset={() => setP(Object.fromEntries(FILTER_KEYS.map(k => [k, ''])))} />
                  : <EmptyState title="No documents yet" action={can('documents.upload') && <Button icon={CloudUpload} onClick={() => setUpload(true)}>Upload</Button>}>Documents appear here once uploaded and approved.</EmptyState>} />)}
          </Card>
        </Col>
      </Grid>
      <SeedNote />
      <UploadModal open={upload} onClose={() => setUpload(false)} defaults={{ categoryId: p.category, productSkus: p.sku ? [p.sku] : [] }} />
      <ConfirmDialog open={!!confirm} onClose={() => setConfirm(null)} title={`Archive ${sel.size} document${sel.size === 1 ? '' : 's'}`} danger confirmLabel="Archive"
        message="Archived documents are withdrawn from use and kept for record. Documents that are the only evidence for a product check are skipped; archive those one by one from their page."
        reason onConfirm={reason => bulk('archive', reason)} />
    </>
  );
}

function GridView({ data, loading, onPage }) {
  if (loading) return <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">{Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-36" />)}</div>;
  const items = data?.items || [];
  if (!items.length) return <EmptyState compact title="No documents" />;
  const pages = Math.max(1, Math.ceil((data.total || 0) / (data.pageSize || 25)));
  return (
    <>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
        {items.map(r => (
          <Link key={r.id} to={linkTo.document(r.id)} className="group flex flex-col rounded-md border border-line bg-surface p-3 hover:border-ink-400/60">
            <FileTypeIcon mime={r.mime} size={18} />
            <p className="mt-2 line-clamp-2 text-body font-medium text-ink-900 group-hover:text-blue-600">{r.name}</p>
            <p className="text-caption text-ink-500">{r.skus[0] || r.categoryName} · {r.version}</p>
            <span className="mt-auto pt-2"><DocStatus status={r.displayStatus} /></span>
          </Link>))}
      </div>
      <div className="mt-3 flex items-center justify-between border-t border-line pt-3 text-small text-ink-700">
        <span>{num(data.total)} documents</span>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="ghost" disabled={data.page <= 1} onClick={() => onPage(data.page - 1)}>Previous</Button>
          <span>Page {data.page} of {pages}</span>
          <Button size="sm" variant="ghost" disabled={data.page >= pages} onClick={() => onPage(data.page + 1)}>Next</Button>
        </div>
      </div>
    </>
  );
}

