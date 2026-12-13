// Search results (spec 4.16, NAV-042..047): tabs with counts, "All" shows 5 per type, type tabs page 25 at a time.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search as SearchIcon, ChevronLeft, ChevronRight } from 'lucide-react';
import { PageHeader, Card, Button, EmptyState, Async, Spinner, Tabs } from '@/components/ui';
import { useApi, useListParams } from '@/lib/hooks.js';
import { num } from '@/lib/format.js';
import { SEARCH_TYPES, ResultRow } from '@/components/platform/common.jsx';

export default function Search() {
  const [p, setP] = useListParams({ q: '', type: '', page: '' });
  const q = (p.q || '').trim(); const type = SEARCH_TYPES.some(t => t.type === p.type) ? p.type : '';
  const page = Math.max(1, parseInt(p.page, 10) || 1);
  const [text, setText] = useState(q);
  useEffect(() => setText(q), [q]);
  const enabled = q.length >= 2;
  const res = useApi(['search', 'page'], '/search', { q, type: type || undefined, limit: 5, page: type ? page : undefined, pageSize: 25 }, { enabled, placeholderData: prev => prev });
  const counts = res.data?.counts || {};
  const all = Object.values(counts).reduce((a, b) => a + b, 0);

  return (
    <>
      <PageHeader title="Search" docTitle={q ? `Search: ${q}` : 'Search'} backLabel="search results">
        <form className="mt-4 flex max-w-2xl gap-2" role="search" onSubmit={e => { e.preventDefault(); setP({ q: text.trim(), type: p.type, page: '' }); }}>
          <div className="relative flex-1">
            <SearchIcon size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-500" aria-hidden />
            <input value={text} onChange={e => setText(e.target.value)} className="field pl-9" placeholder="Products, documents, orders, regulations…" aria-label="Search the portal" />
          </div>
          <Button type="submit">Search</Button>
        </form>
      </PageHeader>

      {enabled && (
        <Tabs className="mb-5" value={type || 'all'} onChange={v => setP({ type: v === 'all' ? '' : v, page: '' })}
          tabs={[{ value: 'all', label: <>All <span className="tnum font-normal text-ink-400">{res.data ? num(all) : ''}</span></> },
            ...SEARCH_TYPES.filter(t => !res.data || counts[t.type] || t.type === type).map(t => ({ value: t.type, label: <>{t.label} <span className="tnum font-normal text-ink-400">{num(counts[t.type] || 0)}</span></> }))]} />
      )}

      {!enabled && <Card><EmptyState title="Type at least two characters">Search covers SKUs, product names, document names, order and complaint references, regulations and reports. Results include only records you may open, within your markets.</EmptyState></Card>}

      {enabled && (
        <Async q={res} skeleton={<Card><Spinner label="Searching…" /></Card>}>{d => {
          if (!d.total) return (
            <Card><EmptyState title={`No results for ‘${q}’`} action={<Button to={`/enquiries/new?subject=${encodeURIComponent(q)}`} variant="secondary">Send an enquiry</Button>}>
              Check the spelling or ask Zeus.</EmptyState></Card>
          );
          if (!type) return (
            <div className="space-y-4">
              {d.groups.map(g => {
                return (
                  <Card key={g.type}>
                    <div className="mb-2 flex items-center justify-between">
                      <h2 className="text-section text-ink-900">{g.label} <span className="tnum font-normal text-ink-400">{num(g.total)}</span></h2>
                      {g.total > g.items.length && <Link to={`/search?q=${encodeURIComponent(q)}&type=${g.type}`} className="text-small font-medium text-blue-600 hover:text-blue-700">All {num(g.total)}</Link>}
                    </div>
                    <div className="divide-y divide-line-soft">{g.items.map(it => <ResultRow key={it.id} type={g.type} item={it} q={q} />)}</div>
                  </Card>
                );
              })}
            </div>
          );
          const g = d.groups[0];
          if (!g) return <Card><EmptyState title="No results of this type" /></Card>;
          const pages = Math.max(1, Math.ceil(g.total / 25));
          return (
            <Card>
              <div className="divide-y divide-line-soft">{g.items.map(it => <ResultRow key={it.id} type={g.type} item={it} q={q} />)}</div>
              {pages > 1 && (
                <div className="mt-3 flex items-center justify-between border-t border-line pt-3 text-small text-ink-700">
                  <span>{num((page - 1) * 25 + 1)}–{num(Math.min(g.total, page * 25))} of {num(g.total)}</span>
                  <div className="flex items-center gap-3">
                    <button type="button" className="rounded p-1.5 hover:bg-canvas-alt disabled:opacity-40" disabled={page <= 1} onClick={() => setP({ page: String(page - 1) })} aria-label="Previous page"><ChevronLeft size={18} /></button>
                    <span>Page {page} of {pages}</span>
                    <button type="button" className="rounded p-1.5 hover:bg-canvas-alt disabled:opacity-40" disabled={page >= pages} onClick={() => setP({ page: String(page + 1) })} aria-label="Next page"><ChevronRight size={18} /></button>
                  </div>
                </div>
              )}
            </Card>
          );
        }}</Async>
      )}
    </>
  );
}
