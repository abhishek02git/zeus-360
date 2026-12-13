// Shared helpers for the seed generators (not a generator itself: run.js only loads files starting with a digit).
import { db } from '../../src/db.js';

// ───────── dates (UTC, 'YYYY-MM-DD') ─────────
const DAY = 86400000;
export const toD = s => new Date(`${s.slice(0, 10)}T00:00:00Z`);
export const iso = d => d.toISOString().slice(0, 10);
export const addDays = (s, n) => iso(new Date(toD(s).getTime() + n * DAY));
export const diffDays = (a, b) => Math.round((toD(a) - toD(b)) / DAY);   // a - b
export const dow = s => toD(s).getUTCDay();                                // 0 = Sunday
export const month = s => s.slice(0, 7);
export const year = s => Number(s.slice(0, 4));
export const monthIdx = s => Number(s.slice(5, 7)) - 1;
export const isWeekend = s => { const d = dow(s); return d === 0 || d === 6; };
const HOLIDAYS = ['12-24', '12-25', '12-26', '01-01'];
export const isHoliday = s => HOLIDAYS.includes(s.slice(5));
export const isWorkday = s => !isWeekend(s) && !isHoliday(s);
/** Move back to the nearest working day (s itself if it is one). */
export const prevWorkday = s => { while (!isWorkday(s)) s = addDays(s, -1); return s; };
export const nextWorkday = s => { while (!isWorkday(s)) s = addDays(s, 1); return s; };
/** Add n working days (n may be negative). */
export function addWorkdays(s, n) {
  const step = n < 0 ? -1 : 1; let left = Math.abs(n);
  while (left > 0) { s = addDays(s, step); if (isWorkday(s)) left--; }
  return s;
}
/** First date >= s that falls on weekday wd. */
export const onOrAfterDow = (s, wd) => addDays(s, (wd - dow(s) + 7) % 7);
/** ISO timestamp from a date and hh:mm (UTC). */
export const ts = (s, hh = 9, mm = 0) => `${s}T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:00Z`;
export const monthsBetween = (fromMonth, toMonth) => {
  const out = []; let [y, m] = fromMonth.split('-').map(Number);
  const [ty, tm] = toMonth.split('-').map(Number);
  while (y < ty || (y === ty && m <= tm)) { out.push(`${y}-${String(m).padStart(2, '0')}`); m++; if (m > 12) { m = 1; y++; } }
  return out;
};
export const quarterOf = s => `${s.slice(0, 4)}-Q${Math.floor(monthIdx(s) / 3) + 1}`;
export const fmtDate = s => toD(s).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });

// ───────── fast inserts (statement cache) ─────────
const cache = new Map();
/** Insert a row; statements are cached per table + column list. Returns the new id. */
export function ins(table, row) {
  const keys = Object.keys(row);
  const k = table + '|' + keys.join(',');
  let st = cache.get(k);
  if (!st) { st = db.prepare(`INSERT INTO ${table} (${keys.join(',')}) VALUES (${keys.map(() => '?').join(',')})`); cache.set(k, st); }
  const vals = keys.map(c => { const v = row[c]; return v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v; });
  return Number(st.run(...vals).lastInsertRowid);
}

export const sum = (arr, f = x => x) => arr.reduce((a, x) => a + f(x), 0);
export const round = (v, dp = 0) => { const f = 10 ** dp; return Math.round(v * f) / f; };
export const pad = (n, w = 4) => String(n).padStart(w, '0');
export const eur = minor => `€${(minor / 100).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
