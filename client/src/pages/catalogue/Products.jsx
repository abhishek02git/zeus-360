// Product Catalogue – All Products / Favourites master–detail (spec 4.5.2, deck slide 3).
// Serves /catalogue/products, /catalogue/products/:sku and /catalogue/favourites (selection in ?sku=).
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Star, Download, ChevronLeft } from 'lucide-react';
import { PageHeader, Card, Button, SearchInput, Select, ProductArt, Async, EmptyState, ErrorState, SeedNote, Skeleton, cx } from '@/components/ui';
import { api } from '@/lib/api.js';
import { useAuth } from '@/lib/auth.jsx';
import { useReference, useGlobalFilters, useListParams } from '@/lib/hooks.js';
import { CatalogueTabs, FilterSelect, STATUS_OPTIONS, MATERIAL_OPTIONS_FALLBACK, useFavouriteToggle, productName, sentenceCase, PhotoCredits } from '@/components/catalogue/shared.jsx';
import { ProductDetail } from '@/components/catalogue/ProductDetail.jsx';
import { ExportDialog } from '@/components/catalogue/ExportDialog.jsx';
import { SampleDialog } from '@/components/catalogue/SampleDialog.jsx';
import { linkTo } from '@/lib/links.js';

const SORTS = [{ value: 'name', label: 'Name' }, { value: 'sku', label: 'SKU' }, { value: 'zone', label: 'Store zone' }, { value: 'updated', label: 'Recently updated' }];

export default function Products() {
  const loc = useLocation(); const navigate = useNavigate(); const params = useParams();
  const favMode = loc.pathname.startsWith('/catalogue/favourites');
  const ref = useReference(); const { can } = useAuth();
  const gf = useGlobalFilters(['market', 'category']);
  const [lp, setLp] = useListParams({ q: '', material: '', status: '', zone: '', sort: 'name', sku: '' });
  const [exporting, setExporting] = useState(false);
  const [sampling, setSampling] = useState(false);
  const toggleFav = useFavouriteToggle();

  const query = {
    q: lp.q || undefined, material: lp.material || undefined, status: lp.status || undefined, zone: lp.zone || undefined, sort: lp.sort || 'name',
    market: gf.filters.market || undefined, category: gf.filters.category || undefined, favourites: favMode ? '1' : undefined,
  };
  const list = useQuery({ queryKey: ['products', query], queryFn: () => api('/products', { query }), placeholderData: prev => prev });
  const items = list.data?.items || [];
  const urlSku = favMode ? lp.sku : params.sku ? decodeURIComponent(params.sku) : '';
  const selected = urlSku || items[0]?.sku || '';
  const detail = useQuery({ queryKey: ['product', selected], queryFn: () => api(`/products/${encodeURIComponent(selected)}`), enabled: !!selected, retry: (n, e) => e?.status !== 404 && n < 2 });
  const p = detail.data;

  const search = loc.search;
  const select = (sku, { replace = false } = {}) => {
    if (favMode) { setLp({ sku }); return; }
    const q = new URLSearchParams(search);
    navigate(`${linkTo.product(sku)}${q.toString() ? `?${q}` : ''}`, { replace });
  };
  const backQ = new URLSearchParams(search); backQ.delete('tab'); backQ.delete('sku'); backQ.delete('sample');
  const backTo = `${favMode ? '/catalogue/favourites' : '/catalogue/products'}${backQ.toString() ? `?${backQ}` : ''}`;
  const isDefault = gf.isDefault && !lp.q && !lp.material && !lp.status && !lp.zone;
  const reset = () => { gf.reset(); setLp({ q: '', material: '', status: '', zone: '' }); };
  const markets = ref?.markets || [];
  const zoneOptions = [...(ref?.zones || []).map(z => ({ value: z.id, label: sentenceCase(z.name) })), { value: 'unassigned', label: 'Unassigned (reference range)' }];
  // ?sample=1 (from an NPD project): open the sample dialog once the product is loaded, then drop the param.
  useEffect(() => {
    if (lp.sample === '1' && p && can('samples.request')) { setSampling(true); setLp({ sample: '' }); }
  }, [lp.sample, p]); // eslint-disable-line react-hooks/exhaustive-deps
  const filtersForExport = { q: lp.q, material: lp.material, status: lp.status, zone: lp.zone, market: gf.filters.market, category: gf.filters.category, favourites: favMode ? '1' : '' };

  return (
    <>
      <PageHeader section="catalogue" title="Catalogue"
        trail={urlSku ? [{ label: favMode ? 'Favourites' : 'Products', to: `${backTo.split('?')[0]}?${backTo.split('?')[1] || ''}` }, { label: urlSku }] : undefined}
        actions={<>
          {can('samples.request') && <Button variant="secondary" disabled={!p} onClick={() => setSampling(true)} title={p ? `Request a sample of ${p.name}` : undefined}>Request sample</Button>}
          {can('favourites.manage') && <Button variant="secondary" icon={Star} disabled={!p} onClick={() => toggleFav(p.sku, !p.favourite)}
            title={p ? `${p.favourite ? 'Remove' : 'Add'} ${p.name} ${p.favourite ? 'from' : 'to'} favourites` : undefined}>{p?.favourite ? 'Remove favourite' : 'Add favourite'}</Button>}
          <Button variant="secondary" icon={Download} onClick={() => setExporting(true)}>Export</Button>
        </>}
        nav={<div className={cx(urlSku && 'hidden lg:block')}><CatalogueTabs /></div>} />

      {/* Filter row (full width) */}
      <div className="mb-5 flex flex-wrap items-center gap-2" role="group" aria-label="Filters">
        <SearchInput className="w-full sm:w-48 [&_.field]:h-8 [&_.field]:text-small" key={lp.q} value={lp.q} onChange={v => setLp({ q: v })} placeholder="SKU or name" />
        <FilterSelect label="Category" width="w-44" value={gf.filters.category} onChange={v => gf.setFilter('category', v)} placeholder="All categories" options={(ref?.categories || []).map(c => ({ value: c.id, label: c.name }))} />
        <FilterSelect label="Market" width="w-36" value={markets.length === 1 ? markets[0].code : gf.filters.market} disabled={markets.length === 1} onChange={v => gf.setFilter('market', v)} placeholder={markets.length === 1 ? undefined : 'All markets'} options={markets.map(m => ({ value: m.code, label: m.name }))} />
        <FilterSelect label="Material" width="w-40" value={lp.material} onChange={v => setLp({ material: v })} placeholder="All materials" options={ref?.materialGroups?.map(m => ({ value: m.id, label: m.name })) || MATERIAL_OPTIONS_FALLBACK} />
        <FilterSelect label="Approval status" width="w-36" value={lp.status} onChange={v => setLp({ status: v })} placeholder="Any status" options={STATUS_OPTIONS} />
        <FilterSelect label="Store zone" width="w-40" value={lp.zone} onChange={v => setLp({ zone: v })} placeholder="All store zones" options={zoneOptions} />
        {!isDefault && <button type="button" onClick={reset} className="inline-flex h-8 items-center rounded-md px-2 text-small font-medium text-ink-500 hover:bg-canvas-alt hover:text-ink-900">Reset</button>}
      </div>

      <div className="grid grid-cols-12 gap-5">
        {/* Master list (CAT-020..022) */}
        <aside className={cx('col-span-12 lg:col-span-4 2xl:col-span-3 lg:sticky lg:top-[72px] lg:self-start', urlSku && 'hidden lg:block')} aria-label="Products">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
            <h2 className="whitespace-nowrap text-section text-ink-900">Products <span className="tnum font-normal text-ink-400">{list.data ? (list.data.total === list.data.meta.totalAll ? list.data.total : `${list.data.total} of ${list.data.meta.totalAll}`) : ''}</span></h2>
            <label className="flex items-center gap-1.5 whitespace-nowrap text-small text-ink-500">Sort
              <Select aria-label="Sort by" className="h-8 w-36 text-small" value={lp.sort || 'name'} onChange={v => setLp({ sort: v })} options={SORTS} /></label>
          </div>
          <Async q={list} skeleton={<div className="space-y-2">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-[88px]" />)}</div>}>{() => (
            items.length ? <ProductList items={items} selected={selected} onSelect={select} /> : (
              favMode && isDefault
                ? <Card><EmptyState title="No favourites yet">Use the star on any product to keep it here.</EmptyState></Card>
                : <Card><EmptyState title="No products match the filters" action={<Button variant="secondary" onClick={reset}>Reset filters</Button>}>Try removing a filter or searching for something else.</EmptyState></Card>
            )
          )}</Async>
        </aside>

        {/* Detail pane (CAT-023..056) */}
        <section className={cx('col-span-12 min-w-0 lg:col-span-8 2xl:col-span-9', !urlSku && 'hidden lg:block')} aria-label="Product detail">
          {!selected ? (list.isLoading ? <Skeleton className="h-96" /> : null)
            : detail.isLoading ? <DetailSkeleton />
              : detail.isError ? <Card>{detail.error?.status === 404
                ? <EmptyState title="Product not found" action={<div className="flex flex-wrap justify-center gap-2"><Button variant="secondary" to={backTo}>Clear selection</Button>
                    <Button variant="tertiary" className="ml-2" to={`/search?q=${encodeURIComponent(selected)}`}>Search for “{selected}”</Button></div>}>
                    No product with the SKU “{selected}” is available in your markets. Choose a product from the list.</EmptyState>
                : <ErrorState error={detail.error} onRetry={() => detail.refetch()} />}</Card>
                : p && <ProductDetail p={p} />}
        </section>
      </div>

      <PhotoCredits />
      <SeedNote />
      <ExportDialog open={exporting} onClose={() => setExporting(false)} filters={filtersForExport} product={p ? { sku: p.sku, name: p.name } : null} />
      <SampleDialog open={sampling} onClose={() => setSampling(false)} product={p ? { sku: p.sku, name: p.name, categoryId: p.categoryId } : null} />
    </>
  );
}

/** CAT-021/022: keyboard-navigable product list (arrow keys move the selection). */
function ProductList({ items, selected, onSelect }) {
  const refs = useRef({}); const box = useRef(null);
  // Keep the selected item visible inside the list without scrolling the page.
  useEffect(() => {
    const el = refs.current[selected]; const c = box.current; if (!el || !c) return;
    const top = el.offsetTop - c.offsetTop; const bottom = top + el.offsetHeight;
    if (top < c.scrollTop) c.scrollTop = top - 4; else if (bottom > c.scrollTop + c.clientHeight - 44) c.scrollTop = bottom - c.clientHeight + 48;
  }, [selected]);
  const onKey = e => {
    const i = items.findIndex(x => x.sku === selected);
    let n = null;
    if (e.key === 'ArrowDown') n = Math.min(items.length - 1, i + 1);
    if (e.key === 'ArrowUp') n = Math.max(0, i - 1);
    if (e.key === 'Home') n = 0; if (e.key === 'End') n = items.length - 1;
    if (n != null && items[n]) { e.preventDefault(); onSelect(items[n].sku, { replace: true }); setTimeout(() => refs.current[items[n].sku]?.focus(), 0); }
  };
  const ordered = useMemo(() => items, [items]);
  // A bottom edge shows while there is more list below.
  const [more, setMore] = useState(false);
  const check = () => { const c = box.current; if (c) setMore(c.scrollTop + c.clientHeight < c.scrollHeight - 2); };
  useEffect(() => { check(); window.addEventListener('resize', check); return () => window.removeEventListener('resize', check); }, [items]);
  return (
    <div className="relative">
    <ul ref={box} role="listbox" aria-label="Products" onKeyDown={onKey} onScroll={check} className="relative max-h-[calc(100vh-130px)] min-h-[300px] divide-y divide-line-soft overflow-y-auto rounded-lg border border-line bg-surface scrollbar-thin">
      {ordered.map(p => {
        const sel = p.sku === selected;
        return (
          <li key={p.sku} role="option" aria-selected={sel}>
            <button ref={el => { refs.current[p.sku] = el; }} type="button" tabIndex={sel ? 0 : -1} onClick={() => onSelect(p.sku)}
              className={cx('flex w-full items-center gap-3 px-3 py-2 text-left transition-colors',
                sel ? 'bg-blue-50' : 'hover:bg-canvas')}>
              <span className="relative shrink-0">
                <ProductArt product={p} size={44} />
                {p.favourite && <Star size={14} className="absolute -right-1 -top-1 fill-gold-500 text-ink-400" aria-label="Favourite" />}
                {p.status === 'review_required' && <span className="absolute -left-1 -top-1 h-2.5 w-2.5 rounded-pill bg-warning-solid ring-2 ring-surface" title="Review required" />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="line-clamp-2 text-body font-medium leading-5 text-ink-900">{productName(p.name)}</span>
                <span className="line-clamp-2 text-caption text-ink-500"><span className="whitespace-nowrap">{p.sku}</span> · {p.materialShort || 'Material to confirm'}</span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
    {more && <div className="pointer-events-none absolute inset-x-px bottom-px h-10 rounded-b-lg border-b border-line bg-gradient-to-t from-surface via-surface/80 to-transparent" aria-hidden />}
    </div>
  );
}

function DetailSkeleton() {
  return <div className="space-y-4"><Skeleton className="h-36" /><Skeleton className="h-10" /><div className="grid grid-cols-9 gap-4"><Skeleton className="col-span-4 h-64" /><Skeleton className="col-span-3 h-64" /><Skeleton className="col-span-2 h-64" /></div><Skeleton className="h-40" /></div>;
}
