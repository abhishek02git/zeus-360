// Catalogue building blocks: sub-navigation, favourite toggle, product tile, provisional tag, filter controls.
import { withBase } from '@/lib/base.js';
import { useCallback } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Star } from 'lucide-react';
import { SectionNav, ProductArt, cx, useToast, Select } from '@/components/ui';
import { api } from '@/lib/api.js';
import { useAuth } from '@/lib/auth.jsx';
import { linkTo } from '@/lib/links.js';

/** Sub-navigation under the header on all catalogue pages (spec 4.5). Keeps market/category filters. */
export function CatalogueTabs() {
  return <SectionNav section="catalogue" />;
}

/** Patch the favourite flag in every cached catalogue query. */
function patchCaches(qc, sku, fav) {
  const fix = p => (p?.sku === sku ? { ...p, favourite: fav } : p);
  qc.setQueriesData({ queryKey: ['products'] }, d => (d?.items ? { ...d, items: d.items.map(fix) } : d));
  qc.setQueriesData({ queryKey: ['product', sku] }, d => (d ? { ...d, favourite: fav } : d));
  qc.setQueriesData({ queryKey: ['catalogue-zones'] }, d => (d?.zones ? { ...d, zones: d.zones.map(z => ({ ...z, products: z.products.map(fix) })) } : d));
}

/** CAT-054: optimistic star toggle with toast + Undo. */
export function useFavouriteToggle() {
  const qc = useQueryClient(); const toast = useToast();
  const set = useCallback(async (sku, fav, { silent } = {}) => {
    patchCaches(qc, sku, fav);
    try {
      await api(`/favourites/${encodeURIComponent(sku)}`, { method: fav ? 'PUT' : 'DELETE' });
      if (!silent) toast(fav ? 'Added to favourites' : 'Removed from favourites', 'success', { label: 'Undo', onClick: () => set(sku, !fav, { silent: true }) });
    } catch (e) {
      patchCaches(qc, sku, !fav);
      toast(e.message || 'Could not update favourites', 'error');
    } finally {
      qc.invalidateQueries({ queryKey: ['products'] });
      qc.invalidateQueries({ queryKey: ['catalogue-zones'] });
    }
  }, [qc, toast]);
  return set;
}

export function FavouriteStar({ product, size = 36, className }) {
  const toggle = useFavouriteToggle();
  const { can } = useAuth();
  if (!product || !can('favourites.manage')) return null;
  const fav = !!product.favourite;
  const label = fav ? `Remove ${product.name} from favourites` : `Add ${product.name} to favourites`;
  return (
    <button type="button" aria-pressed={fav} aria-label={label} title={label} onClick={e => { e.preventDefault(); e.stopPropagation(); toggle(product.sku, !fav); }}
      className={cx('inline-flex items-center justify-center rounded-md border border-line bg-surface transition-colors hover:bg-canvas', className)} style={{ width: size, height: size }}>
      <Star size={Math.round(size * 0.55)} strokeWidth={1.75} className={fav ? 'fill-gold-500 text-gold-600' : 'text-ink-500'} aria-hidden />
    </button>
  );
}

// ───────── Naming (one display form for every product name) ─────────
const KEEP_CAPS = new Set(['PET', 'PS', 'PP', 'PE', 'XS', 'DW', 'SW', 'PLA', 'CPLA', 'FSC', 'PEFC', 'EU', 'UK', 'CK', 'GTIN', 'QBR']);
/** "08 OZ LID" → "8oz Lid", "DOME LID (12 - 20 OZ)" → "Dome Lid (12–20oz)". */
export function productName(s) {
  if (!s) return s;
  return String(s).replace(/\s+/g, ' ').trim()
    .replace(/\b[A-Z]{2,}\b/g, w => (KEEP_CAPS.has(w) ? w : w[0] + w.slice(1).toLowerCase()))
    .replace(/\b0?(\d+)\s*oz\b/gi, '$1oz')
    .replace(/(\d+)\s*[-–]\s*(\d+)(oz)?\b/g, (m, a, b, oz) => `${a}–${b}${oz || ''}`);
}
/** Split "Wooden Fork (Single Wrapped)" into main name and variant ("Single wrapped"). */
export function splitName(s) {
  const n = productName(s) || '';
  const m = n.match(/^(.*?)\s*\(([^)]*)\)\s*$/);
  if (!m || !m[1]) return [n, null];
  const v = m[2].replace(/\b([A-Z])([a-z]+)\b/g, (w, a, b) => a.toLowerCase() + b);
  return [m[1], v.charAt(0).toUpperCase() + v.slice(1)];
}
/** Sentence case that keeps acronyms and single letters ("Cold Drinks / K-freeze" → "Cold drinks / K-freeze"). */
export const sentenceCase = s => String(s || '').split(' ').map((w, i) => (i > 0 && /^[A-Z][a-z]+$/.test(w) ? w.toLowerCase() : w)).join(' ');

/** CAT-004 product tile: name on up to two lines, variant (size, wrap) as a quiet second line. */
export function ProductTile({ p }) {
  const [main, variant] = splitName(p.tileLabel || p.name);
  return (
    <Link to={linkTo.product(p.sku)} title={`${productName(p.name)} · ${p.sku}`}
      className="group relative flex min-w-0 flex-col items-center rounded-md border border-line-soft bg-surface px-1.5 pb-2.5 pt-2 text-center transition-colors hover:border-ink-400/60 focus-visible:shadow-focus">
      {p.status === 'review_required' && <span className="absolute left-2 top-2 h-2 w-2 rounded-pill bg-warning-solid" title="Review required" aria-label="Review required" />}
      {p.favourite && <Star size={13} className="absolute right-1.5 top-1.5 fill-gold-500 text-gold-600" aria-label="Favourite" />}
      <ProductArt product={p} size={64} className="bg-transparent" />
      {/* Fixed label slot: name up to two lines, then the variant, so every tile in a zone is the same height. */}
      <span className="mt-1.5 flex h-12 w-full flex-col items-center">
        <span className="line-clamp-2 text-caption font-medium leading-4 text-ink-900 group-hover:text-blue-600">{main}</span>
        {variant && <span className="max-w-full truncate text-caption leading-4 text-ink-500">{variant}</span>}
      </span>
    </Link>
  );
}

/** CAT-031 "to confirm" tag after a provisional value. */
export function ProvisionalTag() {
  return <span className="ml-1.5 text-caption text-ink-500" title="Provisional value awaiting confirmation from the Circle K Product & Specs workbook">to confirm</span>;
}

/** Compact filter select (matches the global filter bar); the label is for screen readers. */
export function FilterSelect({ label, value, onChange, placeholder, options, width, ...rest }) {
  return <Select aria-label={label} className={cx('h-8 text-small', width || 'w-auto min-w-[150px]')} value={value} onChange={onChange} placeholder={placeholder} options={options} {...rest} />;
}

export const STATUS_OPTIONS = [
  { value: 'approved', label: 'Approved' }, { value: 'review_required', label: 'Review required' },
  { value: 'in_development', label: 'In development' }, { value: 'discontinued', label: 'Discontinued' },
];
export const MATERIAL_OPTIONS_FALLBACK = [
  { value: 'paper_board', label: 'Paper and board' }, { value: 'plastic', label: 'Plastic (PP/PET/rPET)' }, { value: 'compostable', label: 'Compostable (D2E)' },
  { value: 'wood', label: 'Wood' }, { value: 'other', label: 'Other (Foil, etc.)' },
];

/** Attribution for the CC-licensed product photos (required by the licences). */
export function PhotoCredits() {
  return <p className="mt-6 text-caption"><a href={withBase('/products/credits.html')} target="_blank" rel="noreferrer" className="text-ink-500 hover:text-ink-700 hover:underline">Photo credits</a></p>;
}
