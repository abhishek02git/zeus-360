// Text and number helpers for the document renderers.
// pdfkit's built-in Helvetica uses WinAnsi encoding, so every string is passed through `t()` first:
// characters outside WinAnsi (≥, →, ₂, ł, ė …) are mapped to safe equivalents instead of rendering as garbage.

const WINANSI_EXTRA = new Set('€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ'.split(''));
const MAP = {
  '≥': '>=', '≤': '<=', '→': '->', '←': '<-', '↑': '^', '↓': 'v', '≈': '~', '≠': '!=', '−': '-', '‑': '-', '‐': '-',
  'Δ': 'Delta ', '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4', '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9',
  'ł': 'l', 'Ł': 'L', 'đ': 'd', 'Đ': 'D', 'ı': 'i', '✓': 'Yes', '✔': 'Yes', '✗': 'No', '✘': 'No', '★': '*',
  ' ': ' ', ' ': ' ', ' ': ' ', ' ': ' ', ' ': ' ', '′': "'", '″': '"',
};

/** Make a string safe for the standard PDF fonts. */
export function t(v) {
  if (v === null || v === undefined) return '';
  const s = String(v);
  let out = '';
  for (const ch of s) {
    const c = ch.codePointAt(0);
    if ((c >= 0x20 && c <= 0x7e) || (c >= 0xa0 && c <= 0xff) || ch === '\n' || WINANSI_EXTRA.has(ch)) { out += ch; continue; }
    if (MAP[ch] !== undefined) { out += MAP[ch]; continue; }
    const base = ch.normalize('NFD').replace(/[̀-ͯ]/g, '');
    out += [...base].every(b => b.codePointAt(0) < 0x100) ? base : '?';
  }
  return out;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** 2026-10-15 → "15 Oct 2026"; null → fallback. */
export function fmtDate(iso, fallback = '–') {
  if (!iso) return fallback;
  const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number);
  if (!y || !m) return String(iso);
  return d ? `${String(d).padStart(2, '0')} ${MONTHS[m - 1]} ${y}` : `${MONTHS[m - 1]} ${y}`;
}
export const fmtMonth = ym => { const [y, m] = String(ym).split('-').map(Number); return `${MONTHS[m - 1]} ${y}`; };

/** Number with thousands separators and fixed decimals. */
export function num(v, dp = 0) {
  if (v === null || v === undefined || v === '' || Number.isNaN(Number(v))) return '–';
  return Number(v).toLocaleString('en-GB', { minimumFractionDigits: dp, maximumFractionDigits: dp });
}
/** Minor units → "€ 84.36". */
export function money(minor, currency = 'EUR', dp = 2) {
  if (minor === null || minor === undefined) return '–';
  const sym = currency === 'EUR' ? '€' : currency + ' ';
  return `${sym}${num(minor / 100, dp)}`;
}
export const pct = (v, dp = 1) => (v === null || v === undefined ? '–' : `${num(v, dp)}%`);

/** Product dimensions as a readable string, e.g. "Ø 90 × 112 mm". */
export function dimsText(p) {
  const parts = [];
  if (p.diameter_mm) parts.push(`Ø ${num(p.diameter_mm)} mm`);
  if (p.width_mm) parts.push(`W ${num(p.width_mm)} mm`);
  if (p.length_mm) parts.push(`L ${num(p.length_mm)} mm`);
  if (p.height_mm) parts.push(`H ${num(p.height_mm)} mm`);
  if (p.gusset_mm) parts.push(`gusset ${num(p.gusset_mm)} mm`);
  return parts.join(' × ') || '–';
}

export const MATERIAL_GROUP_LABEL = { paper_board: 'Paper & board', plastic: 'Plastic', compostable: 'Compostable fibre', wood: 'Wood', other: 'Composite / other' };
