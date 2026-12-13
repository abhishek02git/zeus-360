// Testing & Performance (spec 4.7, API 6.5.6): overview, test matrix, results and result CRUD.
import { all, get, run, insert, update, tx } from '../../db.js';
import { today, addDays, addMonths, dateRange, daysBetween, notFound, badRequest, csvList } from '../../lib/http.js';
import { storeBuffer } from '../../lib/files.js';
import { audit as auditLog, raiseAlert, resolveAlert, notify } from '../../lib/activity.js';
import { isZeusReq, kpi, where, inList, productBrief, clockNow, safeJson } from './common.js';

const PRODUCT_RANGE = "p.range_status = 'core' AND p.status <> 'discontinued'";
const addMonthsDay = (d, n) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCMonth(x.getUTCMonth() + n); return x.toISOString().slice(0, 10); };

/** Tests the user may see: Circle K only sees results published to them (TST-023). */
const visibleSql = (req, alias = 't') => isZeusReq(req) ? '1 = 1' : `${alias}.visible_to_customer = 1`;

const testTypes = () => all('SELECT * FROM test_types ORDER BY sort');
const typeMap = () => Object.fromEntries(testTypes().map(t => [t.id, t]));

/** Display of a result: "46 N", "Pass", "70.8 °C". */
export function resultLabel(t, type) {
  if (t.value != null) return `${fmtVal(t.value)}${t.unit ? (t.unit === '°C' || t.unit === '%' ? ` ${t.unit}` : ` ${t.unit}`) : ''}`;
  if (t.result_text) return t.result_text;
  return t.outcome === 'pass' ? 'Pass' : t.outcome === 'fail' ? 'Fail' : 'Information only';
}
const fmtVal = v => Number.isInteger(v) ? String(v) : (Math.round(v * 100) / 100).toString();
const specLabel = t => t.spec_text || (t.spec_op && t.spec_limit != null ? `${t.spec_op === '>=' ? '≥' : t.spec_op === '<=' ? '≤' : t.spec_op} ${fmtVal(t.spec_limit)}${t.unit ? ` ${t.unit}` : ''}` : null);

function testRow(t, types = typeMap()) {
  const type = types[t.test_type_id] || {};
  return {
    id: t.id, date: t.test_date, productId: t.product_id, sku: t.sku, productName: t.product_name, familyId: t.family_id, categoryId: t.category_id,
    testTypeId: t.test_type_id, testName: type.name, method: t.method || type.method, value: t.value, unit: t.unit, resultText: t.result_text,
    result: resultLabel(t, type), spec: specLabel(t), specOp: t.spec_op, specLimit: t.spec_limit, outcome: t.outcome, lab: t.lab, independent: !!t.independent,
    accreditation: t.accreditation, nextDue: t.next_due, documentId: t.document_id, visibleToCustomer: !!t.visible_to_customer, hasSeries: !!t.series,
  };
}
const TEST_SELECT = `SELECT t.*, p.sku, p.name product_name, p.family_id, p.category_id FROM tests t JOIN products p ON p.id = t.product_id`;

// ───────── matrix ─────────
/**
 * For every product × required test: the latest visible result and a state:
 * pass | fail | due (≤ 90 days) | overdue | never | (not applicable = absent).
 */
export function matrixCells(req, { family, category, testType, sku } = {}) {
  const t = today(); const soon = addDays(t, 90);
  const w = where().add(PRODUCT_RANGE);
  if (family) w.add('p.family_id = ?', family);
  if (category) w.add('p.category_id = ?', category);
  if (sku) w.add('p.sku = ?', sku);
  const products = all(`SELECT p.id, p.sku, p.name, p.family_id, p.category_id, f.name family_name, f.sort fsort FROM products p
    LEFT JOIN families f ON f.id = p.family_id ${w.sql} ORDER BY f.sort, f.name, p.sku`, ...w.params);
  const reqs = all('SELECT * FROM test_requirements');
  const types = typeMap();
  const latest = all(`SELECT t.* FROM tests t WHERE ${visibleSql(req)} AND t.id = (SELECT t2.id FROM tests t2 WHERE t2.product_id = t.product_id
      AND t2.test_type_id = t.test_type_id AND ${visibleSql(req, 't2')} ORDER BY t2.test_date DESC, t2.id DESC LIMIT 1)`);
  const byKey = Object.fromEntries(latest.map(x => [`${x.product_id}|${x.test_type_id}`, x]));
  const cells = [];
  for (const p of products) {
    for (const r of reqs.filter(r => r.category_id === p.category_id && (!testType || r.test_type_id === testType))) {
      const last = byKey[`${p.id}|${r.test_type_id}`];
      const due = last ? (last.next_due || addMonthsDay(last.test_date, r.interval_months)) : null;
      let state = 'never';
      if (last) {
        if (last.outcome === 'fail') state = 'fail';
        else if (due < t) state = 'overdue';
        else if (due <= soon) state = 'due';
        else state = 'pass';
      }
      cells.push({ product: p, typeId: r.test_type_id, interval: r.interval_months, last, due, state, type: types[r.test_type_id] });
    }
  }
  return { products, cells, types };
}

const CELL_LABEL = { pass: 'Pass', fail: 'Fail', due: 'Due', overdue: 'Overdue', never: 'Not tested' };
export function matrix(req) {
  const q = req.query;
  const { products, cells, types } = matrixCells(req, { family: q.family, category: q.category, testType: q.testType });
  const usedTypes = [...new Set(cells.map(c => c.typeId))];
  const testTypesOut = Object.values(types).filter(t => usedTypes.includes(t.id)).sort((a, b) => a.sort - b.sort).map(t => ({ id: t.id, name: t.name, unit: t.unit }));
  const groups = [];
  for (const p of products) {
    let g = groups.find(x => x.familyId === p.family_id);
    if (!g) { g = { familyId: p.family_id, family: p.family_name || 'Other', rows: [] }; groups.push(g); }
    const pc = cells.filter(c => c.product.id === p.id);
    const row = { productId: p.id, sku: p.sku, name: p.name, cells: {} };
    for (const c of pc) {
      const l = c.last;
      const res = l ? resultLabel(l, c.type) : null;
      const label = !l ? 'Not tested' : ['due', 'overdue'].includes(c.state) ? `${CELL_LABEL[c.state]} ${fmtDate(c.due)}` : /^(Pass|Fail)$/.test(res) ? CELL_LABEL[c.state] : `${CELL_LABEL[c.state]} ${res}`;
      row.cells[c.typeId] = { state: c.state, testId: l?.id ?? null, label,
        result: l ? resultLabel(l, c.type) : null, spec: l ? specLabel(l) : null, date: l?.test_date ?? null, lab: l?.lab ?? null, due: c.due, independent: l ? !!l.independent : null };
    }
    g.rows.push(row);
  }
  const counts = cells.reduce((a, c) => { a[c.state] = (a[c.state] || 0) + 1; return a; }, {});
  return { testTypes: testTypesOut, groups, counts };
}

export function matrixExportRows(m) {
  const rows = [];
  for (const g of m.groups) for (const r of g.rows) {
    const o = { family: g.family, sku: r.sku, name: r.name };
    for (const t of m.testTypes) {
      const c = r.cells[t.id];
      o[t.id] = !c ? '' : c.state === 'never' ? 'Not tested' : c.state === 'due' || c.state === 'overdue'
        ? `${c.state === 'due' ? 'Due' : 'Overdue'} ${fmtDate(c.due)}` : `${c.state === 'fail' ? 'Fail' : 'Pass'}${c.result && !/^(Pass|Fail)$/.test(c.result) ? ` ${c.result}` : ''}`;
    }
    rows.push(o);
  }
  return rows;
}
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const fmtDate = d => d ? `${+d.slice(8, 10)} ${MON[+d.slice(5, 7) - 1]} ${d.slice(0, 4)}` : '';

// ───────── overview ─────────
export function overview(req) {
  const q = req.query; const r = dateRange(q); const t = today();
  const w = where().add(visibleSql(req)).add('t.test_date >= ? AND t.test_date <= ?', r.dayFrom, r.dayTo);
  if (q.category) w.add('p.category_id = ?', q.category);
  if (q.family) w.add('p.family_id = ?', q.family);
  const s = get(`SELECT COUNT(*) n, SUM(CASE WHEN t.outcome = 'pass' THEN 1 ELSE 0 END) pass, SUM(CASE WHEN t.outcome = 'fail' THEN 1 ELSE 0 END) fail,
      SUM(t.independent) indep FROM tests t JOIN products p ON p.id = t.product_id ${w.sql}`, ...w.params);
  const pw = where().add(visibleSql(req)).add('t.test_date >= ? AND t.test_date <= ?', r.prevDayFrom, r.prevDayTo);
  if (q.category) pw.add('p.category_id = ?', q.category);
  if (q.family) pw.add('p.family_id = ?', q.family);
  const ps = get(`SELECT COUNT(*) n, SUM(CASE WHEN t.outcome = 'pass' THEN 1 ELSE 0 END) pass, SUM(CASE WHEN t.outcome = 'fail' THEN 1 ELSE 0 END) fail
    FROM tests t JOIN products p ON p.id = t.product_id ${pw.sql}`, ...pw.params);

  const { products, cells } = matrixCells(req, { family: q.family, category: q.category });
  const byProduct = {};
  for (const c of cells) (byProduct[c.product.id] = byProduct[c.product.id] || []).push(c);
  const covered = products.filter(p => (byProduct[p.id] || []).length && byProduct[p.id].every(c => c.state === 'pass' || c.state === 'due')).length;
  const dueCells = cells.filter(c => c.state === 'due');
  const retests = cells.filter(c => c.state === 'fail').length;
  const passRate = s.pass + s.fail ? (s.pass / (s.pass + s.fail)) * 100 : null;
  const prevRate = ps.pass + ps.fail ? (ps.pass / (ps.pass + ps.fail)) * 100 : null;

  const kpis = [
    kpi({ metric: 'tests_completed', name: 'Tests completed', value: s.n, subLabel: periodLabel(q) }),
    kpi({ metric: 'pass_rate', name: 'Pass rate', value: passRate, unit: '%', dp: 1, prior: prevRate, target: 99.0 }),
    kpi({ metric: 'independent', name: 'Independent tests', value: s.indep || 0, subLabel: 'by accredited laboratories' }),
    kpi({ metric: 'covered', name: 'Products covered', value: covered, formatted: `${covered} of ${products.length}`, subLabel: 'with current core tests' }),
    kpi({ metric: 'due', name: 'Tests due', value: dueCells.length, subLabel: 'within 90 days' }),
    kpi({ metric: 'retests', name: 'Retests open', value: retests, subLabel: retests ? 'failed, retest required' : 'none open' }),
  ];

  // Coverage by family (TST-004)
  const fam = {};
  for (const c of cells) {
    const k = c.product.family_id || 'other';
    fam[k] = fam[k] || { familyId: k, family: c.product.family_name || 'Other', current: 0, due: 0, danger: 0, total: 0 };
    fam[k].total++;
    if (c.state === 'pass') fam[k].current++; else if (c.state === 'due') fam[k].due++; else fam[k].danger++;
  }
  const coverage = Object.values(fam);

  // Tests due (TST-005): due within 90 days or overdue, ascending
  const due = cells.filter(c => c.state === 'due' || c.state === 'overdue').sort((a, b) => a.due.localeCompare(b.due)).slice(0, 6).map(c => ({
    productId: c.product.id, sku: c.product.sku, productName: c.product.name, testTypeId: c.typeId, testName: c.type?.name, lastTested: c.last?.test_date,
    dueDate: c.due, daysRemaining: daysBetween(t, c.due), lab: c.last?.lab, testId: c.last?.id }));

  // Latest results (TST-006)
  const lw = where().add(visibleSql(req));
  if (q.category) lw.add('p.category_id = ?', q.category);
  if (q.family) lw.add('p.family_id = ?', q.family);
  const types = typeMap();
  const latest = all(`${TEST_SELECT} ${lw.sql} ORDER BY t.test_date DESC, t.id DESC LIMIT 10`, ...lw.params).map(x => testRow(x, types));

  const featuredFamily = q.featured || q.family || 'coffee-cups-lids';
  const { featured, curve } = featuredFor(req, featuredFamily, types);
  const families = all(`SELECT DISTINCT f.id, f.name, f.sort FROM families f JOIN products p ON p.family_id = f.id JOIN tests t ON t.product_id = p.id
    JOIN test_types tt ON tt.id = t.test_type_id WHERE tt.performance = 1 AND ${visibleSql(req)} ORDER BY f.sort`).map(f => ({ id: f.id, name: f.name }));

  return { kpis, featured, curve, coverage, due, latest, families };
}
const periodLabel = q => ({ '30d': 'last 30 days', '90d': 'last 90 days', '6m': 'last 6 months', ytd: 'year to date', prev_year: 'previous year' }[q.range] || 'last 12 months');

/** TST-002/003: latest performance results for the family's anchor product (+ its lid/cup pair). */
function featuredFor(req, familyId, types) {
  const vis = visibleSql(req);
  const anchor = get(`${TEST_SELECT} WHERE p.family_id = ? AND ${vis} AND t.series IS NOT NULL ORDER BY t.test_date DESC, t.id DESC LIMIT 1`, familyId)
    || get(`${TEST_SELECT} JOIN test_types tt ON tt.id = t.test_type_id WHERE p.family_id = ? AND tt.performance = 1 AND ${vis} ORDER BY t.test_date DESC, t.id DESC LIMIT 1`, familyId);
  if (!anchor) return { featured: { familyId, product: null, rows: [] }, curve: null };
  const pIds = [anchor.product_id];
  const ap = get('SELECT * FROM products WHERE id = ?', anchor.product_id);
  if (ap.fits_product_id) pIds.push(ap.fits_product_id);
  for (const x of all('SELECT id FROM products WHERE fits_product_id = ?', ap.id)) pIds.push(x.id);
  const rows = [];
  for (const tt of Object.values(types).filter(x => x.performance).sort((a, b) => a.sort - b.sort)) {
    // prefer results from the same session (date) as the anchor, then latest
    const tr = get(`${TEST_SELECT} WHERE t.test_type_id = ? AND t.product_id IN (${pIds.map(() => '?').join(',')}) AND ${vis}
      ORDER BY CASE WHEN t.test_date = ? THEN 0 ELSE 1 END, t.test_date DESC, t.id DESC LIMIT 1`, tt.id, ...pIds, anchor.test_date);
    if (tr) rows.push(testRow(tr, types));
  }
  const series = parseSeries(anchor.series, anchor);
  const doc = rows.find(r => r.documentId)?.documentId ?? anchor.document_id ?? null;
  const document = doc ? get('SELECT id, name FROM documents WHERE id = ?', doc) : null;
  return {
    featured: { familyId, product: { ...productBrief(anchor.product_id), pair: pIds.slice(1).map(productBrief) }, testDate: anchor.test_date, lab: anchor.lab, rows: rows.slice(0, 6), document },
    curve: series ? { testId: anchor.id, product: productBrief(anchor.product_id), date: anchor.test_date, ...series } : null,
  };
}

/**
 * Normalise a stored series to { points: [{ min, beverage, external, spec }], specMin }.
 * Accepts { minutes:[], beverage:[], external:[], specMin } or [{ min|t|minute, beverage|value|temp, external }].
 */
export function parseSeries(text, test = {}) {
  const s = safeJson(text, null);
  if (!s) return null;
  let points = [];
  let specMin = s.specMin ?? s.spec_min ?? (test.spec_op === '>=' ? test.spec_limit : null);
  if (Array.isArray(s)) points = s.map(p => ({ min: p.min ?? p.minute ?? p.t ?? p.x, beverage: p.beverage ?? p.value ?? p.temp ?? p.y ?? null, external: p.external ?? p.wall ?? null }));
  else if (Array.isArray(s.minutes || s.t)) {
    const m = s.minutes || s.t; const bev = s.beverage || s.values || s.temp || []; const ext = s.external || s.wall || [];
    points = m.map((x, i) => ({ min: x, beverage: bev[i] ?? null, external: ext[i] ?? null }));
  } else if (Array.isArray(s.points)) points = s.points.map(p => ({ min: p.min ?? p.t, beverage: p.beverage ?? p.value ?? null, external: p.external ?? null }));
  if (!points.length) return null;
  if (specMin != null) points = points.map(p => ({ ...p, spec: specMin }));
  return { points, specMin };
}

// ───────── results ─────────
export const TEST_SORT = { date: 't.test_date', sku: 'p.sku', test: 't.test_type_id', outcome: 't.outcome', lab: 't.lab' };
export function listTests(req, pg, sortSql) {
  const q = req.query;
  const w = where().add(visibleSql(req));
  if (q.sku) w.add('p.sku = ?', q.sku);
  if (q.product) w.add('p.id = ?', Number(q.product));
  if (q.testType) { const l = csvList(q.testType); const c = inList('t.test_type_id', l); w.add(c.sql, ...c.params); }
  if (q.lab === 'independent') w.add('t.independent = 1');
  if (q.lab === 'in_house' || q.lab === 'in-house') w.add('t.independent = 0');
  if (q.outcome && q.outcome !== 'due') { const l = csvList(q.outcome); const c = inList('t.outcome', l); w.add(c.sql, ...c.params); }
  if (q.outcome === 'due') w.add('t.next_due IS NOT NULL AND t.next_due <= ?', addDays(today(), 90));
  if (q.family) w.add('p.family_id = ?', q.family);
  if (q.category) w.add('p.category_id = ?', q.category);
  if (q.q) w.add('(p.sku LIKE ? OR p.name LIKE ? OR t.lab LIKE ?)', `%${q.q}%`, `%${q.q}%`, `%${q.q}%`);
  if (q.range || q.from || q.to) { const r = dateRange(q); w.add('t.test_date >= ? AND t.test_date <= ?', r.dayFrom, r.dayTo); }
  const total = get(`SELECT COUNT(*) n FROM tests t JOIN products p ON p.id = t.product_id ${w.sql}`, ...w.params).n;
  const types = typeMap();
  const items = all(`${TEST_SELECT} ${w.sql} ORDER BY ${sortSql}, t.id DESC ${pg ? `LIMIT ${pg.limit} OFFSET ${pg.offset}` : ''}`, ...w.params).map(x => testRow(x, types));
  return { items, total };
}

export function testDetail(req, id) {
  const t = get(`${TEST_SELECT} WHERE t.id = ? AND ${visibleSql(req)}`, Number(id));
  if (!t) throw notFound();
  const types = typeMap();
  const history = all(`${TEST_SELECT} WHERE t.product_id = ? AND t.test_type_id = ? AND ${visibleSql(req)} ORDER BY t.test_date, t.id`, t.product_id, t.test_type_id)
    .map(x => ({ id: x.id, date: x.test_date, value: x.value, result: resultLabel(x, types[x.test_type_id]), outcome: x.outcome, lab: x.lab }));
  const document = t.document_id ? get('SELECT d.id, d.name, d.status FROM documents d WHERE d.id = ?', t.document_id) : null;
  const req2 = get('SELECT interval_months FROM test_requirements WHERE category_id = ? AND test_type_id = ?', t.category_id, t.test_type_id);
  const createdBy = t.created_by ? get("SELECT first_name || ' ' || last_name n FROM users WHERE id = ?", t.created_by)?.n : null;
  return { ...testRow(t, types), conditions: t.conditions, notes: t.notes, series: parseSeries(t.series, t), history, document,
    product: productBrief(t.product_id), intervalMonths: req2?.interval_months ?? null, createdBy, createdAt: t.created_at, updatedAt: t.updated_at };
}

/** Outcome from value and specification when both numeric (TST-022). */
export function computeOutcome(value, op, limit) {
  if (value == null || limit == null || !op) return null;
  if (op === '>=') return value >= limit ? 'pass' : 'fail';
  if (op === '<=') return value <= limit ? 'pass' : 'fail';
  if (op === '>') return value > limit ? 'pass' : 'fail';
  if (op === '<') return value < limit ? 'pass' : 'fail';
  if (op === '=') return value === limit ? 'pass' : 'fail';
  return null;
}

export function saveTest(req, id, b, file) {
  const at = clockNow(); const t = today();
  return tx(() => {
    const before = id ? get('SELECT * FROM tests WHERE id = ?', id) : null;
    if (id && !before) throw notFound();
    let productId = before?.product_id;
    if (b.sku || b.productId) {
      const p = b.productId ? get('SELECT id FROM products WHERE id = ?', b.productId) : get('SELECT id FROM products WHERE sku = ?', b.sku);
      if (!p) throw badRequest('Unknown product.', { productId: 'Choose a product' });
      productId = p.id;
    }
    const typeId = b.testTypeId ?? before?.test_type_id;
    const type = get('SELECT * FROM test_types WHERE id = ?', typeId);
    if (!productId || !type) throw badRequest('Product and test type are required.', { productId: productId ? undefined : 'Required', testTypeId: type ? undefined : 'Required' });
    const testDate = b.testDate ?? before?.test_date;
    if (!testDate) throw badRequest('Test date is required.', { testDate: 'Required' });
    if (testDate > t) throw badRequest('The test date cannot be in the future.', { testDate: 'Not in the future' });
    const lab = b.lab ?? before?.lab;
    if (!lab) throw badRequest('Laboratory is required.', { lab: 'Required' });
    const independent = b.independent ?? !!before?.independent;
    if (independent && !file && !before?.document_id && !b.documentId) throw badRequest('A report file is required for an independent test.', { file: 'Attach the laboratory report' });

    const value = b.value !== undefined ? b.value : before?.value ?? null;
    const specOp = b.specOp !== undefined ? b.specOp : before?.spec_op ?? null;
    const specLimit = b.specLimit !== undefined ? b.specLimit : before?.spec_limit ?? null;
    const computed = type.numeric ? computeOutcome(value, specOp, specLimit) : null;
    const outcome = computed || b.outcome || before?.outcome;
    if (!outcome) throw badRequest('Choose an outcome.', { outcome: 'Required' });
    const p = get('SELECT * FROM products WHERE id = ?', productId);
    const reqRow = get('SELECT interval_months FROM test_requirements WHERE category_id = ? AND test_type_id = ?', p.category_id, typeId);
    const nextDue = b.nextDue ?? (b.testDate || !before ? addMonthsDay(testDate, reqRow?.interval_months || 12) : before.next_due);

    const row = {
      product_id: productId, test_type_id: typeId, method: b.method ?? before?.method ?? type.method, value: type.numeric ? value : null,
      unit: type.numeric ? (b.unit ?? before?.unit ?? type.unit) : null, result_text: type.numeric ? (b.resultText ?? null) : (outcome === 'pass' ? 'Pass' : outcome === 'fail' ? 'Fail' : 'Information only'),
      conditions: b.conditions ?? before?.conditions ?? null, spec_op: specOp, spec_limit: specLimit, spec_text: b.specText ?? before?.spec_text ?? null,
      outcome, test_date: testDate, next_due: nextDue, lab, independent: independent ? 1 : 0, accreditation: b.accreditation ?? before?.accreditation ?? null,
      visible_to_customer: (b.visibleToCustomer ?? (before ? !!before.visible_to_customer : independent)) ? 1 : 0,
      notes: b.notes ?? before?.notes ?? null, document_id: b.documentId ?? before?.document_id ?? null, updated_at: at,
    };
    let tid = id;
    if (id) { update('tests', id, row); auditLog(req, 'update', 'test', id, `Test result updated (${p.sku} ${type.name})`, before, row); }
    else { tid = insert('tests', { ...row, created_by: req.user.id, created_at: at }); auditLog(req, 'create', 'test', tid, `Test result added (${p.sku} ${type.name})`, null, row); }

    let documentId = null;
    if (file) {
      documentId = createReportDocument(req, { file, product: p, type, testDate, at });
      update('tests', tid, { document_id: documentId });
    }

    const key = `test:${p.id}:${typeId}:fail`;
    if (outcome === 'fail') {
      raiseAlert({ sourceKey: key, level: 'danger', pillar: 'quality', title: `Test failed – ${p.name} – ${type.name}`, detail: `${resultLabel(row, type)} against ${specLabel(row) || 'specification'} (${lab})`,
        link: `/testing/results?id=${tid}`, ownerSide: row.visible_to_customer ? null : 'zeus' });
      notify({ roles: ['zeus_qa', 'zeus_am'] }, { type: 'test.failed', group: 'quality', priority: 'critical', title: `Test failed – ${p.sku} ${type.name}`,
        detail: `${resultLabel(row, type)} vs ${specLabel(row) || 'specification'}`, link: `/testing/results?id=${tid}`, entity: 'test', entityId: tid, dedupeKey: `test:${tid}:failed`, exclude: req.user.id });
      run(`INSERT INTO product_checks (product_id, check_type, status, note, reviewed_by, reviewed_at) VALUES (?, 'independent_tests', 'action_required', ?, ?, ?)
        ON CONFLICT(product_id, check_type) DO UPDATE SET status = 'action_required', note = excluded.note, reviewed_by = excluded.reviewed_by, reviewed_at = excluded.reviewed_at`,
        p.id, `Failed ${type.name} on ${testDate}`, req.user.id, at);
    } else {
      // a later pass resolves the failure alert for this product × test
      const latest = get('SELECT id FROM tests WHERE product_id = ? AND test_type_id = ? ORDER BY test_date DESC, id DESC LIMIT 1', p.id, typeId);
      if (latest?.id === tid) resolveAlert(key, req.user.id);
    }
    return { ...testDetail(req, tid), documentId: documentId ?? row.document_id };
  });
}

/** TST-022: the report becomes a Document Centre document (Quality & Testing Reports) in Pending approval. */
function createReportDocument(req, { file, product, type, testDate, at }) {
  const stored = storeBuffer(file.buffer);
  const typeId = /migration/.test(type.id) ? 'migration' : 'perf-test';
  const catId = typeId === 'migration' ? 'food-contact' : 'quality-testing';
  const docId = insert('documents', { name: `${type.name} – ${product.sku} – ${testDate}`, category_id: catId, type_id: typeId, family_id: product.family_id,
    visibility: 'all', status: 'pending', owner_org: req.user.org, created_by: req.user.id, created_at: at, updated_at: at, source: 'portal', tags: JSON.stringify(['test-report']) });
  const vId = insert('document_versions', { document_id: docId, version: '1.0', issue_date: testDate, status: 'pending', file_path: stored.file_path,
    file_name: file.originalname || 'report.pdf', mime: file.mimetype || 'application/pdf', size: stored.size, sha256: stored.sha256, uploaded_by: req.user.id, uploaded_at: at });
  update('documents', docId, { current_version_id: vId });
  insert('document_products', { document_id: docId, product_id: product.id });
  notify({ roles: ['zeus_qa', 'zeus_admin'] }, { type: 'document.pending', group: 'documents', priority: 'immediate', title: `Document pending approval – ${type.name} ${product.sku}`,
    link: `/documents/${docId}`, entity: 'document', entityId: docId, dedupeKey: `document:${docId}:pending`, exclude: req.user.id });
  return docId;
}
