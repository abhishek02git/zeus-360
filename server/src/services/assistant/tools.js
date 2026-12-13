// Ask Zeus assistant — data tools. Every tool calls the portal's own API with the asking user's access token,
// so the assistant sees exactly what that user may see (market scope, commercial fields, private records).
// Each tool returns { data, sources }: `data` is compact JSON for the answer engine; `sources` are portal records to cite.
import { z } from 'zod';

const PORT = process.env.PORT || 4360;
const BASE = `http://127.0.0.1:${PORT}/api/v1`;

export class ToolError extends Error {}

async function call(ctx, path, query = {}) {
  const qs = new URLSearchParams(Object.entries(query).filter(([, v]) => v !== undefined && v !== null && v !== '').map(([k, v]) => [k, String(v)]));
  const res = await fetch(`${BASE}${path}${qs.toString() ? `?${qs}` : ''}`, { headers: { authorization: `Bearer ${ctx.token}`, 'x-assistant': '1' } });
  if (res.status === 403) throw new ToolError('You do not have access to this information.');
  if (res.status === 404) return null;
  if (!res.ok) throw new ToolError(`The portal returned an error (${res.status}).`);
  return res.json();
}

const MARKETS = ['IE', 'NO', 'SE', 'DK', 'PL', 'BALT', 'OTHER'];
const CATEGORIES = ['cups', 'lids', 'bowls', 'bags', 'papers', 'pockets-trays', 'cutlery', 'straws', 'accessories'];
const RANGES = ['30d', '90d', '6m', '12m', 'ytd', 'prev_year'];
const market = z.enum(MARKETS).optional();
const range = z.enum(RANGES).optional();
const src = (type, id, title, link, subtitle) => ({ type, id: String(id), title, subtitle: subtitle || null, link });
const pick = (o, keys) => Object.fromEntries(keys.filter(k => o[k] !== undefined).map(k => [k, o[k]]));

const T = [];
const STOP = new Set(['is', 'are', 'the', 'our', 'what', 'whats', 'show', 'me', 'for', 'of', 'in', 'and', 'with', 'compliant', 'compliance', 'ppwr', 'eudr', 'status', 'stock', 'cover', 'how', 'much', 'many', 'do', 'we', 'have', 'left', 'it', 'this', 'that', 'product']);
const tool = (name, description, properties, schema, run) => T.push({ name, description, properties, schema, run });

tool('get_kpis', 'Headline KPIs for Circle K: stock availability, OTIF delivery, quality acceptance, compliance coverage, spend, CO2e, packaging weight. Values, prior-period delta, target and RAG. Optional market, product category and period.',
  { market: { type: 'string', enum: MARKETS }, category: { type: 'string', enum: CATEGORIES }, range: { type: 'string', enum: RANGES, description: '12m (default, rolling), ytd, 90d, 30d, 6m, prev_year' } },
  z.object({ market, category: z.enum(CATEGORIES).optional(), range }),
  async (ctx, i) => {
    const k = await call(ctx, '/kpis', i);
    return { data: (k || []).map(x => pick(x, ['metric', 'name', 'formatted', 'deltaFormatted', 'deltaGood', 'targetFormatted', 'rag', 'definition'])),
      sources: [src('kpi', 'executive', 'Executive dashboard', `/executive${i.range ? `?range=${i.range}` : ''}`, 'KPIs')] };
  });

tool('search_portal', 'Full-text search across products, documents, regulations, reports, orders and shipments. Use to find records by name, SKU, reference or topic.',
  { q: { type: 'string', description: 'Search words, SKU or reference' } },
  z.object({ q: z.string().min(2).max(120) }),
  async (ctx, i) => {
    const r = await call(ctx, '/search', { q: i.q });
    const items = (r?.groups || []).flatMap(g => g.items.slice(0, 5).map(x => ({ type: g.type, id: x.id ?? x.ref ?? x.sku, title: x.title, subtitle: x.subtitle, link: x.link })));
    return { data: items, sources: items.slice(0, 6).map(x => src(x.type, x.id, x.title, x.link, x.subtitle)) };
  });

tool('find_products', 'Find Circle K products by description words (e.g. "12oz hot cup", "salad bowl lid"). Returns best-matching SKUs.',
  { q: { type: 'string' } }, z.object({ q: z.string().min(2).max(120) }),
  async (ctx, i) => {
    const r = await call(ctx, '/products', { pageSize: 200 });
    const words = i.q.toLowerCase().replace(/(\d+)\s*oz/g, '$1oz').split(/[^a-z0-9-]+/).filter(w => w.length > 1 && !STOP.has(w));
    const scored = (r?.items || []).map(p => {
      const hay = `${p.sku} ${p.name} ${p.tileLabel || ''} ${p.categoryLabel || ''} ${p.application || ''}`.toLowerCase().replace(/(\d+)\s*oz/g, '$1oz');
      const score = words.reduce((a, w) => a + (hay.includes(w) ? (/\d/.test(w) ? 3 : 1) : 0), 0);
      return { sku: p.sku, name: p.name, category: p.categoryLabel, material: p.material, score };
    }).filter(x => x.score > 0).sort((a, b) => b.score - a.score).slice(0, 5);
    return { data: scored, sources: scored.slice(0, 3).map(p => src('product', p.sku, p.name, `/catalogue/products/${p.sku}`, [p.sku, p.category].filter(Boolean).join(' · '))) };
  });

tool('get_product', 'One product by SKU: name, specification, material, status, compliance checks (food contact, PPWR, EUDR, EPR, PFAS/BPA, QC, tests, trace).',
  { sku: { type: 'string', description: 'Circle K SKU, e.g. CK-CUP-12' } },
  z.object({ sku: z.string().min(3).max(40) }),
  async (ctx, i) => {
    const sku = i.sku.toUpperCase();
    const p = await call(ctx, `/products/${encodeURIComponent(sku)}`);
    if (!p) return { data: { notFound: sku }, sources: [] };
    const checks = await call(ctx, `/products/${encodeURIComponent(sku)}/checks`);
    const c = Array.isArray(checks) ? checks : checks?.items || p.checks || [];
    return {
      data: { ...pick(p, ['sku', 'name', 'status', 'material', 'application', 'zoneId', 'categoryId']), specs: p.specs, sustainability: p.sustainability,
        checks: c.map(x => pick(x, ['type', 'label', 'status', 'statusLabel', 'detail', 'expiry', 'documentIds'])) },
      sources: [src('product', sku, p.name, `/catalogue/products/${sku}`, [sku, p.categoryLabel || p.material].filter(Boolean).join(' · '))],
    };
  });

tool('get_stock', 'Stock on hand and days of cover by product and market (Zeus warehouses and wholesalers). Status low/ok. Filter by SKU and/or market.',
  { sku: { type: 'string' }, market: { type: 'string', enum: MARKETS }, lowOnly: { type: 'boolean', description: 'Only lines with low or watch-level cover' } },
  z.object({ sku: z.string().max(40).optional(), market, lowOnly: z.boolean().optional() }),
  async (ctx, i) => {
    const r = await call(ctx, '/stock', { sku: i.sku?.toUpperCase(), market: i.market, pageSize: 100 });
    let lines = (r?.items || []).flatMap(p => (p.lines || []).map(l => ({ sku: l.sku, name: l.name, market: l.market, cases: l.cases, warehouseCases: l.warehouseCases, wholesalerCases: l.wholesalerCases, weeklyUsage: l.weeklyUsage, daysCover: l.daysCover, status: l.status })));
    if (i.market) lines = lines.filter(l => l.market === i.market);
    if (i.lowOnly) lines = lines.filter(l => l.status === 'low' || l.status === 'watch');
    lines.sort((a, b) => (a.daysCover ?? 999) - (b.daysCover ?? 999));
    const top = lines.slice(0, 25);
    return { data: top, sources: [src('stock', i.sku || 'stock', i.sku ? `Stock · ${i.sku.toUpperCase()}` : 'Stock and cover', `/supply-chain/stock${i.sku ? `?q=${encodeURIComponent(i.sku)}` : ''}`, 'Supply chain')] };
  });

tool('list_documents', 'Documents (certificates, declarations of compliance, test reports, specifications, artwork). Filter by keyword, SKU, and expiry window in days from today.',
  { q: { type: 'string' }, sku: { type: 'string' }, expiresWithinDays: { type: 'integer', minimum: 1, maximum: 730 } },
  z.object({ q: z.string().max(120).optional(), sku: z.string().max(40).optional(), expiresWithinDays: z.number().int().min(1).max(730).optional() }),
  async (ctx, i) => {
    const query = { q: i.q, sku: i.sku?.toUpperCase(), pageSize: 25, sort: i.expiresWithinDays ? 'expiryDate:asc' : undefined };
    if (i.expiresWithinDays) { query.expiresFrom = ctx.today; query.expiresTo = addDays(ctx.today, i.expiresWithinDays); }
    const r = await call(ctx, '/documents', query);
    const items = (r?.items || []).map(d => ({ id: d.id, name: d.name, type: d.typeName, version: d.version, skus: (d.skus || []).slice(0, 6), expiryDate: d.expiryDate, daysRemaining: d.daysRemaining, status: d.displayStatus }));
    return { data: { total: r?.total ?? items.length, items }, sources: items.slice(0, 6).map(d => src('document', d.id, d.name, `/documents/${d.id}`, [d.type, d.version, d.expiryDate && `Expires ${fd(d.expiryDate)}`].filter(Boolean).join(' · '))) };
  });

tool('list_shipments', 'Shipments from Zeus sites and warehouses to wholesalers: status, ETA, delay and reason. Filter delayed only, in transit, market.',
  { delayedOnly: { type: 'boolean', description: 'Only shipments currently delayed and not yet arrived' }, status: { type: 'string', enum: ['in_transit', 'booked', 'arrived', 'delivered'] }, market: { type: 'string', enum: MARKETS } },
  z.object({ delayedOnly: z.boolean().optional(), status: z.enum(['in_transit', 'booked', 'arrived', 'delivered']).optional(), market }),
  async (ctx, i) => {
    const r = await call(ctx, '/shipments', { delayed: i.delayedOnly ? 1 : undefined, status: i.status, market: i.market, pageSize: 20 });
    let items = (r?.items || []).map(s => pick(s, ['ref', 'status', 'mode', 'route', 'marketName', 'departed', 'eta', 'etaOriginal', 'arrived', 'delayed', 'delayDays', 'delayReason', 'cases']));
    if (i.delayedOnly && !i.status) items = items.filter(s => !['arrived', 'delivered'].includes(s.status));
    return { data: { total: i.delayedOnly && !i.status ? items.length : (r?.total ?? items.length), items }, sources: items.slice(0, 5).map(s => src('shipment', s.ref, s.ref, `/supply-chain/shipments/${s.ref}`, [s.route, s.eta && `ETA ${fd(s.eta)}`].filter(Boolean).join(' · '))) };
  });

tool('list_orders', 'Circle K orders placed with Zeus: status, wholesaler, market, dates. Filter by status or market.',
  { status: { type: 'string' }, market: { type: 'string', enum: MARKETS }, q: { type: 'string' } },
  z.object({ status: z.string().max(30).optional(), market, q: z.string().max(60).optional() }),
  async (ctx, i) => {
    const r = await call(ctx, '/orders', { status: i.status, market: i.market, q: i.q, pageSize: 15 });
    const items = (r?.items || []).map(o => pick(o, ['ref', 'status', 'wholesaler', 'marketName', 'orderDate', 'requestedDate', 'promisedDate', 'deliveredDate', 'cases', 'lines']));
    return { data: { total: r?.total ?? items.length, items }, sources: items.slice(0, 5).map(o => src('order', o.ref, o.ref, `/supply-chain/orders/${o.ref}`, [o.wholesaler, o.status].filter(Boolean).join(' · '))) };
  });

tool('trace', 'Zeus Trace: find the batches behind a batch code, material lot, shipment, order or complaint reference, with site, QC result and markets reached.',
  { code: { type: 'string', description: 'Batch code (e.g. B26-1165), lot, shipment, order or complaint ref' } },
  z.object({ code: z.string().min(3).max(40) }),
  async (ctx, i) => {
    const r = await call(ctx, '/trace/search', { q: i.code });
    const m = (r?.matches || []).map(x => ({ kind: x.kind, ref: x.ref, detail: x.detail, batches: x.batches.slice(0, 10).map(b => ({ batch: b.batch, sku: b.sku, product: b.productName, site: b.site, produced: b.produced, result: b.result, materialLot: b.materialLot, markets: (b.markets || []).map(mm => `${mm.name} (${mm.cases} cases)`), deliveredCases: b.deliveredCases })) }));
    const sources = m.flatMap(x => x.batches.slice(0, 4).map(b => src('batch', b.batch, `Batch ${b.batch}`, `/manufacturing/batches/${b.batch}`, `${b.sku} · Produced ${fd(b.produced)}`)));
    return { data: m, sources: sources.length ? sources : [src('trace', i.code, 'Traceability', `/manufacturing/traceability?q=${encodeURIComponent(i.code)}`)] };
  });

tool('get_regulations', 'Regulations that apply to Circle K packaging (PPWR, SUPD, EUDR, EPR, food contact, PFAS) with status, key dates and what Zeus does to comply. Pass a code for one regulation.',
  { code: { type: 'string', description: 'Regulation code, e.g. PPWR' } },
  z.object({ code: z.string().max(30).optional() }),
  async (ctx, i) => {
    if (i.code) {
      const r = await call(ctx, `/regulations/${encodeURIComponent(i.code.toUpperCase())}`);
      if (r) return { data: pick(r, ['code', 'shortName', 'name', 'statusLabel', 'whatRequires', 'whatMeans', 'howComplies', 'milestones']), sources: [src('regulation', r.code, r.shortName || r.name, `/compliance/regulations/${r.code}`, r.statusLabel)] };
    }
    const r = await call(ctx, '/regulations');
    const items = (r?.items || r || []).map(x => pick(x, ['code', 'shortName', 'statusLabel', 'nextMilestone', 'productsCompliant', 'productsTotal']));
    return { data: items, sources: [src('regulation', 'all', 'Regulatory overview', '/compliance', 'Compliance')] };
  });

tool('list_price_notices', 'Price change notices from Zeus: products affected, average change, effective date, status.',
  {}, z.object({}),
  async (ctx) => {
    const r = await call(ctx, '/price-notices', { pageSize: 10 });
    const items = (r?.items || []).map(n => pick(n, ['ref', 'title', 'reason', 'effective', 'status', 'products', 'avgChangePct', 'daysToEffective']));
    return { data: items, sources: items.slice(0, 4).map(n => src('price_notice', n.ref, `${n.ref} · ${n.title}`, `/commercial/notices?ref=${n.ref}`, `Effective ${fd(n.effective)}`)) };
  });

tool('list_complaints', 'Quality complaints and CAPA: reference, type, severity, status, product, batch, market.',
  { status: { type: 'string' }, market: { type: 'string', enum: MARKETS } },
  z.object({ status: z.string().max(30).optional(), market }),
  async (ctx, i) => {
    const r = await call(ctx, '/complaints', { status: i.status, market: i.market, pageSize: 15 });
    const items = (r?.items || []).map(c => pick(c, ['ref', 'typeLabel', 'severity', 'statusLabel', 'sku', 'productName', 'batchCode', 'marketName', 'raisedAt', 'ageDays', 'nextAction', 'owner']));
    return { data: { total: r?.total ?? items.length, items }, sources: items.slice(0, 5).map(c => src('complaint', c.ref, c.ref, `/complaints/${c.ref}`, [c.productName, c.statusLabel].filter(Boolean).join(' · '))) };
  });

tool('get_sustainability', 'Sustainability and PPWR position: recycled content, recyclability, CO2e, packaging weight and goals.',
  { range: { type: 'string', enum: RANGES } }, z.object({ range }),
  async (ctx, i) => {
    const r = await call(ctx, '/sustainability/overview', i);
    const data = r ? { period: r.period, kpis: (r.kpis || []).map(x => pick(x, ['key', 'name', 'value', 'unit', 'definition', 'tonnesChange', 'currentTonnes', 'priorTonnes', 'target', 'goal'])), goals: r.goals } : null;
    return { data, sources: [src('report', 'sustainability', 'Sustainability & PPWR', '/sustainability', 'Overview')] };
  });

const fd = d => d ? new Date(`${String(d).slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : null;
function addDays(d, n) { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); }

export const TOOLS = T;
export const toolByName = Object.fromEntries(T.map(t => [t.name, t]));

/** Tool definitions in the Claude Messages API format. */
export const claudeTools = () => T.map(t => ({
  name: t.name, description: t.description, eager_input_streaming: true,
  input_schema: { type: 'object', properties: t.properties, additionalProperties: false },
}));

/** Validate and run a tool. Returns { ok, data, sources } or { ok: false, error }. */
export async function runTool(ctx, name, input) {
  const t = toolByName[name];
  if (!t) return { ok: false, error: `Unknown tool ${name}` };
  const parsed = t.schema.safeParse(input || {});
  if (!parsed.success) return { ok: false, error: `Invalid input: ${parsed.error.issues.map(x => `${x.path.join('.')} ${x.message}`).join('; ')}` };
  try {
    const out = await t.run(ctx, parsed.data);
    const d = out.data;
    const rows = Array.isArray(d) ? d.length : Array.isArray(d?.items) ? d.items.length : d ? 1 : 0;
    ctx.lookups?.push({ name, params: parsed.data, rows });
    return { ok: true, ...out };
  } catch (e) {
    ctx.lookups?.push({ name, params: parsed.data, rows: 0, error: e instanceof ToolError ? e.message : 'failed' });
    if (e instanceof ToolError && /access/.test(e.message)) return { ok: false, error: e.message, restricted: true };
    return { ok: false, error: e instanceof ToolError ? e.message : 'The tool failed.' };
  }
}
