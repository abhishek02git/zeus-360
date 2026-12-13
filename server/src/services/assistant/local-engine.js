// Ask Zeus — built-in answer engine (used when no Claude API key is configured).
// Recognises the common questions, calls the same data tools as the Claude engine, and writes a short
// Markdown answer from the results. Never answers without a source; otherwise it says so and offers handoff.
import { runTool } from './tools.js';

const MARKET_WORDS = { ireland: 'IE', irish: 'IE', norway: 'NO', norwegian: 'NO', sweden: 'SE', swedish: 'SE', denmark: 'DK', danish: 'DK', poland: 'PL', polish: 'PL', baltic: 'BALT', baltics: 'BALT' };
const MARKET_NAMES = { IE: 'Ireland', NO: 'Norway', SE: 'Sweden', DK: 'Denmark', PL: 'Poland', BALT: 'the Baltics', OTHER: 'other markets' };
const CATEGORY_WORDS = { cup: 'cups', cups: 'cups', lid: 'lids', lids: 'lids', bowl: 'bowls', bowls: 'bowls', bag: 'bags', bags: 'bags', paper: 'papers', papers: 'papers', wrap: 'papers', pocket: 'pockets-trays', tray: 'pockets-trays', box: 'pockets-trays', cutlery: 'cutlery', fork: 'cutlery', stirrer: 'cutlery', straw: 'straws', straws: 'straws' };
const KPI_WORDS = [
  [/\botif\b|on[- ]time|delivery performance/, 'otif'], [/availab|line fill|fill rate/, 'availability'], [/quality accept|acceptance|defect/, 'quality'],
  [/compliance coverage|compliance rate|compliant products/, 'compliance'], [/spend|spent|cost us|how much did we/, 'spend'], [/co2|carbon|emission/, 'co2e'], [/weight|tonnage|tonnes/, 'weight'],
];
const RANGE_LABEL = { ytd: 'this year to date', '12m': 'the last 12 months', '90d': 'the last 90 days', '30d': 'the last 30 days', '6m': 'the last 6 months', prev_year: 'last year' };

function parse(q) {
  const s = q.toLowerCase();
  const sku = (q.match(/\bCK-[A-Z0-9-]+\b/i) || [])[0]?.toUpperCase();
  const code = (q.match(/\b(?:[ABC]\d{2}-\d{4}|SHP-\d{4}-\d{4}|ORD-\d{4}-\d{4}|CMP-\d{4}-\d{4}|[A-Z]{2,3}-\d{2}-\d{4})\b/i) || [])[0]?.toUpperCase();
  const market = Object.entries(MARKET_WORDS).find(([w]) => new RegExp(`\\b${w}\\b`).test(s))?.[1];
  const category = Object.entries(CATEGORY_WORDS).find(([w]) => new RegExp(`\\b${w}\\b`).test(s))?.[1];
  const range = /this year|ytd|year to date|so far this year/.test(s) ? 'ytd' : /last year|previous year|in 2025/.test(s) ? 'prev_year'
    : /last quarter|past quarter|90 days|3 months/.test(s) ? '90d' : /last month|30 days/.test(s) ? '30d' : /6 months|half year/.test(s) ? '6m' : undefined;
  const days = +(s.match(/(\d{1,3})\s*days?/) || [])[1] || (/next month/.test(s) ? 30 : /quarter/.test(s) ? 90 : /year/.test(s) ? 365 : undefined);
  return { s, sku, code, market, category, range, days };
}

const fmtDate = d => d ? new Date(`${String(d).slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '–';
const num = n => n == null ? '–' : Number(n).toLocaleString('en-GB');
const CHECK = { current: 'Valid', valid: 'Valid', expiring: 'Expiring soon', expired: 'Expired', review_required: 'Review required', missing: 'Missing', not_applicable: 'Not applicable', na: 'Not applicable', pending: 'Pending' };
const checkLabel = x => CHECK[x.status] || x.statusLabel || x.status;
const table = (cols, rows) => [`| ${cols.join(' | ')} |`, `| ${cols.map(() => '---').join(' | ')} |`, ...rows.map(r => `| ${r.map(c => String(c ?? '–').replace(/\|/g, '/')).join(' | ')} |`)].join('\n');

async function findSku(ctx, p, q) {
  if (p.sku) return p.sku;
  const r = await runTool(ctx, 'find_products', { q: q.replace(/\b(ireland|norway|sweden|denmark|poland|baltics?)\b/gi, ' ') });
  return r.ok && r.data.length ? r.data[0].sku : null;
}

const INTENTS = [
  // Trace by code
  { test: p => p.code && /trace|where|batch|went|go|lot|which batch/.test(p.s) || (p.code && /^[ABC]\d{2}-\d{4}$/.test(p.code)), run: async (ctx, p) => {
    const r = await runTool(ctx, 'trace', { code: p.code });
    if (!r.ok || !r.data.length) return null;
    const m = r.data[0]; const b = m.batches;
    if (!b.length) return { text: `${m.kind === 'order' ? 'Order' : 'Record'} ${m.ref} has no batch recorded yet.`, sources: r.sources };
    const head = m.kind === 'batch' && b.length === 1
      ? `Batch **${b[0].batch}** (${b[0].sku} ${b[0].product}) was made at ${b[0].site?.replace(/ ·.*$/, '')} on ${fmtDate(b[0].produced)}. QC result: **${b[0].result.replace('_', ' ')}**. It reached ${b[0].markets.length ? b[0].markets.join(', ') : 'no market yet'}, ${num(b[0].deliveredCases)} cases in total.`
      : `${m.kind === 'material_lot' ? 'Material lot' : m.kind[0].toUpperCase() + m.kind.slice(1)} **${m.ref}**${m.detail ? ` (${m.detail})` : ''} traces to ${b.length} batch${b.length > 1 ? 'es' : ''}.`;
    const tbl = b.length > 1 ? `\n\n${table(['Batch', 'Product', 'Produced', 'QC', 'Markets'], b.slice(0, 8).map(x => [x.batch, x.sku, fmtDate(x.produced), x.result.replace('_', ' '), x.markets.map(mm => mm.replace(/ \(.*\)/, '')).join(', ') || '–']))}` : '';
    return { text: head + tbl, sources: r.sources, followUps: ['Show batches needing attention', `Raise a complaint about ${b[0].batch}`] };
  } },
  // Expiring documents / certificates
  { test: p => /expir|renew|due to lapse|run out/.test(p.s) && /cert|document|doc|declaration|report|fsc|brc/.test(p.s), run: async (ctx, p) => {
    const days = p.days || 90;
    const r = await runTool(ctx, 'list_documents', { expiresWithinDays: days, q: /cert/.test(p.s) && !/document/.test(p.s) ? undefined : undefined, sku: p.sku });
    if (!r.ok) return null;
    const items = r.data.items;
    if (!items.length) return { text: `No documents expire in the next ${days} days.`, sources: [{ type: 'document', id: 'all', title: 'Document centre', link: '/documents', subtitle: null }] };
    return { text: `**${r.data.total}** document${r.data.total > 1 ? 's' : ''} expire in the next ${days} days. Zeus renews certificates before expiry; the first is ${items[0].name}, on ${fmtDate(items[0].expiryDate)}.\n\n${table(['Document', 'Expires', 'Days left'], items.slice(0, 8).map(d => [`[${d.name}](/documents/${d.id})`, fmtDate(d.expiryDate), d.daysRemaining]))}`,
      sources: r.sources, followUps: ['Which products does the FSC certificate cover?', 'Download the compliance pack'] };
  } },
  // Stock cover
  { test: p => /stock|cover|run out|days of|inventory|on hand/.test(p.s), run: async (ctx, p, q) => {
    const sku = await findSku(ctx, p, q);
    const r = await runTool(ctx, 'get_stock', { sku: sku || undefined, market: p.market, lowOnly: !sku });
    if (!r.ok) return null;
    if (!r.data.length) return { text: sku ? `No stock is recorded for ${sku}${p.market ? ` in ${MARKET_NAMES[p.market]}` : ''}.` : `No product is low on cover${p.market ? ` in ${MARKET_NAMES[p.market]}` : ''}.`, sources: r.sources };
    if (sku && r.data.length === 1) {
      const l = r.data[0];
      return { text: `**${l.sku} ${l.name}** in ${MARKET_NAMES[l.market]}: **${num(l.cases)} cases**, about **${l.daysCover} days of cover** at ${num(l.weeklyUsage)} cases a week${l.status === 'low' ? ' — this is below the safe level' : l.status === 'watch' ? ' — worth watching' : ''}. ${num(l.wholesalerCases)} cases are at the wholesaler and ${num(l.warehouseCases)} at the Zeus warehouse.`,
        sources: r.sources, followUps: [`Is a shipment of ${l.sku} on the way?`, `Order ${l.sku}`] };
    }
    return { text: `${sku ? `Stock of ${sku} by market` : `Products with low cover${p.market ? ` in ${MARKET_NAMES[p.market]}` : ''}`}, lowest cover first:\n\n${table(['Product', 'Market', 'Cases', 'Days of cover'], r.data.slice(0, 10).map(l => [`${l.sku} ${l.name}`, MARKET_NAMES[l.market] || l.market, num(l.cases), l.daysCover]))}`,
      sources: r.sources, followUps: ['Show delayed shipments'] };
  } },
  // Orders due / open orders
  { test: p => /\border(s)?\b/.test(p.s) && !/\b(re)?order (ck-|more)/.test(p.s), run: async (ctx, p) => {
    const r = await runTool(ctx, 'list_orders', { market: p.market });
    if (!r.ok) return null;
    const open = r.data.items.filter(o => !['delivered', 'closed', 'cancelled', 'rejected'].includes(o.status));
    const week = /this week|next 7 days|due soon|due/.test(p.s);
    const end = new Date(Date.parse(`${ctx.today}T00:00:00Z`) + 7 * 864e5).toISOString().slice(0, 10);
    const due = o => o.promisedDate || o.requestedDate;
    const list = week ? open.filter(o => due(o) && due(o) <= end) : open;
    const label = week ? 'due in the next 7 days' : 'open';
    if (!list.length) return { text: `No orders are ${label}${p.market ? ` for ${MARKET_NAMES[p.market]}` : ''}.`, sources: [{ type: 'order', id: 'all', title: 'Orders', link: '/supply-chain/orders', subtitle: null }] };
    return { text: `**${list.length}** order${list.length > 1 ? 's are' : ' is'} ${label}${p.market ? ` for ${MARKET_NAMES[p.market]}` : ''}.\n\n${table(['Order', 'Wholesaler', 'Due', 'Status'], list.slice(0, 8).map(o => [`[${o.ref}](/supply-chain/orders/${o.ref})`, o.wholesaler, fmtDate(due(o)), String(o.status).replace(/_/g, ' ')]))}`,
      sources: list.slice(0, 5).map(o => ({ type: 'order', id: o.ref, title: o.ref, link: `/supply-chain/orders/${o.ref}`, subtitle: [o.wholesaler, `Due ${fmtDate(due(o))}`].join(' · ') })), followUps: ['Show delayed shipments', "What's our OTIF this year?"] };
  } },
  // Compliance of a product
  { test: p => /complian|ppwr|eudr|food contact|pfas|bpa|epr|certified|declaration/.test(p.s) && (p.sku || /\b(cup|lid|bowl|bag|straw|fork|spoon|knife|stirrer|tray|box|pocket|paper|sleeve)s?\b/.test(p.s)), run: async (ctx, p, q) => {
    const sku = await findSku(ctx, p, q);
    if (!sku) return null;
    const r = await runTool(ctx, 'get_product', { sku });
    if (!r.ok || r.data.notFound) return null;
    const c = r.data.checks || [];
    const focus = /ppwr/.test(p.s) ? 'ppwr' : /eudr/.test(p.s) ? 'eudr' : /food/.test(p.s) ? 'food_contact_doc' : /pfas|bpa/.test(p.s) ? 'pfas_bpa' : /epr/.test(p.s) ? 'epr' : null;
    const f = focus && c.find(x => x.type === focus);
    const bad = c.filter(x => !/ok|compliant|complete|current|pass|valid|green|not_applicable|na/i.test(`${x.status}`));
    const lead = f ? `**${r.data.sku} ${r.data.name}** — ${f.label || focus.toUpperCase()}: **${checkLabel(f)}**${f.detail ? `. ${f.detail}` : ''}.`
      : `**${r.data.sku} ${r.data.name}**: ${c.length - bad.length} of ${c.length} compliance checks are in order${bad.length ? `; needs attention: ${bad.map(x => x.label || x.type).join(', ')}` : ''}.`;
    return { text: `${lead}\n\n${table(['Check', 'Status'], c.map(x => [x.label || x.type, checkLabel(x)]))}`, sources: r.sources, followUps: [`Show documents for ${r.data.sku}`, 'What does PPWR require?'] };
  } },
  // Delayed shipments
  { test: p => /delay|late|shipment|in transit|eta|arriv/.test(p.s), run: async (ctx, p) => {
    const delayed = /delay|late/.test(p.s) || !/in transit/.test(p.s);
    const r = await runTool(ctx, 'list_shipments', { delayedOnly: delayed, status: delayed ? undefined : 'in_transit', market: p.market });
    if (!r.ok) return null;
    const it = r.data.items;
    if (!it.length) return { text: delayed ? 'No shipment is delayed right now.' : 'No shipment is in transit.', sources: [{ type: 'shipment', id: 'all', title: 'Shipments', link: '/supply-chain/shipments', subtitle: null }] };
    return { text: `**${r.data.total}** shipment${r.data.total > 1 ? 's are' : ' is'} ${delayed ? 'delayed' : 'in transit'}${p.market ? ` for ${MARKET_NAMES[p.market]}` : ''}.\n\n${table(['Shipment', 'Route', 'ETA', delayed ? 'Delay' : 'Cases'], it.slice(0, 8).map(s => [s.ref, s.route, fmtDate(s.eta), delayed ? `${s.delayDays} d${s.delayReason ? ` · ${s.delayReason}` : ''}` : num(s.cases)]))}`,
      sources: r.sources, followUps: ['Which products are low on stock?'] };
  } },
  // Price changes
  { test: p => /price|increase|notice|cost change/.test(p.s) && !/spend|spent/.test(p.s), run: async (ctx) => {
    const r = await runTool(ctx, 'list_price_notices', {});
    if (!r.ok) return null;
    const open = r.data.filter(n => !['withdrawn', 'effective', 'closed'].includes(n.status));
    const list = (open.length ? open : r.data).slice(0, 5);
    if (!list.length) return { text: 'There are no price notices.', sources: r.sources };
    const n = list.sort((a, b) => String(a.effective).localeCompare(String(b.effective)))[0];
    return { text: `The next price change is **${n.ref} — ${n.title}**, effective **${fmtDate(n.effective)}** (${n.daysToEffective} days), average **${n.avgChangePct > 0 ? '+' : ''}${n.avgChangePct}%** on ${n.products} products. ${n.reason || ''}\n\n${table(['Notice', 'Effective', 'Products', 'Avg change', 'Status'], list.map(x => [x.ref, fmtDate(x.effective), x.products, `${x.avgChangePct > 0 ? '+' : ''}${x.avgChangePct}%`, x.status]))}`,
      sources: r.sources, followUps: ['What did we spend in the last 12 months?'] };
  } },
  // Complaints
  { test: p => /complaint|capa|issue raised/.test(p.s), run: async (ctx, p) => {
    const r = await runTool(ctx, 'list_complaints', { market: p.market });
    if (!r.ok) return null;
    const it = r.data.items;
    if (!it.length) return { text: 'There are no open complaints.', sources: [{ type: 'complaint', id: 'all', title: 'Complaints & CAPA', link: '/complaints', subtitle: null }] };
    return { text: `**${r.data.total}** complaint${r.data.total > 1 ? 's are' : ' is'} open.\n\n${table(['Ref', 'Product', 'Severity', 'Status', 'Next step'], it.slice(0, 8).map(c => [c.ref, c.productName, c.severity, c.statusLabel, c.nextAction]))}`, sources: r.sources, followUps: ['Show batches needing attention'] };
  } },
  // Regulations
  { test: p => /ppwr|supd|eudr|regulation|law|legislat|directive|require/.test(p.s), run: async (ctx, p) => {
    const code = (p.s.match(/\b(ppwr|supd|eudr|epr)\b/) || [])[1];
    const r = await runTool(ctx, 'get_regulations', { code: code?.toUpperCase() });
    if (!r.ok) return null;
    if (!Array.isArray(r.data)) {
      const g = r.data; const next = (g.milestones || []).find(m => m.status !== 'done');
      return { text: `**${g.name}** — status: **${g.statusLabel}**.\n\n${g.whatRequires || ''}\n\n**How Zeus complies:** ${g.howComplies || '–'}${next ? `\n\nNext milestone: ${next.title}, ${next.dueLabel || fmtDate(next.due)}.` : ''}`, sources: r.sources, followUps: ['Which products are not yet PPWR compliant?'] };
    }
    return { text: `Regulations tracked for Circle K packaging:\n\n${table(['Regulation', 'Status', 'Next milestone'], r.data.map(x => [x.shortName, x.statusLabel, x.nextMilestone ? `${x.nextMilestone.title} · ${x.nextMilestone.dueLabel}` : '–']))}`, sources: r.sources };
  } },
  // Sustainability
  { test: p => /sustainab|recycl|fsc|fibre|co2|carbon|footprint/.test(p.s) && !/spend/.test(p.s), run: async (ctx, p) => {
    const r = await runTool(ctx, 'get_sustainability', { range: p.range });
    if (!r.ok || !r.data) return null;
    const k = r.data.kpis;
    return { text: `Sustainability position for ${RANGE_LABEL[p.range || '12m']}:\n\n${table(['Measure', 'Value'], k.map(x => [x.name, x.value == null ? '–' : `${x.value > 0 && /reduction|change/i.test(x.name) ? '+' : ''}${Number(x.value).toFixed(1)}${x.unit === '%' ? '%' : ` ${x.unit || ''}`}`]))}`, sources: r.sources };
  } },
  // KPIs (incl. spend)
  { test: p => KPI_WORDS.some(([re]) => re.test(p.s)) || /kpi|performance|how are we doing|scorecard/.test(p.s), run: async (ctx, p) => {
    const r = await runTool(ctx, 'get_kpis', { market: p.market, category: p.category, range: p.range });
    if (!r.ok) return null;
    const want = KPI_WORDS.filter(([re]) => re.test(p.s)).map(([, m]) => m);
    const ks = want.length ? r.data.filter(k => want.includes(k.metric)) : r.data;
    if (!ks.length) return null;
    const scope = [p.category && `${p.category.replace('-', ', ')}`, p.market && MARKET_NAMES[p.market]].filter(Boolean).join(', ');
    const when = RANGE_LABEL[p.range || '12m'];
    if (ks.length === 1) {
      const k = ks[0];
      const name = k.metric === 'spend' ? 'Spend' : k.name;
      return { text: `${name}${scope ? ` (${scope})` : ''} for ${when}: **${k.formatted}**${k.deltaFormatted ? `, ${k.deltaFormatted} on the same period a year earlier` : ''}${k.targetFormatted ? `. Target ${k.targetFormatted}` : ''}.\n\n${k.definition || ''}`,
        sources: r.sources, followUps: [k.metric === 'spend' ? 'When is the next price change?' : 'Show delayed shipments', 'How are we doing overall?'] };
    }
    return { text: `Performance${scope ? ` for ${scope}` : ''}, ${when}:\n\n${table(['Measure', 'Value', 'Change', 'Target'], ks.map(k => [k.name, k.formatted, k.deltaFormatted || '–', k.targetFormatted || '–']))}`, sources: r.sources };
  } },
];

const SENSITIVE = /contract terms|terminat|legal action|lawsuit|liabilit|compensat|discount|negotiat|cancel the agreement|personal data|salary|password|injur|safety incident|other customer/;
const INTENT_NAMES = ['trace', 'documents expiring', 'stock cover', 'orders', 'product compliance', 'shipments', 'price notices', 'complaints', 'regulations', 'sustainability', 'kpis'];

/** Answer a question. Returns { text, sources, followUps, unanswered?, handoffSuggested? }. */
export async function localAnswer(ctx, question) {
  const p = parse(question);
  if (SENSITIVE.test(p.s)) { ctx.matchedPattern = 'sensitive'; return { outcome: 'sensitive', text: '', sources: [] }; }
  for (const [i, it] of INTENTS.entries()) {
    if (!it.test(p)) continue;
    const before = ctx.lookups?.length || 0;
    const a = await it.run(ctx, p, question);
    ctx.matchedPattern = INTENT_NAMES[i];
    if (a) return { followUps: [], outcome: 'answered', ...a };
    if ((ctx.lookups || []).slice(before).some(l => /access/.test(l.error || ''))) return { outcome: 'restricted', restriction: 'commercial', text: '', sources: [] };
    if (INTENT_NAMES[i] === 'kpis' && KPI_WORDS.find(([re]) => re.test(p.s))?.[1] === 'spend') return { outcome: 'restricted', restriction: 'commercial', text: '', sources: [] };
  }
  ctx.matchedPattern = 'search fallback';
  // Fallback: search the portal and point at the best matches.
  const r = await runTool(ctx, 'search_portal', { q: question.replace(/[?!.]/g, '').slice(0, 120) });
  if (r.ok && r.data.length) {
    return { outcome: 'no_answer', text: '', sources: r.sources.slice(0, 3), followUps: [] };
  }
  return { outcome: 'no_answer', text: '', sources: [], followUps: [] };
}
