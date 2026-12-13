// Quality: site certifications, batch QC (on the batches created by the production plan in 10-supply),
// batch checks, test results per requirement and interval, audits and findings.
import { tx, all, get, run } from '../../src/db.js';
import * as H from './_helpers.js';

const DEFECT_TYPES = ['print_defect', 'dimensional', 'seam_leak', 'contamination', 'count_packing', 'damage', 'other'];
const DEFECT_W = [31, 22, 14, 6, 9, 11, 4];
const SUPPLIER = {
  paper_board: { 'MFG-A': ['SUP-0412 · cupboard mill (FI)', 'SUP-0433 · cupboard mill (SE)'], 'MFG-C': ['SUP-0518 · kraft & greaseproof mill (SE)', 'SUP-0527 · paper mill (PL)', 'SUP-0531 · recycled kraft mill (DE)'] },
  plastic: { PS: ['SUP-0207 · PS resin (ES)'], PET: ['SUP-0244 · food-grade rPET flake (PT)', 'SUP-0219 · PET resin (ES)'], PP: ['SUP-0226 · PP compound (PT)'] },
  compostable: ['SUP-0611 · moulded-fibre sub-supplier (sugarcane bagasse)'],
  wood: ['SUP-0640 · birch cutlery sub-supplier (FSC CoC)', 'SUP-0645 · birch stirrer sub-supplier (FSC CoC)'],
  other: ['SUP-0552 · paper/aluminium laminate (DE)'],
};

export async function generate(ctx) {
  const R = ctx.rand.fork(20);
  tx(() => {
    certifications(ctx);
    batchQc(ctx, R);
    tests(ctx, R);
    audits(ctx, R);
  });
}

function certifications(ctx) {
  for (const [site, scheme, grade, number, body, issued, expires] of ctx.world.SITE_CERTS)
    H.ins('site_certifications', { site_id: ctx.sites[site].id, scheme, grade, cert_number: number, body, issued, expires, document_id: null });
}

// ───────────────────────── batches: QC results and checks ─────────────────────────
function batchQc(ctx, R) {
  const bySku = Object.fromEntries(Object.values(ctx.products).map(p => [p.id, p]));
  const fsc = { 'MFG-A': 'FSC-C1-0418', 'MFG-C': 'FSC-C1-0772' };
  const batches = all('SELECT b.*, s.code AS site FROM batches b JOIN sites s ON s.id = b.site_id ORDER BY b.produced, b.id');
  const baseline = { 'MFG-A': 96, 'MFG-B': 128, 'MFG-C': 112 };
  for (const b of batches) {
    const p = bySku[b.product_id];
    const units = b.qty_cases * p.cq;
    const vision = b.site !== 'MFG-C';
    const inspected = vision ? units : Math.min(units, R.int(16, 40) * 1000);
    const yr = b.produced < '2025-12-16' ? 1.13 : 1.0;           // ~14 ppm improvement year on year
    let ppm = baseline[b.site] * yr * Math.exp(R.normal(0, 0.5)) * 0.93;
    ppm = Math.max(0, Math.min(420, ppm));
    let defectType = weighted(R, DEFECT_TYPES, DEFECT_W);
    if (b.result === 'rejected') { ppm = 2350; defectType = 'seam_leak'; }
    if (b.result === 'on_hold') { ppm = 236; defectType = 'lid_fit'; }
    let defects = Math.round(ppm * inspected / 1e6);
    const defectsPpm = inspected ? Math.round(defects / inspected * 1e6) : 0;
    const mat = material(ctx, p, b, R, fsc);
    run(`UPDATE batches SET material_lot = ?, material_supplier = ?, material_claim = ?, inspected = ?, defects = ?, defects_ppm = ?, aql = ?, defect_type = ? WHERE id = ?`,
      mat.lot, mat.supplier, mat.claim, inspected, defects, defectsPpm,
      vision ? '100% in-line vision + General II, AQL 0.65 audit sample' : 'General inspection level II, AQL 0.65 (critical 0.065)',
      defects > 0 ? defectType : null, b.id);
    for (const c of checksFor(p, b, R)) H.ins('batch_checks', { batch_id: b.id, ...c });
  }
}

function weighted(R, items, weights) {
  const t = H.sum(weights); let x = R.next() * t;
  for (let i = 0; i < items.length; i++) { x -= weights[i]; if (x < 0) return items[i]; }
  return items[items.length - 1];
}

function material(ctx, p, b, R, fsc) {
  const yy = b.produced.slice(2, 4);
  if (p.mg === 'paper_board') {
    const supplier = R.pick(SUPPLIER.paper_board[b.site] || SUPPLIER.paper_board['MFG-C']);
    const claim = p.rc >= 100 ? `FSC Recycled Credit (${fsc[b.site]})` : p.rc > 0 ? `FSC Mix Credit, ${p.rc}% recycled fibre (${fsc[b.site]})` : `FSC Mix Credit (${fsc[b.site]})`;
    return { lot: `${b.site === 'MFG-A' ? 'CB' : 'KR'}-${yy}-${H.pad(R.int(1, 9999))}`, supplier, claim };
  }
  if (p.mg === 'plastic') {
    if (/PS/.test(p.mat)) return { lot: `PS-${yy}-${H.pad(R.int(1, 9999))}`, supplier: SUPPLIER.plastic.PS[0], claim: 'Virgin food-grade PS (EU 10/2011 compliant resin)' };
    if (/PP/.test(p.mat) && !/PET/.test(p.mat)) return { lot: `PP-${yy}-${H.pad(R.int(1, 9999))}`, supplier: SUPPLIER.plastic.PP[0], claim: 'Virgin food-grade PP' };
    return { lot: `PET-${yy}-${H.pad(R.int(1, 9999))}`, supplier: p.rc > 0 ? SUPPLIER.plastic.PET[0] : SUPPLIER.plastic.PET[1],
      claim: p.rc > 0 ? `rPET ${p.rc}% from an EFSA-authorised food-contact recycling process` : 'Virgin food-grade PET' };
  }
  if (p.mg === 'compostable') return { lot: `BG-${yy}-${H.pad(R.int(1, 9999))}`, supplier: SUPPLIER.compostable[0], claim: 'Sugarcane bagasse (agricultural by-product); EN 13432 compostability certificate' };
  if (p.mg === 'wood') return { lot: `BW-${yy}-${H.pad(R.int(1, 9999))}`, supplier: R.pick(SUPPLIER.wood), claim: `FSC 100% birch (${fsc['MFG-C']})` };
  return { lot: `AL-${yy}-${H.pad(R.int(1, 9999))}`, supplier: SUPPLIER.other[0], claim: `FSC Mix Credit paper (${fsc['MFG-C']}); aluminium foil 7 µm` };
}

function checksFor(p, b, R) {
  const out = [];
  const num = (name, nominal, tol, unit, dp = 1, fail = false) => {
    const v = fail ? nominal - tol * 1.6 : nominal + R.normal(0, tol * 0.28);
    out.push({ check_name: name, spec: `${nominal.toFixed(dp)} ± ${tol.toFixed(dp)} ${unit}`, result: `${v.toFixed(dp)} ${unit}`, pass: Math.abs(v - nominal) <= tol ? 1 : 0 });
  };
  const att = (name, spec, result, pass = 1) => out.push({ check_name: name, spec, result, pass });
  const rejected = b.result === 'rejected', hold = b.result === 'on_hold';
  num('Unit weight', p.w, Math.max(0.1, p.w * 0.05), 'g', p.w < 10 ? 2 : 1);
  if (p.dims.d) num(p.cat === 'cups' || p.cat === 'lids' || p.cat === 'bowls' ? 'Rim diameter' : 'Diameter', p.dims.d, p.cat === 'lids' ? 1.0 : 0.8, 'mm');
  if (hold) out[out.length - 1].result = `${(p.dims.d + 0.92).toFixed(1)} mm`;   // in tolerance, at the upper limit
  if (p.dims.l) num('Length', p.dims.l, 2, 'mm', 0);
  if (p.dims.w && !p.dims.d) num('Width', p.dims.w, 2, 'mm', 0);
  if (p.dims.h && p.cat !== 'lids') num('Height', p.dims.h, 1, 'mm', 0);
  if (p.gsm) num('Basis weight', p.gsm, Math.max(2, p.gsm * 0.05), 'g/m²', 0);
  if (p.cat === 'cups') { att('Leak test (20 cups, 30 min)', '0 leaking', '0 leaking'); att('Print registration', '≤ 0.5 mm', `${(R.float(0.1, 0.4)).toFixed(1)} mm`); }
  if (p.cat === 'lids') att('Fit test on mating cup (20 lids)', '20/20 secure, no lift', hold ? '20/20 secure (2 tight fits noted)' : '20/20 secure');
  if (p.cat === 'bags') att('Seam / handle strength', 'No seam failure at test load', rejected ? '3 of 13 bottom seams opened' : 'No failure', rejected ? 0 : 1);
  if (['papers', 'pockets-trays'].includes(p.cat)) att('Grease resistance (kit)', '≥ kit 8', `kit ${R.int(9, 12)}`);
  if (['cutlery', 'straws'].includes(p.cat)) att('Visual / splinter check (50 pcs)', 'No splinters or sharp edges', 'Conforms');
  att('Count per pack', `${p.cq.toLocaleString('en-GB')} per case`, 'Conforms (check-weigh)');
  return out;
}

// ───────────────────────── tests ─────────────────────────
const LAB_IND = 'Independent laboratory (ISO/IEC 17025 accredited)';
const LAB_ZEUS = 'Zeus QA laboratory (in-house)';
function spec(p, t, R) {
  // → {value, unit, op, limit, text, resultText}
  const hotCup = p.cat === 'cups' && p.s === 'hot';
  const sw = p.wall === 'single';
  switch (t) {
    case 'heat-retention': return hotCup ? { value: sw ? R.float(61, 64) : R.float(68.5, 72.0), op: '>=', limit: sw ? 58 : 65, unit: '°C', cond: 'Fill 92 °C, lid on, ambient 20 °C, reading at 20 min' } : null;
    case 'external-temp': return hotCup ? { value: sw ? R.float(66, 69) : R.float(54.0, 58.0), op: '<=', limit: sw ? 72 : 60, unit: '°C', cond: 'Outer wall at 5 min after 92 °C fill' } : null;
    case 'lid-retention': {
      if (p.sku === 'CK-LID-BWL') return { value: R.float(24, 31), op: '>=', limit: 18, unit: 'N' };
      if (/DOME/.test(p.sku) || (p.cat === 'cups' && p.s === 'cold')) return { value: R.float(30, 37), op: '>=', limit: 25, unit: 'N' };
      return { value: R.float(41, 49), op: '>=', limit: 35, unit: 'N' };
    }
    case 'leakage': return { text: 'No leakage (static 30 min and 45° tilt)', result: 'Pass' };
    case 'compression': {
      if (p.cat === 'bowls') return { value: R.float(410, 470), op: '>=', limit: 350, unit: 'N' };
      if (p.s === 'cold') return { value: R.float(185, 225), op: '>=', limit: 150, unit: 'N' };
      return { value: sw ? R.float(150, 175) : R.float(285, 335), op: '>=', limit: sw ? 120 : 250, unit: 'N' };
    }
    case 'migration-overall': return { value: R.float(0.4, 2.4), op: '<=', limit: 10, unit: 'mg/dm²', cond: 'Simulants A, B and D2; 10 days at 40 °C (OM2) and 2 h at 70 °C (OM5)' };
    case 'grease-resistance': {
      if (p.mg === 'other' || /Greaseproof|parchment|Airlaid|Bagasse/i.test(p.matLong)) return { value: R.int(9, 12), op: '>=', limit: 8, unit: 'kit', dp: 0 };
      return { value: R.int(5, 8), op: '>=', limit: 4, unit: 'kit', dp: 0 };
    }
    case 'cobb': return p.cat === 'straws' ? { value: R.float(21, 27), op: '<=', limit: 30, unit: 'g/m²' } : { value: R.float(17, 26), op: '<=', limit: 30, unit: 'g/m²' };
    case 'seam-strength': return p.w > 30 ? { value: R.float(122, 158), op: '>=', limit: 98, unit: 'N', cond: '10 kg static load, 30 min' } : { value: R.float(46, 72), op: '>=', limit: 40, unit: 'N' };
    case 'sensory': return { value: R.pick([0, 0.5, 0.5, 1]), op: '<=', limit: 1, unit: 'score', dp: 1, cond: 'EN 1230-2 taint test, chocolate and water simulants' };
    case 'splinter': return { text: 'No splinters or sharp edges (50 pcs, 100 wipes)', result: 'Pass' };
    default: return null;
  }
}

function tests(ctx, R) {
  const W = ctx.world, AS_AT = ctx.asAt, U = ctx.userIds;
  const ttypes = Object.fromEntries(W.TEST_TYPES.map(([id, name, method, unit]) => [id, { id, name, method, unit }]));
  const reqs = all('SELECT category_id, test_type_id, interval_months FROM test_requirements');
  const addMonths = (d, n) => { const x = H.toD(d); x.setUTCMonth(x.getUTCMonth() + n); return H.iso(x); };
  const pairs = [];
  for (const p of W.PRODUCTS) for (const r of reqs.filter(r => r.category_id === p.cat)) pairs.push({ p: ctx.products[p.sku], t: r.test_type_id, interval: r.interval_months });
  // ~6 pairs fall due within 90 days of the as-at date; the rest were tested in the 2026 campaign (Mar–Dec)
  const dueSoon = new Set(R.shuffle(pairs.map((_, i) => i).filter(i => !['CK-CUP-12', 'CK-LID-1220', 'CK-LID-08', 'CK-STR-PAP', 'CK-FNL-OIL'].includes(pairs[i].p.sku) && pairs[i].interval === 12)).slice(0, 6));
  const insertTest = (p, t, date, o = {}) => {
    const tt = ttypes[t]; const s = o.spec || spec(p, t, R);
    const interval = t.startsWith('migration') ? 36 : 12;
    let row;
    if (!s) row = { value: null, unit: null, result_text: 'Not applicable: cold beverage cup', spec_op: null, spec_limit: null, spec_text: null, outcome: 'info', next_due: null };
    else if (s.result) row = { value: null, unit: 'pass/fail', result_text: s.result, spec_op: null, spec_limit: null, spec_text: s.text, outcome: s.result === 'Pass' ? 'pass' : 'fail', next_due: addMonths(date, interval) };
    else {
      const dp = s.dp ?? 1; const v = H.round(s.value, dp);
      const pass = s.op === '>=' ? v >= s.limit : v <= s.limit;
      row = { value: v, unit: s.unit, result_text: o.resultText || null, spec_op: s.op, spec_limit: s.limit, spec_text: `${s.op === '>=' ? '≥' : '≤'} ${s.limit} ${s.unit}`, outcome: pass ? 'pass' : 'fail', next_due: addMonths(date, interval) };
    }
    if ('nextDue' in o) row.next_due = o.nextDue;
    const independent = o.independent ?? (t.startsWith('migration') || (tt && ['heat-retention', 'external-temp', 'lid-retention', 'compression'].includes(t) && ['cups', 'lids'].includes(p.cat)));
    return H.ins('tests', { product_id: p.id, test_type_id: t, method: tt.method, ...row, conditions: o.conditions || s?.cond || null,
      test_date: date, lab: independent ? LAB_IND : LAB_ZEUS, independent: independent ? 1 : 0, accreditation: independent ? 'ISO/IEC 17025, accreditation no. to confirm' : null,
      visible_to_customer: 1, series: o.series || null, document_id: null, notes: o.notes || null, created_by: U.marta,
      created_at: H.ts(H.addDays(date, R.int(3, 9)), 10), updated_at: H.ts(H.addDays(date, R.int(3, 9)), 10) });
  };

  pairs.forEach((pr, i) => {
    const { p, t, interval } = pr;
    if (p.sku === 'CK-FNL-OIL') return;                                  // evidence deliberately missing (INCOMPLETE)
    if (p.sku === 'CK-CUP-12' && ['heat-retention', 'external-temp', 'lid-retention', 'leakage', 'compression'].includes(t)) {
      insertTest(p, t, H.addDays('2025-10-22', R.int(-3, 3)), { nextDue: null });   // prior cycle; the 2026 deck results are added below
      return;
    }
    if (p.sku === 'CK-LID-1220' && ['lid-retention', 'leakage'].includes(t)) { insertTest(p, t, H.addDays('2025-10-22', R.int(-3, 3)), { nextDue: null }); return; }
    if (p.sku === 'CK-STR-PAP' && t === 'cobb') { insertTest(p, t, '2025-11-20', { nextDue: null }); return; }
    let last;
    if (interval === 36) last = H.addDays('2024-05-01', R.int(0, 560));
    else if (p.sku === 'CK-LID-08') last = H.addDays('2025-09-08', R.int(0, 6));   // retest deferred pending rPET change → overdue
    else if (dueSoon.has(i)) last = H.addDays('2025-12-20', R.int(0, 80));
    else last = H.addDays('2026-03-20', R.int(0, 255));
    if (last > H.addDays(AS_AT, -5)) last = H.addDays(AS_AT, -R.int(6, 30));
    if (interval === 12) insertTest(p, t, H.addDays(last, -R.int(350, 380)), { nextDue: null });   // previous cycle (superseded)
    insertTest(p, t, last, p.sku === 'CK-LID-08' ? { notes: 'Annual retest deferred: PS lid to be replaced by rPET lid (NPD-2026-004).' } : {});
  });

  // Deck results: CK-CUP-12 with CK-LID-1220, independent laboratory, 20 Oct 2026
  const cup = ctx.products['CK-CUP-12'], lid = ctx.products['CK-LID-1220'];
  const D = '2026-10-20';
  const sys = 'System test: CK-CUP-12 (12oz DW cup) with CK-LID-1220 lid; fill 92 °C; ambient 20 °C; n = 10';
  const curve = { minutes: [0, 5, 10, 15, 20, 30], beverage: [92.0, 85.1, 79.6, 74.9, 70.8, 64.2], external: [51.0, 56.4, 55.0, 53.1, 51.2, 48.0], specMin: 65 };
  insertTest(cup, 'heat-retention', D, { spec: { value: 70.8, op: '>=', limit: 65, unit: '°C' }, conditions: sys, independent: true, series: JSON.stringify(curve) });
  insertTest(cup, 'external-temp', D, { spec: { value: 56.4, op: '<=', limit: 60, unit: '°C' }, conditions: sys, independent: true, series: JSON.stringify(curve) });
  insertTest(cup, 'lid-retention', D, { spec: { value: 46, op: '>=', limit: 35, unit: 'N', dp: 0 }, conditions: sys, independent: true });
  insertTest(cup, 'leakage', D, { spec: { text: 'No leakage (static 30 min and 45° tilt and shake)', result: 'Pass' }, conditions: sys, independent: true });
  insertTest(cup, 'compression', D, { spec: { value: 312, op: '>=', limit: 250, unit: 'N', dp: 0 }, resultText: 'Pass', conditions: sys, independent: true });
  insertTest(lid, 'lid-retention', D, { spec: { value: 46, op: '>=', limit: 35, unit: 'N', dp: 0 }, conditions: sys, independent: true });
  insertTest(lid, 'leakage', D, { spec: { text: 'No leakage (static 30 min and 45° tilt and shake)', result: 'Pass' }, conditions: sys, independent: true });

  // One failed result with a retest scheduled
  const straw = ctx.products['CK-STR-PAP'];
  ctx.failedTestId = insertTest(straw, 'cobb', '2026-11-24', { spec: { value: 37.6, op: '<=', limit: 30, unit: 'g/m²' }, independent: true, nextDue: '2026-12-22',
    notes: 'Water absorption above limit: straws soften in K-freeze drinks after about 25 min. Sub-supplier adjusting the sizing agent; retest scheduled 22 Dec 2026 on the next production lot.' });
}

// ───────────────────────── audits ─────────────────────────
function audits(ctx, R) {
  const S = code => ctx.sites[code].id;
  const BODY = 'Accredited certification body';
  const list = [
    // site, type, auditor, date, status, result, grade, score, scope, next_due, findings [clause, grade, description, action, owner, due, open]
    ['MFG-A', 'ISO 9001 / ISO 14001', BODY, '2025-03-11', 'completed', 'pass', null, null, 'Recertification: quality and environmental management systems', '2027-03-09', [
      ['ISO 14001 6.1.2', 'observation', 'Aspect register not updated for the new corona-treatment unit.', 'Register updated and reviewed by EHS lead.', 'Site EHS lead', '2025-05-30', false]]],
    ['WH-DUB', 'ISO 9001', BODY, '2025-02-10', 'completed', 'pass', null, null, 'Surveillance: warehousing and distribution', '2026-02-10', []],
    ['MFG-B', 'BRCGS Packaging', BODY, '2025-04-15', 'completed', 'pass_with_actions', 'A', null, 'Thermoforming and injection moulding of PS, PET and rPET food-contact packaging', '2026-04-22', [
      ['4.11.3', 'minor', 'Cleaning schedule for thermoformer TF-2 trim press not signed off on two days.', 'Cleaning records moved to the line HMI with mandatory sign-off.', 'Production manager', '2025-06-15', false]]],
    ['MFG-C', 'BRCGS Packaging', BODY, '2025-06-11', 'completed', 'pass', 'AA', null, 'Converting of paper bags, pockets and wraps; consolidation of fibre and wood items', '2026-06-09', []],
    ['MFG-A', 'BRCGS Packaging', BODY, '2025-08-20', 'completed', 'pass', 'AA', null, 'Manufacture of printed single- and double-wall paper cups and sleeves', '2026-08-18', []],
    ['MFG-B', 'Zeus supplier audit', 'Zeus QA', '2025-10-14', 'completed', 'pass', null, 92, 'Supplier quality audit: rPET intake, decontamination records and migration testing plan', '2026-10-14', [
      ['Zeus SQA 5.2', 'observation', 'rPET intake certificates filed by delivery, not by lot.', 'Filing changed to lot-based index.', 'Site QA lead', '2025-12-01', false]]],
    ['MFG-A', 'FSC CoC', BODY, '2025-12-02', 'completed', 'pass', null, null, 'FSC Chain of Custody annual surveillance (transfer system, FSC Mix Credit)', '2027-01-12', []],
    // last 12 months: 5 completed
    ['MFG-C', 'FSC CoC', BODY, '2026-02-24', 'completed', 'pass', null, null, 'FSC Chain of Custody surveillance (credit system); outsourcing of birch cutlery', '2027-02-24', []],
    ['MFG-B', 'BRCGS Packaging', BODY, '2026-04-22', 'completed', 'pass_with_actions', 'A', null, 'Thermoforming and injection moulding of PS, PET and rPET food-contact packaging', '2027-04-22', [
      ['4.9.1.1', 'minor', 'Blade and sharps register: two replacement trim blades not logged at issue.', 'Blade issue moved to locked dispenser with issue log; refresher training for setters.', 'Production manager', '2026-06-30', false],
      ['5.6.2', 'minor', 'Metal-detection verification frequency on IM-4 not defined in the HACCP plan.', 'HACCP plan to define 2-hourly verification; validation run with test pieces at start of each shift.', 'Site QA lead', '2027-01-31', true],
      ['3.11.2', 'minor', 'Mock recall exercise took 5 h 20 min (target 4 h).', 'Recall procedure simplified; repeat exercise completed in 2 h 45 min.', 'Site QA lead', '2026-07-31', false]]],
    ['MFG-C', 'BRCGS Packaging', BODY, '2026-06-09', 'completed', 'pass', 'AA', null, 'Converting of paper bags, pockets and wraps; consolidation of fibre and wood items', '2027-06-09', [
      ['4.4.4', 'minor', 'Rapid-roll door to the bag hall left open during loading.', 'Door interlock fitted.', 'Maintenance manager', '2026-07-31', false]]],
    ['MFG-A', 'BRCGS Packaging', BODY, '2026-08-18', 'completed', 'pass', 'AA', null, 'Manufacture of printed single- and double-wall paper cups and sleeves', '2027-08-18', [
      ['4.8.2', 'minor', 'Glass and brittle plastic register missing two new inspection lamps on cup line 3.', 'Register updated; line 3 rebuild checklist to include the register.', 'Site QA lead', '2027-01-31', true],
      ['6.3.1', 'minor', 'Calibration label on a check-weigher out of date (certificate valid).', 'Label replaced; calibration labels added to the monthly GMP walk.', 'Maintenance manager', '2026-09-30', false]]],
    ['WH-NORD', 'ISO 9001 / ISO 14001', BODY, '2026-10-06', 'completed', 'pass', null, null, 'Recertification: warehousing, ring-fenced customer stock and distribution', '2027-10-05', [
      ['ISO 9001 8.5.4', 'observation', 'Quarantine bay signage could be clearer for agency staff.', 'Bilingual floor signage added.', 'DC manager', '2026-11-15', false]]],
    // scheduled
    ['MFG-A', 'FSC CoC', BODY, '2027-01-12', 'scheduled', null, null, null, 'FSC Chain of Custody recertification (certificate expires 29 Jan 2027)', null, []],
    ['MFG-C', 'Social / SMETA', 'Independent social auditor', '2027-02-16', 'scheduled', null, null, null, 'SMETA 4-pillar audit (labour, health & safety, environment, business ethics)', null, []],
    ['MFG-A', 'ISO 9001 / ISO 14001', BODY, '2027-03-09', 'scheduled', null, null, null, 'Surveillance: quality and environmental management systems', null, []],
  ];
  let fRef = 0;
  for (const [site, type, auditor, date, status, result, grade, score, scope, nextDue, findings] of list) {
    const majors = 0, minors = findings.filter(f => f[1] === 'minor').length;
    const id = H.ins('audits', { site_id: S(site), audit_type: type, auditor, audit_date: date, status, result, score, grade, scope,
      majors, minors: status === 'completed' ? minors : 0, next_due: nextDue, document_id: null,
      created_at: H.ts(status === 'scheduled' ? '2026-10-01' : date, 9), updated_at: H.ts(status === 'scheduled' ? '2026-11-20' : H.addDays(date, 14), 9) });
    for (const [clause, g, desc, action, owner, due, open] of findings) {
      fRef++;
      H.ins('audit_findings', { audit_id: id, ref: `NC-${date.slice(0, 4)}-${H.pad(fRef, 3)}`, clause, grade: g, description: desc, action, owner, due,
        status: open ? 'open' : 'closed', closed_at: open ? null : H.ts(H.addDays(due, -R.int(3, 20)), 12) });
    }
  }
}
