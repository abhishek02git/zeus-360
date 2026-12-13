// HTTP conventions (spec 6.5.1): errors, async handlers, lists, paging, CSV/XLSX export, money, filters.
import ExcelJS from 'exceljs';
import { get } from '../db.js';

export class ApiError extends Error {
  constructor(status, code, message, fields) { super(message); this.status = status; this.code = code; this.fields = fields; }
}
export const badRequest = (message, fields) => new ApiError(400, 'validation_failed', message, fields);
export const forbidden = (message = 'You do not have permission to do this.') => new ApiError(403, 'forbidden', message);
export const notFound = (message = 'Not found.') => new ApiError(404, 'not_found', message);
export const conflict = (message, code = 'conflict') => new ApiError(409, code, message);
export const ruleViolation = message => new ApiError(422, 'rule_violation', message);

/** Wrap an async route handler so thrown errors reach the error middleware. */
export const h = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

/** Validate with a zod schema; throws 400 with field messages. */
export function parse(schema, data) {
  const r = schema.safeParse(data);
  if (r.success) return r.data;
  const fields = {};
  for (const i of r.error.issues) fields[i.path.join('.') || '_'] = i.message;
  throw badRequest('Some fields are not valid.', fields);
}

export function errorMiddleware(err, req, res, _next) {
  if (err?.type === 'entity.too.large' || err?.code === 'LIMIT_FILE_SIZE') err = new ApiError(413, 'file_too_large', 'The file is too large.');
  const status = err instanceof ApiError ? err.status : 500;
  if (status === 500) console.error(`[${req.id}]`, err);
  res.status(status).json({ error: {
    code: err instanceof ApiError ? err.code : 'internal_error',
    message: err instanceof ApiError ? err.message : 'Something went wrong on the server.',
    fields: err.fields, requestId: req.id,
  } });
}

// ───────── paging & sorting ─────────
export function paging(query, { defaultSize = 25, max = 100 } = {}) {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const pageSize = Math.min(max, Math.max(1, parseInt(query.pageSize, 10) || defaultSize));
  return { page, pageSize, limit: pageSize, offset: (page - 1) * pageSize };
}

/** sort=field:dir mapped through an allow-list {field: 'sql expr'} (DATA-005). */
export function sortClause(query, allowed, fallback) {
  const [f, d] = String(query.sort || '').split(':');
  if (f && allowed[f]) return `${allowed[f]} ${d === 'desc' ? 'DESC' : 'ASC'}`;
  return fallback;
}

export function list(items, total, pg, meta = {}) {
  return { items, total, page: pg?.page ?? 1, pageSize: pg?.pageSize ?? items.length, meta: { asAt: asAtIso(), ...meta } };
}

/** Send a list as CSV or XLSX when ?format= is set. columns: [{key,label}] */
export async function sendExport(res, format, filename, columns, rows) {
  if (format === 'xlsx') {
    const wb = new ExcelJS.Workbook(); wb.creator = 'Zeus 360';
    const ws = wb.addWorksheet('Export');
    ws.columns = columns.map(c => ({ header: c.label, key: c.key, width: Math.max(12, c.label.length + 4) }));
    ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF082868' } };
    rows.forEach(r => ws.addRow(Object.fromEntries(columns.map(c => [c.key, cell(r, c.key)]))));
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}.xlsx"`);
    await wb.xlsx.write(res); return res.end();
  }
  const esc = v => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const lines = [columns.map(c => esc(c.label)).join(','), ...rows.map(r => columns.map(c => esc(cell(r, c.key))).join(','))];
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}.csv"`);
  res.send('﻿' + lines.join('\r\n'));
}
function cell(r, key) { const v = key.split('.').reduce((o, k) => o?.[k], r); return v && typeof v === 'object' && 'amount' in v ? v.amount : v; }

// ───────── money ─────────
export const money = (minor, currency = 'EUR') => minor == null ? null : { amount: Math.round(minor) / 100, currency };
export const toMinor = m => m == null ? null : Math.round(Number(m.amount ?? m) * 100);

// ───────── clock ─────────
/** The portal's "today". Settings key `portal.as_at` pins it (seed sets 2026-12-15); otherwise real today. */
export function today() {
  const s = get("SELECT value FROM settings WHERE key = 'portal.as_at'");
  return s?.value || new Date().toISOString().slice(0, 10);
}
export const asAtIso = () => `${today()}T06:00:00Z`;
/** Portal clock: the as-at date with the real time of day, so new records sort after seeded ones. */
export const clockNow = () => `${today()}T${new Date().toISOString().slice(11, 19)}Z`;
export const addDays = (d, n) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
export const addMonths = (ym, n) => { const [y, m] = ym.split('-').map(Number); const d = new Date(Date.UTC(y, m - 1 + n, 1)); return d.toISOString().slice(0, 7); };
export const daysBetween = (a, b) => Math.round((new Date(b + 'T00:00:00Z') - new Date(a + 'T00:00:00Z')) / 86400000);

/**
 * Global date range (NAV-053, API-006) → { from, to, prevFrom, prevTo } as YYYY-MM months, plus day bounds.
 * range: 30d | 90d | 6m | 12m (default) | ytd | prev_year, or from/to months.
 */
export function dateRange(query) {
  const t = today(); const thisMonth = t.slice(0, 7);
  let from, to = thisMonth;
  switch (query.range) {
    case '30d': from = addDays(t, -30).slice(0, 7); break;
    case '90d': from = addDays(t, -90).slice(0, 7); break;
    case '6m': from = addMonths(thisMonth, -5); break;
    case 'ytd': from = `${t.slice(0, 4)}-01`; break;
    case 'prev_year': from = `${+t.slice(0, 4) - 1}-01`; to = `${+t.slice(0, 4) - 1}-12`; break;
    default: from = addMonths(thisMonth, -11);
  }
  if (query.from && /^\d{4}-\d{2}$/.test(query.from)) from = query.from;
  if (query.to && /^\d{4}-\d{2}$/.test(query.to)) to = query.to;
  const span = monthsBetween(from, to) + 1;
  // Rolling windows end on the as-at day: 12m = the 365 days up to today (not calendar months), 6m = 182 days.
  const rolling = { '30d': 30, '90d': 90, '6m': 182, '12m': 365 }[query.range || (query.from ? null : '12m')];
  const dayFrom = rolling && !query.from ? addDays(t, -rolling + 1) : `${from}-01`;
  const dayTo = to === thisMonth ? t : lastDay(to);
  return { from, to, months: span, prevFrom: addMonths(from, -12), prevTo: addMonths(to, -12), dayFrom, dayTo,
    prevDayFrom: shiftYear(dayFrom, -1), prevDayTo: shiftYear(dayTo, -1) };
}
export const monthsBetween = (a, b) => { const [y1, m1] = a.split('-').map(Number); const [y2, m2] = b.split('-').map(Number); return (y2 - y1) * 12 + (m2 - m1); };
const lastDay = ym => { const [y, m] = ym.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); };
const shiftYear = (d, n) => `${+d.slice(0, 4) + n}${d.slice(4)}`;

export const csvList = v => v == null || v === '' ? [] : String(v).split(',').map(s => s.trim()).filter(Boolean);
export const json = (v, fallback = null) => { if (v == null) return fallback; try { return JSON.parse(v); } catch { return fallback; } };
export const camel = row => row && Object.fromEntries(Object.entries(row).map(([k, v]) => [k.replace(/_([a-z0-9])/g, (_, c) => c.toUpperCase()), v]));
