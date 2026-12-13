// Number, money, date formatting (spec 3.4). English locale, tabular figures.
const nf = (min = 0, max = min) => new Intl.NumberFormat('en-GB', { minimumFractionDigits: min, maximumFractionDigits: max });

export const num = (v, dp = 0) => v == null || Number.isNaN(+v) ? null : nf(dp).format(+v);
export const pct = (v, dp = 1) => v == null ? null : `${nf(dp).format(+v)}%`;
export const signed = (v, dp = 1, unit = '') => v == null ? null : `${v > 0 ? '+' : v < 0 ? '−' : ''}${nf(dp).format(Math.abs(v))}${unit}`;

/** Money object {amount,currency} or number. compact: €12.6M style above one million. */
export function money(m, { compact = false, dp } = {}) {
  if (m == null) return null;
  const amount = typeof m === 'object' ? m.amount : m;
  const cur = (typeof m === 'object' && m.currency) || 'EUR';
  if (amount == null) return null;
  const sym = cur === 'EUR' ? '€' : cur + ' ';
  const a = Math.abs(amount), sign = amount < 0 ? '−' : '';
  if (compact && a >= 1e6) return `${sign}${sym}${nf(1).format(a / 1e6)}M`;
  if (compact && a >= 1e4) return `${sign}${sym}${nf(0).format(a / 1e3)}k`;
  return `${sign}${sym}${nf(dp ?? 2).format(a)}`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "15 Oct 2026" */
export function date(d) {
  if (!d) return null;
  const s = String(d);
  const [y, m, day] = s.slice(0, 10).split('-');
  if (!day) return `${MONTHS[+m - 1]} ${y}`;
  return `${+day} ${MONTHS[+m - 1]} ${y}`;
}
/** "15 Oct 2026, 14:05" in the browser's zone */
export function dateTime(d) {
  if (!d) return null;
  const x = new Date(d);
  return `${x.getDate()} ${MONTHS[x.getMonth()]} ${x.getFullYear()}, ${String(x.getHours()).padStart(2, '0')}:${String(x.getMinutes()).padStart(2, '0')}`;
}
export const month = ym => ym ? MONTHS[+ym.slice(5, 7) - 1] : '';
export const monthYear = ym => ym ? `${MONTHS[+ym.slice(5, 7) - 1]} ${ym.slice(0, 4)}` : '';

/** "3 days ago" style relative time */
export function ago(d) {
  if (!d) return '';
  const s = (Date.now() - new Date(d).getTime()) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 86400 * 14) return `${Math.floor(s / 86400)} d ago`;
  return date(d);
}

export const bytes = n => n == null ? '' : n < 1024 ? `${n} B` : n < 1048576 ? `${nf(0).format(n / 1024)} KB` : `${nf(1).format(n / 1048576)} MB`;
export const initials = (first = '', last = '') => `${first[0] || ''}${last[0] || ''}`.toUpperCase();
export const titleCase = s => String(s || '').replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
export const sentence = s => { const t = String(s || '').replace(/_/g, ' '); return t.charAt(0).toUpperCase() + t.slice(1); };
