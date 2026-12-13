// Product Catalogue – Explore by Store Zone (spec 4.5.1, deck slide 2).
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Download, Star } from 'lucide-react';
import { PageHeader, Card, Button, Async, SeedNote, Skeleton } from '@/components/ui';
import { api } from '@/lib/api.js';
import { useReference, useGlobalFilters, useListParams } from '@/lib/hooks.js';
import { CatalogueTabs, ProductTile, FilterSelect, sentenceCase, PhotoCredits } from '@/components/catalogue/shared.jsx';
import { ExportDialog } from '@/components/catalogue/ExportDialog.jsx';

// Deck order of the zone cards (CAT-003).
const PANEL_ORDER = ['coffee', 'cold', 'food-prep', 'salads', 'bakery', 'hot-food', 'takeaway', 'food-service'];

export default function Zones() {
  const ref = useReference();
  const gf = useGlobalFilters(['market', 'category']);
  const [lp, setLp] = useListParams({ zone: '', material: '' });
  const [exporting, setExporting] = useState(false);
  const query = { market: gf.filters.market || undefined, category: gf.filters.category || undefined, zone: lp.zone || undefined, material: lp.material || undefined };
  const q = useQuery({ queryKey: ['catalogue-zones', query], queryFn: () => api('/catalogue/zones', { query }), placeholderData: prev => prev });
  const zones = q.data?.zones || [];
  const isDefault = gf.isDefault && !lp.zone && !lp.material;

  const reset = () => { gf.reset(); setLp({ zone: '', material: '' }); };
  const markets = ref?.markets || [];
  const viewSpecs = `/catalogue/products${new URLSearchParams(Object.entries(query).filter(([, v]) => v)).toString() ? `?${new URLSearchParams(Object.entries(query).filter(([, v]) => v))}` : ''}`;

  return (
    <>
      <PageHeader section="catalogue" title="Catalogue"
        filters={
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filters">
            <FilterSelect label="Market" value={markets.length === 1 ? markets[0].code : gf.filters.market} onChange={v => gf.setFilter('market', v)}
              placeholder={markets.length === 1 ? undefined : 'All markets'} disabled={markets.length === 1} options={markets.map(m => ({ value: m.code, label: m.name }))} width="w-40" />
            <FilterSelect label="Store zone" value={lp.zone} onChange={v => setLp({ zone: v })} placeholder="All store zones" options={(ref?.zones || []).map(z => ({ value: z.id, label: sentenceCase(z.name) }))} width="w-44" />
            <FilterSelect label="Product category" value={gf.filters.category} onChange={v => gf.setFilter('category', v)} placeholder="All categories" options={(ref?.categories || []).map(c => ({ value: c.id, label: c.name }))} width="w-44" />
            <FilterSelect label="Material" value={lp.material} onChange={v => setLp({ material: v })} placeholder="All materials" options={(q.data?.materials || []).map(m => ({ value: m.id, label: m.name }))} width="w-44" />
            {!isDefault && <button type="button" onClick={reset} className="inline-flex h-8 items-center rounded-md px-2 text-small font-medium text-ink-500 hover:bg-canvas-alt hover:text-ink-900">Reset</button>}
          </div>
        }
        actions={<>
          <Button variant="secondary" to={viewSpecs}>Specifications</Button>
          <Button variant="secondary" icon={Download} onClick={() => setExporting(true)}>Export</Button>
        </>}
        nav={<CatalogueTabs />} />

      <Async q={q} skeleton={<ZonesSkeleton />}>{() => (
        <>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3 text-caption text-ink-500">
            <p><span className="tnum">{q.data.total}</span> products in {zones.filter(z => z.products.length).length} store zones
              {q.data.referenceProducts > 0 && <> · <Link className="text-blue-600 hover:text-blue-700" to="/catalogue/products?zone=unassigned">{q.data.referenceProducts} reference-range products</Link> have no zone</>}</p>
            <ul className="flex items-center gap-4" aria-label="Legend">
              <li className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-pill bg-warning-solid" aria-hidden />Review required</li>
              <li className="flex items-center gap-1.5"><Star size={13} className="fill-gold-500 text-gold-600" aria-hidden />Favourite</li>
            </ul>
          </div>
          {/* Zone cards (CAT-003/004): fixed two-column grid, each card sized to its tiles */}
          <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2">
            {PANEL_ORDER.map(id => zones.find(z => z.id === id)).filter(Boolean).filter(z => !lp.zone || z.id === lp.zone).map(z => (
              <Card key={z.id} padded={false} aria-labelledby={`zone-${z.id}`} className="flex min-w-0 flex-col">
                <Link to={`/catalogue/products?zone=${z.id}`} className="group flex items-baseline gap-2 px-4 pb-1 pt-3.5">
                  <h2 id={`zone-${z.id}`} className="truncate text-subtitle text-ink-900 group-hover:text-blue-600">{sentenceCase(z.name)}</h2>
                  <span className="tnum text-small text-ink-400">{z.products.length}</span>
                </Link>
                <div className="flex-1 p-3">
                  {z.products.length ? (
                    <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                      {z.products.map(p => <ProductTile key={p.sku} p={p} />)}
                    </div>
                  ) : <p className="flex h-full min-h-[96px] items-center justify-center text-body text-ink-500">No products match the filters</p>}
                </div>
              </Card>
            ))}
          </div>
        </>
      )}</Async>

      <PhotoCredits />
      <SeedNote />
      <ExportDialog open={exporting} onClose={() => setExporting(false)} filters={query} />
    </>
  );
}

function ZonesSkeleton() {
  return <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">{Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-64" />)}</div>;
}
