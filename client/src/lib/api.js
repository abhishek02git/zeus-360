// API client: bearer token in memory, silent refresh via httpOnly cookie, uniform errors (spec API-005).
import { BASE } from './base.js';

let accessToken = null;
let refreshing = null;
const listeners = new Set();

export const setToken = t => { accessToken = t; };
export const onAuthLost = fn => { listeners.add(fn); return () => listeners.delete(fn); };

export class ApiError extends Error {
  constructor(status, body) {
    super(body?.error?.message || `Request failed (${status})`);
    this.status = status; this.code = body?.error?.code; this.fields = body?.error?.fields; this.requestId = body?.error?.requestId;
  }
}

async function refresh() {
  if (!refreshing) refreshing = fetch(`${BASE}/api/v1/auth/refresh`, { method: 'POST', credentials: 'same-origin' })
    .then(async r => { if (!r.ok) throw new ApiError(r.status, await r.json().catch(() => null)); const b = await r.json(); accessToken = b.accessToken; return b; })
    .finally(() => { setTimeout(() => { refreshing = null; }, 0); });
  return refreshing;
}
export const tryRefresh = () => refresh().then(() => true, () => false);

/** Build a query string, dropping empty values. */
export function qs(params = {}) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && !v.length)) p.set(k, Array.isArray(v) ? v.join(',') : v);
  const s = p.toString();
  return s ? `?${s}` : '';
}

/**
 * api('/products', { query, method, body }) → parsed JSON (or null for 204).
 * Pass `raw: true` to get the Response (downloads).
 */
export async function api(path, { method = 'GET', body, query, raw = false, headers = {}, retry = true } = {}) {
  const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
  const res = await fetch(`${BASE}/api/v1${path}${qs(query)}`, {
    method, credentials: 'same-origin',
    headers: { ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}), ...(body && !isForm ? { 'Content-Type': 'application/json' } : {}), ...headers },
    body: body ? (isForm ? body : JSON.stringify(body)) : undefined,
  });
  if (res.status === 401 && retry && !path.startsWith('/auth/')) {
    try { await refresh(); return api(path, { method, body, query, raw, headers, retry: false }); }
    catch { listeners.forEach(fn => fn()); }
  }
  if (!res.ok) throw new ApiError(res.status, await res.json().catch(() => null));
  if (raw) return res;
  if (res.status === 204) return null;
  return res.json();
}

/**
 * Raw authenticated fetch for streaming responses (SSE): same bearer token and one silent refresh on 401.
 * Returns the Response; the caller reads the body. init.signal aborts.
 */
export async function authFetch(path, { method = 'POST', body, headers = {}, signal, retry = true } = {}) {
  const res = await fetch(`${BASE}/api/v1${path}`, {
    method, credentials: 'same-origin', signal,
    headers: { ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 401 && retry) {
    try { await refresh(); return authFetch(path, { method, body, headers, signal, retry: false }); }
    catch { listeners.forEach(fn => fn()); }
  }
  return res;
}

/** Download a file from an API path (keeps auth); filename from Content-Disposition. */
export async function download(path, query) {
  const res = await api(path, { query, raw: true });
  const cd = res.headers.get('content-disposition') || '';
  const name = decodeURIComponent((/filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(cd) || [])[1] || 'download');
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** Open a file inline in a new tab (preview). */
export async function openInline(path) {
  const w = window.open('', '_blank');
  const res = await api(path, { raw: true });
  const blob = await res.blob();
  w.location.href = URL.createObjectURL(blob);
}
