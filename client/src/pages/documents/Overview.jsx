// Document centre overview (spec 4.14.1).
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CloudUpload, Download } from 'lucide-react';
import {
  PageHeader, GlobalFilters, useFilters, Grid, Col, Card, SectionHeader, KpiTile, KpiRow, Button, Select, Tabs, FileTypeIcon,
  EmptyState, ErrorState, Skeleton, SeedNote,
} from '@/components/ui';
import { useApi, useParam } from '@/lib/hooks.js';
import { useAuth } from '@/lib/auth.jsx';
import { num, date } from '@/lib/format.js';
import { DocStatus, downloadDoc, TH, SrOnly, shortCategory, sentenceCase } from '@/components/documents/common.jsx';
import UploadModal from '@/components/documents/UploadModal.jsx';
import { linkTo } from '@/lib/links.js';

export default function Overview() {
  const gf = useFilters(['market']);
  const { can } = useAuth();
  const [upload, setUpload] = useState(false);
  const q = useApi(['documents', 'overview'], '/documents/overview', gf.query);
  const d = q.data;
  const k = d?.kpis;
  const browse = params => `/documents/browse?${new URLSearchParams({ ...params, ...(gf.filters.market ? { market: gf.filters.market } : {}) })}`;

  return (
    <>
      <PageHeader section="documents" title="Documents" nav
        filters={<GlobalFilters gf={gf} show={['market']} />}
        actions={can('documents.upload') && <Button icon={CloudUpload} onClick={() => setUpload(true)}>Upload</Button>} />

      {q.isError ? <Card><ErrorState error={q.error} onRetry={q.refetch} /></Card> : <>
        {/* DOC-001 */}
        <KpiRow cols={5}>
          <KpiTile label="All documents" value={num(k?.all)} loading={!d} to={browse({})} />
          <KpiTile label="Approved and current" value={num(k?.current)} loading={!d} to={browse({ status: 'approved_current' })} />
          <KpiTile label="Expiring within 90 days" value={num(k?.expiring)} loading={!d} to={browse({ status: 'expiring', sort: 'expiryDate:asc' })} />
          <KpiTile label="Action required" value={num(k?.actionRequired)} loading={!d} to={browse({ status: 'action_required' })} />
          <KpiTile label="Revised in last 90 days" value={num(k?.latestRevisions)} loading={!d} to={browse({ status: 'latest_revisions' })} />
        </KpiRow>

        <Grid className="mt-5">
          {/* DOC-002 */}
          <Col span={3}>
            <Card>
              <SectionHeader title="Categories" />
              {!d ? <ListSkeleton rows={12} /> : (
                <ul className="-mx-2">
                  {d.categories.map(c => (
                    <li key={c.id}>
                      <Link to={browse({ category: c.id })} className="flex h-8 items-center gap-3 rounded px-2 text-body text-ink-700 hover:bg-canvas hover:text-ink-900">
                        <span className="min-w-0 flex-1 truncate" title={c.name}>{shortCategory(c.name)}</span>
                        <span className="tnum text-small text-ink-500">{num(c.count)}</span>
                      </Link>
                    </li>))}
                </ul>)}
            </Card>
          </Col>

          <Col span={9}>
            <KeyDocs families={d?.families} market={gf.filters.market} />
          </Col>

          {/* DOC-005 */}
          <Col span={6}>
            <Card>
              <SectionHeader title="Regulatory updates" link="/compliance/updates" linkLabel="All updates" />
              {!d ? <ListSkeleton rows={3} /> : !d.regUpdates.length ? <EmptyState compact title="No regulatory updates">Updates published by Zeus QA appear here.</EmptyState> : (
                <ul className="-mx-2">
                  {d.regUpdates.map(u => (
                    <li key={u.id}>
                      <Link to={`/compliance/updates?id=${u.id}`} className="flex items-baseline gap-3 rounded px-2 py-1.5 text-body text-ink-700 hover:bg-canvas hover:text-ink-900">
                        <span className="w-12 shrink-0 font-medium text-ink-900">{u.regulation}</span>
                        <span className="min-w-0 flex-1">{u.title}</span>
                        {u.periodLabel && <span className="shrink-0 whitespace-nowrap text-small text-ink-500">{u.periodLabel}</span>}
                        {u.isNew && <span className="shrink-0 text-caption font-medium text-blue-600">New</span>}
                      </Link>
                    </li>))}
                </ul>)}
            </Card>
          </Col>

          {/* DOC-006 */}
          <Col span={6}>
            <Card>
              <SectionHeader title="Status by group" />
              {!d ? <ListSkeleton rows={4} /> : (
                <table className="w-full border-collapse text-body">
              <caption className="sr-only">Approved, current documents unless marked otherwise</caption>
                  <thead>
                    <tr className="border-b border-line text-caption text-ink-500">
                      <th scope="col" className="h-8 pr-3 text-left font-medium">Group</th>
                      <th scope="col" className="h-8 px-3 text-right font-medium">Current</th>
                      <th scope="col" className="h-8 px-3 text-right font-medium">Expiring</th>
                      <th scope="col" className="h-8 px-3 text-right font-medium">Action required</th>
                      <th scope="col" className="h-8 pl-3 text-right font-medium">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.statusByGroup.map(g => (
                      <tr key={g.group} className="h-9 border-b border-line-soft text-ink-700 last:border-0">
                        <th scope="row" className="pr-3 text-left font-normal"><Link to={browse({ group: g.group })} className="text-ink-900 hover:text-blue-600">{g.group}</Link></th>
                        <td className="tnum px-3 text-right">{num(g.current)}</td>
                        <td className={`tnum px-3 text-right ${g.expiring ? 'text-warning-fg' : 'text-ink-400'}`}>{num(g.expiring)}</td>
                        <td className={`tnum px-3 text-right ${g.action ? 'text-danger-fg' : 'text-ink-400'}`}>{num(g.action)}</td>
                        <td className="tnum pl-3 text-right text-ink-900">{num(g.total)}</td>
                      </tr>))}
                  </tbody>
                </table>)}
            </Card>
          </Col>
        </Grid>
      </>}
      <SeedNote />
      <UploadModal open={upload} onClose={() => setUpload(false)} />
    </>
  );
}

function ListSkeleton({ rows }) { return <div className="space-y-2">{Array.from({ length: rows }).map((_, i) => <Skeleton key={i} className="h-7 w-full" />)}</div>; }

const famLabel = name => name.replace(/\s*\(.*\)$/, '');

/** DOC-003 + DOC-004: family tabs drive the key-documents table. */
function KeyDocs({ families, market }) {
  const [family, setFamily] = useParam('family', 'coffee-cups-lids');
  const [sku, setSku] = useParam('sku', '');
  const navigate = useNavigate();
  const key = useApi(['documents', 'key'], '/documents/key', { family, sku: sku || undefined, market: market || undefined }, { enabled: family !== 'all' });
  const k = key.data;
  const shortName = p => p.name.replace(/^Circle K\s+/i, '');

  return (
    <Card className="h-full">
      <SectionHeader title="Key documents by product" className="mb-2" />
      {!families ? <Skeleton className="h-9 w-full" /> : (
        <Tabs size="sm" value={family} onChange={v => { setFamily(v); setSku(''); }}
          tabs={families.map(f => ({ value: f.id, label: sentenceCase(famLabel(f.name)) }))} />)}

      {k?.products?.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 py-3">
          <label htmlFor="key-product" className="text-small text-ink-500">Product</label>
          <div className="w-72 max-w-full"><Select id="key-product" className="h-8 text-small" value={k.sku} onChange={v => setSku(v)} options={k.products.map(p => ({ value: p.sku, label: `${p.sku} – ${shortName(p)}` }))} /></div>
          <Link to={`/documents/browse?sku=${k.sku}`} className="ml-auto whitespace-nowrap text-small font-medium text-blue-600 hover:text-blue-700">All {k.total} documents</Link>
        </div>)}

      {key.isError ? <ErrorState compact error={key.error} onRetry={key.refetch} /> : key.isLoading ? <ListSkeleton rows={6} /> :
        !k?.products?.length ? <EmptyState compact title="No products in the Circle K range">This family has no products in the current range.</EmptyState> :
        !k.items.length ? <EmptyState compact title="No documents yet">No documents are linked to {k.sku} yet.</EmptyState> : (
          <div className="relative overflow-x-auto rounded-md border border-line scrollbar-thin">
            <table className="w-full border-collapse text-body">
              <caption className="sr-only">Approved, current documents unless marked otherwise</caption>
              <thead>
                <tr className="border-b border-line bg-canvas">
                  <th className={`${TH} w-8 pr-0`}><SrOnly>File type</SrOnly></th><th className={TH}>Document</th>
                  <th className={TH}>Version</th><th className={TH}>Issued</th><th className={TH}>Expires</th>
<th className={`${TH} w-10`}><SrOnly>Download</SrOnly></th>
                </tr>
              </thead>
              <tbody>
                {k.items.map(r => (
                  <tr key={r.id} className="h-10 cursor-pointer border-b border-line-soft text-ink-700 last:border-0 hover:bg-canvas" onClick={() => navigate(linkTo.document(r.id))}>
                    <td className="px-3 pr-0"><FileTypeIcon mime={r.mime} size={16} /></td>
                    <td className="px-3 py-2">
                      <Link to={linkTo.document(r.id)} onClick={e => e.stopPropagation()} className="font-medium leading-5 text-ink-900 hover:text-blue-600">{r.name}</Link>
                      {r.displayStatus !== 'current' && <DocStatus status={r.displayStatus} className="ml-2 align-middle" />}
                      {r.skus.length > 1 && <span className="whitespace-nowrap text-caption text-ink-500">Also {r.skus.length - 1} other product{r.skus.length > 2 ? 's' : ''}</span>}
                    </td>
                    <td className="whitespace-nowrap px-3 tnum">{r.version}</td>
                    <td className="whitespace-nowrap px-3 tnum">{date(r.issueDate)}</td>
                    <td className="whitespace-nowrap px-3 tnum">{r.expiryDate ? date(r.expiryDate) : <span className="text-ink-400">–</span>}</td>
                    <td className="px-3 text-right"><button type="button" aria-label={`Download ${r.name}`} className="rounded p-1 text-ink-500 hover:bg-canvas-alt hover:text-ink-900" onClick={e => { e.stopPropagation(); downloadDoc(r.id); }}><Download size={16} /></button></td>
                  </tr>))}
              </tbody>
            </table>
          </div>)}
    </Card>
  );
}
