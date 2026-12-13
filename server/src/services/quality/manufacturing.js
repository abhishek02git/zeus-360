// Manufacturing & QC (spec 4.6, API 6.5.6): overview, sites, audits, batches and Zeus Trace.
import { all, get, run, insert, update, tx } from '../../db.js';
import { today, addDays, addMonths, dateRange, daysBetween, notFound, badRequest, csvList, camel } from '../../lib/http.js';
import { marketFilter, marketSql } from '../../lib/scope.js';
import { audit as auditLog, event, raiseAlert, resolveAlert, notify } from '../../lib/activity.js';
import {
  isZeusReq, kpi, certOut, siteOut, batchScope, defectLabel, defectKey, DEFECT_TYPES, monthList, MONTH_LABEL, where, inList,
  productBrief, marketName, clockNow,
} from './common.js';

// ───────── shared queries ─────────
function batchWhere(req, q = req.query, { range = true } = {}) {
  const w = where();
  const sc = batchScope(req); w.add(sc.sql, ...sc.params);
  if (range) { const r = dateRange(q); w.add('b.produced >= ? AND b.produced <= ?', r.dayFrom, r.dayTo); }
  if (q.site) w.add(inList('b.site_id', csvList(q.site).map(Number)).sql, ...csvList(q.site).map(Number));
  if (q.category) w.add('p.category_id = ?', q.category);
  if (q.sku) w.add('p.sku = ?', q.sku);
  if (q.result) { const l = csvList(q.result); const c = inList('b.result', l); w.add(c.sql, ...c.params); }
  if (q.defectType) { const lbl = DEFECT_TYPES.find(d => d[0] === q.defectType)?.[1] || q.defectType; w.add('(b.defect_type = ? OR b.defect_type = ? COLLATE NOCASE)', q.defectType, lbl); }
  if (q.q) w.add('(b.batch LIKE ? OR p.sku LIKE ? OR p.name LIKE ?)', `%${q.q}%`, `%${q.q}%`, `%${q.q}%`);
  return w;
}

export const batchRow = b => ({
  id: b.id, batch: b.batch, sku: b.sku, productName: b.product_name, siteId: b.site_id, site: b.site_name, produced: b.produced,
  qtyCases: b.qty_cases, inspected: b.inspected, defects: b.defects, defectsPpm: b.defects_ppm, defectType: b.defect_type,
  defectTypeLabel: defectLabel(b.defect_type), defectTypeKey: defectKey(b.defect_type), result: b.result, resultReason: b.result_reason, coaDocumentId: b.coa_document_id,
});
export const BATCH_SELECT = `SELECT b.*, p.sku, p.name AS product_name, s.display_name AS site_name FROM batches b
  JOIN products p ON p.id = b.product_id LEFT JOIN sites s ON s.id = b.site_id`;

/** Defect rate ppm = Σ defects ÷ Σ inspected × 1e6, for the batch rows matching the filter. */
function ppmFor(req, q) {
  const w = batchWhere(req, q);
  const r = get(`SELECT SUM(b.defects) d, SUM(b.inspected) i, COUNT(*) n, SUM(b.qty_cases) cases,
      SUM(CASE WHEN b.result = 'released' THEN b.qty_cases ELSE 0 END) rel_cases,
      SUM(CASE WHEN b.result = 'released' THEN 1 ELSE 0 END) released
    FROM batches b JOIN products p ON p.id = b.product_id ${w.sql}`, ...w.params);
  return { ppm: r.i ? (r.d / r.i) * 1e6 : null, batches: r.n, cases: r.cases || 0, releasedCases: r.rel_cases || 0, released: r.released || 0 };
}

/**
 * Quality acceptance (KPI `quality`): cases delivered without a quality complaint ÷ cases delivered.
 * Read from metrics_monthly when the seed has filled it (same source as Home); otherwise share of produced cases released.
 */
function acceptance(req, from, to, siteId = null) {
  const mf = marketFilter(req);
  const mk = mf.all && !req.query.market ? ['ALL'] : mf.markets;
  const dim = siteId ? ['site', String(siteId)] : ['all', ''];
  if (mk.length) {
    const r = get(`SELECT SUM(value * COALESCE(weight, 1)) v, SUM(COALESCE(weight, 1)) w, COUNT(*) n FROM metrics_monthly
      WHERE metric = 'quality' AND dim = ? AND dim_value = ? AND month >= ? AND month <= ? AND market_code IN (${mk.map(() => '?').join(',')})`,
      dim[0], dim[1], from, to, ...mk);
    if (r?.n) return r.v / r.w;
  }
  const q = { ...req.query, from, to, range: undefined, ...(siteId ? { site: String(siteId) } : {}) };
  const s = ppmFor(req, q);
  return s.cases ? (s.releasedCases / s.cases) * 100 : null;
}

// ───────── overview ─────────
export function overview(req) {
  const r = dateRange(req.query);
  const q = req.query;
  const cur = ppmFor(req, q);
  const prev = ppmFor(req, { ...q, from: r.prevFrom, to: r.prevTo, range: undefined });
  const accNow = acceptance(req, r.from, r.to);
  const accPrev = acceptance(req, r.prevFrom, r.prevTo);

  const mfgSites = all("SELECT * FROM sites WHERE kind = 'manufacturing' ORDER BY code");
  const t = today();
  const since = addDays(t, -365);
  const audits12 = all(`SELECT * FROM audits WHERE status = 'completed' AND audit_date >= ? AND audit_date <= ?`, since, t);
  const passed = audits12.filter(a => a.result === 'pass' || a.result === 'pass_with_actions').length;
  const openNc = get(`SELECT COUNT(*) n, SUM(CASE WHEN grade = 'major' THEN 1 ELSE 0 END) majors FROM audit_findings
    WHERE status = 'open' AND grade IN ('major','minor')`);
  const approved = mfgSites.filter(s => s.status === 'approved').length;

  const kpis = [
    kpi({ metric: 'approved_sites', name: 'Approved sites', value: approved, subLabel: approved === mfgSites.length ? 'all certified' : `${mfgSites.length - approved} conditional / suspended` }),
    kpi({ metric: 'quality', name: 'Quality acceptance', value: accNow, unit: '%', dp: 1, prior: accPrev, target: 99.5 }),
    kpi({ metric: 'batches_inspected', name: 'Batches inspected', value: cur.batches, subLabel: 'in period' }),
    kpi({ metric: 'defect_ppm', name: 'Average defect rate', value: cur.ppm == null ? null : Math.round(cur.ppm), unit: 'ppm', prior: prev.ppm == null ? null : Math.round(prev.ppm), goodDirection: 'down', target: 250, targetOp: '<=' }),
    kpi({ metric: 'audits_passed', name: 'Audits passed', value: passed, formatted: `${passed} of ${audits12.length}`, subLabel: 'last 12 months' }),
    kpi({ metric: 'open_nc', name: 'Open non-conformities', value: openNc.n, subLabel: `${openNc.majors || 0} major` }),
  ];

  const sites = mfgSites.map(s => siteCard(req, s, r));

  // trend: acceptance % and ppm per month
  const months = monthList(r.from, r.to);
  const acceptanceTrend = months.map(m => {
    const s = ppmFor(req, { ...q, from: m, to: m, range: undefined });
    const acc = acceptance(req, m, m);
    return { month: m, label: MONTH_LABEL(m), acceptance: acc == null ? null : +acc.toFixed(2), ppm: s.ppm == null ? null : Math.round(s.ppm), batches: s.batches, target: 99.5 };
  });

  // Pareto by defect type (batches with defects in period)
  const bw = batchWhere(req, q);
  const byType = all(`SELECT b.defect_type t, COUNT(*) n, SUM(b.defects) d FROM batches b JOIN products p ON p.id = b.product_id
    ${bw.sql} ${bw.sql ? 'AND' : 'WHERE'} b.defects > 0 GROUP BY b.defect_type`, ...bw.params);
  const defectsByType = DEFECT_TYPES.map(([id, label]) => {
    const rows = byType.filter(x => (defectKey(x.t) || 'other') === id);
    return { type: id, label, batches: rows.reduce((a, x) => a + x.n, 0), defects: rows.reduce((a, x) => a + (x.d || 0), 0) };
  }).filter(x => x.batches > 0).sort((a, b) => b.batches - a.batches);

  // Scheduled audits, plus next-due dates of completed audits that have no scheduled follow-up of the same type yet.
  const upcoming = all(`SELECT a.*, s.display_name site_name FROM audits a JOIN sites s ON s.id = a.site_id
    WHERE a.status = 'scheduled' OR (a.next_due IS NOT NULL AND a.next_due >= ? AND NOT EXISTS (SELECT 1 FROM audits x WHERE x.status = 'scheduled'
      AND x.site_id = a.site_id AND x.audit_type = a.audit_type)
      AND a.id = (SELECT y.id FROM audits y WHERE y.site_id = a.site_id AND y.audit_type = a.audit_type AND y.status = 'completed' ORDER BY y.audit_date DESC LIMIT 1))
    ORDER BY COALESCE(CASE WHEN a.status='scheduled' THEN a.audit_date END, a.next_due) LIMIT 5`, t)
    .map(a => auditRow(a, { upcoming: true }));
  const recent = all(`SELECT a.*, s.display_name site_name FROM audits a JOIN sites s ON s.id = a.site_id
    WHERE a.status = 'completed' ORDER BY a.audit_date DESC LIMIT 5`).map(a => auditRow(a));

  const batches = all(`${BATCH_SELECT} ${batchWhere(req, q, { range: false }).sql} ORDER BY b.produced DESC, b.id DESC LIMIT 8`,
    ...batchWhere(req, q, { range: false }).params).map(batchRow);

  return { kpis, sites, acceptanceTrend, defectsByType, audits: { upcoming, recent }, batches, period: { from: r.from, to: r.to } };
}

function siteCard(req, s, r = dateRange(req.query)) {
  const certs = all('SELECT * FROM site_certifications WHERE site_id = ? ORDER BY scheme', s.id).map(certOut);
  const last = get(`SELECT * FROM audits WHERE site_id = ? AND status = 'completed' ORDER BY audit_date DESC LIMIT 1`, s.id);
  const st = ppmFor(req, { ...req.query, site: String(s.id) });
  const acc = acceptance(req, r.from, r.to, s.id);
  return { ...siteOut(req, s), certifications: certs, lastAudit: last ? auditRow(last) : null,
    acceptance: acc == null ? null : +acc.toFixed(2), batches: st.batches, ppm: st.ppm == null ? null : Math.round(st.ppm),
    certStatus: certs.some(c => c.status === 'expired') ? 'expired' : certs.some(c => c.status === 'expiring') ? 'expiring' : 'current' };
}

// ───────── sites ─────────
export function listSites(req) {
  const w = where();
  if (req.query.kind) w.add('kind = ?', req.query.kind);
  return all(`SELECT * FROM sites ${w.sql} ORDER BY kind DESC, code`, ...w.params).map(s => siteCard(req, s));
}

export function siteDetail(req, id) {
  const s = get('SELECT * FROM sites WHERE id = ? OR code = ?', Number(id) || -1, String(id));
  if (!s) throw notFound();
  const card = siteCard(req, s);
  const products = all(`SELECT p.id, p.sku, p.name, p.category_id, p.family_id, p.material, p.status FROM products p WHERE p.site_id = ? ORDER BY p.sku`, s.id).map(camel);
  const audits = all(`SELECT a.*, s.display_name site_name FROM audits a JOIN sites s ON s.id = a.site_id WHERE a.site_id = ? ORDER BY COALESCE(a.audit_date, a.next_due) DESC`, s.id).map(a => auditRow(a));
  const bs = batchScope(req);
  const batches = all(`${BATCH_SELECT} WHERE b.site_id = ? AND ${bs.sql} ORDER BY b.produced DESC, b.id DESC LIMIT 20`, s.id, ...bs.params).map(batchRow);
  const t = today(); const months = monthList(addMonths(t.slice(0, 7), -11), t.slice(0, 7));
  const trend = months.map(m => {
    const st = ppmFor(req, { site: String(s.id), from: m, to: m });
    const acc = acceptance(req, m, m, s.id);
    return { month: m, label: MONTH_LABEL(m), acceptance: acc == null ? null : +acc.toFixed(2), ppm: st.ppm == null ? null : Math.round(st.ppm), batches: st.batches };
  });
  const social = audits.find(a => /smeta|social/i.test(a.auditType) && a.status === 'completed') || null;
  // markets supplied: from shipments of this site's batches (scope-aware)
  const mk = marketSql(req, 's2.market_code');
  const markets = all(`SELECT s2.market_code code, SUM(si.cases) cases FROM batches b JOIN shipment_items si ON si.batch_id = b.id
    JOIN shipments s2 ON s2.id = si.shipment_id WHERE b.site_id = ? AND s2.market_code IS NOT NULL AND ${mk.sql}
    GROUP BY s2.market_code ORDER BY cases DESC`, s.id, ...mk.params).map(m => ({ code: m.code, name: marketName(m.code), cases: m.cases }));
  const owner = get("SELECT id, first_name || ' ' || last_name AS name, email, job_title FROM users WHERE role = 'zeus_qa' AND status = 'active' ORDER BY id LIMIT 1");
  return { ...card, products, audits, recentBatches: batches, trend, socialCompliance: social, marketsSupplied: markets,
    contacts: owner ? [{ role: 'Zeus QA owner', name: owner.name, email: owner.email, jobTitle: owner.job_title }] : [] };
}

export function saveSite(req, id, body) {
  const map = { name: 'name', displayName: 'display_name', kind: 'kind', city: 'city', country: 'country', address: 'address', description: 'description',
    capacity: 'capacity', status: 'status', approvedYear: 'approved_year', code: 'code' };
  const row = {};
  for (const [k, c] of Object.entries(map)) if (body[k] !== undefined) row[c] = body[k];
  if (body.families !== undefined) row.families = JSON.stringify(body.families);
  const at = clockNow();
  if (id) {
    const before = get('SELECT * FROM sites WHERE id = ?', id); if (!before) throw notFound();
    update('sites', id, { ...row, updated_at: at });
    auditLog(req, 'update', 'site', id, `Updated site ${before.display_name}`, before, row);
    return siteDetail(req, id);
  }
  if (!row.name || !row.display_name || !row.kind) throw badRequest('Name, display name and kind are required.', { name: !row.name ? 'Required' : undefined });
  const nid = insert('sites', { status: 'approved', ...row, created_at: at, updated_at: at, source: 'portal' });
  auditLog(req, 'create', 'site', nid, `Created site ${row.display_name}`, null, row);
  return siteDetail(req, nid);
}

export function saveCertification(req, siteId, certId, b) {
  if (!get('SELECT id FROM sites WHERE id = ?', siteId)) throw notFound();
  const row = { scheme: b.scheme, grade: b.grade ?? null, cert_number: b.certNumber ?? null, body: b.body ?? null, issued: b.issued, expires: b.expires, document_id: b.documentId ?? null };
  let id = certId;
  if (certId) { if (!get('SELECT id FROM site_certifications WHERE id = ? AND site_id = ?', certId, siteId)) throw notFound(); update('site_certifications', certId, row); }
  else id = insert('site_certifications', { site_id: siteId, ...row });
  auditLog(req, certId ? 'update' : 'create', 'site_certification', id, `${row.scheme} certificate saved`, null, row);
  return certOut(get('SELECT * FROM site_certifications WHERE id = ?', id));
}

// ───────── audits ─────────
function auditStatus(a) {
  const t = today();
  if (a.status === 'scheduled') return a.audit_date && a.audit_date < t ? 'overdue' : 'scheduled';
  return 'completed';
}
export function auditRow(a, { upcoming = false } = {}) {
  return { id: a.id, siteId: a.site_id, site: a.site_name ?? get('SELECT display_name n FROM sites WHERE id = ?', a.site_id)?.n,
    auditType: a.audit_type, auditor: a.auditor, auditDate: a.audit_date, status: a.status, displayStatus: auditStatus(a),
    result: a.result || (a.status === 'scheduled' ? 'scheduled' : null), score: a.score, grade: a.grade, scope: a.scope,
    majors: a.majors || 0, minors: a.minors || 0, nextDue: a.next_due, documentId: a.document_id,
    dueDate: upcoming ? (a.status === 'scheduled' ? a.audit_date : a.next_due) : null,
    openFindings: get("SELECT COUNT(*) n FROM audit_findings WHERE audit_id = ? AND status = 'open'", a.id).n };
}

export function listAudits(req) {
  const q = req.query; const w = where();
  if (q.site) { const l = csvList(q.site).map(Number); const c = inList('a.site_id', l); w.add(c.sql, ...c.params); }
  if (q.type) w.add('a.audit_type = ?', q.type);
  if (q.result) w.add('a.result = ?', q.result);
  if (q.status === 'completed') w.add("a.status = 'completed'");
  if (q.status === 'scheduled') w.add("a.status = 'scheduled' AND (a.audit_date IS NULL OR a.audit_date >= ?)", today());
  if (q.status === 'overdue') w.add("a.status = 'scheduled' AND a.audit_date < ?", today());
  if (q.range || q.from || q.to) { const r = dateRange(q); w.add('COALESCE(a.audit_date, a.next_due) >= ? AND COALESCE(a.audit_date, a.next_due) <= ?', r.dayFrom, q.range ? addDays(today(), 365) : r.dayTo); }
  const rows = all(`SELECT a.*, s.display_name site_name FROM audits a JOIN sites s ON s.id = a.site_id ${w.sql}
    ORDER BY CASE WHEN a.status = 'scheduled' THEN 0 ELSE 1 END, CASE WHEN a.status='scheduled' THEN a.audit_date END ASC, a.audit_date DESC`, ...w.params);
  return rows.map(a => auditRow(a));
}

export function auditDetail(req, id) {
  const a = get('SELECT a.*, s.display_name site_name FROM audits a JOIN sites s ON s.id = a.site_id WHERE a.id = ?', id);
  if (!a) throw notFound();
  const findings = all('SELECT * FROM audit_findings WHERE audit_id = ? ORDER BY ref, id', id).map(f => ({
    id: f.id, ref: f.ref, clause: f.clause, grade: f.grade, description: f.description, action: f.action, owner: f.owner, due: f.due,
    status: f.status === 'open' && f.due && f.due < today() ? 'overdue' : f.status, rawStatus: f.status, closedAt: f.closed_at }));
  // complaints raised from this audit (internal findings referencing it in description)
  return { ...auditRow(a), findings };
}

export function saveAudit(req, id, b) {
  const row = {};
  const map = { siteId: 'site_id', auditType: 'audit_type', auditor: 'auditor', auditDate: 'audit_date', status: 'status', result: 'result', score: 'score',
    grade: 'grade', scope: 'scope', nextDue: 'next_due', documentId: 'document_id' };
  for (const [k, c] of Object.entries(map)) if (b[k] !== undefined) row[c] = b[k];
  const at = clockNow();
  let aid = id;
  if (id) { const before = get('SELECT * FROM audits WHERE id = ?', id); if (!before) throw notFound(); update('audits', id, { ...row, updated_at: at }); auditLog(req, 'update', 'audit', id, 'Audit updated', before, row); }
  else {
    if (!row.site_id || !row.audit_type) throw badRequest('Site and audit type are required.');
    aid = insert('audits', { status: 'scheduled', ...row, created_at: at, updated_at: at });
    auditLog(req, 'create', 'audit', aid, `Audit ${row.audit_type} created`, null, row);
  }
  refreshAuditCounts(aid);
  return auditDetail(req, aid);
}

function refreshAuditCounts(auditId) {
  const c = get(`SELECT SUM(CASE WHEN grade='major' THEN 1 ELSE 0 END) majors, SUM(CASE WHEN grade='minor' THEN 1 ELSE 0 END) minors FROM audit_findings WHERE audit_id = ?`, auditId);
  const a = get('SELECT a.*, s.display_name site_name FROM audits a JOIN sites s ON s.id = a.site_id WHERE a.id = ?', auditId);
  const hasFindings = get('SELECT COUNT(*) n FROM audit_findings WHERE audit_id = ?', auditId).n;
  if (hasFindings) run('UPDATE audits SET majors = ?, minors = ? WHERE id = ?', c.majors || 0, c.minors || 0, auditId);
  // MFG-022 alerts
  const openMajor = get("SELECT COUNT(*) n FROM audit_findings WHERE audit_id = ? AND grade = 'major' AND status = 'open'", auditId).n;
  const key = `audit:${auditId}:fail`;
  if (a.result === 'fail' || openMajor) {
    raiseAlert({ sourceKey: key, level: 'danger', pillar: 'quality', title: `Audit ${a.result === 'fail' ? 'failed' : 'has an open major finding'} – ${a.site_name}`,
      detail: `${a.audit_type} ${a.audit_date || ''}`.trim(), link: `/manufacturing/audits?id=${auditId}`, ownerSide: 'zeus' });
    notify({ roles: ['zeus_qa'] }, { type: 'audit.failed', group: 'quality', priority: 'critical', title: `Audit issue – ${a.site_name}`,
      detail: `${a.audit_type}: ${a.result === 'fail' ? 'Fail' : 'open major finding'}`, link: `/manufacturing/audits?id=${auditId}`, entity: 'audit', entityId: auditId, dedupeKey: `audit:${auditId}:fail` });
  } else resolveAlert(key);
}

export function saveFinding(req, auditId, fid, b) {
  if (!get('SELECT id FROM audits WHERE id = ?', auditId)) throw notFound();
  const row = {};
  const map = { ref: 'ref', clause: 'clause', grade: 'grade', description: 'description', action: 'action', owner: 'owner', due: 'due', status: 'status' };
  for (const [k, c] of Object.entries(map)) if (b[k] !== undefined) row[c] = b[k];
  if (row.status === 'closed') row.closed_at = today();
  if (row.status === 'open') row.closed_at = null;
  let id = fid;
  if (fid) { if (!get('SELECT id FROM audit_findings WHERE id = ? AND audit_id = ?', fid, auditId)) throw notFound(); update('audit_findings', fid, row); }
  else {
    if (!row.description || !row.grade) throw badRequest('Grade and description are required.');
    if (!row.ref) row.ref = `F-${String(get('SELECT COUNT(*) n FROM audit_findings WHERE audit_id = ?', auditId).n + 1).padStart(2, '0')}`;
    id = insert('audit_findings', { audit_id: auditId, status: 'open', ...row });
  }
  auditLog(req, fid ? 'update' : 'create', 'audit_finding', id, `Finding ${row.ref || ''} saved`, null, row);
  refreshAuditCounts(auditId);
  return auditDetail(req, auditId);
}

// ───────── batches ─────────
const BATCH_SORT = { batch: 'b.batch', sku: 'p.sku', produced: 'b.produced', qtyCases: 'b.qty_cases', defectsPpm: 'b.defects_ppm', result: 'b.result', site: 's.display_name' };
export function listBatches(req, pg, sortSql) {
  const w = batchWhere(req, req.query, { range: !!(req.query.range || req.query.from || req.query.to) });
  const total = get(`SELECT COUNT(*) n FROM batches b JOIN products p ON p.id = b.product_id LEFT JOIN sites s ON s.id = b.site_id ${w.sql}`, ...w.params).n;
  const lim = pg ? `LIMIT ${pg.limit} OFFSET ${pg.offset}` : '';
  const items = all(`${BATCH_SELECT} ${w.sql} ORDER BY ${sortSql}, b.id DESC ${lim}`, ...w.params).map(batchRow);
  return { items, total };
}
export { BATCH_SORT };

export function findBatch(req, code) {
  const sc = batchScope(req);
  return get(`${BATCH_SELECT} WHERE (b.batch = ? COLLATE NOCASE OR b.id = ?) AND ${sc.sql}`, String(code), Number(code) || -1, ...sc.params);
}

export function lookupBatch(req, code) {
  const b = findBatch(req, String(code || '').trim());
  if (!b) throw notFound('No batch with this code.');
  return { batch: { id: b.id, batch: b.batch, sku: b.sku, productId: b.product_id, productName: b.product_name, produced: b.produced, site: b.site_name, result: b.result } };
}

export function batchDetail(req, code) {
  const b = findBatch(req, code);
  if (!b) throw notFound();
  const p = get('SELECT * FROM products WHERE id = ?', b.product_id);
  const site = b.site_id ? get('SELECT * FROM sites WHERE id = ?', b.site_id) : null;
  const zeus = isZeusReq(req);
  const mf = marketFilter(req);
  const scopeAll = mf.all && !req.query.market;
  const inScope = code => scopeAll || mf.markets.includes(code);

  const ships = all(`SELECT s.*, si.cases item_cases, os.name origin_name, os.kind origin_kind,
      CASE WHEN s.dest_type = 'warehouse' THEN (SELECT display_name FROM sites WHERE id = s.dest_id) ELSE (SELECT name FROM wholesalers WHERE id = s.dest_id) END dest_name
    FROM shipment_items si JOIN shipments s ON s.id = si.shipment_id LEFT JOIN sites os ON os.id = s.origin_site_id
    WHERE si.batch_id = ? ORDER BY COALESCE(s.departed, s.created_at)`, b.id)
    .filter(s => !s.market_code || inScope(s.market_code));
  const shipments = ships.map(s => ({ id: s.id, ref: s.ref, mode: s.mode, status: s.status, delayed: !!s.delayed, departed: s.departed, eta: s.eta, arrived: s.arrived,
    origin: s.origin_kind === 'warehouse' || zeus ? s.origin_name : (site?.display_name || s.origin_name), destType: s.dest_type, destination: s.dest_name,
    market: s.market_code, marketName: marketName(s.market_code), cases: s.item_cases }));
  const warehouses = ships.filter(s => s.dest_type === 'warehouse').map(s => ({ siteId: s.dest_id, name: s.dest_name, receiptDate: s.arrived, eta: s.eta, cases: s.item_cases, shipmentRef: s.ref }));
  const marketsMap = {};
  for (const s of ships.filter(s => s.dest_type === 'wholesaler')) {
    const k = `${s.market_code}|${s.dest_id}`;
    marketsMap[k] = marketsMap[k] || { market: s.market_code, marketName: marketName(s.market_code), wholesaler: s.dest_name, cases: 0, delivered: null };
    marketsMap[k].cases += s.item_cases;
    if (s.arrived && (!marketsMap[k].delivered || s.arrived > marketsMap[k].delivered)) marketsMap[k].delivered = s.arrived;
  }
  const shipIds = ships.map(s => s.id);
  const orders = shipIds.length ? all(`SELECT DISTINCT o.id, o.ref, o.market_code, o.status, o.order_date, o.delivered_date, w.name wholesaler
      FROM order_shipments x JOIN orders o ON o.id = x.order_id LEFT JOIN wholesalers w ON w.id = o.wholesaler_id
      WHERE x.shipment_id IN (${shipIds.map(() => '?').join(',')}) ORDER BY o.order_date DESC`, ...shipIds)
    .filter(o => inScope(o.market_code)).map(o => ({ id: o.id, ref: o.ref, market: o.market_code, marketName: marketName(o.market_code), status: o.status, orderDate: o.order_date, deliveredDate: o.delivered_date, wholesaler: o.wholesaler })) : [];
  const ms = marketSql(req, 'c.market_code');
  const complaints = all(`SELECT c.ref, c.ctype, c.severity, c.status, c.raised_at, c.market_code FROM complaints c
    WHERE c.batch_id = ? AND c.status <> 'draft' AND ${ms.sql} ${zeus ? '' : 'AND (c.internal = 0 OR c.shared = 1)'} ORDER BY c.raised_at DESC`, b.id, ...ms.params)
    .map(c => ({ ref: c.ref, type: c.ctype, severity: c.severity, status: c.status, raisedAt: c.raised_at, market: c.market_code }));
  const checks = all('SELECT * FROM batch_checks WHERE batch_id = ? ORDER BY id', b.id).map(c => ({ id: c.id, check: c.check_name, spec: c.spec, result: c.result, pass: c.pass == null ? null : !!c.pass }));
  const documents = [];
  if (b.coa_document_id) {
    const d = get('SELECT id, name, status FROM documents WHERE id = ?', b.coa_document_id);
    if (d) documents.push({ id: d.id, name: d.name, kind: 'coa', status: d.status });
  }
  const tracePlaced = { rawMaterial: !!(b.material_lot || b.material_supplier), production: !!b.produced, qcRelease: !!(b.released_at || b.result !== 'released') };
  return {
    ...batchRow(b), line: b.line, shift: b.shift, aql: b.aql, releasedAt: b.released_at,
    product: { ...productBrief(p.id), materialLong: p.material_long },
    site: site ? { id: site.id, displayName: site.display_name, name: site.name, country: site.country } : null,
    trace: {
      rawMaterial: tracePlaced.rawMaterial ? { material: p.material_long || p.material, supplier: b.material_supplier, lot: b.material_lot, claim: b.material_claim } : null,
      production: { site: site?.display_name, line: b.line, shift: b.shift, date: b.produced },
      qcRelease: { date: b.released_at, inspector: 'Site QC inspector', result: b.result, reason: b.result_reason, inspected: b.inspected, defects: b.defects, ppm: b.defects_ppm, aql: b.aql },
      shipments, warehouses, markets: Object.values(marketsMap).sort((a, b2) => b2.cases - a.cases),
    },
    checks, orders, complaints, documents,
    shippedCases: ships.reduce((a, s) => a + (s.dest_type === 'wholesaler' ? s.item_cases : 0), 0),
  };
}

export function saveBatch(req, code, b) {
  const map = { batch: 'batch', line: 'line', shift: 'shift', produced: 'produced', qtyCases: 'qty_cases', materialLot: 'material_lot', materialSupplier: 'material_supplier',
    materialClaim: 'material_claim', inspected: 'inspected', defects: 'defects', aql: 'aql', defectType: 'defect_type', result: 'result', resultReason: 'result_reason',
    coaDocumentId: 'coa_document_id', siteId: 'site_id' };
  const row = {};
  for (const [k, c] of Object.entries(map)) if (b[k] !== undefined) row[c] = b[k];
  if (b.sku) { const p = get('SELECT id, site_id FROM products WHERE sku = ?', b.sku); if (!p) throw badRequest('Unknown SKU.', { sku: 'Unknown SKU' }); row.product_id = p.id; if (!row.site_id) row.site_id = p.site_id; }
  const at = clockNow();
  return tx(() => {
    let existing = code ? get('SELECT * FROM batches WHERE batch = ? OR id = ?', String(code), Number(code) || -1) : null;
    if (code && !existing) throw notFound();
    const ins = row.inspected ?? existing?.inspected; const def = row.defects ?? existing?.defects;
    if (ins != null && def != null && ins > 0) row.defects_ppm = Math.round((def / ins) * 1e6);
    if (row.result === 'released' && existing?.result !== 'released') row.released_at = today();
    let id;
    if (existing) {
      if (row.result && row.result !== existing.result && ['on_hold', 'rejected'].includes(existing.result) && !b.resultReason) throw badRequest('A reason is required to change the result.', { resultReason: 'Required' });
      update('batches', existing.id, { ...row, updated_at: at }); id = existing.id;
      if (row.result && row.result !== existing.result) event('batch', id, { from: existing.result, to: row.result, comment: b.resultReason || null, userId: req.user.id, at });
      auditLog(req, 'update', 'batch', id, `Batch ${existing.batch} updated`, existing, row);
    } else {
      if (!row.batch || !row.product_id || !row.produced) throw badRequest('Batch code, SKU and production date are required.');
      if (get('SELECT id FROM batches WHERE batch = ?', row.batch)) throw badRequest('This batch code already exists.', { batch: 'Duplicate' });
      id = insert('batches', { result: 'released', ...row, created_at: at, updated_at: at, source: 'portal' });
      auditLog(req, 'create', 'batch', id, `Batch ${row.batch} created`, null, row);
    }
    if (Array.isArray(b.checks)) {
      run('DELETE FROM batch_checks WHERE batch_id = ?', id);
      for (const c of b.checks) insert('batch_checks', { batch_id: id, check_name: c.check, spec: c.spec ?? null, result: c.result ?? null, pass: c.pass == null ? null : c.pass ? 1 : 0 });
    }
    batchAlerts(id);
    return batchDetail(req, get('SELECT batch FROM batches WHERE id = ?', id).batch);
  });
}

/** MFG-035 alerts for on-hold / rejected batches. */
export function batchAlerts(batchId) {
  const b = get('SELECT b.*, p.sku, p.name FROM batches b JOIN products p ON p.id = b.product_id WHERE b.id = ?', batchId);
  const key = `batch:${batchId}:result`;
  if (b.result === 'on_hold') raiseAlert({ sourceKey: key, level: 'warning', pillar: 'quality', title: `Batch on hold – ${b.batch}`, detail: `${b.sku} ${b.name}${b.result_reason ? ` · ${b.result_reason}` : ''}`, link: `/manufacturing/batches/${encodeURIComponent(b.batch)}` });
  else if (b.result === 'rejected') {
    const shipped = get('SELECT COUNT(*) n FROM shipment_items WHERE batch_id = ?', batchId).n;
    raiseAlert({ sourceKey: key, level: 'danger', pillar: 'quality', title: `Batch rejected – ${b.batch}`, detail: `${b.sku} ${b.name}`, link: `/manufacturing/batches/${encodeURIComponent(b.batch)}`, ownerSide: shipped ? null : 'zeus' });
  } else resolveAlert(key);
}
