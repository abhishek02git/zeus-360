// Ask Zeus: route → context mapping (AST-043), labels and fixed copy (spec section 6), SSE reader (section 7.2).
import { authFetch } from '@/lib/api.js';

export const ENTITY_LABEL = {
  product: 'Product', document: 'Document', order: 'Order', shipment: 'Shipment', batch: 'Batch',
  regulation: 'Regulation', report: 'Report', kpi: 'KPI', complaint: 'Complaint',
};

const ROUTE_CONTEXT = [
  [/^\/catalogue\/products\/([^/?#]+)/, 'product'],
  [/^\/manufacturing\/batches\/([^/?#]+)/, 'batch'],
  [/^\/supply-chain\/orders\/(?!new$)([^/?#]+)/, 'order'],
  [/^\/supply-chain\/shipments\/([^/?#]+)/, 'shipment'],
  [/^\/documents\/(?!browse$|alerts$|access$)([^/?#]+)/, 'document'],
  [/^\/complaints\/(?!new$)([^/?#]+)/, 'complaint'],
  [/^\/compliance\/regulations\/([^/?#]+)/, 'regulation'],
];

/** The record a route shows, or null. { entity, ref, to } */
export function routeContext(pathname) {
  for (const [re, entity] of ROUTE_CONTEXT) {
    const m = re.exec(pathname);
    if (m) { const ref = decodeURIComponent(m[1]); return { entity, ref, to: pathname }; }
  }
  return null;
}

export const contextText = c => c ? `${ENTITY_LABEL[c.entity] || 'Record'} · ${c.ref}` : '';
export const sameContext = (a, b) => !!a && !!b && a.entity === b.entity && String(a.ref) === String(b.ref);

/** Global filters travelling with a question (AST-043). */
export function pageFilters(search) {
  const p = new URLSearchParams(search); const f = {};
  for (const k of ['market', 'category', 'wholesaler', 'range', 'from', 'to']) if (p.get(k)) f[k] = p.get(k);
  return f;
}

export const STATUS_DEFAULT = 'Checking portal data…';

export const COPY = {
  noAnswer: 'I could not find this in the portal data you have access to. The Zeus team can answer it.',
  related: 'These records may help:',
  commercial: 'Pricing and spend are not available on your account. The Zeus team can help with commercial questions.',
  market: m => `That market is outside your access. I can answer for ${m}.`,
  sensitive: 'This is a question for the Zeus team. I can pass it on with this conversation attached.',
  outOfScope: 'I can only answer questions about your packaging programme in this portal.',
  error: 'Something went wrong and this was not answered.',
  rate: t => `You have reached the limit of 30 questions an hour. Try again after ${t}.`,
  disclaimer: 'Automated answers from portal data. They can be wrong. Check the sources',
  privacy: 'Questions and answers are saved. Zeus staff may read them to check and improve answers. They are not used to train AI models.',
  old: 'Data may have changed since these answers.',
};

const MARKET_NAMES = { IE: 'Ireland', PL: 'Poland', NO: 'Norway', SE: 'Sweden', DK: 'Denmark', EE: 'Estonia', LV: 'Latvia', LT: 'Lithuania' };
export function marketList(codes = []) {
  const n = codes.map(c => MARKET_NAMES[c] || c);
  return n.length <= 1 ? (n[0] || 'your markets') : `${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}`;
}

export const hhmm = d => { const x = new Date(d); return `${String(x.getHours()).padStart(2, '0')}:${String(x.getMinutes()).padStart(2, '0')}`; };

/**
 * POST /assistant/ask and dispatch SSE events to onEvent(name, data).
 * Resolves when the stream ends. Throws AbortError on stop; throws { http } on a non-2xx response.
 */
export async function askStream(body, { signal, onEvent }) {
  const res = await authFetch('/assistant/ask', { body, signal, headers: { Accept: 'text/event-stream' } });
  if (!res.ok) {
    const j = await res.json().catch(() => null);
    const e = new Error(j?.error?.message || `Request failed (${res.status})`);
    e.http = res.status; e.code = j?.error?.code; e.requestId = j?.error?.requestId || res.headers.get('x-request-id'); e.retryAt = j?.error?.retryAt;
    throw e;
  }
  const reader = res.body.getReader(); const dec = new TextDecoder();
  let buf = '';
  const flush = async chunk => {
    let name = 'message'; const data = [];
    for (const line of chunk.split(/\r?\n/)) {
      if (line.startsWith('event:')) name = line.slice(6).trim();
      else if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''));
    }
    if (!data.length) return;
    let parsed; try { parsed = JSON.parse(data.join('\n')); } catch { return; }
    await onEvent(name, parsed);
  };
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.search(/\r?\n\r?\n/)) >= 0) {
      const chunk = buf.slice(0, i); buf = buf.slice(i).replace(/^\r?\n\r?\n/, '');
      await flush(chunk);
    }
  }
  if (buf.trim()) await flush(buf);
}

/** Plain-text copy of an answer (AST-173). */
export function answerToText(a) {
  const out = [];
  for (const b of a.blocks || []) {
    if (b.type === 'text') out.push(String(b.markdown || '').replace(/\*\*/g, '').replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1').replace(/\[\d+\]/g, '').trim());
    if (b.type === 'notice') out.push(b.text);
    if (b.type === 'figures') out.push((b.items || []).map(f => `${f.label}: ${f.value}${f.sub ? ` (${f.sub})` : ''}`).join('\n'));
    if (b.type === 'table') {
      const cols = b.columns || [];
      out.push([cols.map(c => c.label).join('\t'), ...(b.rows || []).map(r => cols.map(c => cellText(r[c.key], c)).join('\t'))].join('\n'));
    }
  }
  if (a.sources?.length) out.push(`Sources\n${a.sources.map(s => `${s.n}. ${s.title}${s.to ? ` ${location.origin}${s.to}` : ''}`).join('\n')}`);
  return out.filter(Boolean).join('\n\n');
}
export function cellText(v, c) {
  if (v == null) return '';
  if (typeof v === 'object') return v.text ?? v.label ?? '';
  return String(v);
}
