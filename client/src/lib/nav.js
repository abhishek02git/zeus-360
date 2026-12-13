// Navigation memory (UI-FLOW-AND-NAVIGATION.md 3.5): per-tab navigation stack, list memory, scroll memory, return-to helper.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import { LIST_PATHS } from './sections.js';

// ───────── storage ─────────
const read = (k, d) => { try { return JSON.parse(sessionStorage.getItem(k)) ?? d; } catch { return d; } };
const write = (k, v) => { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch { /* quota or private mode */ } };

const NAV_KEY = 'z360.nav';
const MAX = 60;
/** { entries: [{ key, path, title }], idx } — path = pathname + search. */
let stack = read(NAV_KEY, { entries: [], idx: -1 });
if (!Array.isArray(stack.entries)) stack = { entries: [], idx: -1 };
const saveStack = () => write(NAV_KEY, stack);

const pathOnly = p => String(p || '').split(/[?#]/)[0];
const searchOf = p => { const i = String(p || '').indexOf('?'); return i < 0 ? '' : String(p).slice(i).split('#')[0]; };

/** Record one location in the stack (rule 3.5.1). Idempotent per location.key. */
function track(loc, type) {
  const path = loc.pathname + loc.search;
  const { entries } = stack;
  const top = entries[stack.idx];
  if (top && top.key === loc.key) { if (top.path !== path) { top.path = path; saveStack(); } return; }
  if (type === 'POP') {
    const i = entries.findIndex(e => e.key === loc.key);
    if (i >= 0 && loc.key !== 'default') { stack.idx = i; entries[i].path = path; }
    else { stack = { entries: [{ key: loc.key, path }], idx: 0 }; }
  } else if (type === 'REPLACE' && top) {
    entries[stack.idx] = { key: loc.key, path, title: pathOnly(top.path) === loc.pathname ? top.title : undefined };
  } else {
    stack.entries = entries.slice(0, stack.idx + 1);
    stack.entries.push({ key: loc.key, path });
    stack.idx = stack.entries.length - 1;
    if (stack.entries.length > MAX) { const cut = stack.entries.length - MAX; stack.entries = stack.entries.slice(cut); stack.idx -= cut; }
  }
  saveStack();
}

/** The short title of the current page, shown by later pages as "Back to <title>". */
export function setNavTitle(key, title) {
  const e = stack.entries.find(x => x.key === key);
  if (e && title && e.title !== title) { e.title = title; saveStack(); }
}

/** Previous entry (any path) or null. */
export function previousEntry() { return stack.idx > 0 ? stack.entries[stack.idx - 1] : null; }

/**
 * Origin (rule 3.5 definitions): nearest earlier entry on a different pathname.
 * Entries on the same pathname (drawers, tabs) are stepped over. Returns { path, pathname, title, delta } or null.
 */
export function originEntry(pathname) {
  for (let i = stack.idx - 1; i >= 0; i--) {
    const e = stack.entries[i];
    if (pathOnly(e.path) !== pathname) return { ...e, pathname: pathOnly(e.path), delta: i - stack.idx };
  }
  return null;
}

// ───────── list memory (rule 3.5.2) ─────────
/** Params that open a drawer or modal: not part of a list's remembered state. */
const TRANSIENT = ['id', 'ref', 'cell', 'new', 'edit', 'doc', 'invite'];
const TRANSIENT_BY_PATH = { '/commercial/prices': ['sku'], '/catalogue/favourites': ['sku'] };
export function rememberList(pathname, search) {
  if (!LIST_PATHS.has(pathname)) return;
  const p = new URLSearchParams(search);
  for (const k of [...TRANSIENT, ...(TRANSIENT_BY_PATH[pathname] || [])]) p.delete(k);
  const s = p.toString();
  write(`z360.list.${pathname}`, s ? `?${s}` : '');
}
/** A list path with the filters, sort and page last used in this tab. */
export function listHref(path) {
  if (!path || path.includes('?')) return path;
  return path + (read(`z360.list.${path}`, '') || '');
}

// ───────── tracker + scroll memory, mounted once in AppShell ─────────
const SCROLL_KEY = 'z360.scroll';
let scrolls = read(SCROLL_KEY, {});
const saveScroll = (key, y) => { scrolls[key] = Math.round(y); const ks = Object.keys(scrolls); if (ks.length > 120) delete scrolls[ks[0]]; write(SCROLL_KEY, scrolls); };

export function useNavTracker() {
  const loc = useLocation(); const type = useNavigationType();
  // Synchronous during render so the page rendered below already sees its origin.
  useMemo(() => { track(loc, type); rememberList(loc.pathname, loc.search); }, [loc.key, loc.search]); // eslint-disable-line react-hooks/exhaustive-deps
  useScrollMemory(loc, type);
}

function useScrollMemory(loc, type) {
  const keyRef = useRef(loc.key); const prev = useRef(loc);
  useEffect(() => {
    if ('scrollRestoration' in window.history) window.history.scrollRestoration = 'manual';
    let t = 0;
    const onScroll = () => { cancelAnimationFrame(t); t = requestAnimationFrame(() => saveScroll(keyRef.current, window.scrollY)); };
    const onHide = () => saveScroll(keyRef.current, window.scrollY);
    window.addEventListener('scroll', onScroll, { passive: true }); window.addEventListener('pagehide', onHide);
    return () => { window.removeEventListener('scroll', onScroll); window.removeEventListener('pagehide', onHide); };
  }, []);
  useLayoutEffect(() => {
    const before = prev.current; prev.current = loc; keyRef.current = loc.key;
    const first = before === loc;
    const samePath = before.pathname === loc.pathname;
    if (before.key === loc.key && before.search === loc.search && before.hash === loc.hash && !(first && loc.hash)) return;
    let cancelled = false; const start = performance.now();
    const until = (ok, fallback) => {
      const step = () => {
        if (cancelled) return;
        if (ok()) return;
        if (performance.now() - start > 2000) { fallback?.(); return; }
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    };
    // A pending restore survives search-only replaces on the same page (e.g. remembered filters added on mount).
    const stop = () => { if (window.location.pathname !== loc.pathname) cancelled = true; };
    if (type === 'POP' && !samePath) {
      const y = scrolls[loc.key] || 0;
      if (!y) { window.scrollTo(0, 0); return stop; }
      until(() => {
        const max = document.documentElement.scrollHeight - window.innerHeight;
        if (max >= y - 2 && !document.querySelector('main .animate-spin, main .skeleton')) { window.scrollTo(0, y); return true; }
        return false;
      }, () => window.scrollTo(0, y));
      return stop;
    }
    if (loc.hash && (type !== 'POP' || first || !scrolls[loc.key])) {
      const id = decodeURIComponent(loc.hash.slice(1));
      const toEl = force => {
        const el = document.getElementById(id); if (!el) return false;
        const y = Math.max(0, el.getBoundingClientRect().top + window.scrollY - 72);
        const max = document.documentElement.scrollHeight - window.innerHeight;
        const loading = document.querySelector('main .animate-spin, main .skeleton');
        if (!force && (loading || max < y - 2)) return false;
        window.scrollTo(0, Math.min(y, max)); return true;
      };
      until(() => toEl(false), () => toEl(true));
      return stop;
    }
    if (!samePath) { if (type !== 'POP') window.scrollTo(0, 0); return stop; }
    // Same path: filters, sort, tabs and drawers never move the scroll; a page change goes to the top of the table.
    const a = new URLSearchParams(before.search).get('page'); const b = new URLSearchParams(loc.search).get('page');
    if (a !== b) {
      const table = document.querySelector('main table');
      const top = table?.getBoundingClientRect().top;
      if (top != null && top < 0) window.scrollBy(0, top - 80);
    }
    return stop;
  }, [loc.key, loc.search, loc.hash]); // eslint-disable-line react-hooks/exhaustive-deps
}

// ───────── hooks for pages ─────────
/** Origin of the current page: { path, pathname, title, delta } or null (deep link, new tab). */
export function useOrigin() {
  const loc = useLocation();
  return originEntry(loc.pathname);
}

/**
 * Return to where the user came from: history back when an origin exists, else the parent list (rule 3.9.3).
 * returnTo(opts) — opts.replace navigates instead of going back (after a submit use navigate(url, {replace:true})).
 */
export function useReturnTo(fallbackPath) {
  const navigate = useNavigate(); const loc = useLocation();
  return useCallback(() => {
    const o = originEntry(loc.pathname);
    if (o) navigate(o.delta); else navigate(listHref(fallbackPath || '/'));
  }, [navigate, loc.pathname, fallbackPath]);
}

/** Go back one entry when the previous entry is exactly `path`; returns true when it did. */
export function backIfPrevious(navigate, path) {
  const p = previousEntry();
  if (p && p.path === path) { navigate(-1); return true; }
  return false;
}

export { pathOnly, searchOf };
