// Product silhouettes (DS-144): generic line-drawn shapes per category, no branding.
// Tone follows the product's material: paper = warm kraft/white, plastic = clear/black, wood = birch.
import { withBase } from '@/lib/base.js';
import { useState } from 'react';
import { cx } from './core.jsx';

const FILL = { cup: '#FFFFFF', lid: '#2A2F3A', lidClear: '#E8F1FA', bag: '#D9B98C', bagWhite: '#F7F4EE', bowl: '#E9DFC9', sheet: '#F4EFE4', tray: '#C9A57A', wood: '#E3C9A0', foil: '#C9CED6', straw: '#F4EFE4' };
const STROKE = '#5B6880';

// Real photographs per product type (public/products/<kind>.jpg, CC-licensed from Wikimedia Commons — see CREDITS.json).
// Generic reference photos until Zeus supplies its own product photography (<sku>.webp). The SVG silhouettes remain as fallback.
const PHOTOS = new Set(['cup', 'coldCup', 'lid', 'lidClear', 'dome', 'bowl', 'bag', 'carrier', 'foilBag', 'roll', 'sheet', 'tray', 'box', 'pocket',
  'fork', 'knife', 'spoon', 'stirrer', 'straw', 'funnel', 'sleeve', 'cupcake']);

export function ProductArt({ product, size = 64, className, photo = true }) {
  const p = product || {};
  const kind = artKind(p);
  const [failed, setFailed] = useState(false);
  if (size < 32) return null; // tiny thumbnails in dense tables are noise
  const src = p.imageUrl || (PHOTOS.has(kind) ? withBase(`/products/${kind}.jpg`) : null);
  if (photo && src && !failed) {
    return (
      <img src={src} alt={p.name || 'Product'} loading="lazy" onError={() => setFailed(true)} width={size} height={size}
        className={cx('shrink-0 rounded-md bg-canvas-alt object-cover ring-1 ring-inset ring-black/5', className)} style={{ width: size, height: size }} />
    );
  }
  return (
    <div className={cx('flex shrink-0 items-center justify-center rounded-md bg-canvas-alt', className)} style={{ width: size, height: size }} role="img" aria-label={p.name || 'Product'}>
      <svg viewBox="0 0 64 64" width={size * 0.8} height={size * 0.8} aria-hidden>{SHAPES[kind]?.(p) || SHAPES.box(p)}</svg>
    </div>
  );
}

function artKind(p) {
  const n = `${p.name || ''} ${p.sku || ''}`.toLowerCase(); const c = p.categoryId || p.category_id || p.art;
  if (c === 'lids') return /dome/.test(n) ? 'dome' : /pet|salad/.test(n) && !/black/.test(n) ? 'lidClear' : 'lid';
  if (c === 'cups') return /beverage|ccup/.test(n) ? 'coldCup' : 'cup';
  if (c === 'bowls') return 'bowl';
  if (c === 'bags') return /carrier|own use|block|car/.test(n) ? 'carrier' : /hot food/.test(n) ? 'foilBag' : 'bag';
  if (c === 'papers') return /baking|roll/.test(n) ? 'roll' : 'sheet';
  if (c === 'pockets-trays') return /tray/.test(n) ? 'tray' : /box/.test(n) ? 'box' : 'pocket';
  if (c === 'cutlery') return /knife/.test(n) ? 'knife' : /spoon/.test(n) ? 'spoon' : /stirrer/.test(n) ? 'stirrer' : 'fork';
  if (c === 'straws') return 'straw';
  if (/funnel/.test(n)) return 'funnel';
  if (/sleeve/.test(n)) return 'sleeve';
  if (/cupcake/.test(n)) return 'cupcake';
  return 'box';
}

const red = '#D01828'; // Circle K co-brand colour appears only in product art (DS-001)
const SHAPES = {
  cup: () => <g><path d="M18 14 L46 14 L42 56 L22 56 Z" fill={red} stroke={STROKE} strokeWidth="1.5" strokeLinejoin="round" /><rect x="16" y="11" width="32" height="4" rx="2" fill="#fff" stroke={STROKE} strokeWidth="1.5" /><circle cx="32" cy="34" r="6" fill="#fff" opacity="0.9" /></g>,
  coldCup: () => <g><path d="M18 14 L46 14 L42 56 L22 56 Z" fill="#E8F1FA" stroke={STROKE} strokeWidth="1.5" strokeLinejoin="round" /><circle cx="32" cy="32" r="6" fill={red} opacity="0.9" /><rect x="16" y="11" width="32" height="4" rx="2" fill="#E8F1FA" stroke={STROKE} strokeWidth="1.5" /></g>,
  lid: () => <g><ellipse cx="32" cy="38" rx="24" ry="7" fill={FILL.lid} stroke={STROKE} strokeWidth="1.5" /><path d="M14 38 Q14 26 32 26 Q50 26 50 38" fill={FILL.lid} stroke={STROKE} strokeWidth="1.5" /><ellipse cx="32" cy="27" rx="9" ry="2.5" fill="#3B4250" /></g>,
  lidClear: () => <g><ellipse cx="32" cy="38" rx="24" ry="7" fill={FILL.lidClear} stroke={STROKE} strokeWidth="1.5" /><path d="M14 38 Q14 28 32 28 Q50 28 50 38" fill={FILL.lidClear} stroke={STROKE} strokeWidth="1.5" /></g>,
  dome: () => <g><ellipse cx="32" cy="44" rx="24" ry="6" fill={FILL.lidClear} stroke={STROKE} strokeWidth="1.5" /><path d="M12 44 Q12 16 32 16 Q52 16 52 44" fill={FILL.lidClear} stroke={STROKE} strokeWidth="1.5" /><circle cx="32" cy="18" r="2.5" fill="#fff" stroke={STROKE} /></g>,
  bowl: () => <g><path d="M8 28 L56 28 Q54 52 32 52 Q10 52 8 28 Z" fill={FILL.bowl} stroke={STROKE} strokeWidth="1.5" /><ellipse cx="32" cy="28" rx="24" ry="5" fill="#F4EDDD" stroke={STROKE} strokeWidth="1.5" /></g>,
  bag: () => <g><path d="M20 10 L44 10 L46 56 L18 56 Z" fill={FILL.bagWhite} stroke={STROKE} strokeWidth="1.5" strokeLinejoin="round" /><path d="M20 10 L24 16 L40 16 L44 10" fill="none" stroke={STROKE} strokeWidth="1.2" /><rect x="26" y="28" width="12" height="8" rx="1" fill={red} /></g>,
  carrier: () => <g><path d="M24 20 Q24 8 32 8 Q40 8 40 20" fill="none" stroke={STROKE} strokeWidth="2" /><path d="M14 20 L50 20 L48 56 L16 56 Z" fill={FILL.bag} stroke={STROKE} strokeWidth="1.5" strokeLinejoin="round" /><rect x="25" y="32" width="14" height="10" rx="1.5" fill={red} /></g>,
  foilBag: () => <g><path d="M18 10 L46 10 L46 56 L18 56 Z" fill={FILL.bagWhite} stroke={STROKE} strokeWidth="1.5" /><path d="M18 10 L46 10 L46 18 L18 18 Z" fill={FILL.foil} /><rect x="25" y="30" width="14" height="9" rx="1" fill={red} /></g>,
  roll: () => <g><rect x="10" y="22" width="44" height="20" rx="10" fill={FILL.sheet} stroke={STROKE} strokeWidth="1.5" /><ellipse cx="14" cy="32" rx="4" ry="10" fill="#E4DCC9" stroke={STROKE} strokeWidth="1.5" /><path d="M50 42 L54 56 L20 56" fill={FILL.sheet} stroke={STROKE} strokeWidth="1.2" /></g>,
  sheet: () => <g><path d="M12 16 L50 12 L54 48 L16 52 Z" fill={FILL.sheet} stroke={STROKE} strokeWidth="1.5" strokeLinejoin="round" /><path d="M20 24 L44 22 M21 32 L46 30 M22 40 L47 38" stroke="#E0D5BF" strokeWidth="1.5" /></g>,
  tray: () => <g><path d="M8 26 L56 26 L50 46 L14 46 Z" fill={FILL.tray} stroke={STROKE} strokeWidth="1.5" strokeLinejoin="round" /><path d="M8 26 L14 22 L50 22 L56 26" fill="#D7B78D" stroke={STROKE} strokeWidth="1.2" /></g>,
  box: () => <g><path d="M10 26 L32 18 L54 26 L54 48 L32 56 L10 48 Z" fill={FILL.tray} stroke={STROKE} strokeWidth="1.5" strokeLinejoin="round" /><path d="M10 26 L32 34 L54 26 M32 34 L32 56" fill="none" stroke={STROKE} strokeWidth="1.2" /></g>,
  pocket: () => <g><path d="M14 14 L50 14 L50 50 L14 50 Z" fill={FILL.bagWhite} stroke={STROKE} strokeWidth="1.5" /><path d="M14 30 L50 30" stroke={STROKE} strokeWidth="1" strokeDasharray="3 2" /><rect x="24" y="36" width="16" height="8" rx="1" fill={red} /></g>,
  fork: () => <g transform="rotate(-35 32 32)"><rect x="29" y="24" width="6" height="34" rx="3" fill={FILL.wood} stroke={STROKE} strokeWidth="1.2" /><path d="M24 6 L24 20 Q24 26 32 26 Q40 26 40 20 L40 6 M29 6 L29 20 M35 6 L35 20" fill="none" stroke={STROKE} strokeWidth="1.8" /></g>,
  knife: () => <g transform="rotate(-35 32 32)"><rect x="29" y="30" width="6" height="28" rx="3" fill={FILL.wood} stroke={STROKE} strokeWidth="1.2" /><path d="M29 30 L29 6 Q38 10 35 30 Z" fill={FILL.wood} stroke={STROKE} strokeWidth="1.2" /></g>,
  spoon: () => <g transform="rotate(-35 32 32)"><rect x="29" y="26" width="6" height="32" rx="3" fill={FILL.wood} stroke={STROKE} strokeWidth="1.2" /><ellipse cx="32" cy="15" rx="8" ry="11" fill={FILL.wood} stroke={STROKE} strokeWidth="1.2" /></g>,
  stirrer: () => <g transform="rotate(-35 32 32)"><rect x="29" y="4" width="6" height="56" rx="3" fill={FILL.wood} stroke={STROKE} strokeWidth="1.2" /></g>,
  straw: () => <g transform="rotate(-30 32 32)"><rect x="28" y="2" width="8" height="60" rx="4" fill="#fff" stroke={STROKE} strokeWidth="1.2" /><path d="M28 12 L36 18 M28 24 L36 30 M28 36 L36 42 M28 48 L36 54" stroke={red} strokeWidth="2" /></g>,
  funnel: () => <g><path d="M10 14 L54 14 L36 36 L36 56 L28 56 L28 36 Z" fill="#E7ECF3" stroke={STROKE} strokeWidth="1.5" strokeLinejoin="round" /></g>,
  sleeve: () => <g><path d="M14 22 L50 22 L47 46 L17 46 Z" fill={FILL.bag} stroke={STROKE} strokeWidth="1.5" /><path d="M16 28 L48 28 M16 34 L48 34 M17 40 L47 40" stroke="#C49A63" strokeWidth="1.2" /><rect x="27" y="29" width="10" height="9" rx="1" fill={red} /></g>,
  cupcake: () => <g><path d="M14 30 L50 30 L44 54 L20 54 Z" fill="#B07A4A" stroke={STROKE} strokeWidth="1.5" /><path d="M18 30 L22 54 M26 30 L28 54 M34 30 L34 54 M42 30 L40 54 M48 30 L44 54" stroke="#8E5E34" strokeWidth="1" /></g>,
};
