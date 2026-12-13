// Reports & QBR seed (plan §6.9; spec 4.13): Q1–Q3 2026 QBR packs (published, snapshots computed from the live rows),
// Q4 2026 QBR draft, Monthly Performance Pack – November 2026 (published), actions, acknowledgements, section comments.
// Commentary is written from the computed numbers, so it always agrees with the snapshot. Tolerates missing data.
import { insert, run, get } from '../../src/db.js';
import { RTYPES, SECTION_TITLES, COMMERCIAL_SECTIONS, NO_COMMENTARY_NEEDED, computeSection } from '../../src/services/reports/compute.js';

const f1 = v => v == null ? 'n/a' : (Math.round(v * 10) / 10).toLocaleString('en-GB', { maximumFractionDigits: 1 });
const f0 = v => v == null ? 'n/a' : Math.round(v).toLocaleString('en-GB');
const eur = v => v == null ? 'n/a' : v >= 1e6 ? `€${(v / 1e6).toFixed(2)}M` : `€${Math.round(v / 1000).toLocaleString('en-GB')}k`;
const sgn = v => v == null ? 'n/a' : `${v > 0 ? '+' : v < 0 ? '−' : ''}${f1(Math.abs(v))}`;

function commentary(kind, d, label) {
  const k = d?.kpis || {};
  switch (kind) {
    case 'exec_summary': {
      const sc = Object.fromEntries((d.scorecard || []).map(s => [s.metric, s]));
      const miss = (d.scorecard || []).filter(s => s.rag === 'red' || s.rag === 'amber').map(s => s.name);
      return `${label} ${miss.length ? 'delivered solid service with some measures to watch' : 'was a steady quarter'} for the Circle K packaging programme. OTIF closed at ${f1(sc.otif?.value)}% against the 98.5% service level and stock availability at ${f1(sc.availability?.value)}%. `
        + `Quality acceptance was ${f1(sc.quality?.value)}% and compliance coverage stands at ${f1(sc.compliance?.value)}% of required documents. `
        + (miss.length ? `Measures to watch: ${miss.join(', ')} — actions are listed in the Actions section.` : 'All service-level measures were on or above target.');
    }
    case 'supply': return `We delivered ${f0(k.ordersDelivered)} wholesaler orders (${f0(k.units)} units) in ${label}. OTIF was ${f1(k.otif)}% with ${f0(k.lateOrders)} late and ${f0(k.shortOrders)} short orders; each exception is listed below with its cause. `
      + `Average order-to-delivery lead time was ${f1(k.leadTimeDays)} days. DC stock is held at 8–12 weeks of cover to absorb sea-freight variability.`;
    case 'quality': return `${f0(k.batches)} batches were produced across the three partner sites with an average defect rate of ${f0(k.defectPpm)} ppm (limit 250 ppm). `
      + `Quality acceptance was ${f1(k.acceptance)}%. ${k.onHold || k.rejected ? `${f0(k.onHold)} batch(es) were placed on hold and ${f0(k.rejected)} rejected at release; none reached stores.` : 'No batch was held or rejected.'} `
      + `Laboratory test pass rate was ${f1(k.testPassRate)}%.`;
    case 'complaints': return `${f0(k.raised)} complaints were raised in ${label} (${f1(k.perMillion)} per million units against a 3.0 target) and ${f0(k.closed)} were closed. `
      + `${f0(k.open)} remain open at period end. Root causes and preventive actions are tracked in Complaints & CAPA.`;
    case 'compliance': return `Compliance coverage is ${f1(k.coveragePct)}% (${f0(k.inPlace)} of ${f0(k.required)} required documents approved and current). `
      + `${f0(k.updates)} regulatory update(s) were published in the period; ${f0(k.expiring90)} document(s) expire in the next 90 days and renewals are in hand with the sites.`;
    case 'sustainability': return `Packaging supplied totalled ${f1(k.tonnes)} t (${sgn(k.tonnesChangePct)}% ${d.comparisonLabel}) with ${f1(k.tco2e)} tCO₂e (${sgn(k.tco2eChangePct)}%). `
      + `Recycled content in plastics is ${f1(k.recycledContent)}%, recyclability ${f1(k.recyclability)}% by weight and certified fibre ${f1(k.certifiedFibre)}%. Lightweighting of the hot-cup range continues to drive the reduction.`;
    case 'commercial': return `Spend in the period was ${eur(k.spend)} (${sgn(k.spendChangePct)}% vs the same period last year), reflecting lower volumes and the agreed 2026 price reductions. `
      + `Cumulative savings delivered under the programme stand at ${eur(k.savingsDelivered)}.`;
    case 'innovation': return `${f0(k.active)} NPD projects are active, ${f0(k.launched)} launched in the period and ${f0(k.decisionsNeeded)} gate decision(s) await Circle K. `
      + 'Priority for next quarter: fibre-based lid feasibility and the rPET dome-lid development samples.';
    case 'actions': return `${f0(k.open)} actions are open (${f0(k.overdue)} overdue) and ${f0(k.done)} were completed since the last review.`;
    case 'epr': return 'EPR material data by market for the reporting year, prepared from units delivered and unit weights.';
    default: return null;
  }
}

const HIGHLIGHTS = {
  exec_summary: ['Service levels held through the quarter', 'Lightweighted 12oz cup in all markets', 'rPET dome lid rolled out'],
  sustainability: ['Hot-cup lightweighting delivering material reduction', 'rPET share in lids and cold cups rising'],
};

function makeReport(ctx, { title, rtype, from, to, label, status, publishedAt, createdAt, ack, markets = null }) {
  const U = ctx.userIds || {};
  const id = insert('reports', { title, rtype, period_from: from, period_to: to, period_label: label, markets: markets ? JSON.stringify(markets) : null,
    comparison: rtype === 'qbr' ? 'last_year' : 'previous', status, created_by: U.conor || null, published_by: status === 'published' ? U.conor || null : null,
    published_at: status === 'published' ? publishedAt : null, acknowledged_by: ack ? U.clara || null : null, acknowledged_at: ack?.at || null, ack_note: ack?.note || null,
    created_at: createdAt, updated_at: publishedAt || createdAt });
  const period = { from, to, markets, comparison: rtype === 'qbr' ? 'last_year' : 'previous', periodLabel: label };
  const sids = {};
  RTYPES[rtype].sections.forEach((kind, i) => {
    const data = computeSection(kind, period);
    const draftQ4 = status === 'draft';
    const text = draftQ4 && !['exec_summary', 'supply'].includes(kind) ? null : commentary(kind, data, label);
    sids[kind] = insert('report_sections', { report_id: id, kind, title: SECTION_TITLES[kind], sort: i + 1, included: 1, commercial: COMMERCIAL_SECTIONS.has(kind) ? 1 : 0,
      highlights: HIGHLIGHTS[kind] && !draftQ4 ? JSON.stringify(HIGHLIGHTS[kind]) : null, commentary: text, no_commentary: NO_COMMENTARY_NEEDED.has(kind) ? 1 : 0,
      data_json: status === 'published' ? JSON.stringify({ ...data, computedAt: publishedAt }) : null });
  });
  insert('events', { entity: 'report', entity_id: id, kind: 'status', to_status: 'draft', comment: 'Report created', user_id: U.conor || null, created_at: createdAt });
  if (status === 'published') {
    insert('events', { entity: 'report', entity_id: id, kind: 'status', from_status: 'draft', to_status: 'in_review', user_id: U.marta || U.conor || null, created_at: createdAt.replace(/T.*/, 'T15:00:00Z') });
    insert('events', { entity: 'report', entity_id: id, kind: 'status', from_status: 'in_review', to_status: 'published', user_id: U.conor || null, created_at: publishedAt });
    if (ack) insert('events', { entity: 'report', entity_id: id, kind: 'note', comment: `Acknowledged: ${ack.note}`, user_id: U.clara || null, created_at: ack.at });
  }
  return { id, sids };
}

export async function generate(ctx) {
  const U = ctx.userIds || {};
  if (!get("SELECT 1 AS x FROM settings WHERE key = 'qbr.next_date'")) insert('settings', { key: 'qbr.next_date', value: '2027-01-21', updated_at: `${ctx.asAt || '2026-12-15'}T06:00:00Z` });

  // Actions raised at the reviews (RPT-004). Overdue is derived from due < as-at.
  const A = (rep, action, owner, ownerText, due, status, doneAt = null) => insert('report_actions', { report_id: rep.id, action, owner_id: owner || null, owner_text: owner ? null : ownerText,
    due, status, done_at: doneAt, created_by: U.conor || null });
  const q1 = makeReport(ctx, { title: 'QBR Pack – Q1 2026', rtype: 'qbr', from: '2026-01-01', to: '2026-03-31', label: 'Q1 2026', status: 'published',
    createdAt: '2026-04-08T09:00:00Z', publishedAt: '2026-04-21T10:00:00Z', ack: { at: '2026-04-24T13:20:00Z', note: 'Reviewed in the Q1 QBR meeting in Dublin. Agreed actions recorded.' } });
  A(q1, 'Share the 2026 lightweighting roadmap for hot cups with category team', U.conor, null, '2026-05-15', 'done', '2026-05-12T10:00:00Z');
  A(q1, 'Confirm store list for the reusable-cup pilot (Ireland)', U.aoife, 'Circle K Ireland ops', '2026-06-30', 'done', '2026-06-25T09:00:00Z');
  const q2 = makeReport(ctx, { title: 'QBR Pack – Q2 2026', rtype: 'qbr', from: '2026-04-01', to: '2026-06-30', label: 'Q2 2026', status: 'published',
    createdAt: '2026-07-07T09:00:00Z', publishedAt: '2026-07-21T10:00:00Z', ack: { at: '2026-07-23T15:05:00Z', note: 'Thanks — good summer availability. Please follow up on the cold-cup lead times.' } });
  A(q2, 'Reduce cold-cup lead time from Site B to 18 days before peak', U.conor, null, '2026-08-31', 'done', '2026-08-20T09:00:00Z');
  A(q2, 'Provide EPR fee forecast 2027 by market', U.marta, null, '2026-11-30', 'in_progress');
  const q3 = makeReport(ctx, { title: 'QBR Pack – Q3 2026', rtype: 'qbr', from: '2026-07-01', to: '2026-09-30', label: 'Q3 2026', status: 'published',
    createdAt: '2026-10-06T09:00:00Z', publishedAt: '2026-10-21T10:00:00Z', ack: { at: '2026-10-22T11:40:00Z', note: 'Acknowledged. PPWR readiness plan to be presented in Q4.' } });
  A(q3, 'Present PPWR readiness plan and recyclability evidence per SKU', U.marta, null, '2026-12-10', 'in_progress');
  A(q3, 'Agree trial stores and success measures for the mono-material hot food bag', U.clara, null, '2026-12-05', 'open');
  A(q3, 'Review price notice for 2027 board cost changes', U.clara, null, '2027-01-15', 'open');
  A(q3, 'Renew FSC chain-of-custody certificate for Site A before expiry', U.marta, null, '2027-01-15', 'in_progress');
  makeReport(ctx, { title: 'QBR Pack – Q4 2026', rtype: 'qbr', from: '2026-10-01', to: '2026-12-31', label: 'Q4 2026', status: 'draft', createdAt: '2026-12-10T09:00:00Z' });
  makeReport(ctx, { title: 'Monthly Performance Pack – November 2026', rtype: 'monthly', from: '2026-11-01', to: '2026-11-30', label: 'November 2026', status: 'published',
    createdAt: '2026-12-03T08:00:00Z', publishedAt: '2026-12-04T09:30:00Z' });

  // A few section comments (RPT-013).
  const C = (rep, kind, user, body, at) => user && rep.sids[kind] && insert('comments', { entity: 'report_section', entity_id: rep.sids[kind], user_id: user, body, created_at: at });
  C(q3, 'supply', U.clara, 'Can we see the short-shipped orders split by wholesaler next time?', '2026-10-22T11:30:00Z');
  C(q3, 'supply', U.conor, 'Yes — we will add a wholesaler column to the exceptions table from the Q4 pack.', '2026-10-22T14:10:00Z');
  C(q3, 'sustainability', U.sanna, 'Please confirm the recycled-content basis (plastics only) in the appendix.', '2026-10-23T09:15:00Z');
  C(q2, 'complaints', U.clara, 'Lid-fit complaints look resolved — thanks for the quick CAPA.', '2026-07-23T15:00:00Z');
}
