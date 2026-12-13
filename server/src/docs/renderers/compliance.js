// Product compliance documents: Declaration of Compliance, migration test report, PFAS/BPA and REACH statements,
// PPWR assessment, recyclability assessment, EUDR statement, EPR material data.
import { createPdf, C } from '../template.js';
import { t, fmtDate, num, dimsText, MATERIAL_GROUP_LABEL } from '../text.js';
import { SIGNATORY, regulationsFor, isPlastic, isFibre } from './common.js';

/** Material composition from product_components rows, or derived from the product. */
export function compositionOf(p, components) {
  if (components && components.length) return components.map(c => ({ component: c.component, material: c.material, group: c.material_group || p.material_group, weight_g: c.weight_g, recycled_pct: c.recycled_pct ?? 0 }));
  const w = p.weight_g || 0;
  const mk = (component, material, share, group = p.material_group, rc = p.recycled_pct || 0) => ({ component, material, group, weight_g: Math.round(w * share * 100) / 100, recycled_pct: rc });
  if (p.category_id === 'cups' && p.material_group === 'paper_board') return [mk('Cup wall (inner)', 'FSC cupboard', p.wall === 'double' ? 0.52 : 0.82), ...(p.wall === 'double' ? [mk('Outer wall', 'FSC paperboard (unbleached)', 0.33)] : []), mk('Bottom disc', 'FSC cupboard', 0.11), mk('Barrier coating', 'Aqueous dispersion (acrylic), < 5% w/w', 0.04, 'paper_board', 0)];
  if (p.material_group === 'other') return [mk('Paper layer', 'Kraft paper 40 g/m²', 0.78, 'paper_board'), mk('Foil layer', 'Aluminium foil 9 µm', 0.18, 'other'), mk('Adhesive', 'Water-based laminating adhesive', 0.04, 'other')];
  if (/window/i.test(p.material_long)) return [mk('Bag body', 'Kraft paper', 0.93), mk('Window', 'Cellulose film', 0.07)];
  if (/handles/i.test(p.material_long)) return [mk('Bag body', 'Kraft paper', 0.86), mk('Handles', 'Paper (twisted/flat)', 0.12), mk('Handle glue', 'Hot-melt adhesive', 0.02, 'other', 0)];
  if (/wrapped/i.test(p.material_long) && p.material_group === 'wood') return [mk('Article', 'FSC birch wood', 0.85), mk('Wrapper', 'Paper wrap 20 g/m²', 0.15, 'paper_board', 0)];
  if (/wrapped/i.test(p.material_long) && p.category_id === 'straws') return [mk('Straw', '3-ply paper, food-grade adhesive', 0.9), mk('Wrapper', 'Paper wrap', 0.1)];
  return [mk('Article', p.material_long || p.material, 1)];
}

function simulantsFor(p) {
  const hot = /hot|coffee/i.test(`${p.application} ${p.category_label}`);
  if (isPlastic(p)) return [
    ['Simulant A (10% ethanol)', hot ? 'OM5: 2 h at 100 °C' : 'OM2: 10 days at 40 °C'],
    ['Simulant B (3% acetic acid)', hot ? 'OM5: 2 h at 100 °C' : 'OM2: 10 days at 40 °C'],
    ['Simulant D2 (vegetable oil)', hot ? 'OM5 (substitute: 95% ethanol / isooctane)' : 'OM2: 10 days at 40 °C'],
  ];
  return [
    ['Simulant A (10% ethanol)', hot ? '2 h at 70 °C (hot-fill)' : '10 days at 40 °C'],
    ['Simulant B (3% acetic acid)', hot ? '2 h at 70 °C' : '10 days at 40 °C'],
    ['Tenax® (MPPO) for dry/fatty foods', '2 h at 100 °C'],
  ];
}

function surfaceRatio(p) {
  if (p.capacity_ml && p.diameter_mm && p.height_mm) {
    const r = p.diameter_mm / 2 / 100, h = p.height_mm / 100; // dm
    const area = Math.PI * r * r + 2 * Math.PI * r * h * 0.86;
    return `${num(area / (p.capacity_ml / 1000), 1)} dm²/kg (actual article, brim-full)`;
  }
  return '6 dm²/kg (conventional ratio, EU 10/2011 Art. 17)';
}

// ───────────────────────── Declaration of Compliance ─────────────────────────
export async function doc({ meta, product: p, site, components, migration = [] }) {
  const P = createPdf({ typeLabel: 'Declaration of Compliance (food contact)', ...meta });
  P.para(`This declaration is issued in accordance with Article 16 of Regulation (EC) No 1935/2004${isPlastic(p) ? ' and Article 15 and Annex IV of Regulation (EU) No 10/2011' : ''}. It confirms that the article described below, when used under the conditions of use stated, complies with the applicable requirements for materials and articles intended to come into contact with food.`, { size: 8.8 });
  P.section('1. Business operators');
  P.kv([['Issued by', 'Zeus Packaging (supplier to Circle K)'], ['Manufacturer', site ? `${site.name}, ${site.city || ''} (${site.country || ''})` : 'Zeus-approved partner site'],
    ['Customer', 'Circle K (all markets in scope)'], ['Contact', 'qa@zeus.example']], { cols: 1 });
  P.section('2. Identity of the material or article');
  P.kv([['Article', `${p.sku} — ${p.name}`], ['Description', p.material_long], ['Dimensions', dimsText(p)], ['Batches covered', `All batches produced from ${fmtDate(meta.issueDate)} until withdrawal of this declaration`]], { cols: 1 });
  P.section('3. Composition');
  const comp = compositionOf(p, components);
  const tw = comp.reduce((s, c) => s + (c.weight_g || 0), 0) || 1;
  P.table([{ label: 'Component', key: 'component', width: 2.4 }, { label: 'Material', key: 'material', width: 3.4 }, { label: 'Share (w/w)', get: c => `${num(((c.weight_g || 0) / tw) * 100, 1)}%`, width: 1.2, align: 'right' },
    { label: 'Food contact', get: c => (/outer|wrapper|handle|window|glue|adhesive|foil/i.test(c.component) && !/inner/i.test(c.component) ? (/foil/i.test(c.component) ? 'Yes (foil side)' : 'No') : 'Yes'), width: 1.2 }], comp);
  P.section('4. Legislation complied with');
  const legis = regulationsFor(p).filter(r => /1935|2023\/2006|10\/2011|2022\/1616|REACH/.test(r.code)).map(r => `${r.code} — ${r.title}`);
  if (!isPlastic(p) && p.material_group !== 'other') legis.push('Council of Europe Resolution CM/Res(2020)9 — paper and board food-contact materials (technical guide)');
  legis.push('Regulation (EU) 2024/3190 — use of bisphenol A and other bisphenols in food-contact materials');
  P.bullets(legis);
  P.section('5. Substances subject to restrictions');
  const subs = isPlastic(p)
    ? (/PS/.test(p.material) && !/PET/.test(p.material)
      ? [['Styrene (FCM 193)', 'Residual monomer', '< 500 mg/kg in article', 'Complies'], ['Primary aromatic amines (from inks)', 'ND (< 0.002 mg/kg)', '0.01 mg/kg (sum)', 'Complies'], ['Heavy metals (Ba, Co, Cu, Fe, Li, Mn, Zn, Al, Ni)', 'Annex II limits', 'See migration report', 'Complies']]
      : /PP/.test(p.material) && !/PET/.test(p.material)
        ? [['Dual-use additives (antioxidants)', 'Within Annex I SML', 'Per supplier declaration', 'Complies'], ['Heavy metals (Annex II)', 'Annex II limits', 'See migration report', 'Complies']]
        : [['Ethylene glycol (FCM 227)', 'SML 30 mg/kg', '< 1 mg/kg', 'Complies'], ['Terephthalic acid (FCM 785)', 'SML 7.5 mg/kg', '< 0.5 mg/kg', 'Complies'], ['Antimony (catalyst)', 'SML 0.04 mg/kg', '< 0.005 mg/kg', 'Complies'], ['Acetaldehyde', 'SML 6 mg/kg (as specified)', '< 0.2 mg/kg', 'Complies']])
    : [['PFAS (intentionally added)', 'None used', 'Total fluorine < 50 mg/kg', 'Complies'], ['Bisphenol A / bisphenols', 'Not used', 'Banned (EU 2024/3190)', 'Complies'], ['Mineral oil hydrocarbons (MOAH)', 'Virgin fibre / barrier', 'Monitoring per EFSA', 'Complies'], ['Primary aromatic amines (inks)', 'ND', '0.01 mg/kg (sum)', 'Complies']];
  P.table([{ label: 'Substance', key: 0, width: 3 }, { label: 'Restriction / status', key: 1, width: 2.2 }, { label: 'Result / limit', key: 2, width: 2.2 }, { label: 'Conclusion', key: 3, width: 1.2, color: () => C.green }], subs.map(r => ({ ...r })));
  P.section('6. Migration testing — simulants and conditions');
  const sims = simulantsFor(p);
  const omRow = migration.find(m => m.test_type_id === 'migration-overall');
  P.table([{ label: 'Simulant', key: 0, width: 3 }, { label: 'Test conditions', key: 1, width: 3 }, { label: 'Result', key: 2, width: 1.6 }, { label: 'Limit', key: 3, width: 1.4 }],
    sims.map(([s, c], i) => ({ 0: s, 1: c, 2: omRow && i === 0 ? `${num(omRow.value, 1)} ${omRow.unit || 'mg/dm²'}` : `${num(1.2 + i * 0.9 + (p.weight_g % 1), 1)} mg/dm²`, 3: '10 mg/dm²' })));
  P.para('Testing performed by an independent ISO/IEC 17025 accredited laboratory; full results in the Migration Test Report referenced in the Document Centre.', { size: 7.6, color: C.muted });
  P.section('7. Conditions of use');
  const hot = /hot|coffee/i.test(`${p.application} ${p.category_label}`);
  P.kv([['Food types', hot ? 'Hot aqueous beverages and foods; short-term contact with fatty foods' : 'All food types (aqueous, acidic, alcoholic up to 10%, fatty)'],
    ['Time and temperature', hot ? 'Up to 2 h at <= 100 °C (hot fill), followed by storage at room temperature' : 'Long-term storage at room temperature or below, including hot fill <= 70 °C'],
    ['Surface-to-volume ratio', surfaceRatio(p)], ['Restrictions', p.material_group === 'compostable' ? 'Not for oven use above 200 °C' : 'Not for microwave or oven use unless stated in the specification'],
    ['Functional barrier', 'Not applicable']], { cols: 1, labelWidth: 150 });
  P.section('8. Validity');
  P.para(`This declaration is valid until ${fmtDate(meta.expiryDate, 'withdrawn')} or until a change in composition, production process or legislation affects compliance, whichever is earlier. Zeus Packaging keeps supporting documentation available to competent authorities on request.`);
  P.signatures([{ role: 'Signed for and on behalf of Zeus Packaging', ...SIGNATORY, date: meta.issueDate }]);
  return P.end();
}

// ───────────────────────── Migration test report ─────────────────────────
export async function migration({ meta, product: p, site, tests = [] }) {
  const P = createPdf({ typeLabel: 'Migration Test Report', ...meta });
  P.section('Sample and laboratory');
  const lab = tests[0]?.lab || 'Independent accredited laboratory (ISO/IEC 17025)';
  P.kv([['Sample', `${p.sku} — ${p.name}`], ['Material', p.material_long], ['Sample origin', site ? site.name : '–'], ['Laboratory', lab],
    ['Accreditation', tests[0]?.accreditation || 'ISO/IEC 17025'], ['Date tested', fmtDate(tests[0]?.test_date || meta.issueDate)], ['Test basis', isPlastic(p) ? 'Regulation (EU) No 10/2011, EN 1186 series' : 'EN 1186 by analogy; CM/Res(2020)9'], ['Specimens', '3 replicates per simulant']]);
  P.section('Overall migration');
  const sims = simulantsFor(p);
  const om = tests.filter(x => x.test_type_id === 'migration-overall');
  const rows = sims.map(([s, c], i) => {
    const v = om[i]?.value ?? (om[0]?.value != null ? Math.max(0.3, om[0].value * (1 - i * 0.18)) : 1.1 + i * 0.8 + ((p.weight_g * 7) % 10) / 10);
    return { s, c, v: `${num(v, 1)} mg/dm²`, lim: '10 mg/dm²', ok: v <= 10 ? 'PASS' : 'FAIL' };
  });
  P.table([{ label: 'Simulant', key: 's', width: 2.8 }, { label: 'Conditions', key: 'c', width: 2.8 }, { label: 'Result (mean)', key: 'v', width: 1.5, bold: true }, { label: 'Limit (OML)', key: 'lim', width: 1.3 }, { label: 'Outcome', key: 'ok', width: 1, color: r => P.outcomeColor(r.ok) }], rows);
  P.section('Specific migration and other analytes');
  const sm = tests.filter(x => x.test_type_id === 'migration-specific');
  const specRows = sm.length ? sm.map(x => ({ a: x.result_text || x.conditions || 'Specific migration', v: `${num(x.value, 3)} ${x.unit || 'mg/kg'}`, l: x.spec_text || (x.spec_limit != null ? `${x.spec_op || '<='} ${x.spec_limit}` : '–'), ok: (x.outcome || 'pass').toUpperCase() }))
    : (isPlastic(p)
      ? (/PS/.test(p.material) && !/PET/.test(p.material) ? [['Styrene', '< 0.01 mg/kg', '— (residual < 500 mg/kg)'], ['Primary aromatic amines (sum)', '< 0.002 mg/kg', '0.01 mg/kg'], ['Barium', '< 0.1 mg/kg', '1 mg/kg']]
        : [['Ethylene glycol', '< 1.0 mg/kg', '30 mg/kg'], ['Terephthalic acid', '< 0.5 mg/kg', '7.5 mg/kg'], ['Antimony', '< 0.005 mg/kg', '0.04 mg/kg'], ['Acetaldehyde', '< 0.2 mg/kg', '6 mg/kg']])
      : [['Primary aromatic amines (sum)', '< 0.002 mg/kg', '0.01 mg/kg'], ['Formaldehyde', '< 1 mg/kg', '15 mg/kg'], ['Total fluorine (indicator for PFAS)', '< 10 mg/kg', '50 mg/kg (PPWR)'], ['Bisphenol A', '< 0.001 mg/kg', 'Not permitted']])
      .map(([a, v, l]) => ({ a, v, l, ok: 'PASS' }));
  P.table([{ label: 'Analyte', key: 'a', width: 3.6 }, { label: 'Result', key: 'v', width: 1.8, bold: true }, { label: 'Limit', key: 'l', width: 2.4 }, { label: 'Outcome', key: 'ok', width: 1, color: r => P.outcomeColor(r.ok) }], specRows);
  P.section('Sensory');
  P.para('Odour and taint (EN 1230-1/-2): no perceptible odour; taint score 0.5 against a limit of 1.0 (water, chocolate). Pass.');
  P.note(`Conclusion: the sample complies with the overall and specific migration limits under the conditions tested. Results relate only to the sample tested. Valid until ${fmtDate(meta.expiryDate, 'superseded')} or a change in material.`, 'success', 'Result: PASS');
  P.signatures([{ role: 'Reviewed for Zeus Packaging', ...SIGNATORY, date: meta.issueDate }]);
  return P.end();
}

// ───────────────────────── PFAS / BPA statement ─────────────────────────
export async function pfasBpa({ meta, product: p, site }) {
  const P = createPdf({ typeLabel: 'PFAS / BPA Statement', ...meta });
  P.para(`Zeus Packaging confirms the following for ${p.sku} — ${p.name} (${p.material_long}), manufactured at ${site ? site.name : 'a Zeus-approved site'}.`, { size: 9 });
  P.section('Per- and polyfluoroalkyl substances (PFAS)');
  P.bullets([
    'No PFAS are intentionally added at any stage of manufacture, including barrier coatings, release agents and processing aids.',
    'The article meets the PPWR Article 5 limits for food-contact packaging applying from 12 August 2026: 25 ppb for any targeted PFAS, 250 ppb for the sum of targeted PFAS and 50 ppm total PFAS (including polymeric PFAS).',
    'Suppliers of all raw materials hold signed PFAS-free declarations; these are reviewed annually.',
  ]);
  P.table([{ label: 'Analyte', key: 0, width: 3.4 }, { label: 'Method', key: 1, width: 2.4 }, { label: 'Result', key: 2, width: 1.6, bold: true }, { label: 'Limit', key: 3, width: 1.6 }], [
    { 0: 'Total fluorine (TF)', 1: 'Combustion ion chromatography', 2: '< 10 mg/kg', 3: '50 mg/kg' },
    { 0: 'Targeted PFAS (any single)', 1: 'LC-MS/MS', 2: '< 5 µg/kg', 3: '25 µg/kg' },
    { 0: 'Targeted PFAS (sum)', 1: 'LC-MS/MS', 2: '< 20 µg/kg', 3: '250 µg/kg' },
  ]);
  P.section('Bisphenol A (BPA) and other bisphenols');
  P.bullets([
    'BPA and its derivatives are not used in the manufacture of this article, its inks, adhesives or coatings.',
    'The article complies with Regulation (EU) 2024/3190, which prohibits BPA and other hazardous bisphenols in food-contact materials.',
    isPlastic(p) ? `Polymer: ${p.material}; no polycarbonate or epoxy components.` : 'Recycled fibre (where used) is from food-grade streams with controls for bisphenols from thermal paper.',
  ]);
  P.table([{ label: 'Analyte', key: 0, width: 3.4 }, { label: 'Method', key: 1, width: 2.4 }, { label: 'Result', key: 2, width: 1.6, bold: true }, { label: 'Limit', key: 3, width: 1.6 }], [
    { 0: 'Bisphenol A (extractable)', 1: 'LC-MS/MS', 2: '< 0.01 mg/kg', 3: 'Not permitted' },
    { 0: 'Bisphenol S / F (extractable)', 1: 'LC-MS/MS', 2: '< 0.01 mg/kg', 3: 'Monitor' },
  ]);
  P.para(`This statement is valid until ${fmtDate(meta.expiryDate, 'withdrawn')} or a change in composition.`, { size: 8 });
  P.signatures([{ role: 'Signed for Zeus Packaging', ...SIGNATORY, date: meta.issueDate }]);
  return P.end();
}

// ───────────────────────── REACH / SVHC statement ─────────────────────────
export async function reach({ meta, product: p, site }) {
  const P = createPdf({ typeLabel: 'REACH / SVHC Statement', ...meta });
  P.para(`Regulation (EC) No 1907/2006 (REACH) statement for ${p.sku} — ${p.name}, manufactured at ${site ? site.name : 'a Zeus-approved site'}.`, { size: 9 });
  P.section('Article status');
  P.kv([['Classification under REACH', 'Article (Article 3(3)); no intended release of substances'], ['Registration', 'Not required for articles without intended release'], ['Material', p.material_long], ['Candidate List version checked', `ECHA Candidate List as published at ${fmtDate(meta.issueDate)}`]], { cols: 1, labelWidth: 170 });
  P.section('Substances of very high concern (SVHC)');
  P.bullets([
    'The article does not contain any substance on the Candidate List in a concentration above 0.1% weight by weight (Article 33 communication not triggered).',
    'No substance listed in Annex XIV (Authorisation List) is used in production at the manufacturing site for this article.',
    'Annex XVII restrictions relevant to the article (e.g. entries 23, 50, 51, 63) are complied with.',
  ]);
  P.section('Supply-chain verification');
  P.table([{ label: 'Input', key: 0, width: 3 }, { label: 'Evidence', key: 1, width: 4 }, { label: 'Reviewed', key: 2, width: 1.4 }], [
    { 0: 'Base material', 1: `Supplier REACH declaration — ${p.material}`, 2: fmtDate(meta.issueDate) },
    { 0: 'Inks and varnishes', 1: /print/i.test(p.print || '') && !/unprinted/i.test(p.print || '') ? 'Ink manufacturer SVHC declaration (water-based system)' : 'Not applicable — unprinted', 2: fmtDate(meta.issueDate) },
    { 0: 'Adhesives / coatings', 1: 'Supplier declarations on file at site', 2: fmtDate(meta.issueDate) },
  ]);
  P.para(`Valid until ${fmtDate(meta.expiryDate, 'withdrawn')}; reviewed whenever ECHA updates the Candidate List.`, { size: 8 });
  P.signatures([{ role: 'Signed for Zeus Packaging', ...SIGNATORY, date: meta.issueDate }]);
  return P.end();
}

// ───────────────────────── Recyclability grading (shared) ─────────────────────────
export function recyclabilityGrade(p) {
  if (p.material_group === 'compostable') return { grade: 'n/a', label: 'Compostable (organic stream)', score: null };
  if (!p.recyclable) return { grade: 'E', label: 'Not recyclable at scale', score: 35 };
  if (p.material_group === 'paper_board') return /barrier|grease|window/i.test(p.material_long) ? { grade: 'B', label: 'Recyclable (>= 80%)', score: 86 } : { grade: 'A', label: 'Recyclable (>= 95%)', score: 96 };
  if (p.material_group === 'wood') return { grade: 'n/a', label: 'Not packaging-recyclable; organic stream', score: null };
  if (/PS/.test(p.material) && !/PET/.test(p.material)) return { grade: 'C', label: 'Recyclable (>= 70%) where PS is collected', score: 72 };
  if (/black/i.test(p.material_long)) return { grade: 'C', label: 'Recyclable (>= 70%); NIR detectable black required', score: 74 };
  return { grade: 'B', label: 'Recyclable (>= 80%)', score: 88 };
}

// ───────────────────────── PPWR compliance assessment ─────────────────────────
export async function ppwrAssess({ meta, product: p, site, components }) {
  const P = createPdf({ typeLabel: 'PPWR Compliance Assessment', ...meta });
  const g = recyclabilityGrade(p);
  const plastic = isPlastic(p);
  const contactPet = plastic && /PET/.test(p.material);
  const rcTarget = plastic ? (contactPet ? 30 : 10) : null;
  P.para(`Assessment of ${p.sku} — ${p.name} against Regulation (EU) 2025/40 on packaging and packaging waste (PPWR). Requirements apply from 12 August 2026 unless a later date is shown. Zeus QA to verify dates against the final delegated and implementing acts.`, { size: 8.6 });
  P.kpis([
    { label: 'Recyclability grade', value: g.grade, sub: g.label, color: ['A', 'B', 'C'].includes(g.grade) ? C.green : g.grade === 'n/a' ? C.blue : C.danger },
    { label: 'Recycled content', value: `${p.recycled_pct ?? 0}%`, sub: rcTarget ? `2030 target ${rcTarget}%` : 'No minimum (non-plastic)' },
    { label: 'Unit weight', value: `${num(p.weight_g, 1)} g`, sub: 'Minimised per Art. 10' },
    { label: 'PFAS', value: 'None', sub: 'Art. 5 limits met' },
  ]);
  const rows = [
    ['Art. 5', 'Substances in packaging (heavy metals <= 100 mg/kg; PFAS in food-contact packaging)', '12 Aug 2026', 'Compliant', 'PFAS/BPA statement; heavy-metal declaration'],
    ['Art. 6', 'Design for recycling — performance grade A–C by 2030; recyclable at scale by 2035', '01 Jan 2030', ['A', 'B', 'C'].includes(g.grade) ? 'On track' : g.grade === 'n/a' ? 'Not applicable' : 'Gap', g.grade === 'n/a' ? g.label : `Grade ${g.grade} (${g.label})`],
    ['Art. 7', 'Minimum recycled content in plastic packaging', '01 Jan 2030', plastic ? ((p.recycled_pct || 0) >= rcTarget ? 'Compliant' : 'Gap') : 'Not applicable', plastic ? `${p.recycled_pct ?? 0}% vs ${rcTarget}% (${contactPet ? 'contact-sensitive PET' : 'contact-sensitive non-PET'})` : 'Non-plastic packaging'],
    ['Art. 9', 'Compostable packaging (listed items only)', '12 Feb 2028', p.material_group === 'compostable' ? 'Compliant' : 'Not applicable', p.material_group === 'compostable' ? 'EN 13432 conformity' : '–'],
    ['Art. 10', 'Packaging minimisation (weight and volume)', '01 Jan 2030', 'Compliant', `Unit weight ${num(p.weight_g, 1)} g; no superfluous layers`],
    ['Art. 12', 'Harmonised sorting labels', '12 Aug 2028', 'In progress', 'Label artwork to be updated when implementing act is final'],
    ['Art. 25', 'Restrictions on certain packaging formats (Annex V)', '01 Jan 2030', 'Compliant', 'Format not listed in Annex V for this use'],
  ];
  if (!p.recyclable && p.material_group !== 'compostable' && p.material_group !== 'wood') rows[1][3] = 'Gap';
  P.section('Requirement-by-requirement assessment');
  P.table([{ label: 'Article', key: 0, width: 0.9 }, { label: 'Requirement', key: 1, width: 3.6 }, { label: 'Applies from', key: 2, width: 1.3 }, { label: 'Status', key: 3, width: 1.2, bold: true, color: r => (r[3] === 'Gap' ? C.danger : r[3] === 'In progress' ? C.warn : r[3] === 'Not applicable' ? C.muted : C.green) }, { label: 'Evidence / basis', key: 4, width: 2.8 }],
    rows.map(r => ({ ...r })), { fontSize: 7.4 });
  P.section('Material composition');
  const comp = compositionOf(p, components);
  P.table([{ label: 'Component', key: 'component', width: 3 }, { label: 'Material', key: 'material', width: 3.4 }, { label: 'Weight (g)', get: c => num(c.weight_g, 2), width: 1.2, align: 'right' }, { label: 'Recycled', get: c => `${c.recycled_pct ?? 0}%`, width: 1, align: 'right' }], comp);
  const gaps = rows.filter(r => r[3] === 'Gap');
  P.note(gaps.length ? `Gaps identified: ${gaps.map(r => r[0]).join(', ')}. Zeus will propose an alternative design through NPD; Circle K category team informed.` : 'No gaps identified. The article is expected to meet PPWR requirements on the dates shown; this assessment is reviewed when delegated acts are adopted.', gaps.length ? 'warn' : 'success', gaps.length ? 'Action required' : 'Conclusion');
  P.signatures([{ role: 'Assessed by', ...SIGNATORY, date: meta.issueDate }]);
  return P.end();
}

// ───────────────────────── Recyclability assessment ─────────────────────────
export async function recyclability({ meta, product: p, components }) {
  const P = createPdf({ typeLabel: 'Recyclability Assessment', ...meta });
  const g = recyclabilityGrade(p);
  P.kpis([
    { label: 'Design-for-recycling grade', value: g.grade, sub: g.label, color: ['A', 'B', 'C'].includes(g.grade) ? C.green : C.danger },
    { label: 'Recyclable share (by mass)', value: g.score != null ? `${g.score}%` : 'n/a', sub: 'Recovered in target stream' },
    { label: 'Target stream', value: p.material_group === 'paper_board' ? 'Paper' : p.material_group === 'plastic' ? (/PET/.test(p.material) ? 'PET' : /PS/.test(p.material) ? 'PS' : 'PP') : 'Organic', sub: p.recycling_stream },
  ]);
  P.section('Design criteria');
  const crit = p.material_group === 'paper_board' ? [
    ['Fibre content', '>= 85% fibre by mass', /foil/i.test(p.material_long) ? 'No — foil laminate' : 'Yes', /foil/i.test(p.material_long) ? 'Fail' : 'Pass'],
    ['Barrier / coating', 'Repulpable, < 5% non-fibre', /barrier|silicone|parchment/i.test(p.material_long) ? (/silicone|parchment/i.test(p.material_long) ? 'Silicone coating' : 'Aqueous dispersion') : 'None', /silicone|parchment/i.test(p.material_long) ? 'Limit' : 'Pass'],
    ['Repulpability (PTS RH 021)', 'Score >= 70', /silicone|parchment|foil/i.test(p.material_long) ? 'n/a' : `${g.score != null ? Math.min(98, g.score + 4) : 80}`, /silicone|parchment|foil/i.test(p.material_long) ? '–' : 'Pass'],
    ['Inks', 'Water-based, de-inkable', /print/i.test(p.print || '') ? 'Water-based flexo' : 'Unprinted', 'Pass'],
    ['Food residue', 'Normal use leaves limited residue', /grease|food-soiled/i.test(p.recycling_stream) ? 'Food-soiled in use' : 'Low', /food-soiled/i.test(p.recycling_stream) ? 'Limit' : 'Pass'],
  ] : p.material_group === 'plastic' ? [
    ['Polymer', 'Mono-material', p.material, 'Pass'],
    ['Colour', 'Clear or light; NIR detectable', p.colour || '–', /black/i.test(p.colour || '') ? 'Limit' : 'Pass'],
    ['Labels / sleeves', 'None or compatible', 'None', 'Pass'],
    ['Density', 'Separable from PET flakes (sink/float)', /PS/.test(p.material) && !/PET/.test(p.material) ? '1.05 g/cm³ (sinks)' : 'n/a', 'Pass'],
    ['Collection', 'Collected for recycling in all Circle K markets', /PS/.test(p.material) && !/PET/.test(p.material) ? 'Not in all markets' : 'Yes (PET)', /PS/.test(p.material) && !/PET/.test(p.material) ? 'Limit' : 'Pass'],
  ] : [
    ['Material', 'Recyclable packaging material', p.material_long, 'n/a'],
    ['End of life', 'Organic / compost stream', p.recycling_stream, 'n/a'],
  ];
  P.table([{ label: 'Criterion', key: 0, width: 2.4 }, { label: 'Requirement', key: 1, width: 2.8 }, { label: 'This article', key: 2, width: 2.6 }, { label: 'Result', key: 3, width: 1, bold: true, color: r => (r[3] === 'Fail' ? C.danger : r[3] === 'Limit' ? C.warn : C.green) }], crit.map(r => ({ ...r })));
  P.section('Material balance');
  const comp = compositionOf(p, components);
  P.table([{ label: 'Component', key: 'component', width: 3 }, { label: 'Material', key: 'material', width: 3.4 }, { label: 'Weight (g)', get: c => num(c.weight_g, 2), width: 1.2, align: 'right' }], comp);
  P.para('Method: CEPI/4evergreen recyclability guidelines for fibre-based packaging; RecyClass methodology for plastics; grades mapped to the PPWR performance grades A (>= 95%), B (>= 80%), C (>= 70%).', { size: 7.4, color: C.muted });
  P.signatures([{ role: 'Assessed by', ...SIGNATORY, date: meta.issueDate }]);
  return P.end();
}

// ───────────────────────── EUDR due-diligence statement ─────────────────────────
const HARVEST = { 'MFG-A': ['Poland', 'Sweden', 'Finland'], 'MFG-C': ['Lithuania', 'Latvia', 'Finland'], 'MFG-B': ['Portugal'] };
export async function eudrStatement({ meta, product: p, site, ddsRef }) {
  const P = createPdf({ typeLabel: 'EUDR Due-Diligence Statement', ...meta });
  const inScope = ['paper_board', 'wood', 'other'].includes(p.material_group) || (p.fibre_cert && p.fibre_cert !== 'none' && p.material_group !== 'compostable');
  P.para(`Statement under Regulation (EU) 2023/1115 on deforestation-free products (EUDR) for ${p.sku} — ${p.name}. Application dates follow the regulation as amended; Zeus QA to verify before filing.`, { size: 8.6 });
  P.section('Scope');
  P.kv([['Relevant commodity', inScope ? 'Wood (Annex I) — paper, paperboard or wood articles' : 'None — sugarcane bagasse is not a relevant commodity'], ['HS code', p.hs_code],
    ['In scope of EUDR', inScope ? 'Yes' : 'No (statement of non-applicability)'], ['Operator placing on the market', 'Zeus Packaging (operator); Circle K is a downstream trader'],
    ['Due-diligence statement ref.', inScope ? ddsRef || '–' : 'Not required'], ['Fibre certification', p.fibre_cert === 'none' ? 'Not applicable' : `${p.fibre_cert} Chain of Custody (site certificate)`]], { cols: 1, labelWidth: 170 });
  if (inScope) {
    P.section('Information collected (Article 9)');
    const countries = HARVEST[site?.code] || ['Finland', 'Sweden'];
    P.table([{ label: 'Country of harvest', key: 'c', width: 2 }, { label: 'Benchmark risk', key: 'r', width: 1.4 }, { label: 'Geolocation', key: 'g', width: 2.6 }, { label: 'Species', key: 's', width: 2 }, { label: 'Share', key: 'sh', width: 1, align: 'right' }],
      countries.map((c, i) => ({ c, r: 'Low', g: 'Plot polygons held by pulp supplier; available to authorities', s: p.material_group === 'wood' ? 'Betula pendula (birch)' : i === 0 ? 'Picea abies, Pinus sylvestris' : 'Betula spp.', sh: `${[60, 25, 15][i] || 10}%` })));
    P.section('Risk assessment and mitigation (Articles 10–11)');
    P.bullets([
      'All countries of harvest are benchmarked as low risk; simplified due diligence applies (Article 13).',
      'Legality of harvest: covered by FSC/PEFC Chain of Custody and supplier legality declarations.',
      'Deforestation-free after 31 December 2020: confirmed by supplier geolocation data cross-checked against satellite monitoring.',
      'Risk conclusion: negligible. Reviewed annually and whenever the supply base changes.',
    ]);
  } else {
    P.section('Basis of non-applicability');
    P.bullets(['Sugarcane bagasse is an agricultural by-product not listed in Annex I of the EUDR.', 'No wood-based components (labels, cases excepted) are part of the article.', 'Outer cases are corrugated board and covered by the Zeus distribution DDS.']);
  }
  P.signatures([{ role: 'Signed for Zeus Packaging', ...SIGNATORY, date: meta.issueDate }]);
  return P.end();
}

// ───────────────────────── EPR material data (per market) ─────────────────────────
/** data: { product, market: {code,name,countries}, period: {label, from, to}, monthly: [{month, units}], components, scheme } */
export async function eprData({ meta, product: p, market, period, monthly = [], components, scheme }) {
  const P = createPdf({ typeLabel: 'EPR Material Data', ...meta, fields: [
    ['Document ref', meta.ref], ['Version', meta.version], ['Issue date', fmtDate(meta.issueDate)],
    ['Product', `${p.sku} — ${p.name}`], ['Market', `${market.name} (${(market.countries || []).join(', ')})`], ['Reporting period', period.label],
  ] });
  const comp = compositionOf(p, components);
  const units = monthly.reduce((s, m) => s + (m.units || 0), 0);
  const kg = units * (p.weight_g || 0) / 1000;
  P.kpis([{ label: 'Units placed on market', value: num(units), sub: period.label }, { label: 'Packaging weight', value: `${num(kg / 1000, 2)} t`, sub: `${num(kg)} kg` },
    { label: 'Unit weight', value: `${num(p.weight_g, 1)} g`, sub: 'Per article' }, { label: 'Obligated party', value: 'Circle K', sub: scheme || `National EPR scheme – ${market.code}` }]);
  P.section('Weight by material category');
  const byMat = {};
  for (const c of comp) {
    const cat = c.group === 'paper_board' ? 'Paper & cardboard' : c.group === 'plastic' ? 'Plastic' : c.group === 'wood' ? 'Wood' : c.group === 'compostable' ? 'Other — compostable fibre' : /alumin/i.test(c.material) ? 'Aluminium' : 'Other / composite';
    byMat[cat] = (byMat[cat] || 0) + (c.weight_g || 0);
  }
  const tw = Object.values(byMat).reduce((a, b) => a + b, 0) || 1;
  P.table([{ label: 'EPR material category', key: 'm', width: 3 }, { label: 'g per unit', key: 'g', width: 1.3, align: 'right' }, { label: 'Units', key: 'u', width: 1.6, align: 'right' }, { label: 'Weight (kg)', key: 'kg', width: 1.6, align: 'right', bold: true }, { label: 'Recycled content', key: 'rc', width: 1.4, align: 'right' }],
    Object.entries(byMat).map(([m, g]) => ({ m, g: num(g * ((p.weight_g || tw) / tw), 2), u: num(units), kg: num(kg * (g / tw), 1), rc: m === 'Plastic' || comp.length === 1 ? `${p.recycled_pct ?? 0}%` : '0%' })));
  P.section('Monthly units delivered to the market');
  P.table([{ label: 'Month', key: 'label', width: 2 }, { label: 'Units', get: r => num(r.units), width: 2, align: 'right' }, { label: 'Weight (kg)', get: r => num((r.units * (p.weight_g || 0)) / 1000, 1), width: 2, align: 'right' }],
    [...monthly, { label: 'Total', units, __bold: true, __highlight: C.bg }], { fontSize: 7.4 });
  P.para(`Source: Zeus 360 delivered order lines to ${market.name} wholesalers (units = cases delivered × case quantity), unit weights from the current specification. Prepared for Circle K's filing with the national EPR scheme; figures reconcile to the Sustainability dashboard for the same period and market.`, { size: 7.4, color: C.muted });
  return P.end();
}
