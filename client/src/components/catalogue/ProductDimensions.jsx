// CAT-033: product outline with dimension lines generated from the product's dimensions and tolerances.
import { ProductArt } from '@/components/ui';

const VW = 300, VH = 200;
const fmt = v => (Number.isInteger(v) ? String(v) : String(+v.toFixed(1)));

function label(prefix, v, tol) { return `${prefix}${fmt(v)} mm${tol ? ` ${tol}` : ''}`; }

/** Fit a w×h shape (mm) into a box, keeping proportions but never thinner than minRatio of the box. */
function fit(w, h, boxW, boxH, min = 0.16) {
  const s = Math.min(boxW / w, boxH / h);
  return { w: Math.max(w * s, boxW * min), h: Math.max(h * s, boxH * min) };
}

function Arrows() {
  return (
    <defs>
      <marker id="dim-a" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
        <path d="M0 0 L10 5 L0 10 z" className="fill-ink-700" />
      </marker>
    </defs>
  );
}

/** Horizontal dimension line above (y), from x1 to x2, with extension lines down to yTo. */
function HDim({ x1, x2, y, yTo, text }) {
  return (
    <g>
      <line x1={x1} y1={yTo} x2={x1} y2={y - 5} className="stroke-ink-400" strokeWidth="1" strokeDasharray="3 2" />
      <line x1={x2} y1={yTo} x2={x2} y2={y - 5} className="stroke-ink-400" strokeWidth="1" strokeDasharray="3 2" />
      <line x1={x1 + 1} y1={y} x2={x2 - 1} y2={y} className="stroke-ink-700" strokeWidth="1.4" markerStart="url(#dim-a)" markerEnd="url(#dim-a)" />
      <rect x={(x1 + x2) / 2 - text.length * 3.6 - 6} y={y - 28} width={text.length * 7.2 + 12} height="17" rx="3" className="fill-surface" />
      <text x={(x1 + x2) / 2} y={y - 15} textAnchor="middle" className="fill-ink-900" style={{ font: '600 13px Inter, sans-serif' }}>{text}</text>
    </g>
  );
}
/** Vertical dimension line at x, from y1 to y2, label to the right. */
function VDim({ y1, y2, x, xFrom, text }) {
  const [a, b] = text.split(/ (?=±)/);
  return (
    <g>
      <line x1={xFrom} y1={y1} x2={x + 6} y2={y1} className="stroke-ink-400" strokeWidth="1" strokeDasharray="3 2" />
      <line x1={xFrom} y1={y2} x2={x + 6} y2={y2} className="stroke-ink-400" strokeWidth="1" strokeDasharray="3 2" />
      <line x1={x} y1={y1 + 1} x2={x} y2={y2 - 1} className="stroke-ink-700" strokeWidth="1.4" markerStart="url(#dim-a)" markerEnd="url(#dim-a)" />
      <text x={x + 9} y={(y1 + y2) / 2 + (b ? -2 : 4)} className="fill-ink-900" style={{ font: '600 13px Inter, sans-serif' }}>{a}</text>
      {b && <text x={x + 9} y={(y1 + y2) / 2 + 14} className="fill-ink-700" style={{ font: '500 12px Inter, sans-serif' }}>{b}</text>}
    </g>
  );
}

function bodyClass(p) {
  const m = `${p.materialShort || ''} ${p.specs?.colour || ''}`.toLowerCase();
  if (p.categoryId === 'lids') return /black|ps\b/.test(m) && !/clear/.test(m) ? 'fill-ink-700 stroke-ink-900' : 'fill-blue-50 stroke-ink-500';
  if (p.materialGroup === 'plastic') return 'fill-blue-50 stroke-ink-500';
  if (p.materialGroup === 'wood') return 'fill-gold-100 stroke-gold-700';
  if (p.materialGroup === 'compostable') return 'fill-gold-100 stroke-ink-500';
  if (/kraft|brown/.test((p.specs?.materialLong || '').toLowerCase())) return 'fill-gold-100 stroke-ink-500';
  return 'fill-canvas-alt stroke-ink-500';
}

export function ProductDimensions({ product: p }) {
  const s = p.specs || {};
  const tol = s.dimTol;
  const d = s.diameterMm, w = s.widthMm, l = s.lengthMm, h = s.heightMm, g = s.gussetMm;
  const body = bodyClass(p);
  let drawing = null;

  if (d && h) {
    // Round products: side profile, diameter above, height at right.
    const f = fit(d, h, 170, 105, 0.2);
    const x1 = (VW - f.w) / 2 - 26, x2 = x1 + f.w, y2 = 172, y1 = y2 - f.h;
    let shape;
    if (p.categoryId === 'lids') {
      const r = Math.min(10, f.h * 0.35);
      shape = <path d={`M${x1} ${y2} L${x1 + 4} ${y2 - r} Q${x1 + f.w * 0.12} ${y1} ${x1 + f.w * 0.3} ${y1} L${x2 - f.w * 0.3} ${y1} Q${x2 - f.w * 0.12} ${y1} ${x2 - 4} ${y2 - r} L${x2} ${y2} Z`} className={body} strokeWidth="1.5" />;
    } else if (p.categoryId === 'cups') {
      const base = f.w * 0.72;
      shape = <g><path d={`M${x1} ${y1} L${x2} ${y1} L${(x1 + x2) / 2 + base / 2} ${y2} L${(x1 + x2) / 2 - base / 2} ${y2} Z`} className={body} strokeWidth="1.5" />
        <rect x={x1 - 2} y={y1 - 3} width={f.w + 4} height="5" rx="2.5" className={body} strokeWidth="1.2" />
</g>;
    } else if (p.categoryId === 'bowls') {
      shape = <path d={`M${x1} ${y1} L${x2} ${y1} Q${x2 - 6} ${y2} ${(x1 + x2) / 2 + f.w * 0.3} ${y2} L${(x1 + x2) / 2 - f.w * 0.3} ${y2} Q${x1 + 6} ${y2} ${x1} ${y1} Z`} className={body} strokeWidth="1.5" />;
    } else {
      shape = <path d={`M${x1} ${y1} L${x2} ${y1} L${x2 - f.w * 0.12} ${y2} L${x1 + f.w * 0.12} ${y2} Z`} className={body} strokeWidth="1.5" />;
    }
    drawing = <>{shape}<HDim x1={x1} x2={x2} y={y1 - 26} yTo={y1} text={label('Ø ', d, tol)} /><VDim y1={y1} y2={y2} x={x2 + 22} xFrom={x2 + 2} text={label('', h, tol)} /></>;
  } else if (g && w && l) {
    // Bags: front panel W × H with gusset side.
    const f = fit(w + g * 0.5, l, 180, 120, 0.2);
    const fw = f.w * (w / (w + g * 0.5)), gw = f.w - fw;
    const x1 = (VW - f.w) / 2 - 30, y2 = 182, y1 = y2 - f.h;
    drawing = <>
      <rect x={x1} y={y1} width={fw} height={f.h} className={body} strokeWidth="1.5" />
      <path d={`M${x1 + fw} ${y1} l${gw} ${-gw * 0.35} v${f.h} l${-gw} ${gw * 0.35} z`} className={body} strokeWidth="1.5" opacity="0.8" />
      <path d={`M${x1} ${y1 + 8} h${fw}`} className="stroke-ink-400" strokeDasharray="4 3" />
      <HDim x1={x1} x2={x1 + fw} y={y1 - 22} yTo={y1} text={label('W ', w, tol)} />
      <VDim y1={y1 - gw * 0.35} y2={y2 - gw * 0.35} x={x1 + f.w + 18} xFrom={x1 + f.w + 2} text={label('H ', l, tol)} />
      <text x={x1 + fw + gw / 2} y={y2 + 20} textAnchor="middle" className="fill-ink-700" style={{ font: '600 12px Inter, sans-serif' }}>{label('Gusset ', g, tol)}</text>
    </>;
  } else if (w && l && h) {
    // Boxes and trays: front L × H with a top face of depth W.
    const f = fit(l, h, 170, 90, 0.2); const dep = Math.min(40, (w / l) * f.w * 0.5);
    const x1 = (VW - f.w) / 2 - 30, y2 = 182, y1 = y2 - f.h;
    drawing = <>
      <path d={`M${x1} ${y1} l${dep} ${-dep * 0.6} h${f.w} l${-dep} ${dep * 0.6} z`} className={body} strokeWidth="1.5" opacity="0.85" />
      <path d={`M${x1 + f.w} ${y1} l${dep} ${-dep * 0.6} v${f.h} l${-dep} ${dep * 0.6} z`} className={body} strokeWidth="1.5" opacity="0.7" />
      <rect x={x1} y={y1} width={f.w} height={f.h} className={body} strokeWidth="1.5" />
      <HDim x1={x1} x2={x1 + f.w} y={y1 - dep * 0.6 - 20} yTo={y1} text={label('L ', l, tol)} />
      <VDim y1={y1} y2={y2} x={x1 + f.w + dep + 16} xFrom={x1 + f.w + 2} text={label('H ', h, tol)} />
      <text x={x1 + f.w / 2} y={y2 + 20} textAnchor="middle" className="fill-ink-700" style={{ font: '600 12px Inter, sans-serif' }}>{label('W ', w, tol)}</text>
    </>;
  } else if ((w && l) || (w && h)) {
    // Flat sheets, pockets and sleeves.
    const b = l || h;
    const f = fit(w, b, 180, 120, 0.2);
    const x1 = (VW - f.w) / 2 - 24, y2 = 182, y1 = y2 - f.h;
    drawing = <>
      <rect x={x1 + 6} y={y1 + 6} width={f.w} height={f.h} rx="2" className="fill-line" />
      <rect x={x1} y={y1} width={f.w} height={f.h} rx="2" className={body} strokeWidth="1.5" />
      <HDim x1={x1} x2={x1 + f.w} y={y1 - 22} yTo={y1} text={label('W ', w, tol)} />
      <VDim y1={y1} y2={y2} x={x1 + f.w + 22} xFrom={x1 + f.w + 8} text={label(l ? 'L ' : 'H ', b, tol)} />
    </>;
  } else if (l) {
    // Cutlery, stirrers, straws: length only (and diameter for straws).
    const x1 = 50, x2 = 270, y = 128, th = d ? 12 : 9;
    drawing = <>
      <rect x={x1} y={y - th / 2} width={x2 - x1} height={th} rx={th / 2} className={body} strokeWidth="1.5" />
      {p.categoryId === 'cutlery' && /fork/i.test(p.name) && <path d={`M${x1} ${y - 9} h-24 M${x1} ${y - 3} h-24 M${x1} ${y + 3} h-24 M${x1} ${y + 9} h-24`} className="stroke-gold-700" strokeWidth="2.5" />}
      {p.categoryId === 'cutlery' && /spoon/i.test(p.name) && <ellipse cx={x1 - 14} cy={y} rx="18" ry="12" className={body} strokeWidth="1.5" />}
      {p.categoryId === 'cutlery' && /knife/i.test(p.name) && <path d={`M${x1} ${y - 5} h-34 q-6 6 0 10 h34`} className={body} strokeWidth="1.5" />}
      <HDim x1={p.categoryId === 'cutlery' && !/stirrer/i.test(p.name) ? x1 - 32 : x1} x2={x2} y={y - 40} yTo={y - th / 2} text={label('L ', l, tol)} />
      {d && <text x={(x1 + x2) / 2} y={y + 34} textAnchor="middle" className="fill-ink-700" style={{ font: '600 12px Inter, sans-serif' }}>{label('Ø ', d, tol)}</text>}
    </>;
  }

  if (!drawing) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 py-4">
        <ProductArt product={p} size={120} />
        <p className="text-body text-ink-500">Dimensions to confirm</p>
      </div>
    );
  }
  return (
    <svg viewBox={`0 0 ${VW} ${VH}`} className="h-auto w-full" role="img" aria-label={`Dimension drawing of ${p.name}`}>
      <Arrows />
      {drawing}
    </svg>
  );
}
