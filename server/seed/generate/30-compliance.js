// Compliance & sustainability: regulations + milestones, product–regulation status, regulatory updates,
// EPR schemes and data (from delivered units × unit weight), initiatives (from PRIOR_WEIGHT / PRIOR_RECYCLED × units), credentials.
import { tx, all, get } from '../../src/db.js';
import * as H from './_helpers.js';

const GROUP_LABELS = { paper_board: 'Paper & Board', plastic: 'Plastic (PP/PET/rPET)', compostable: 'Compostable (D2E)', wood: 'Wood', other: 'Other (Foil, etc.)' };
const ALL_MKTS = ['IE', 'NO', 'SE', 'DK', 'PL', 'BALT', 'OTHER'];

export async function generate(ctx) {
  const R = ctx.rand.fork(30);
  tx(() => {
    const regs = regulations(ctx);
    productRegulations(ctx, regs);
    regUpdates(ctx, regs);
    epr(ctx, R);
    initiatives(ctx);
    credentials(ctx);
  });
}

// Delivered units per product in [from, to] (optionally by market / by delivery month)
export function deliveredUnits(from, to) {
  return all(`SELECT l.product_id, o.market_code, substr(o.delivered_date, 1, 7) AS month, SUM(l.cases_delivered * p.case_qty) AS units
    FROM order_lines l JOIN orders o ON o.id = l.order_id JOIN products p ON p.id = l.product_id
    WHERE o.status IN ('delivered','closed') AND o.delivered_date BETWEEN ? AND ? GROUP BY 1, 2, 3`, from, to);
}
const rolling12 = ctx => [H.addDays(ctx.asAt, -364), ctx.asAt];

function regulations(ctx) {
  const U = ctx.userIds; const at = H.ts('2026-11-28', 10);
  const defs = [
    { code: 'PPWR', short_name: 'PPWR', name: 'Packaging and Packaging Waste Regulation', reference: 'Regulation (EU) 2025/40', reference_url: 'https://eur-lex.europa.eu/eli/reg/2025/40/oj',
      status: 'compliant', status_label: 'Compliant', scope: 'All packaging placed on the EU market (EEA alignment for Norway)',
      what_requires: 'Packaging must be designed for recycling (performance grades A–C from 2030), minimised in weight and volume, meet minimum recycled content for plastic packaging from 2030, carry harmonised sorting labels, and food-contact packaging must not exceed PFAS limits from 12 Aug 2026.',
      what_means: 'Every Circle K packaging item needs a PPWR assessment: recyclability grade, minimisation evidence and, for plastics, a recycled-content plan. Items that are not recyclable today (foil-lined hot food bags) need a redesign before the 2030 recyclability stage.',
      how_complies: 'Zeus assesses each SKU against the design-for-recycling criteria, holds a PPWR Compliance Assessment per product, and runs the lightweighting and rPET programmes that move the range towards the 2030 targets.',
      evidence_note: 'PPWR Compliance Assessment and Recyclability Assessment per product (Document Centre, PPWR Documentation).',
      milestones: [['2025-02-11', 'Feb 2025', 'Entry into force', 'Regulation (EU) 2025/40 published and in force.', 'done'],
        ['2026-08-12', 'Aug 2026', 'General application', 'Most obligations apply, including PFAS limits for food-contact packaging and the declaration of conformity.', 'done'],
        ['2028-08-12', 'Aug 2028', 'Harmonised labelling', 'Harmonised material-composition labels on packaging (implementing act dependent).', 'upcoming'],
        ['2030-01-01', 'Jan 2030', 'Design-for-recycling grades and recycled content', 'Packaging must reach recyclability grade C or better; minimum recycled content for plastic packaging (30% contact-sensitive PET).', 'on_track']] },
    { code: 'EUDR', short_name: 'EUDR', name: 'EU Deforestation Regulation', reference: 'Regulation (EU) 2023/1115', reference_url: 'https://eur-lex.europa.eu/eli/reg/2023/1115/oj',
      status: 'compliant_where_applicable', status_label: 'Compliant (where applicable)', scope: 'Wood- and paper-based products (relevant commodities in Annex I)',
      what_requires: 'Operators placing wood-derived products (including paper and board packaging used to ship goods, and wooden cutlery) on the EU market must carry out due diligence and file a due-diligence statement with geolocation of the harvest plots.',
      what_means: 'Paper cups, bags, papers and wooden cutlery in the Circle K range are in scope; plastics and bagasse are not. Circle K relies on Zeus as the operator for these items.',
      how_complies: 'Zeus collects geolocation and legality evidence from fibre suppliers (FSC/PEFC chain of custody) and files due-diligence statements per shipment lot.',
      evidence_note: 'EUDR Due-Diligence Statement per in-scope product (Document Centre, EUDR & Sourcing).',
      milestones: [['2025-12-30', 'Dec 2025', 'Original application date (large operators)', 'Postponed by the 2025 amendment.', 'done'],
        ['2026-12-30', 'Dec 2026', 'Application for large and medium operators', 'Due-diligence statements required for in-scope products placed on the market.', 'on_track'],
        ['2027-03-31', 'Q1 2027', 'Implementation review and simplification', 'Commission review of the information system and simplified declarations (see update, Q1 2027).', 'upcoming'],
        ['2027-06-30', 'Jun 2027', 'Application for micro and small operators', 'Obligations extend to micro and small enterprises.', 'upcoming']] },
    { code: 'EPR', short_name: 'EPR', name: 'Extended Producer Responsibility (packaging)', reference: 'National packaging EPR schemes', reference_url: null,
      status: 'registered', status_label: 'Registered & reporting', scope: 'All packaging placed on each market (all markets)',
      what_requires: 'The producer (the party placing packaging on the national market) registers with the national scheme, reports tonnage by material, and pays fees, increasingly modulated by recyclability.',
      what_means: 'Circle K is the obligated party in each market. Zeus provides the tonnage by material and country from delivered volumes so Circle K can file its returns.',
      how_complies: 'Zeus calculates units and weight placed on the market per scheme and period from delivered orders and product weights, and publishes the EPR Material Data per product.',
      evidence_note: 'EPR Material Data per product and market (Document Centre, EPR by Country); EPR data export by period.',
      milestones: [['2027-01-10', 'Jan 2027', 'Quarterly return Q4 2026 – DK', 'Denmark quarterly packaging return.', 'upcoming'],
        ['2027-01-01', 'Jan 2027', 'Recyclability-modulated fees (IE, DK, SE)', 'Updated fee rates with eco-modulation take effect.', 'upcoming'],
        ['2027-03-15', 'Mar 2027', 'Annual return 2026 – PL', 'Poland annual packaging report in the national register.', 'upcoming'],
        ['2027-03-31', 'Mar 2027', 'Annual returns 2026 – SE, NO, EE, LT', 'Annual packaging returns for 2026.', 'upcoming']] },
    { code: 'FOOD-CONTACT', short_name: 'Food-contact', name: 'Food Contact Materials', reference: 'Regulation (EC) 1935/2004; (EU) 10/2011 (plastics); (EC) 2023/2006 (GMP)', reference_url: 'https://eur-lex.europa.eu/eli/reg/2004/1935/oj',
      status: 'compliant', status_label: 'Compliant', scope: 'All food-contact packaging',
      what_requires: 'Food-contact materials must not transfer constituents to food in harmful quantities, must be made under good manufacturing practice, and plastics need a Declaration of Compliance supported by migration testing.',
      what_means: 'Every item that touches food needs a current DoC; plastic items also need overall and specific migration test reports.',
      how_complies: 'Zeus issues a DoC per product (re-issued every 24 months or on change), holds migration reports for plastics and audits GMP at each site.',
      evidence_note: 'Declaration of Compliance and Migration Test Reports (Document Centre, Food Contact & Migration).',
      milestones: [['2026-06-16', 'Jun 2026', 'Plastics regulation amendment – transitional period ends', 'Updated DoC content and recycled-plastics rules apply.', 'done'],
        ['2027-01-31', 'Jan 2027', 'DoC re-issue cycle 2027', 'Annual review of DoCs due for renewal in 2027.', 'upcoming']] },
    { code: 'PFAS-BPA', short_name: 'PFAS / BPA', name: 'PFAS and bisphenol restrictions in food-contact packaging', reference: 'Regulation (EU) 2024/3190 (bisphenols); Regulation (EU) 2025/40 Art. 5 (PFAS)', reference_url: 'https://eur-lex.europa.eu/eli/reg/2024/3190/oj',
      status: 'compliant', status_label: 'Compliant', scope: 'Food-contact packaging and coatings',
      what_requires: 'BPA and other hazardous bisphenols are banned in food-contact materials; PFAS in food-contact packaging must stay below the PPWR limits from 12 Aug 2026.',
      what_means: 'Greaseproof papers and barrier coatings must be PFAS-free; no bisphenol-based coatings or inks on food-contact surfaces.',
      how_complies: 'Zeus uses PFAS-free greaseproof grades and water-based barriers, and holds a PFAS / BPA statement per product supported by supplier declarations and screening tests.',
      evidence_note: 'PFAS / BPA Statement per product (Document Centre, Regulatory Compliance).',
      milestones: [['2025-01-20', 'Jan 2025', 'Bisphenol regulation in force', 'Regulation (EU) 2024/3190 enters into force.', 'done'],
        ['2026-07-20', 'Jul 2026', 'BPA ban applies (single-use articles)', 'End of the transition for single-use food-contact articles.', 'done'],
        ['2026-08-12', 'Aug 2026', 'PFAS limits apply to food-contact packaging', 'PPWR Article 5 limits apply.', 'done'],
        ['2028-07-20', 'Jul 2028', 'End of transition for repeat-use articles', 'Not relevant to the single-use Circle K range.', 'upcoming']] },
  ];
  const out = {};
  defs.forEach((d, i) => {
    const { milestones, ...row } = d;
    const id = H.ins('regulations', { ...row, markets: JSON.stringify(ALL_MKTS), owner_id: U.marta, reviewed_at: at, reviewed_by: U.marta, sort: i + 1,
      created_at: H.ts('2025-11-20', 9), updated_at: at });
    for (const [due, label, title, desc, status] of milestones)
      H.ins('regulation_milestones', { regulation_id: id, due, due_label: label, title, description: desc, status, verified: 0 });
    out[d.code] = id;
  });
  ctx.regulations = out;
  return out;
}

function productRegulations(ctx, regs) {
  const U = ctx.userIds; const W = ctx.world;
  const reviewed = '2026-10-12';
  for (const wp of W.PRODUCTS) {
    const p = ctx.products[wp.sku];
    const inc = new Set([...(wp.incomplete || []), ...(W.INCOMPLETE[wp.sku] || [])]);
    const fibre = ['paper_board', 'wood'].includes(p.mg) || (p.mg === 'other' && p.fib !== 'none');
    const rec = (code, status, basis, nextReview = '2027-10-12') =>
      H.ins('product_regulations', { product_id: p.id, regulation_id: regs[code], status, basis, document_id: null, reviewed_by: U.marta, reviewed_at: H.ts(reviewed, 11), next_review: nextReview });
    // PPWR
    if (inc.has('ppwr')) rec('PPWR', 'review_required', p.recyclable ? 'Assessment being refreshed; evidence not yet re-issued.' : 'Not recyclable today (paper/aluminium laminate). Redesign to a recyclable mono-material barrier in progress (NPD).', '2027-03-31');
    else if (p.recyclable) rec('PPWR', 'compliant', `Designed for recycling in the ${p.stream} stream; minimisation reviewed.`);
    else if (p.mg === 'compostable') rec('PPWR', 'compliant', 'Compostable packaging permitted for this use (food-soiled bowl); minimisation reviewed.');
    else rec('PPWR', 'compliant', 'Food-soiled single-use item outside recyclability grading for this use; minimisation reviewed.');
    // EUDR
    if (fibre) rec('EUDR', 'compliant', 'Wood-derived fibre: due-diligence statement filed by Zeus as operator; FSC chain of custody.');
    else rec('EUDR', 'not_applicable', p.mg === 'compostable' ? 'Out of scope: sugarcane bagasse is not a relevant commodity.' : 'Out of scope: no wood-derived material.');
    // EPR
    rec('EPR', inc.has('epr') ? 'review_required' : 'compliant', inc.has('epr') ? 'EPR material data being re-issued with the PS → rPET change.' : 'Material and weight data supplied for all 7 markets.');
    // Food contact
    rec('FOOD-CONTACT', inc.has('food_contact_doc') ? 'review_required' : 'compliant',
      inc.has('food_contact_doc') ? (wp.sku === 'CK-FNL-OIL' ? 'Kitchen accessory with incidental oil contact: DoC from the moulder awaited.' : 'DoC due for re-issue.') : (p.mg === 'plastic' ? 'DoC with migration testing to EU 10/2011.' : 'DoC to (EC) 1935/2004 and GMP (EC) 2023/2006.'));
    // PFAS / BPA
    rec('PFAS-BPA', inc.has('pfas_bpa') ? 'review_required' : 'compliant', inc.has('pfas_bpa') ? 'PFAS statement from the baking-case sub-supplier awaited.' : 'PFAS-free barrier; no bisphenols in coatings or inks.');
  }
}

function regUpdates(ctx, regs) {
  const U = ctx.userIds; const P = sku => ctx.products[sku].id;
  const nonRecyclable = ctx.world.PRODUCTS.filter(p => !p.recyclable).map(p => p.sku);
  const fibreSkus = ctx.world.PRODUCTS.filter(p => p.fib !== 'none' && p.mg !== 'plastic').map(p => p.sku);
  const ups = [
    // The deck item first (Home alert links to it)
    { reg: 'PPWR', title: 'New guidance published', period_label: 'Dec 2026', published: '2026-12-01', effective: null, impact: 'medium', markets: ALL_MKTS,
      summary: 'The Commission has published guidance on the design-for-recycling performance grades and on packaging minimisation (empty-space ratio). It clarifies how composite and food-soiled items will be graded from 2030.',
      what_changed: 'Draft grading criteria per material category, including paper/aluminium laminates and siliconised papers; worked examples for empty-space ratio in grouped and e-commerce packaging.',
      who_affected: 'Composite and non-recyclable items in the range: foil-lined hot food bags, baking papers, pastry cloth, cupcake cases; PS lids pending their rPET replacement.',
      zeus_assessment: 'Foil-lined hot food bags are likely to fall below grade C. The mono-material replacement (NPD) addresses this. Baking papers and pastry cloth are food-soiled and expected to be exempt; Zeus will confirm once the delegated act is final.',
      customer_action: 'Review the affected products and confirm the hot food bag change-over timing for each market.',
      zeus_action: 'Update PPWR assessments for the affected SKUs by 31 Jan 2027 and present the change-over plan at the Q4 QBR.',
      source_url: 'https://environment.ec.europa.eu/topics/waste-and-recycling/packaging-waste_en', status: 'published', reviewed: null, products: [...new Set([...nonRecyclable, 'CK-LID-08', 'CK-LID-1220'])] },
    { reg: 'EPR', title: 'Updated fee rates (IE, DK, SE)', period_label: 'Jan 2027', published: '2026-11-18', effective: '2027-01-01', impact: 'low', markets: ['IE', 'DK', 'SE'],
      summary: 'The national schemes in Ireland, Denmark and Sweden have published 2027 fee rates with eco-modulation: lower rates for recyclable packaging and recycled content, a surcharge for non-recyclable composites.',
      what_changed: 'Plastic fees fall by 6–9% for recyclable PET with recycled content; composite (paper/aluminium) fees rise by 12–15%; paper and board broadly unchanged.',
      who_affected: 'Circle K as obligated party in IE, DK and SE.',
      zeus_assessment: 'Net effect on the Circle K range is roughly neutral in 2027: rPET savings offset the composite surcharge on hot food bags, which disappears after the mono-material change-over.',
      customer_action: 'Update fee budgets for 2027; no filing change.', zeus_action: 'EPR data export updated with 2027 rates from January.',
      source_url: null, status: 'published', reviewed: [U.sanna, '2026-11-24', 'Budget updated for IE, DK and SE.'], products: ['CK-BAG-HF-L', 'CK-BAG-HF-S', 'CK-LID-DOME-1220', 'CK-CCUP-12', 'CK-CCUP-20'] },
    { reg: 'EUDR', title: 'Implementation update', period_label: 'Q1 2027', published: '2026-10-29', effective: '2027-03-31', impact: 'medium', markets: ALL_MKTS,
      summary: 'Following the 2025 amendment, the Commission has announced a simplified declaration route and an information-system update for Q1 2027.',
      what_changed: 'Downstream operators may reference the upstream due-diligence statement; a simplified declaration for low-risk countries is planned.',
      who_affected: 'Paper, board and wood items in the range (cups, bags, papers, cutlery, stirrers).',
      zeus_assessment: 'No change to Zeus due diligence. Zeus will continue to file statements as operator and share reference numbers per lot.',
      customer_action: 'None required; Circle K can reference Zeus statement numbers.', zeus_action: 'Add statement references to delivery notes from Q1 2027.',
      source_url: 'https://environment.ec.europa.eu/topics/forests/deforestation/regulation-deforestation-free-products_en', status: 'published', reviewed: [U.sanna, '2026-11-05', null], products: fibreSkus.slice(0, 12) },
    { reg: 'PPWR', title: 'General application from 12 Aug 2026: what changes', period_label: 'Aug 2026', published: '2026-07-20', effective: '2026-08-12', impact: 'high', markets: ALL_MKTS,
      summary: 'Most PPWR obligations apply from 12 August 2026, including the EU declaration of conformity and PFAS limits for food-contact packaging.',
      what_changed: 'Declaration of conformity required for packaging; PFAS limits for food-contact packaging; substances-of-concern rules.',
      who_affected: 'All packaging in the range.', zeus_assessment: 'All Circle K items are covered by PPWR assessments and PFAS statements.',
      customer_action: 'None.', zeus_action: 'PPWR assessments issued for the range in July–October 2026.', source_url: null, status: 'published',
      reviewed: [U.sanna, '2026-07-28', 'Discussed in the Q2 QBR.'], products: [] },
    { reg: 'PFAS-BPA', title: 'BPA ban applies to single-use food-contact articles', period_label: 'Jul 2026', published: '2026-06-15', effective: '2026-07-20', impact: 'info', markets: ALL_MKTS,
      summary: 'The transition period for single-use articles under the bisphenol regulation ends on 20 July 2026.', what_changed: 'Placing on the market of single-use articles made with BPA is prohibited.',
      who_affected: 'Coatings and inks on food-contact surfaces.', zeus_assessment: 'No bisphenol-based coatings or inks are used in the Circle K range.', customer_action: 'None.', zeus_action: 'PFAS / BPA statements re-confirmed.',
      source_url: null, status: 'published', reviewed: [U.sanna, '2026-06-22', null], products: [] },
    { reg: 'FOOD-CONTACT', title: 'Plastics regulation amendment: recycled plastics and DoC content', period_label: 'Jun 2026', published: '2026-03-10', effective: '2026-06-16', impact: 'low', markets: ALL_MKTS,
      summary: 'An amendment to the plastics regulation updates DoC content and the rules for recycled plastics in food contact.', what_changed: 'Additional DoC information; rPET from authorised processes only.',
      who_affected: 'rPET lids and cold cups.', zeus_assessment: 'Zeus rPET comes from an authorised process; DoCs re-issued in May 2026.', customer_action: 'None.', zeus_action: 'DoCs re-issued.',
      source_url: null, status: 'published', reviewed: [U.clara, '2026-03-18', null], products: ['CK-LID-DOME-1220', 'CK-CCUP-12', 'CK-CCUP-20', 'CK-LID-BWL', 'CK-LID-12'] },
    { reg: 'EPR', title: 'Poland: new packaging EPR fee system announced', period_label: 'Apr 2026', published: '2026-04-14', effective: '2028-01-01', impact: 'medium', markets: ['PL'],
      summary: 'Poland has announced a reformed packaging EPR system with producer fees from 2028.', what_changed: 'Fee-based system replacing recovery-rate obligations.',
      who_affected: 'Circle K in Poland.', zeus_assessment: 'Data requirements are covered by the existing EPR export.', customer_action: 'Monitor; budget from 2028.', zeus_action: 'Track the implementing acts.',
      source_url: null, status: 'published', reviewed: [U.sanna, '2026-04-20', null], products: [] },
  ];
  ctx.regUpdates = {};
  for (const u of ups) {
    const id = H.ins('reg_updates', { regulation_id: regs[u.reg], title: u.title, period_label: u.period_label, published: u.published, effective: u.effective, impact: u.impact,
      markets: JSON.stringify(u.markets), summary: u.summary, what_changed: u.what_changed, who_affected: u.who_affected, zeus_assessment: u.zeus_assessment,
      customer_action: u.customer_action, zeus_action: u.zeus_action, source_url: u.source_url, status: u.status,
      reviewed_by: u.reviewed ? u.reviewed[0] : null, reviewed_at: u.reviewed ? H.ts(u.reviewed[1], 14) : null, review_note: u.reviewed ? u.reviewed[2] : null,
      created_by: ctx.userIds.marta, created_at: H.ts(H.addDays(u.published, -2), 9), updated_at: H.ts(u.reviewed ? u.reviewed[1] : u.published, 14) });
    for (const sku of u.products) H.ins('reg_update_products', { update_id: id, product_id: P(sku) });
    ctx.regUpdates[`${u.reg}:${u.title}`] = id;
    H.ins('events', { entity: 'reg_update', entity_id: id, kind: 'status', from_status: 'draft', to_status: 'published', comment: null, user_id: ctx.userIds.marta, created_at: H.ts(u.published, 9) });
    if (u.reviewed) H.ins('events', { entity: 'reg_update', entity_id: id, kind: 'note', from_status: null, to_status: null, comment: `Marked as reviewed${u.reviewed[2] ? `: ${u.reviewed[2]}` : ''}`, user_id: u.reviewed[0], created_at: H.ts(u.reviewed[1], 14) });
  }
  ctx.ppwrUpdateId = ctx.regUpdates['PPWR:New guidance published'];
}

function epr(ctx, R) {
  const W = ctx.world;
  const SCHEMES = [
    // market, country, period type, last report (period, date), next due, registration
    ['IE', 'IE', 'quarterly', '2026-Q3', '2026-10-20', '2027-01-20', 'IE-PKG-004127'],
    ['NO', 'NO', 'annual', '2025', '2026-03-02', '2027-03-01', 'NO-EPR-88213'],
    ['SE', 'SE', 'annual', '2025', '2026-03-30', '2027-03-31', 'SE-PRO-556102'],
    ['DK', 'DK', 'quarterly', '2026-Q3', '2026-10-09', '2027-01-10', 'DK-EPR-30115'],
    ['PL', 'PL', 'annual', '2025', '2026-03-13', '2027-03-15', 'PL-BDO-000418273'],
    ['BALT', 'EE', 'annual', '2025', '2026-03-31', '2027-03-31', 'EE-PKG-10442'],
    ['BALT', 'LV', 'quarterly', '2026-Q3', '2026-10-20', '2027-01-20', 'LV-PKG-40103'],
    ['BALT', 'LT', 'annual', '2025', '2026-03-31', '2027-03-31', 'LT-GPAIS-77310'],
    ['OTHER', 'FI', 'annual', '2025', '2026-05-29', '2027-05-31', 'FI-PKG-2290'],
  ];
  const COUNTRY = { IE: 'Ireland', NO: 'Norway', SE: 'Sweden', DK: 'Denmark', PL: 'Poland', EE: 'Estonia', LV: 'Latvia', LT: 'Lithuania', FI: 'Finland' };
  const BALT_SPLIT = { EE: 0.28, LV: 0.30, LT: 0.42 };
  // Fee rates, EUR per tonne (stored in minor units per tonne)
  const RATE = { paper_board: 85, plastic: 310, compostable: 260, wood: 60, other: 420 };
  const CF = { IE: 1.0, NO: 1.15, SE: 1.05, DK: 1.1, PL: 0.55, EE: 0.7, LV: 0.65, LT: 0.6, FI: 0.95 };
  const prods = Object.fromEntries(Object.values(ctx.products).map(p => [p.id, p]));
  const rows = deliveredUnits('2025-01-01', '2026-09-30');
  const acc = {};                                         // market|quarter|group → {units, kg}
  for (const r of rows) {
    const p = prods[r.product_id];
    const w = r.month < '2026-01' ? (W.PRIOR_WEIGHT[p.sku] ?? p.w) : p.w;
    const q = H.quarterOf(`${r.month}-01`);
    const k = `${r.market_code}|${q}|${p.mg}`;
    const a = acc[k] ||= { units: 0, kg: 0 }; a.units += r.units; a.kg += r.units * w / 1000;
  }
  const quarters = ['2025-Q1', '2025-Q2', '2025-Q3', '2025-Q4', '2026-Q1', '2026-Q2', '2026-Q3'];
  for (const [mk, country, ptype, lastP, lastD, next, reg] of SCHEMES) {
    const id = H.ins('epr_schemes', { market_code: mk, country, scheme: `National EPR scheme – ${country} (${COUNTRY[country]})`, registration: reg,
      obligated_party: `Circle K entity – ${COUNTRY[country]}`, status: 'registered', period_type: ptype, last_report: lastP, last_report_date: lastD, next_due: next,
      fee_basis: ptype === 'quarterly' ? 'Weight by material, reported quarterly; eco-modulated fees from 2027' : 'Weight by material, reported annually', verified: 0 });
    const share = mk === 'BALT' ? BALT_SPLIT[country] : 1;
    for (const q of quarters) for (const g of ['paper_board', 'plastic', 'compostable', 'wood', 'other']) {
      const a = acc[`${mk}|${q}|${g}`]; if (!a) continue;
      const units = Math.round(a.units * share), kg = H.round(a.kg * share, 1);
      const rate = Math.round(RATE[g] * CF[country] * 100);
      H.ins('epr_data', { scheme_id: id, period: q, material_category: GROUP_LABELS[g], units, weight_kg: kg, fee_rate_minor: rate,
        fee_minor: Math.round(kg / 1000 * rate), currency: 'EUR', source: 'seed' });
    }
  }
}

function initiatives(ctx) {
  const W = ctx.world, U = ctx.userIds;
  const [from, to] = rolling12(ctx);
  const units = {};
  for (const r of deliveredUnits(from, to)) { const sku = Object.values(ctx.products).find(p => p.id === r.product_id).sku; units[sku] = (units[sku] || 0) + r.units; }
  const ef = sku => { const p = ctx.products[sku]; return p.co2PerUnitKg / (p.w / 1000); };      // kgCO2e per kg incl. freight
  const weightSaved = skus => { let t = 0, c = 0; for (const s of skus) { const d = (W.PRIOR_WEIGHT[s] - ctx.products[s].w) * (units[s] || 0) / 1e6; t += d; c += d * ef(s); } return { t: H.round(t, 1), c: H.round(c, 1) }; };
  const cups = ['CK-CUP-08', 'CK-CUP-12', 'CK-CUP-16', 'CK-CUP-20', 'CK-CUP-04SW'];
  const bags = ['CK-BAG-CAR', 'CK-BAG-OWN'];
  const trays = ['CK-TRY-FOOD', 'CK-BOX-LID'];
  const rpet = Object.keys(W.PRIOR_RECYCLED);
  const ws = { cups: weightSaved(cups), bags: weightSaved(bags), trays: weightSaved(trays) };
  // rPET: virgin plastic avoided = units × weight × (recycled share now − before); CO2e from the virgin → rPET factor difference
  let rT = 0, rC = 0;
  for (const s of rpet) { const p = ctx.products[s]; const d = (units[s] || 0) * p.w / 1e6 * (p.rc - W.PRIOR_RECYCLED[s]) / 100; rT += d; rC += d * (W.EF.plastic_virgin_pet - W.EF.plastic_rpet); }
  ws.rpet = { t: H.round(rT, 1), c: H.round(rC, 1) };
  const BOARD_EUR_T = 1450, KRAFT_EUR_T = 1180;
  const defs = [
    { key: 'cups', title: 'Coffee cups lightweighting (4/8/12/16/20oz)', area: 'Weight reduction', change: '-1.5 g per cup (8–20oz); -0.4 g on 4oz',
      impact: `= ${Math.round(ws.cups.t)} tonnes less material p.a.`, t: ws.cups.t, c: ws.cups.c, save: Math.round(ws.cups.t * BOARD_EUR_T * 100), status: 'delivered', delivered: '2026-01-12', owner: U.conor, art: 'cups', skus: cups,
      desc: 'Double-wall cups moved from 280/300 g/m² outer wrap with a lighter inner wall and optimised seam; single-wall 4oz cup on a lighter cupboard grade. Same heat-retention and compression results (independent test, Oct 2026).' },
    { key: 'trays', title: 'Hot food tray and food box board reduction', area: 'Weight reduction', change: 'Board 340 → 300 g/m² (tray), 400 → 350 g/m² (box)',
      impact: `= ${Math.round(ws.trays.t)} tonnes less material p.a.`, t: ws.trays.t, c: ws.trays.c, save: Math.round(ws.trays.t * BOARD_EUR_T * 100), status: 'delivered', delivered: '2026-03-02', owner: U.conor, art: 'tray', skus: trays,
      desc: 'Lighter kraft board with a water-based grease barrier; stacking strength verified in store trials.' },
    { key: 'bags', title: 'Carrier bag downgauging', area: 'Weight reduction', change: 'Kraft 88 → 80 g/m² (carrier), 75 → 70 g/m² (own-use bag)',
      impact: `= ${Math.round(ws.bags.t)} tonnes less material p.a.`, t: ws.bags.t, c: ws.bags.c, save: Math.round(ws.bags.t * KRAFT_EUR_T * 100), status: 'delivered', delivered: '2026-02-16', owner: U.conor, art: 'bag', skus: bags,
      desc: 'Lighter kraft with 50% recycled fibre and reinforced handle patch; 10 kg handle test passed.' },
    { key: 'rpet', title: 'rPET in cold cups and lids', area: 'Recycled content', change: '0% → 30–50% food-grade rPET',
      impact: `= ${Math.round(ws.rpet.t)} tonnes virgin plastic avoided p.a.`, t: null, c: ws.rpet.c, save: null, status: 'delivered', delivered: '2026-01-05', owner: U.marta, art: 'lid', skus: rpet,
      desc: 'Dome lids and the black 12oz lid at 50% rPET, cold cups at 30% rPET, salad-bowl lid from 25% to 50% rPET. rPET from an EFSA-authorised recycling process.' },
    { key: 'pizza', title: 'Pizza Boxes (Assorted)', area: 'Weight reduction', change: '-8% board usage', impact: 'Zeus-wide: = 36 tonnes less material p.a. (outside the Circle K range)',
      t: 36, c: H.round(36 * 1.13, 1), save: null, status: 'delivered', delivered: '2026-05-04', owner: U.conor, art: 'box', skus: [],
      desc: 'Zeus-wide initiative shown for context. Pizza boxes are not in the Circle K range (plan OQ-04); the tonnes are not included in Circle K packaging figures.' },
    { key: 'sacks', title: 'Refuse Sacks', area: 'Recycled content', change: 'Higher recycled content (≥50%)', impact: 'Zeus-wide: = 21 tonnes virgin plastic avoided p.a. (outside the Circle K range)',
      t: 21, c: H.round(21 * 1.4, 1), save: null, status: 'in_progress', delivered: null, target: '2027-03-31', owner: U.marta, art: 'bag', skus: [],
      desc: 'Zeus-wide initiative shown for context. Refuse sacks are not in the Circle K range (plan OQ-04); the tonnes are not included in Circle K packaging figures.' },
    { key: 'lid08', title: 'rPET lid for 8oz hot cup (replace PS)', area: 'Material switch', change: 'PS → rPET 50%',
      impact: `= ${Math.round((units['CK-LID-08'] || 0) * 2.6 / 1e6 * 0.5)} tonnes virgin plastic avoided p.a. (projected)`, t: null,
      c: H.round((units['CK-LID-08'] || 0) * 2.6 / 1e6 * (W.EF.plastic_virgin_ps - (0.5 * W.EF.plastic_rpet + 0.5 * W.EF.plastic_virgin_pet)), 1), save: null,
      status: 'in_progress', delivered: null, target: '2027-04-30', owner: U.marta, art: 'lid', skus: ['CK-LID-08'],
      desc: 'Store trial of the black rPET lid on 8oz cups in Ireland (NPD-2026-004). Launch planned after the trial and the G4/G5 decisions.' },
  ];
  ctx.initiatives = {};
  defs.forEach((d, i) => {
    ctx.initiatives[d.key] = H.ins('initiatives', { title: d.title, area: d.area, description: d.desc, change_label: d.change, impact_label: d.impact,
      tonnes_saved: d.t, tco2e_saved: d.c, saving_minor: d.save, currency: d.save != null ? 'EUR' : null, status: d.status, delivered: d.delivered || null, target_date: d.target || null,
      owner_id: d.owner, npd_project_id: null, art: d.art, products: JSON.stringify(d.skus), sort: i + 1,
      created_at: H.ts(d.delivered ? H.addDays(d.delivered, -120) : '2026-06-01', 9), updated_at: H.ts(d.delivered || '2026-11-30', 9) });
    H.ins('events', { entity: 'initiative', entity_id: ctx.initiatives[d.key], kind: 'status', from_status: 'approved', to_status: d.status, comment: null, user_id: d.owner,
      created_at: H.ts(d.delivered || '2026-09-01', 10) });
  });
  ctx.initiativeData = { units, ws };
}

function credentials(ctx) {
  const [from, to] = rolling12(ctx);
  const prods = Object.fromEntries(Object.values(ctx.products).map(p => [p.id, p]));
  let kg = 0, recKg = 0;
  for (const r of deliveredUnits(from, to)) { const p = prods[r.product_id]; const k = r.units * p.w / 1000; kg += k; if (p.recyclable) recKg += k; }
  const recPct = Math.round(recKg / kg * 100);
  const ppwr = get(`SELECT SUM(status = 'compliant') AS ok, COUNT(*) AS n FROM product_regulations WHERE regulation_id = ?`, ctx.regulations.PPWR);
  const maxRc = Math.max(...ctx.world.PRODUCTS.map(p => p.rc));
  const rows = [
    ['FSC® Certified', 'Responsible fibre sourcing: chain of custody at Site A and Site C', 'Certified', 'certified', 'Trees', '2027-01-29'],
    ['PEFC® Certified', 'Sustainable forest management: chain of custody at Site A and Site C', 'Certified', 'certified', 'Trees', '2028-11-13'],
    ['Recycled Content', `Up to ${maxRc}% (product dependent)`, 'Compliant', 'compliant', 'Recycle', null],
    ['Recyclability', 'Designed for recycling (share of packaging weight, last 12 months)', `${recPct}% by weight`, recPct >= 90 ? 'compliant' : 'watch', 'RefreshCw', null],
    ['PPWR Alignment', 'Packaging minimisation & design-for-recycling assessments', ppwr.ok === ppwr.n ? 'Compliant' : `Compliant (${ppwr.ok} of ${ppwr.n}; ${ppwr.n - ppwr.ok} under review)`, ppwr.ok === ppwr.n ? 'compliant' : 'review_required', 'Target', null],
    ['Carbon Reporting', 'Product and programme CO₂e data from delivered volumes', 'Available', 'available', 'Cloud', null],
  ];
  rows.forEach(([name, description, label, status, icon, valid], i) =>
    H.ins('credentials', { name, description, status_label: label, status, icon, valid_until: valid, document_id: null, sort: i + 1 }));
  ctx.recyclabilityPct = recPct;
}
