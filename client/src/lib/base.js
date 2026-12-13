// Sub-path support: when the portal is served under a prefix (e.g. https://host/zeus-360), the server injects
// window.__ZEUS_BASE__ = '/zeus-360' and a <base href> into index.html. Empty when served at the root.
export const BASE = (typeof window !== 'undefined' && window.__ZEUS_BASE__ ? String(window.__ZEUS_BASE__) : '').replace(/\/+$/, '');
/** Prefix an absolute app path ('/orders/1', '/products/cup.jpg') with the base. */
export const withBase = p => (p && p.startsWith('/') && !p.startsWith('//') ? BASE + p : p);
/** Strip the base from a browser pathname, for router navigation. */
export const stripBase = p => (BASE && p.startsWith(BASE) ? p.slice(BASE.length) || '/' : p);
