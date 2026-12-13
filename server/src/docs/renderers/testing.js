// Quality & testing documents: performance test report, factory QC record, certificate of analysis, audit report.
import { createPdf, C, PAGE, CONTENT_W } from '../template.js';
import { t, fmtDate, num } from '../text.js';
import { SIGNATORY } from './common.js';

function specText(x) {
  if (x.spec_text) return x.spec_text;
  if (x.spec_limit != null) return `${x.spec_op || '>='} ${num(x.spec_limit, x.spec_limit % 1 ? 1 : 0)} ${x.unit && x.unit !== 'pass/fail' ? x.unit : ''}`.trim();
  return '–';
}
function resultText(x) {
  if (x.value != null && x.unit !== 'pass/fail') return `${num(x.value, Math.abs(x.value) < 10 && x.value % 1 ? 2 : 1)} ${x.unit || ''}`.trim();
  return x.result_text || (x.outcome ? x.outcome.toUpperCase() : '–');
}

function parseSeries(s) {
  if (!s) return null;
  let a; try { a = typeof s === 'string' ? JSON.parse(s) : s; } catch { return null; }
  if (a && !Array.isArray(a)) a = a.points || a.data || a.series || null;
  if (!Array.isArray(a) || a.length < 2) return null;
  const pts = a.map((e, i) => typeof e === 'number' ? [i, e] : Array.isArray(e) ? [Number(e[0]), Number(e[1])] : [Number(e.t ?? e.min ?? e.minute ?? e.x ?? i), Number(e.v ?? e.value ?? e.temp ?? e.y)]);
  return pts.every(p => Number.isFinite(p[0]) && Number.isFinite(p[1])) ? pts : null;
}

function lineChart(P, pts, { title, xLabel, yLabel }) {
  const { doc } = P; const h = 120;
  P.ensure(h + 34);
  doc.font('Helvetica-Bold').fontSize(8).fillColor(C.navyDark).text(t(title), PAGE.ml, doc.y);
  const y = doc.y + 4, x0 = PAGE.ml + 30, w = CONTENT_W - 40;
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  const xmin = Math.min(...xs), xmax = Math.max(...xs), ymin = Math.floor(Math.min(...ys) / 10) * 10, ymax = Math.ceil(Math.max(...ys) / 10) * 10 || 10;
  const X = v => x0 + ((v - xmin) / (xmax - xmin || 1)) * w, Y = v => y + h - ((v - ymin) / (ymax - ymin || 1)) * h;
  doc.save().lineWidth(0.4).strokeColor(C.line);
  for (let g = 0; g <= 4; g++) { const v = ymin + ((ymax - ymin) * g) / 4; doc.moveTo(x0, Y(v)).lineTo(x0 + w, Y(v)).stroke(); doc.font('Helvetica').fontSize(6).fillColor(C.muted).text(num(v, v % 1 ? 1 : 0), PAGE.ml, Y(v) - 3, { width: 26, align: 'right', lineBreak: false }); }
  doc.restore();
  doc.save().lineWidth(1.6).strokeColor(C.blue);
  pts.forEach((p, i) => (i ? doc.lineTo(X(p[0]), Y(p[1])) : doc.moveTo(X(p[0]), Y(p[1]))));
  doc.stroke().restore();
  pts.forEach(p => doc.circle(X(p[0]), Y(p[1]), 1.6).fill(C.blue));
  [xmin, (xmin + xmax) / 2, xmax].forEach(v => doc.font('Helvetica').fontSize(6).fillColor(C.muted).text(num(v), X(v) - 15, y + h + 3, { width: 30, align: 'center', lineBreak: false }));
  doc.font('Helvetica').fontSize(6.4).fillColor(C.muted).text(t(`${xLabel}  ·  ${yLabel}`), x0, y + h + 12, { width: w, align: 'center', lineBreak: false });
  doc.y = y + h + 26; doc.x = PAGE.ml;
}

// ───────────────────────── Performance test report ─────────────────────────
/** data: { meta, products: [product rows], tests: [tests rows + test_name, method_text], summary? } */
export async function perfTest({ meta, products = [], tests = [] }) {
  const P = createPdf({ typeLabel: 'Performance Test Report', ...meta });
  const multi = products.length > 1;
  const pass = tests.filter(x => x.outcome === 'pass').length, fail = tests.filter(x => x.outcome === 'fail').length;
  const labs = [...new Set(tests.map(x => x.lab).filter(Boolean))];
  const independent = tests.some(x => x.independent);
  P.kpis([
    { label: 'Tests reported', value: num(tests.length), sub: `${products.length} product${products.length === 1 ? '' : 's'}` },
    { label: 'Passed', value: num(pass), sub: tests.length ? `${num((pass / tests.length) * 100, 0)}% of tests` : '–', color: C.green },
    { label: 'Failed', value: num(fail), sub: fail ? 'Retest scheduled' : 'None', color: fail ? C.danger : C.green, subColor: fail ? C.danger : C.muted },
    { label: 'Laboratory', value: independent ? 'Independent' : 'Zeus / site lab', sub: labs[0] || 'Zeus QA laboratory' },
  ]);
  P.section('Samples');
  P.table([{ label: 'SKU', key: 'sku', width: 1.4, bold: true }, { label: 'Product', key: 'name', width: 2.6 }, { label: 'Material', key: 'material', width: 2.6 }, { label: 'Weight', get: p => `${num(p.weight_g, 1)} g`, width: 0.9, align: 'right' }], products);
  P.section('Results');
  P.table([
    { label: 'Test and method', get: x => `${x.test_name || x.test_type_id}\n${x.method || x.method_text || ''}`, width: 3.3 },
    ...(multi ? [{ label: 'SKU', get: x => x.sku, width: 1.3 }] : []),
    { label: 'Conditions', get: x => x.conditions || '–', width: 1.8 },
    { label: 'Specification', get: specText, width: 1.3 },
    { label: 'Result', get: resultText, width: 1.1, bold: true },
    { label: 'Outcome', get: x => (x.outcome || '').toUpperCase(), width: 0.9, bold: true, color: x => P.outcomeColor(x.outcome) },
    { label: 'Date', get: x => fmtDate(x.test_date), width: 1.1 },
  ], tests, { fontSize: 7.2 });
  for (const x of tests) {
    const pts = parseSeries(x.series);
    if (pts) { lineChart(P, pts, { title: `${x.test_name || x.test_type_id} — ${x.sku || ''} curve`, xLabel: 'Time (min)', yLabel: x.unit || '' }); break; }
  }
  P.section('Laboratory');
  P.kv([['Laboratory', labs.join('; ') || 'Zeus QA laboratory'], ['Accreditation', [...new Set(tests.map(x => x.accreditation).filter(Boolean))].join('; ') || (independent ? 'ISO/IEC 17025' : 'Internal — calibrated equipment')],
    ['Sampling', 'Random from production, 10 units per test unless stated'], ['Conditioning', '23 °C, 50% RH, 24 h (ISO 187)']], { cols: 1 });
  const fails = tests.filter(x => x.outcome === 'fail');
  if (fails.length) P.note(fails.map(x => `${x.test_name || x.test_type_id} (${x.sku || ''}) failed on ${fmtDate(x.test_date)}: ${resultText(x)} against ${specText(x)}.${x.next_due ? ` Retest due ${fmtDate(x.next_due)}.` : ''}${x.notes ? ` ${x.notes}` : ''}`).join('\n'), 'danger', 'Non-conforming results');
  else P.note('All results meet the specification. Results relate only to the samples tested.', 'success', 'Conclusion');
  P.signatures([{ role: 'Reviewed and approved', ...SIGNATORY, date: meta.issueDate }]);
  return P.end();
}

// ───────────────────────── Factory QC record ─────────────────────────
/** data: { meta, product, site, period: {label}, batches: [batch rows] } */
export async function qcRecord({ meta, product: p, site, period, batches = [] }) {
  const P = createPdf({ typeLabel: 'Factory QC Record', ...meta });
  const cases = batches.reduce((s, b) => s + (b.qty_cases || 0), 0), insp = batches.reduce((s, b) => s + (b.inspected || 0), 0), def = batches.reduce((s, b) => s + (b.defects || 0), 0);
  const ppm = insp ? (def / insp) * 1e6 : null;
  const released = batches.filter(b => b.result === 'released').length;
  P.kpis([
    { label: 'Batches', value: num(batches.length), sub: period?.label || '' }, { label: 'Cases produced', value: num(cases), sub: `${num(cases * (p.case_qty || 0) / 1e6, 2)} m units` },
    { label: 'Mean defect rate', value: ppm != null ? `${num(ppm)} ppm` : '–', sub: 'Limit 250 ppm', color: ppm != null && ppm > 250 ? C.danger : C.green },
    { label: 'Released', value: batches.length ? `${num((released / batches.length) * 100, 1)}%` : '–', sub: `${batches.length - released} held / rejected` },
  ]);
  P.section('In-process controls');
  P.table([{ label: 'Control', key: 0, width: 2.6 }, { label: 'Frequency', key: 1, width: 1.8 }, { label: 'Limit', key: 2, width: 2.4 }, { label: 'Method', key: 3, width: 2.2 }], [
    { 0: 'Unit weight', 1: 'Every 2 h per line', 2: `${num(p.weight_g, 1)} g ${p.weight_tol || '±5%'}`, 3: 'Balance, 10 pcs' },
    { 0: 'Critical dimensions', 1: 'Start-up + every 4 h', 2: p.dim_tol || '±2 mm', 3: 'Calliper / gauge' },
    { 0: 'Visual defects (vision system)', 1: '100% in-line', 2: 'Critical 0; major AQL 0.65', 3: 'Camera inspection' },
    { 0: p.category_id === 'cups' || p.category_id === 'lids' || p.category_id === 'bowls' ? 'Leak test' : 'Seam / glue integrity', 1: 'Every 4 h', 2: 'No leak / no open seam', 3: 'Zeus TM-04 / TM-09' },
    { 0: 'Print registration and colour', 1: 'Start-up + hourly', 2: '±0.5 mm; ΔE <= 3', 3: 'Spectrophotometer' },
    { 0: 'Odour', 1: 'Each batch', 2: 'No foreign odour', 3: 'Sensory panel (3)' },
  ].map(r => ({ ...r, 2: t(r[2]) })));
  P.section('Batch record');
  P.table([{ label: 'Batch', key: 'batch', width: 1.6, bold: true }, { label: 'Produced', get: b => fmtDate(b.produced), width: 1.2 }, { label: 'Line / shift', get: b => [b.line, b.shift].filter(Boolean).join(' / ') || '–', width: 1.1 },
    { label: 'Cases', get: b => num(b.qty_cases), width: 0.8, align: 'right' }, { label: 'Inspected', get: b => num(b.inspected), width: 1, align: 'right' }, { label: 'Defects', get: b => num(b.defects), width: 0.8, align: 'right' },
    { label: 'ppm', get: b => num(b.defects_ppm ?? (b.inspected ? (b.defects / b.inspected) * 1e6 : null)), width: 0.7, align: 'right' }, { label: 'Material lot', get: b => b.material_lot || '–', width: 1.4 },
    { label: 'Result', get: b => ({ released: 'Released', on_hold: 'On hold', rejected: 'Rejected' }[b.result] || b.result), width: 1, bold: true, color: b => (b.result === 'released' ? C.green : b.result === 'on_hold' ? C.warn : C.danger) }],
  batches, { fontSize: 7 });
  const issues = batches.filter(b => b.result !== 'released');
  if (issues.length) P.note(issues.map(b => `${b.batch}: ${b.result === 'on_hold' ? 'on hold' : 'rejected'} — ${b.result_reason || b.defect_type || 'see deviation report'}`).join('\n'), 'warn', 'Deviations');
  P.para(`Site: ${site ? site.name : '–'}. Records are held at the site for 5 years and are available for audit. Summary prepared by Zeus QA from the site's batch release data.`, { size: 7.4, color: C.muted });
  P.signatures([{ role: 'Reviewed by Zeus QA', ...SIGNATORY, date: meta.issueDate }]);
  return P.end();
}

// ───────────────────────── Certificate of Analysis ─────────────────────────
export function defaultBatchChecks(p, b) {
  const seed = (b?.id || 1) * 7919;
  const jitter = k => ((seed * (k + 3)) % 100) / 100 - 0.5;
  const tolG = parseFloat(String(p.weight_tol || '').replace(/[^\d.]/g, '')) || p.weight_g * 0.05;
  const out = [['Unit weight (mean of 10)', `${num(p.weight_g, 1)} g ${p.weight_tol || ''}`.trim(), `${num(p.weight_g + jitter(1) * tolG, 2)} g`, 1]];
  if (p.diameter_mm) out.push(['Rim diameter', `${num(p.diameter_mm, 1)} mm ${p.dim_tol || ''}`, `${num(p.diameter_mm + jitter(2) * 0.6, 2)} mm`, 1]);
  if (p.height_mm) out.push(['Height', `${num(p.height_mm, 1)} mm ${p.dim_tol || ''}`, `${num(p.height_mm + jitter(3) * 0.6, 2)} mm`, 1]);
  if (p.width_mm) out.push(['Width', `${num(p.width_mm, 0)} mm ${p.dim_tol || ''}`, `${num(p.width_mm + jitter(4), 1)} mm`, 1]);
  if (p.length_mm) out.push(['Length', `${num(p.length_mm, 0)} mm ${p.dim_tol || ''}`, `${num(p.length_mm + jitter(5), 1)} mm`, 1]);
  if (p.gsm) out.push(['Grammage', `${p.gsm} g/m² ±4%`, `${num(p.gsm * (1 + jitter(6) * 0.03), 1)} g/m²`, 1]);
  out.push(['Visual (AQL 0.65 major)', 'Accept on 1', 'Accept (0 major)', 1]);
  out.push(['Odour / taint', 'Score <= 1.0', `${num(0.5 + Math.abs(jitter(7)) * 0.4, 1)}`, 1]);
  return out.map(([check_name, spec, result, pass]) => ({ check_name, spec, result, pass }));
}

/** data: { meta, product, site, batch, checks } */
export async function coa({ meta, product: p, site, batch: b, checks }) {
  const P = createPdf({ typeLabel: 'Certificate of Analysis', ...meta, fields: [
    ['Certificate no.', meta.ref], ['Batch', b.batch], ['Produced', fmtDate(b.produced)],
    ['Product', `${p.sku} — ${p.name}`], ['Quantity', `${num(b.qty_cases)} cases (${num((b.qty_cases || 0) * (p.case_qty || 0))} units)`], ['Site', site ? site.name : '–'],
  ] });
  const rows = checks && checks.length ? checks : defaultBatchChecks(p, b);
  P.section('Batch information');
  P.kv([['Production line / shift', [b.line, b.shift].filter(Boolean).join(' / ') || '–'], ['Material lot', b.material_lot || '–'], ['Material supplier', b.material_supplier || '–'], ['Material claim', b.material_claim || (p.fibre_cert !== 'none' ? `${p.fibre_cert} Mix` : '–')],
    ['Units inspected', num(b.inspected)], ['Defects found', `${num(b.defects)} (${num(b.defects_ppm ?? (b.inspected ? (b.defects / b.inspected) * 1e6 : 0))} ppm)`], ['Sampling plan', b.aql || 'ISO 2859-1, level II, AQL 0.65'], ['Released', fmtDate(b.released_at)]]);
  P.section('Results');
  P.table([{ label: 'Characteristic', key: 'check_name', width: 3 }, { label: 'Specification', key: 'spec', width: 2.6 }, { label: 'Result', key: 'result', width: 2, bold: true }, { label: 'Conformity', get: r => (r.pass === 0 || r.pass === false ? 'FAIL' : 'PASS'), width: 1.1, bold: true, color: r => (r.pass === 0 || r.pass === false ? C.danger : C.green) }], rows);
  const ok = b.result === 'released';
  P.note(ok ? 'The batch conforms to the product specification and is released for delivery to Circle K markets. Food-contact compliance is covered by the current Declaration of Compliance.' : `Batch status: ${b.result === 'on_hold' ? 'ON HOLD' : 'REJECTED'} — ${b.result_reason || 'see deviation report'}. Not released for delivery.`, ok ? 'success' : 'danger', ok ? 'Batch released' : 'Batch not released');
  P.signatures([{ role: 'Released by (site QA) / reviewed by Zeus', ...SIGNATORY, date: b.released_at || meta.issueDate }]);
  return P.end();
}

// ───────────────────────── Audit report ─────────────────────────
const AREAS = {
  brc: ['Senior management commitment', 'Hazard and risk management', 'Product safety and quality management', 'Site standards', 'Product and process control', 'Personnel', 'Traded goods'],
  iso: ['Context and leadership', 'Planning and risk', 'Support and resources', 'Operation', 'Performance evaluation', 'Improvement'],
  other: ['Quality system', 'Hygiene and pest control', 'Traceability', 'Process control', 'Storage and dispatch'],
};
/** data: { meta, site, audit, findings } */
export async function auditReport({ meta, site, audit: a, findings = [] }) {
  const P = createPdf({ typeLabel: 'Factory Audit Report', ...meta });
  const kind = /brc/i.test(a.audit_type) ? 'brc' : /iso/i.test(a.audit_type) ? 'iso' : 'other';
  const majors = a.majors ?? findings.filter(f => f.grade === 'major').length, minors = a.minors ?? findings.filter(f => f.grade === 'minor').length;
  const result = { pass: 'Pass', pass_with_actions: 'Pass with actions', fail: 'Fail' }[a.result] || 'Pass';
  P.kpis([
    { label: 'Result', value: result, color: a.result === 'fail' ? C.danger : C.green },
    { label: kind === 'brc' ? 'Grade' : 'Score', value: a.grade || (a.score != null ? `${a.score}%` : '–'), sub: a.score != null && a.grade ? `Score ${a.score}%` : '' },
    { label: 'Non-conformities', value: `${majors} / ${minors}`, sub: 'Major / minor', color: majors ? C.danger : minors ? C.warn : C.green },
    { label: 'Next audit due', value: fmtDate(a.next_due), sub: a.audit_type },
  ]);
  P.section('Audit details');
  P.kv([['Site', site ? `${site.name} — ${site.city || ''}, ${site.country || ''}` : '–'], ['Audit type', a.audit_type], ['Audit date', fmtDate(a.audit_date)], ['Auditor', a.auditor && !/\b(SGS|Intertek|Bureau|TÜV|DNV|LRQA|NSF|Eurofins)\b/i.test(a.auditor) ? a.auditor : 'Accredited certification body'],
    ['Scope', a.scope || site?.description || '–'], ['Standard', kind === 'brc' ? 'BRCGS Global Standard for Packaging Materials, Issue 7' : kind === 'iso' ? a.audit_type : 'Zeus Supplier Standard v4']], { cols: 1, labelWidth: 120 });
  P.section('Assessment by area');
  P.table([{ label: 'Area', key: 'area', width: 4 }, { label: 'Findings', key: 'n', width: 1, align: 'right' }, { label: 'Rating', key: 'r', width: 1.6, bold: true, color: r => (r.r === 'Satisfactory' ? C.green : C.warn) }],
    AREAS[kind].map((area, i) => {
      const n = findings.filter((f, j) => (j % AREAS[kind].length) === i).length;
      return { area, n: num(n), r: n ? 'Improvement needed' : 'Satisfactory' };
    }));
  P.section('Findings');
  if (findings.length) {
    P.table([{ label: 'Ref', get: f => f.ref || '–', width: 0.8 }, { label: 'Clause', get: f => f.clause || '–', width: 0.8 }, { label: 'Grade', get: f => f.grade, width: 0.9, bold: true, color: f => (f.grade === 'major' ? C.danger : f.grade === 'minor' ? C.warn : C.muted) },
      { label: 'Finding', get: f => f.description || '–', width: 3.4 }, { label: 'Corrective action', get: f => f.action || '–', width: 2.8 }, { label: 'Due / status', get: f => `${fmtDate(f.due)}\n${f.status === 'closed' ? 'Closed' : 'Open'}`, width: 1.1 }],
    findings, { fontSize: 7 });
  } else P.para('No non-conformities were raised.', { italic: true });
  P.note(`Overall conclusion: ${result}. ${majors ? 'Major non-conformities require verification before certification is maintained.' : minors ? 'Minor non-conformities to be closed with evidence within 28 days; verified at the next visit.' : 'The site continues to meet the standard.'}`, a.result === 'fail' ? 'danger' : 'success', 'Conclusion');
  P.signatures([{ role: 'Report reviewed for Circle K by', ...SIGNATORY, date: meta.issueDate }]);
  return P.end();
}
