// Innovation & NPD: gate templates (spec §5.6), 10 projects across stages with gates, checklist items, decisions,
// trials, stage history (events, entity 'npd') and followers. Launched projects link to products, initiatives and savings.
import { tx, run } from '../../src/db.js';
import * as H from './_helpers.js';

const TEMPLATES = [
  ['G1', 'Problem and opportunity stated', 'both', 0], ['G1', 'Fit with range and strategy', 'zeus', 0],
  ['G1', 'Rough benefit estimated', 'zeus', 0], ['G1', 'No regulatory barrier known (Zeus QA)', 'zeus', 0],
  ['G2', 'Technical feasibility confirmed (Zeus QA)', 'zeus', 0], ['G2', 'Candidate materials and supplier or site identified', 'zeus', 0],
  ['G2', 'Indicative cost and price impact', 'zeus', 1], ['G2', 'Regulatory and food-contact assessment (Zeus QA)', 'zeus', 0],
  ['G2', 'Sustainability impact estimated', 'zeus', 0], ['G2', 'Circle K sponsor named', 'circle_k', 0],
  ['G3', 'Specification drafted', 'zeus', 0], ['G3', 'Prototype or pre-production sample available', 'zeus', 0],
  ['G3', 'Artwork brief received', 'circle_k', 0], ['G3', 'Artwork drafted', 'zeus', 0], ['G3', 'Test plan agreed', 'zeus', 0],
  ['G3', 'Trial plan agreed (stores, market, dates, success measures)', 'circle_k', 0],
  ['G4', 'Samples delivered (linked sample request Delivered)', 'zeus', 0], ['G4', 'Laboratory tests passed', 'zeus', 0],
  ['G4', 'Store trial completed with result recorded', 'circle_k', 0], ['G4', 'Feedback outcome "Approved for use"', 'circle_k', 0],
  ['G4', 'Final cost confirmed', 'zeus', 1],
  ['G5', 'Final specification approved', 'both', 0], ['G5', 'Artwork approved', 'circle_k', 0],
  ['G5', 'Compliance documents ready (DoC, PPWR assessment)', 'zeus', 0], ['G5', 'Price agreed or price notice issued', 'zeus', 1],
  ['G5', 'Launch plan: first production date, stock run-down, markets and dates', 'both', 0],
];
const STAGES = ['idea', 'feasibility', 'development', 'trial', 'approval', 'launch', 'launched'];
const GATE_OF = { idea: 'G1', feasibility: 'G2', development: 'G3', trial: 'G4', approval: 'G5' };
// Who decides each gate (5.6)
const DECIDERS = { G1: ['zeus'], G2: ['zeus', 'circle_k'], G3: ['zeus'], G4: ['circle_k'], G5: ['circle_k', 'zeus'] };

export async function generate(ctx) {
  const R = ctx.rand.fork(50);
  tx(() => {
    TEMPLATES.forEach(([gate, item, side, commercial], i) => H.ins('npd_gate_templates', { gate, item, owner_side: side, commercial, sort: i + 1 }));
    projects(ctx, R);
  });
}

function projects(ctx, R) {
  const U = ctx.userIds; const P = sku => ctx.products[sku];
  const units = ctx.initiativeData.units; const ws = ctx.initiativeData.ws;
  const t = (sku, g) => H.round((units[sku] || 0) * g / 1e6, 1);
  const defs = [
    { ref: 'NPD-2025-007', title: 'Coffee cup lightweighting (-1.5 g per cup)', zone: 'coffee', cat: 'cups', benefits: ['sustainability', 'cost'],
      problem: 'Hot cups are the largest packaging line by weight (about 40% of Circle K tonnage). The 2025 specification used heavier board than needed for heat retention and stacking.',
      proposal: 'Lighter inner wall and optimised outer wrap on the double-wall cups; lighter cupboard grade on the 4oz single-wall cup. Keep heat retention ≥ 65 °C at 20 min.',
      stages: ['2025-03-03', '2025-03-24', '2025-05-12', '2025-07-21', '2025-10-06', '2025-11-24', '2026-01-12'], owner: U.conor, sponsor: U.clara, by: U.conor, markets: null,
      products: ['CK-CUP-08', 'CK-CUP-12', 'CK-CUP-16', 'CK-CUP-20', 'CK-CUP-04SW'], productId: 'CK-CUP-12', tonnes: ws.cups.t, tco2e: ws.cups.c, init: 'cups', saving: 'Coffee cup lightweighting',
      table: [['sustainability', 'Board per 12oz cup', '12.5 g', '11.0 g', 'Weight checks on first 10 batches'], ['performance', 'Heat retention at 20 min', '≥ 65 °C', '≥ 65 °C', 'Independent test 2026']],
      trial: ['SE', '24 stores (Stockholm and Gothenburg)', '2025-08-04', '2025-09-14', 'No change in customer feedback; stacking and dispensing OK; 0 leak complaints.'] },
    { ref: 'NPD-2025-009', title: 'Carrier bag downgauging (88 → 80 g/m²)', zone: 'food-service', cat: 'bags', benefits: ['sustainability', 'cost'],
      problem: 'Carrier and own-use bags were specified above the handle-load requirement.', proposal: 'Move to 80 g/m² (carrier) and 70 g/m² (own-use) kraft with 50% recycled fibre and a reinforced handle patch.',
      stages: ['2025-04-07', '2025-04-28', '2025-06-09', '2025-08-18', '2025-11-03', '2025-12-15', '2026-02-16'], owner: U.conor, sponsor: U.clara, by: U.clara, markets: null,
      products: ['CK-BAG-CAR', 'CK-BAG-OWN'], productId: 'CK-BAG-CAR', tonnes: ws.bags.t, tco2e: ws.bags.c, init: 'bags', saving: 'Carrier bag downgauging',
      table: [['sustainability', 'Weight per carrier bag', '64 g', '58 g', 'Batch weights'], ['performance', 'Handle load (30 min)', '≥ 10 kg', '≥ 10 kg', 'Seam / handle test']],
      trial: ['DK', '18 stores (Copenhagen)', '2025-09-01', '2025-10-12', '10 kg handle test passed in store; no handle failures reported.'] },
    { ref: 'NPD-2025-011', title: 'Hot food tray and food box board reduction', zone: 'hot-food', cat: 'pockets-trays', benefits: ['sustainability', 'cost'],
      problem: 'Food trays and boxes used 340/400 g/m² board; grease barrier performance allows lighter board.', proposal: 'Switch to 300 g/m² (tray) and 350 g/m² (box) kraft board with a water-based grease barrier.',
      stages: ['2025-05-05', '2025-05-26', '2025-07-07', '2025-09-15', '2025-11-17', '2026-01-12', '2026-03-02'], owner: U.conor, sponsor: U.clara, by: U.conor, markets: null,
      products: ['CK-TRY-FOOD', 'CK-BOX-LID'], productId: 'CK-TRY-FOOD', tonnes: ws.trays.t, tco2e: ws.trays.c, init: 'trays', saving: 'Hot food tray and box board reduction',
      table: [['sustainability', 'Weight per food box', '29.5 g', '26.0 g', 'Batch weights']],
      trial: ['PL', '15 stores (Warsaw)', '2025-10-06', '2025-11-09', 'Grease hold-out 45 min at 70 °C passed; no deformation at the hot counter.'] },
    { ref: 'NPD-2025-012', title: 'rPET in cold cups, dome lids and salad-bowl lids', zone: 'cold', cat: 'lids', benefits: ['sustainability', 'regulatory'],
      problem: 'Plastic items were virgin PET; PPWR sets minimum recycled content for contact-sensitive PET from 2030 and EPR fees reward recycled content from 2027.',
      proposal: 'Introduce food-grade rPET from an EFSA-authorised process: 50% in dome and black lids, 30% in cold cups, 50% in the salad-bowl lid.',
      stages: ['2025-02-10', '2025-03-03', '2025-04-14', '2025-06-23', '2025-09-08', '2025-11-10', '2026-01-05'], owner: U.marta, sponsor: U.sanna, by: U.sanna, markets: null,
      products: ['CK-LID-DOME-1220', 'CK-CCUP-12', 'CK-CCUP-20', 'CK-LID-BWL', 'CK-LID-12'], productId: 'CK-LID-DOME-1220', tonnes: ws.rpet.t, tco2e: ws.rpet.c, init: 'rpet', saving: 'rPET adoption — EPR fee eco-modulation',
      table: [['sustainability', 'Recycled content (dome lid)', '0%', '50%', 'Supplier certificate per lot'], ['regulatory', 'PPWR 2030 recycled content', 'Not met', 'Met (30% PET)', 'PPWR assessment']],
      trial: ['NO', '20 stores (Oslo)', '2025-07-07', '2025-08-17', 'Clarity and fit accepted; no customer comments on appearance.'] },
    { ref: 'NPD-2026-004', title: 'rPET lid for 08 oz hot cup (replace PS)', zone: 'coffee', cat: 'lids', benefits: ['sustainability', 'regulatory'],
      problem: 'The 8oz lid is still virgin polystyrene. PS has a weak recycling route and is under pressure in several markets.',
      proposal: 'Black sip-through lid in rPET 50%, using the tooling concept of the 12oz rPET lid (CK-LID-12), re-sized for the 80 mm rim.',
      stages: ['2026-02-09', '2026-03-09', '2026-05-18', '2026-09-28'], stage: 'trial', owner: U.marta, sponsor: U.aoife, by: U.aoife, markets: ['IE'],
      products: ['CK-LID-08'], tonnes: t('CK-LID-08', 2.6 * 0.5), tco2e: null, target: '2027-04-30',
      table: [['sustainability', 'Virgin plastic per lid', '2.6 g PS', '1.3 g (rPET 50%)', 'Specification'], ['performance', 'Lid retention', '≥ 35 N', '≥ 35 N', 'Trial lab test']],
      trial: ['IE', '12 stores (Dublin area)', '2026-11-02', '2026-12-20', 'In progress: lid fit and sip comfort feedback being collected weekly.'] },
    { ref: 'NPD-2026-005', title: 'Plastic-free cold cup (barrier-coated paper) for K-freeze', zone: 'cold', cat: 'cups', benefits: ['sustainability', 'regulatory'],
      problem: 'Cold cups are PET. Several markets ask for a plastic-free option for frozen drinks.', proposal: 'Paper cold cup with an aqueous dispersion barrier and a fibre-friendly print, compatible with the existing dome lid.',
      stages: ['2026-03-16', '2026-04-27', '2026-08-10'], stage: 'development', owner: U.marta, sponsor: U.clara, by: U.clara, markets: ['SE', 'NO', 'DK'],
      products: ['CK-CCUP-12', 'CK-CCUP-20'], tonnes: t('CK-CCUP-12', 9.0) + t('CK-CCUP-20', 12.5), tco2e: null, target: '2027-09-30',
      table: [['sustainability', 'Plastic per 12oz cold cup', '9.0 g PET', '0 g', 'Specification'], ['performance', 'Condensation resistance (2 h)', '–', 'No wall softening', 'Test plan']] },
    { ref: 'NPD-2026-006', title: 'Moulded-fibre lid for 12–20 oz hot cups', zone: 'coffee', cat: 'lids', benefits: ['sustainability', 'regulatory'],
      problem: 'The 12–20oz PS lid is the largest plastic item by units (about 34 M a year).', proposal: 'Thermoformed moulded-fibre lid, PFAS-free, with a sip opening matched to the 90 mm rim.',
      stages: ['2026-05-04', '2026-07-13'], stage: 'feasibility', owner: U.marta, sponsor: U.sanna, by: U.conor, markets: null,
      products: ['CK-LID-1220'], tonnes: t('CK-LID-1220', 3.1), tco2e: null, target: '2028-03-31',
      table: [['sustainability', 'Plastic per lid', '3.1 g PS', '0 g', 'Feasibility study'], ['cost', 'Price per 1,000', '€25.08', 'To confirm', 'Indicative quote']] },
    { ref: 'NPD-2026-007', title: 'Compostable hot-dog pocket (home-compostable barrier)', zone: 'hot-food', cat: 'pockets-trays', benefits: ['sustainability', 'range'],
      problem: 'Hot-dog pockets are food-soiled and rarely recycled; a certified home-compostable pocket lets them go with food waste.',
      proposal: 'Greaseproof pocket with a certified home-compostable barrier and water-based inks; same dimensions and dispenser fit.',
      stages: ['2026-01-19', '2026-02-16', '2026-04-13', '2026-07-06', '2026-10-19'], stage: 'approval', owner: U.conor, sponsor: U.clara, by: U.olav, markets: ['NO', 'SE', 'DK'],
      products: ['CK-PKT-HD'], tonnes: 0, tco2e: null, target: '2027-03-01', g5submitted: '2026-12-04',
      table: [['sustainability', 'End of life', 'General waste', 'Food / organic waste', 'Compostability certificate'], ['performance', 'Grease hold-out (kit)', 'kit 10', '≥ kit 9', 'Lab test']],
      trial: ['NO', '30 stores (Oslo, Bergen)', '2026-08-03', '2026-09-27', 'Passed: grease hold-out and handling equal to current pocket; 92% of store staff preferred or neutral.'] },
    { ref: 'NPD-2026-008', title: 'Hot food bag: recyclable mono-material heat barrier (replace foil)', zone: 'takeaway', cat: 'bags', benefits: ['regulatory', 'sustainability'],
      problem: 'Foil-lined hot food bags are not recyclable and are expected to fall below PPWR recyclability grade C; EPR composite fees rise in 2027.',
      proposal: 'Paper bag with a metallised-free heat-reflective coating and an insulating paper gusset; recyclable in the paper stream.',
      stages: ['2026-01-12', '2026-02-02', '2026-03-30', '2026-06-22', '2026-09-14', '2026-11-23'], stage: 'launch', owner: U.conor, sponsor: U.sanna, by: U.sanna, markets: null,
      products: ['CK-BAG-HF-L', 'CK-BAG-HF-S'], tonnes: 0, tco2e: null, target: '2027-02-01', saving: 'Hot food bag mono-material change-over',
      table: [['regulatory', 'PPWR recyclability grade', 'Below C', 'B', 'PPWR assessment'], ['performance', 'Heat retention at 15 min', '62 °C', '≥ 60 °C', 'Lab test']],
      trial: ['IE', '20 stores (Dublin, Cork)', '2026-07-06', '2026-08-30', 'Passed: food temperature at 15 min within 2 °C of the foil bag; recyclable by store staff.'] },
    { ref: 'NPD-2026-009', title: 'Reusable cup pilot (PPWR reuse)', zone: 'coffee', cat: 'cups', benefits: ['sustainability', 'regulatory'],
      problem: 'PPWR sets reuse targets for takeaway beverages from 2030; Circle K wants to test a deposit-based reusable cup in a few urban stores.',
      proposal: 'Deposit reusable cup (PP), return and wash at partner stores, tracked by QR code. Start with 10 stores in Dublin.',
      stages: ['2026-12-02'], stage: 'idea', owner: U.conor, sponsor: null, by: U.clara, markets: ['IE'], products: ['CK-CUP-12'], tonnes: null, tco2e: null, target: '2027-10-31', table: [] },
  ];

  ctx.npd = {};
  for (const d of defs) {
    const stage = d.stage || 'launched';
    const sIdx = STAGES.indexOf(stage);
    const entered = d.stages[d.stages.length - 1];
    const created = H.ts(d.stages[0], 9);
    const launched = stage === 'launched' ? d.stages[6] : null;
    const pid = d.productId ? P(d.productId).id : (stage === 'launch' ? P(d.products[0]).id : null);
    const savingPa = d.saving ? null : null;
    const id = H.ins('npd_projects', { ref: d.ref, title: d.title, problem: d.problem, proposal: d.proposal, zone_id: d.zone, category_id: d.cat,
      benefits: JSON.stringify(d.benefits), benefit_table: JSON.stringify(d.table.map(([type, measure, baseline, target, evidence]) => ({ type, measure, baseline, target, evidence }))),
      markets: d.markets ? JSON.stringify(d.markets) : null, stage, prior_stage: null, stage_entered: entered, owner_id: d.owner, sponsor_id: d.sponsor,
      target_date: d.target || launched, launched, tonnes_pa: d.tonnes == null ? null : H.round(d.tonnes, 1), tco2e_pa: d.tco2e == null ? null : H.round(d.tco2e, 1),
      saving_minor_pa: savingPa, product_id: pid, created_by: d.by, created_at: created, updated_at: H.ts(stage === 'approval' && d.g5submitted ? d.g5submitted : entered, 12) });
    ctx.npd[d.ref] = id;
    for (const sku of d.products) H.ins('npd_project_products', { project_id: id, product_id: P(sku).id });
    // stage history
    H.ins('events', { entity: 'npd', entity_id: id, kind: 'status', from_status: null, to_status: 'idea', comment: 'Idea submitted', user_id: d.by, created_at: created });
    for (let i = 1; i < d.stages.length; i++)
      H.ins('events', { entity: 'npd', entity_id: id, kind: 'status', from_status: STAGES[i - 1], to_status: STAGES[i], comment: i <= 5 ? `Gate G${i} passed` : 'Launched', user_id: U.conor, created_at: H.ts(d.stages[i], 11) });
    // gates
    for (let g = 1; g <= 5; g++) {
      const gate = `G${g}`;
      if (g > sIdx + 1) break;                        // gates beyond the current one are not yet created
      const passed = g <= sIdx;
      const leaveDate = passed ? d.stages[g] : null;
      const current = !passed;
      const submitted = current && gate === 'G5' && d.g5submitted;
      const gid = H.ins('npd_gates', { project_id: id, gate, status: passed ? 'passed' : submitted ? 'submitted' : 'open',
        submitted_at: passed ? H.ts(H.addDays(leaveDate, -3), 10) : submitted ? H.ts(d.g5submitted, 10) : null });
      const items = TEMPLATES.filter(x => x[0] === gate);
      const stageStart = d.stages[g - 1];
      const span = Math.max(3, H.diffDays(leaveDate || ctx.asAt, stageStart));
      items.forEach(([, item, side, commercial], i) => {
        let status = 'done';
        if (current) {
          // current gate: Zeus-side items mostly done; Circle K items open unless the gate is submitted
          const frac = (i + 1) / items.length;
          if (submitted) status = side === 'circle_k' ? 'open' : 'done';
          else if (stage === 'idea') status = i === 0 ? 'done' : 'open';
          else status = frac <= 0.55 ? 'done' : 'open';
        }
        const na = passed && gate === 'G3' && /Artwork/.test(item) && d.cat === 'lids' && i % 2 === 0;
        const doneAt = status === 'done' ? H.ts(H.addDays(stageStart, Math.round(span * (i + 1) / (items.length + 1))), 14) : null;
        const doneBy = side === 'circle_k' ? (d.sponsor || d.by) : side === 'both' ? U.conor : (/QA/.test(item) ? U.marta : U.conor);
        H.ins('npd_gate_items', { gate_id: gid, item, owner_side: side, commercial, status: na ? 'na' : status, na_reason: na ? 'Unprinted lid: no artwork' : null,
          evidence_document_id: null, evidence_note: status === 'done' ? evidenceNote(item, d) : null, done_by: status === 'done' || na ? doneBy : null, done_at: na ? doneAt || H.ts(stageStart, 14) : doneAt, sort: i + 1 });
      });
      if (passed) for (const side of DECIDERS[gate])
        H.ins('npd_gate_decisions', { gate_id: gid, side, decision: 'approve', comment: side === 'circle_k' ? 'Approved — proceed.' : 'Gate criteria met.',
          user_id: side === 'circle_k' ? (d.sponsor || U.clara) : U.conor, created_at: H.ts(H.addDays(leaveDate, -1), 15) });
      if (submitted) H.ins('npd_gate_decisions', { gate_id: gid, side: 'zeus', decision: 'approve', comment: 'Zeus side complete: DoC and PPWR assessment issued, launch plan drafted for 1 Mar 2027.', user_id: U.conor, created_at: H.ts(d.g5submitted, 11) });
    }
    // trials
    if (d.trial) {
      const [mk, stores, s, e, result] = d.trial;
      H.ins('npd_trials', { project_id: id, market_code: mk, stores, start_date: s, end_date: e, result, document_id: null });
    }
    // followers: owner, submitter, sponsor
    for (const u of new Set([d.owner, d.by, d.sponsor].filter(Boolean))) H.ins('followers', { entity: 'npd', entity_id: id, user_id: u });
    // links to initiatives and savings
    if (d.init) run('UPDATE initiatives SET npd_project_id = ? WHERE id = ?', id, ctx.initiatives[d.init]);
    if (d.saving && ctx.savings[d.saving]) run('UPDATE savings SET npd_project_id = ? WHERE id = ?', id, ctx.savings[d.saving]);
  }
  run('UPDATE savings SET npd_project_id = ? WHERE id = ?', ctx.npd['NPD-2026-008'], ctx.savings.hf);
  run('UPDATE initiatives SET npd_project_id = ? WHERE id = ?', ctx.npd['NPD-2026-004'], ctx.initiatives.lid08);
  // discussion
  const C = (ref, user, body, at) => H.ins('comments', { entity: 'npd', entity_id: ctx.npd[ref], user_id: user, internal: 0, body, created_at: at });
  C('NPD-2026-004', U.aoife, 'Week 5 of the Dublin trial: staff like the lid; two stores report it is slightly stiffer to press on. Customers have not commented.', '2026-12-07T15:20:00Z');
  C('NPD-2026-004', U.marta, 'Thanks. Press-on force is 18% higher than the PS lid; we can soften the rim bead by 0.1 mm in the production tool if the trial confirms it.', '2026-12-08T09:05:00Z');
  C('NPD-2026-007', U.conor, 'G5 submitted. Zeus items are complete; we need Circle K to approve the final specification and artwork, and agree the launch plan (first production 1 Mar 2027).', '2026-12-04T11:10:00Z');
  C('NPD-2026-008', U.sanna, 'Good news for the PPWR assessment. Can we align the change-over with the 2027 EPR fee change in IE, DK and SE?', '2026-11-25T13:40:00Z');
  C('NPD-2026-008', U.conor, 'Yes: first production 1 Feb 2027; foil-lined stock runs down by end of February in all markets.', '2026-11-26T08:30:00Z');
  C('NPD-2026-009', U.clara, 'Idea for the 2027 plan: a small reusable cup pilot in Dublin before PPWR reuse targets kick in. Can Zeus scope the wash-and-return logistics?', '2026-12-02T10:00:00Z');
}

function evidenceNote(item, d) {
  if (/Laboratory tests/.test(item)) return 'Test results recorded in Testing & Performance';
  if (/Samples delivered/.test(item)) return 'Sample request delivered';
  if (/Store trial/.test(item)) return d.trial ? `Trial ${d.trial[0]}: ${d.trial[1]}` : null;
  if (/sponsor/.test(item)) return 'Sponsor confirmed';
  return null;
}
