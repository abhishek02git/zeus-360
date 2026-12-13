// Shared hooks: reference data, global filters (NAV-050..059), URL state (NAV-001), document title (NAV-002).
import { useEffect, useMemo, useCallback } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { setNavTitle, previousEntry } from './nav.js';
import { useQuery } from '@tanstack/react-query';
import { api } from './api.js';
import { useAuth } from './auth.jsx';

/** Document title (rule 3.1.6); navLabel is the short name later pages show as "Back to <navLabel>". */
export function useTitle(title, navLabel) {
  const { key } = useLocation();
  useEffect(() => { document.title = title ? `${title} · Zeus 360°` : 'Zeus 360°'; }, [title]);
  useEffect(() => { const t = navLabel || (typeof title === 'string' ? title.split(' · ')[0] : ''); if (t) setNavTitle(key, t); }, [key, title, navLabel]);
}

/** URL params that open a drawer: opening one pushes a history entry so Back closes it (rule 3.5.7). */
export const DRAWER_KEYS = ['id', 'ref', 'cell'];

/**
 * Apply new search params with the history rule 3.5.7:
 * opening a drawer pushes; a change that returns the URL to the previous history entry goes back; anything else replaces.
 */
function useApplyParams(drawerKeys = DRAWER_KEYS) {
  const [params, setParams] = useSearchParams(); const navigate = useNavigate(); const loc = useLocation();
  const apply = useCallback((next, { replace } = {}) => {
    const s = next.toString(); const url = loc.pathname + (s ? `?${s}` : '');
    const prev = previousEntry();
    if (prev && prev.path === url) { navigate(-1); return; }
    const opens = drawerKeys.some(k => !params.get(k) && next.get(k));
    setParams(next, { replace: replace ?? !opens });
  }, [params, setParams, navigate, loc.pathname, drawerKeys]); // eslint-disable-line react-hooks/exhaustive-deps
  return [params, apply];
}

/** Reference data (markets, zones, categories, …), cached 5 min. */
export function useReference() {
  return useQuery({ queryKey: ['reference'], queryFn: () => api('/reference'), staleTime: 300_000 }).data;
}

/** Generic data hook: useApi(['orders', params], '/orders', params) */
export function useApi(key, path, query, opts = {}) {
  return useQuery({ queryKey: Array.isArray(key) ? [...key, query] : [key, query], queryFn: () => api(path, { query }), ...opts });
}

const GLOBAL = ['market', 'category', 'wholesaler', 'range', 'from', 'to'];
const DEFAULTS = { market: '', category: '', wholesaler: '', range: '12m', from: '', to: '' };

/**
 * Global filters held in the URL and remembered per user in localStorage.
 * Returns [filters, setFilter(key, value), reset, isDefault].
 */
export function useGlobalFilters(keys = ['market', 'category', 'wholesaler', 'range']) {
  const [params, setParams] = useSearchParams();
  const { user } = useAuth();
  const storeKey = `z360.filters.${user?.id}`;

  // Restore remembered values on first open (NAV-055)
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storeKey) || '{}');
      const next = new URLSearchParams(params); let changed = false;
      for (const k of keys) if (!params.has(k) && saved[k]) { next.set(k, saved[k]); changed = true; }
      if (changed) setParams(next, { replace: true });
    } catch { /* ignore */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filters = useMemo(() => Object.fromEntries(GLOBAL.map(k => [k, params.get(k) || DEFAULTS[k]])), [params]);

  const setFilter = useCallback((k, v) => {
    const next = new URLSearchParams(params);
    if (!v || v === DEFAULTS[k]) next.delete(k); else next.set(k, v);
    if (k === 'market') next.delete('wholesaler'); // NAV-056 (simplified: reset on market change)
    if (k === 'range') { next.delete('from'); next.delete('to'); }
    next.delete('page');
    setParams(next, { replace: true });
    try {
      const saved = JSON.parse(localStorage.getItem(storeKey) || '{}');
      saved[k] = v || ''; if (k === 'market') saved.wholesaler = '';
      localStorage.setItem(storeKey, JSON.stringify(saved));
    } catch { /* ignore */ }
  }, [params, setParams, storeKey]);

  const reset = useCallback(() => {
    const next = new URLSearchParams(params);
    for (const k of GLOBAL) next.delete(k);
    setParams(next, { replace: true });
    try { localStorage.setItem(storeKey, '{}'); } catch { /* ignore */ }
  }, [params, setParams, storeKey]);

  const isDefault = keys.every(k => !params.get(k) || params.get(k) === DEFAULTS[k]);
  /** Only the filters relevant to this page, as API query params. */
  const query = Object.fromEntries(keys.map(k => [k, filters[k] || undefined]).concat([['from', filters.from || undefined], ['to', filters.to || undefined]]));
  return { filters, query, setFilter, reset, isDefault };
}

/** A single URL query param as state: const [tab, setTab] = useParam('tab', 'specifications') */
export function useParam(name, fallback = '', { drawer = DRAWER_KEYS.includes(name) } = {}) {
  const [params, apply] = useApplyParams(drawer ? [name] : []);
  const value = params.get(name) ?? fallback;
  const set = useCallback((v, opts = {}) => {
    const next = new URLSearchParams(params);
    if (v === undefined || v === null || v === '' || v === fallback) next.delete(name); else next.set(name, v);
    apply(next, opts);
  }, [params, apply, name, fallback]);
  return [value, set];
}

/** A drawer held in one URL param: open pushes history, close goes back when it can (rule 3.5.7). */
export const useDrawerParam = name => useParam(name, '', { drawer: true });

/** Several URL params at once for list pages: page, sort, q, and page-specific filters. */
export function useListParams(defaults = {}) {
  const [params, apply] = useApplyParams();
  const values = useMemo(() => {
    const o = { ...defaults };
    for (const [k, v] of params.entries()) o[k] = v;
    return o;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);
  const set = useCallback((patch) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) { if (v === undefined || v === null || v === '' || v === defaults[k]) next.delete(k); else next.set(k, v); }
    if (!('page' in patch) && !Object.keys(patch).every(k => DRAWER_KEYS.includes(k))) next.delete('page');
    apply(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params, apply]);
  return [values, set];
}
