// Seed step 90: the Document Centre register (plan §6.8, spec 4.14 / 6.3.5). Every document version is a real,
// Zeus-branded file rendered by server/src/docs from the same rows the rest of the portal shows.
//
// Register rules
//  • Product documents from the requirements matrix (document_requirements × products, conditional on material) plus
//    TDS, drawing, artwork (several versions), REACH, recyclability, weight & material breakdown (XLSX), EPR data × 7 markets.
//  • Performance test reports per product and year from `tests`; migration reports from migration tests; factory QC
//    records per product and year from `batches`; CoAs for released batches since mid-June 2026.
//  • Site certificates from `site_certifications`; audit reports from completed `audits` (older audits of the same site
//    and type are archived as superseded).
//  • Programme documents: agreements, price lists (PDF + XLSX), price notices, policies, QBR packs (from `reports`),
//    sustainability reports Q1–Q3 2026, carbon reports, meeting minutes.
//  • Statuses (plan OQ-05 / OQ-07): the deck's ten CK-CUP-12 rows exactly; products in world INCOMPLETE (and CK-LID-08)
//    lack the listed evidence (pending or rejected documents instead); a few expiring ≤ 90 days, ~3 expired,
//    2 rejected, ~25 pending, ~130 revised in the last 90 days.
// Rendering is async, so files are rendered first and all rows are written in one transaction afterwards.
import { db, all, get, run, tx } from '../../src/db.js';
import { storeBuffer } from '../../src/lib/files.js';
import { recomputeProductChecks, CHECK_DOC } from '../../src/lib/compliance.js';
import { renderDocument, outputFormat, regulationsFor } from '../../src/docs/index.js';
import { rng } from '../rng.js';
import * as W from '../world.js';

const AS_AT = W.AS_AT;
const RECENT_FROM = '2026-09-17';      // "last 90 days" window for Latest Revisions (as-at 2026-12-15)
const DAY = 864e5;
const D = s => new Date(`${s.slice(0, 10)}T00:00:00Z`);
const iso = d => d.toISOString().slice(0, 10);
const addDays = (s, n) => iso(new Date(D(s).getTime() + n * DAY));
const addMonths = (s, n) => { const d = D(s); d.setUTCMonth(d.getUTCMonth() + n); return iso(d); };
const minD = (a, b) => (a < b ? a : b);
const ts = (s, h = 9, m = 0) => `${s.slice(0, 10)}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00Z`;
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const safeAll = (sql, ...p) => { try { return all(sql, ...p); } catch { return []; } };
const parseJson = (v, d) => { try { return v ? JSON.parse(v) : d; } catch { return d; } };

const TYPE = Object.fromEntries(W.DOC_TYPES.map(([id, name, cat, expires, validity, productLevel, approver, short]) => [id, { id, name, cat, expires, validity, productLevel, approver, short }]));
const CODE = { spec: 'SPEC', tds: 'TDS', artwork: 'ART', drawing: 'DRW', 'perf-test': 'PTR', 'qc-record': 'QCR', coa: 'COA', 'audit-report': 'AUD', doc: 'DOC', migration: 'MIG',
  'pfas-bpa': 'PFAS', reach: 'REACH', 'ppwr-assess': 'PPWR', recyclability: 'RCY', 'eudr-statement': 'EUDR', 'epr-data': 'EPR', 'weight-breakdown': 'WMB' };

const NOTES = {
  spec: ['First issue', 'Case configuration updated for EUR pallet', 'Tolerances tightened after capability study', 'Barrier and coating description updated', 'GTIN fields added (to confirm)', 'Storage conditions clarified'],
  tds: ['First issue', 'Typical values updated from 2025 production data', 'Conditions of use clarified', 'Added PFAS-free confirmation'],
  drawing: ['First issue', 'Rim profile detail updated', 'Tolerance block revised', 'Title block updated to Zeus 360 format'],
  artwork: ['First proof', 'Brand colour corrected after press approval', 'Recycling mark added', 'Legal and contact text updated', 'FSC licence code updated', 'Barcode area moved', 'PPWR sorting-label space reserved'],
  doc: ['First issue', 'Re-issued after periodic re-test', 'Updated for Regulation (EU) 2024/3190 (bisphenols)', 'Re-issued: new barrier coating supplier', 'Re-issued: rPET source added'],
  'pfas-bpa': ['First issue', 'Updated for PPWR Article 5 limits', 'Re-issued with 2026 total-fluorine results'],
  reach: ['First issue', 'Candidate List update reviewed', 'Re-issued after supplier declarations renewed'],
  'ppwr-assess': ['First issue', 'Updated for adopted PPWR text (EU 2025/40)', 'Recyclability grade reassessed', 'Labelling dates updated'],
  recyclability: ['First issue', 'Reassessed with 2026 guideline update', 'Repulpability test added'],
  'weight-breakdown': ['First issue', 'Component weights updated after lightweighting', 'Recycled content updated'],
  'eudr-statement': ['First issue', 'Updated for amended application date', 'Geolocation evidence refreshed'],
  migration: ['First issue', 'Re-tested after formulation change'],
};

export async function generate(ctx) {
  const t0 = Date.now();
  const R = rng(9090);
  const users = Object.fromEntries(all('SELECT id, email FROM users').map(u => [u.email.split('@')[0], u.id]));
  const U = { marta: users['marta.nowak'], conor: users['conor.walsh'], admin: users.admin, clara: users['clara.kelly'], sanna: users['sanna.lind'], olav: users['olav.berg'], aoife: users['aoife.byrne'], erik: users['erik.dahl'] };
  const approverOf = type => (TYPE[type]?.approver === 'zeus_am' ? U.conor : U.marta);

  // ───────── load the world ─────────
  const products = all('SELECT * FROM products ORDER BY id');
  const bySku = Object.fromEntries(products.map(p => [p.sku, p]));
  const byPid = Object.fromEntries(products.map(p => [p.id, p]));
  const sites = Object.fromEntries(all('SELECT * FROM sites').map(s => [s.id, s]));
  const siteByCode = Object.fromEntries(Object.values(sites).map(s => [s.code, s]));
  const markets = all('SELECT * FROM markets ORDER BY sort').map(m => ({ ...m, countries: parseJson(m.countries, []) }));
  const compByPid = {};
  for (const c of safeAll('SELECT * FROM product_components ORDER BY id')) (compByPid[c.product_id] ||= []).push(c);
  const reqs = all('SELECT * FROM document_requirements');
  const worldP = Object.fromEntries(W.PRODUCTS.map(p => [p.sku, p]));
  const siteShort = s => s.name.split(' — ')[0];
  const tile = p => p.tile_label || p.name;
  const isFibre = p => ['paper_board', 'wood', 'compostable'].includes(p.material_group) || (p.fibre_cert && p.fibre_cert !== 'none');

  // Evidence deliberately missing (plan OQ-05): CK-LID-08 (world PRODUCTS.incomplete) + world INCOMPLETE.
  const missing = {};
  for (const p of W.PRODUCTS) for (const c of [...(p.incomplete || []), ...(W.INCOMPLETE[p.sku] || [])]) (missing[p.sku] ||= new Set()).add(CHECK_DOC[c]);
  const lacks = (sku, type) => !!missing[sku]?.has(type);

  // ───────── units delivered per product × market × month (orders, else drivers) ─────────
  const units = {};   // pid → market → ym → units
  const addU = (pid, mk, ym, n) => { ((units[pid] ||= {})[mk] ||= {})[ym] = ((units[pid][mk] || {})[ym] || 0) + n; };
  const delivered = safeAll(`SELECT ol.product_id AS pid, o.market_code AS mk, substr(o.delivered_date, 1, 7) AS ym, SUM(COALESCE(ol.cases_delivered, 0) * p.case_qty) AS u
    FROM orders o JOIN order_lines ol ON ol.order_id = o.id JOIN products p ON p.id = ol.product_id WHERE o.delivered_date IS NOT NULL AND o.delivered_date <= ? GROUP BY 1, 2, 3`, AS_AT);
  const fromOrders = delivered.length > 0;
  if (fromOrders) for (const r of delivered) addU(r.pid, r.mk, r.ym, r.u);
  else {
    for (const p of products) {
      const wp = worldP[p.sku]; if (!wp) continue;
      for (const m of W.MARKETS) for (let y = 2025; y <= 2026; y++) for (let mo = 1; mo <= 12; mo++) {
        const ym = `${y}-${String(mo).padStart(2, '0')}`; if (ym > AS_AT.slice(0, 7)) continue;
        const u = wp.d * W.DEMAND_SCALE * m.sites * 4.345 * W.SEASON[wp.s][mo - 1] * m.demandIndex * (y === 2025 ? 1 / W.YOY.volume : 1);
        addU(p.id, m.code, ym, Math.round(u / wp.cq) * wp.cq);
      }
    }
  }
  const unitsIn = (pid, mk, from, to) => { let s = 0; for (const [m, byM] of Object.entries(units[pid] || {})) { if (mk && m !== mk) continue; for (const [ym, u] of Object.entries(byM)) if (ym >= from && ym <= to) s += u; } return s; };
  const efOf = p => (p.weight_g ? (p.co2e_kg_per_1000 / p.weight_g) : 0);   // kg CO2e per kg incl. freight
  function footprint(from, to) {
    const out = { units: 0, tonnes: 0, tco2e: 0, plastic: 0, recycled: 0, recyclable: 0, fibre: 0, certified: 0, mix: {}, cat: {}, monthly: {} };
    for (const p of products) {
      for (const byM of Object.values(units[p.id] || {})) for (const [ym, u] of Object.entries(byM)) {
        if (ym < from || ym > to) continue;
        const t = (u * p.weight_g) / 1e6, c = (u * p.co2e_kg_per_1000) / 1e6;
        out.units += u; out.tonnes += t; out.tco2e += c;
        const mg = (out.mix[p.material_group] ||= { group: p.material_group, tonnes: 0, tco2e: 0 }); mg.tonnes += t; mg.tco2e += c;
        const ct = (out.cat[p.category_id] ||= { name: p.category_id, tonnes: 0, tco2e: 0 }); ct.tonnes += t; ct.tco2e += c;
        const mm = (out.monthly[ym] ||= { month: ym, tonnes: 0, tco2e: 0 }); mm.tonnes += t; mm.tco2e += c;
        if (p.material_group === 'plastic') { out.plastic += t; out.recycled += (t * (p.recycled_pct || 0)) / 100; }
        if (p.recyclable) out.recyclable += t;
        if (p.material_group === 'paper_board' || p.material_group === 'wood') { out.fibre += t; if (['FSC', 'PEFC'].includes(p.fibre_cert)) out.certified += t; }
      }
    }
    return out;
  }

  // ───────── register builder ─────────
  const docs = [];
  /**
   * spec: { type, name, ref, products: [p], site, family, markets, regulations, tags, visibility, ownerOrg, issuingBody, allProducts,
   *         versions: [{ version, issue, expiry, status, note, rejectReason, data, uploadedBy }], archived?, backfill? }
   */
  const add = spec => { docs.push(spec); return spec; };
  const fam = list => { const f = [...new Set(list.map(p => p.family_id))]; return f.length === 1 ? f[0] : null; };

  /** Versions for a product document: n versions, the last on `lastIssue`; earlier ones spread back to `firstFrom`. */
  function versionsFor(type, { n, lastIssue, firstFrom = '2023-02-01', labels, expiryMonths = null, status = 'approved', notes = NOTES[type] || ['First issue'] }) {
    const out = [];
    const span = Math.max(30, (D(lastIssue) - D(firstFrom)) / DAY);
    for (let i = 0; i < n; i++) {
      const issue = i === n - 1 ? lastIssue : addDays(firstFrom, Math.round((span * i) / Math.max(1, n - 1)) - (i ? R.int(0, 20) : 0));
      out.push({ version: labels ? labels[i] : `v${i + 1}.0`, issue, expiry: expiryMonths ? addMonths(issue, expiryMonths) : null,
        status: i === n - 1 ? status : 'superseded', note: i === 0 ? 'First issue' : notes[1 + ((i - 1 + R.int(0, notes.length)) % Math.max(1, notes.length - 1))] || notes[0] });
    }
    return out;
  }
  const recentDate = () => addDays(RECENT_FROM, R.int(2, 80));
  const olderDate = (from = '2025-04-01', to = '2026-09-08') => addDays(from, R.int(0, Math.max(0, (D(to) - D(from)) / DAY)));

  // ═════════ 1. Site certificates ═════════
  let certs = safeAll('SELECT * FROM site_certifications ORDER BY id');
  if (!certs.length) {   // 20-quality not present: create the rows from the world so certificates have backing data
    for (const [code, scheme, grade, number, body, issued, expires] of W.SITE_CERTS) run('INSERT INTO site_certifications (site_id, scheme, grade, cert_number, body, issued, expires) VALUES (?,?,?,?,?,?,?)', siteByCode[code].id, scheme, grade, number, body, issued, expires);
    certs = all('SELECT * FROM site_certifications ORDER BY id');
  }
  const certType = s => (/FSC/.test(s) ? 'fsc-cert' : /PEFC/.test(s) ? 'pefc-cert' : /BRC/.test(s) ? 'brc-cert' : 'iso-cert');
  let incidentalRecent = 0;
  for (const c of certs) {
    const site = sites[c.site_id]; const type = certType(c.scheme);
    const covered = products.filter(p => p.site_id === site.id && (type === 'fsc-cert' ? p.fibre_cert === 'FSC' : type === 'pefc-cert' ? isFibre(p) : true));
    const isDeckFsc = site.code === 'MFG-A' && type === 'fsc-cert';
    const dates = []; for (let d = c.issued; d <= AS_AT; d = addMonths(d, 12)) dates.push(d);
    if (isDeckFsc) dates.splice(dates.length - 1, 1, '2026-09-01');          // deck: v5.0 issued 01 Sep 2026 (OQ-07 expiry 29 Jan 2027)
    const versions = dates.map((d, i) => ({ version: `v${i + 1}.0`, issue: d, expiry: c.expires, status: i === dates.length - 1 ? 'approved' : 'superseded',
      note: i === 0 ? 'Certificate issued' : `Re-issued after ${/BRC/.test(c.scheme) ? 'annual audit' : 'surveillance audit'}`, lastSurveillance: d }));
    const last = versions[versions.length - 1];
    if (versions.length > 1 && last.issue >= RECENT_FROM) incidentalRecent++;
    const name = isDeckFsc ? 'FSC Chain of Custody Certificate' : `${c.scheme.replace(/:2015/, '')} Certificate – ${siteShort(site)}`;
    add({ type, name, ref: c.cert_number, products: covered, site, regulations: [], tags: ['certificate', c.scheme], issuingBody: c.body && !/SGS|Intertek|Bureau|TÜV|DNV/.test(c.body) ? c.body : 'Accredited certification body',
      versions: versions.map(v => ({ ...v, data: { site, cert: c, products: covered, lastSurveillance: v.lastSurveillance } })), backfill: { table: 'site_certifications', id: c.id } });
  }

  // ═════════ 2. Audit reports ═════════
  const audits = safeAll("SELECT * FROM audits WHERE status = 'completed' ORDER BY audit_date, id");
  const findings = {};
  for (const f of safeAll('SELECT * FROM audit_findings ORDER BY id')) (findings[f.audit_id] ||= []).push(f);
  const auditList = audits.length ? audits : [
    { id: null, site_id: siteByCode['MFG-A'].id, audit_type: 'BRCGS Packaging', audit_date: '2026-08-18', result: 'pass', grade: 'AA', next_due: '2027-08-18', majors: 0, minors: 0 },
    { id: null, site_id: siteByCode['MFG-B'].id, audit_type: 'BRCGS Packaging', audit_date: '2026-04-22', result: 'pass_with_actions', grade: 'A', next_due: '2027-04-22', majors: 0, minors: 2 },
    { id: null, site_id: siteByCode['MFG-C'].id, audit_type: 'BRCGS Packaging', audit_date: '2026-06-09', result: 'pass', grade: 'AA', next_due: '2027-06-09', majors: 0, minors: 0 },
  ];
  const typeShort = t => (/BRC/.test(t) ? 'BRCGS' : t.replace(/ \/ /g, ' & '));
  for (const a of auditList) {
    const site = sites[a.site_id];
    const later = auditList.some(b => b !== a && b.site_id === a.site_id && b.audit_type === a.audit_type && b.audit_date > a.audit_date);
    const deck = site.code === 'MFG-A' && /BRC/.test(a.audit_type) && !later;
    const name = deck ? 'Factory Audit Report (BRCGS)' : `Factory Audit Report (${typeShort(a.audit_type)}) – ${siteShort(site)}${later ? ` (${a.audit_date.slice(0, 4)})` : ''}`;
    const expiry = a.next_due || addMonths(a.audit_date, 12);
    const issue = deck ? a.audit_date : minD(addDays(a.audit_date, 7), AS_AT);
    const covered = products.filter(p => p.site_id === site.id);
    add({ type: 'audit-report', name, ref: `AUD-${site.code.replace('-', '')}-${a.audit_date.replace(/-/g, '')}`, products: site.kind === 'manufacturing' ? covered : [], site,
      tags: ['audit', a.audit_type], issuingBody: a.auditor && !/SGS|Intertek|Bureau|TÜV|DNV/.test(a.auditor) ? a.auditor : 'Accredited certification body',
      archived: later ? `Superseded by the ${typeShort(a.audit_type)} audit of a later year` : null,
      versions: [{ version: 'v1.0', issue, expiry, status: 'approved', note: 'Audit report issued', data: { site, audit: a, findings: findings[a.id] || [] } }],
      backfill: a.id ? { table: 'audits', id: a.id } : null });
  }

  // ═════════ 3. Product documents from the requirements matrix ═════════
  // Choose which documents get a revision approved in the last 90 days (Latest Revisions ≈ 130).
  const DECK = { spec: { v: 'v3.0', issue: '2026-10-15', n: 3 }, doc: { v: 'v2.1', issue: '2026-10-10', n: 3, labels: ['v1.0', 'v2.0', 'v2.1'], expiry: '2028-10-10' }, artwork: { v: 'v6.0', issue: '2026-10-05', n: 6 } };
  const POOL_TYPES = ['spec', 'tds', 'drawing', 'artwork', 'doc', 'pfas-bpa', 'ppwr-assess', 'recyclability', 'weight-breakdown', 'eudr-statement'];
  const pool = [];
  for (const p of products) for (const t of POOL_TYPES) {
    if (p.sku === 'CK-CUP-12') continue;
    if (lacks(p.sku, t)) continue;
    if (t === 'eudr-statement' && !isFibre(p)) continue;
    if ((p.sku === 'CK-STR-PAP' && t === 'tds') || (['CK-LID-12', 'CK-CCUP-20'].includes(p.sku) && t === 'recyclability')) continue;   // pending new documents
    pool.push(`${p.sku}|${t}`);
  }
  const RECENT_TARGET = 130;
  const recentSet = new Set(R.shuffle(pool).slice(0, Math.max(0, RECENT_TARGET - 3 - incidentalRecent)));
  const isRecent = (p, t) => recentSet.has(`${p.sku}|${t}`);

  // Expiring within 90 days (a handful) and expired (~3 in total, audits included).
  const expiredFromAudits = docs.filter(d => d.type === 'audit-report' && !d.archived && d.versions.at(-1).expiry && d.versions.at(-1).expiry < AS_AT).length;
  const expiringSet = new Set(['CK-CUP-16|doc', 'CK-BAG-PST-S|pfas-bpa', 'CK-PKT-HD|doc']);
  const expiredReach = ['CK-BAG-XS', 'CK-STI-SW', 'CK-PCL-01'].slice(0, Math.max(0, 3 - expiredFromAudits));
  for (const k of expiringSet) recentSet.delete(k);
  for (const s of expiredReach) recentSet.delete(`${s}|reach`);

  const productRefs = p => p.sku.replace(/^CK-/, '');
  const ref = (t, p, extra = '') => `ZP-${CODE[t]}-${productRefs(p)}${extra}`;
  const withPriorWeight = (p, issue) => (W.PRIOR_WEIGHT[p.sku] && issue < '2026-01-01' ? { ...p, weight_g: W.PRIOR_WEIGHT[p.sku], co2e_kg_per_1000: (p.co2e_kg_per_1000 * W.PRIOR_WEIGHT[p.sku]) / p.weight_g } : p);

  /** Generic product document with version history. */
  function productDoc(p, t, o = {}) {
    const site = sites[p.site_id];
    const exp = TYPE[t].expires ? (o.expiryMonths ?? TYPE[t].validity) : null;
    let versions;
    if (o.versions) versions = o.versions;
    else if (p.sku === 'CK-CUP-12' && DECK[t]) {
      const dk = DECK[t];
      versions = versionsFor(t, { n: dk.n, lastIssue: dk.issue, firstFrom: '2023-03-14', labels: dk.labels, expiryMonths: exp });
      if (dk.expiry) versions.at(-1).expiry = dk.expiry;
      if (t === 'spec') versions[1] = { ...versions[1], issue: '2026-01-12', note: 'Lightweighted: unit weight 12.5 g → 11.0 g' };
    } else if (o.status === 'pending' || o.status === 'rejected') {
      const issue = o.issue || addDays('2026-11-20', R.int(0, 18));
      versions = [{ version: 'v1.0', issue, expiry: exp ? addMonths(issue, exp) : null, status: o.status, note: 'First issue', rejectReason: o.rejectReason }];
    } else {
      const key = `${p.sku}|${t}`;
      const recent = isRecent(p, t);
      let n = t === 'artwork' ? R.int(2, 5) : recent ? R.int(2, 3) : R.int(1, 3);
      let lastIssue;
      if (expiringSet.has(key)) { lastIssue = addDays('2025-01-25', R.int(0, 30)); n = Math.max(n, 2); }
      else if (o.expired) { lastIssue = addDays('2024-10-20', R.int(0, 25)); n = 1; }
      else if (recent) lastIssue = recentDate();
      else if (exp) lastIssue = olderDate('2025-04-01', '2026-09-08');            // expiry well beyond as-at + 90 days
      else lastIssue = olderDate(n === 1 ? '2024-06-01' : '2025-03-01', '2026-09-08');
      if (o.issue) lastIssue = o.issue;
      versions = versionsFor(t, { n, lastIssue, firstFrom: addDays('2023-02-01', R.int(0, 300)), expiryMonths: exp });
    }
    const history = versions.map(v => ({ version: v.version, date: v.issue, note: v.note }));
    const vv = versions.map((v, i) => {
      const pv = withPriorWeight(p, v.issue);
      return { ...v, data: { product: pv, site, components: compByPid[p.id], history: history.slice(0, i + 1), approval: { date: addDays(v.issue, 1) }, ...(o.data || {}) } };
    });
    return add({ type: t, name: o.name || `${TYPE[t].name} – ${tile(p)}`, ref: o.ref || ref(t, p), products: o.products || [p], site,
      regulations: o.regulations, tags: o.tags, markets: o.markets, visibility: o.visibility, versions: vv, ownerOrg: o.ownerOrg });
  }

  const regCodes = (p, re) => regulationsFor(p).filter(r => re.test(r.code)).map(r => r.code);
  for (const p of products) {
    const deck = p.sku === 'CK-CUP-12';
    const t = s => tile(p);
    const req = new Set(reqs.filter(r => r.category_id === p.category_id && (!r.applies_if || r.applies_if === 'food_contact' || (r.applies_if === 'plastic' && p.material_group === 'plastic') || (r.applies_if === 'fibre' && isFibre(p)))).map(r => r.type_id));
    if (isFibre(p)) req.add('eudr-statement');
    if (p.category_id === 'cups') req.add('migration');

    // Specification group
    productDoc(p, 'spec', { name: deck ? 'Product Specifications – 12oz DW Cup' : `Product Specifications – ${t()}`, regulations: regCodes(p, /./) });
    productDoc(p, 'tds', p.sku === 'CK-STR-PAP' ? { status: 'pending', issue: '2026-12-09', name: `Technical Data Sheet – ${t()}` } : { name: `Technical Data Sheet – ${t()}` });
    productDoc(p, 'drawing', { name: `Technical Drawing – ${t()}` });
    productDoc(p, 'artwork', { name: deck ? 'Artwork – Circle K 12oz Cup (Approved)' : `Artwork – ${t()}` });

    // Food contact & regulatory
    if (req.has('doc')) {
      if (lacks(p.sku, 'doc')) productDoc(p, 'doc', { status: 'rejected', issue: p.sku === 'CK-LID-08' ? '2026-11-18' : '2026-11-26', name: `Declaration of Compliance (DoC) – ${t()}`, regulations: regCodes(p, /1935|2023\/2006|10\/2011|2022\/1616/),
        rejectReason: p.sku === 'CK-LID-08' ? 'Simulant D2 results for 10 days at 40 °C missing; styrene residual not stated. Re-issue with the full migration report.' : 'Conditions of use do not cover hot fryer oil (up to 180 °C); a DoC for PP at this temperature needs a supporting migration test.' });
      else productDoc(p, 'doc', { name: deck ? 'Declaration of Compliance (DoC)' : `Declaration of Compliance (DoC) – ${t()}`, regulations: regCodes(p, /1935|2023\/2006|10\/2011|2022\/1616/) });
    }
    if (req.has('migration')) {
      const mt = safeAll("SELECT * FROM tests WHERE product_id = ? AND test_type_id LIKE 'migration%' ORDER BY test_date DESC", p.id);
      const issue = deck ? '2026-10-10' : mt.length ? minD(addDays(mt[0].test_date, 10), addDays(AS_AT, -3)) : olderDate('2025-04-01', '2026-08-30');
      const d = productDoc(p, 'migration', { name: deck ? 'Migration Test Report (EU 10/2011)' : `Migration Test Report (EU 10/2011) – ${t()}`, regulations: ['EU 10/2011'],
        versions: [{ version: 'v1.0', issue, expiry: deck ? '2028-10-10' : addMonths(issue, 36), status: 'approved', note: 'First issue' }], data: { tests: mt.filter(x => x.test_date <= issue) } });
      d.testIds = mt.filter(x => x.test_date <= issue).map(x => x.id);
    }
    if (req.has('pfas-bpa')) {
      if (lacks(p.sku, 'pfas-bpa')) productDoc(p, 'pfas-bpa', { status: 'pending', regulations: ['EU 2025/40 (PPWR)'] });
      else productDoc(p, 'pfas-bpa', { regulations: ['EU 2025/40 (PPWR)'] });
    }
    productDoc(p, 'reach', expiredReach.includes(p.sku) ? { expired: true, regulations: ['EC 1907/2006 (REACH)'] } : { regulations: ['EC 1907/2006 (REACH)'] });

    // PPWR, recyclability, EUDR
    if (lacks(p.sku, 'ppwr-assess')) productDoc(p, 'ppwr-assess', { status: 'pending', regulations: ['EU 2025/40 (PPWR)'] });
    else productDoc(p, 'ppwr-assess', deck ? { name: 'PPWR Compliance Assessment', versions: [{ version: 'v1.0', issue: '2026-10-12', expiry: null, status: 'approved', note: 'First issue' }], regulations: ['EU 2025/40 (PPWR)'] } : { regulations: ['EU 2025/40 (PPWR)'] });
    if (['CK-LID-12', 'CK-CCUP-20'].includes(p.sku)) productDoc(p, 'recyclability', { status: 'pending', issue: addDays('2026-12-01', R.int(0, 8)), regulations: ['EU 2025/40 (PPWR)'] });
    else productDoc(p, 'recyclability', { regulations: ['EU 2025/40 (PPWR)'] });
    if (req.has('eudr-statement')) productDoc(p, 'eudr-statement', { regulations: ['EU 2023/1115 (EUDR)'], data: { ddsRef: `EUDR-DDS-2026-${String(4100 + p.id).padStart(4, '0')}` } });

    // Sustainability: weight & material breakdown (XLSX)
    productDoc(p, 'weight-breakdown', deck ? { name: 'Packaging Weight & Material Breakdown', versions: [{ version: 'v1.0', issue: '2026-10-12', expiry: null, status: 'approved', note: 'First issue' }] } : { name: `Packaging Weight & Material Breakdown – ${t()}` });

    // EPR material data × 7 markets (Jan–Sep 2026 delivered units)
    for (const m of markets) {
      const monthly = []; for (let mo = 1; mo <= 9; mo++) { const ym = `2026-${String(mo).padStart(2, '0')}`; monthly.push({ label: `${MON[mo - 1]} 2026`, units: unitsIn(p.id, m.code, ym, ym) }); }
      const pending = lacks(p.sku, 'epr-data');
      const issue = pending ? addDays('2026-11-24', R.int(0, 14)) : '2026-10-12';
      add({ type: 'epr-data', name: deck ? `EPR Material Data – ${m.code}` : `EPR Material Data – ${tile(p)} – ${m.code}`, ref: ref('epr-data', p, `-${m.code}`), products: [p], site: sites[p.site_id],
        markets: [m.code], regulations: ['EU 2025/40 (PPWR)'], tags: ['EPR', m.code],
        versions: [{ version: 'v1.0', issue, expiry: null, status: pending ? 'pending' : 'approved', note: 'Jan–Sep 2026 data',
          data: { product: p, market: m, period: { label: 'Jan–Sep 2026' }, monthly, components: compByPid[p.id], scheme: `National EPR scheme – ${m.code}` } }] });
    }
  }

  // ═════════ 4. Performance test reports (tests by product and year) ═════════
  const tests = safeAll(`SELECT t.*, tt.name AS test_name, p.sku FROM tests t JOIN test_types tt ON tt.id = t.test_type_id JOIN products p ON p.id = t.product_id
    WHERE t.test_type_id NOT LIKE 'migration%' ORDER BY t.test_date, t.id`);
  const deckTests = tests.filter(x => x.test_date === '2026-10-20' && x.independent && ['CK-CUP-12', 'CK-LID-1220'].includes(x.sku));
  if (deckTests.length || !tests.length) {
    const cup = bySku['CK-CUP-12'], lid = bySku['CK-LID-1220'];
    const rows = deckTests.length ? deckTests : [];
    const d = add({ type: 'perf-test', name: 'Independent Performance Test – Cup & Lid', ref: 'ZP-PTR-CUP12-LID1220-2026', products: [cup, lid], site: sites[cup.site_id], tags: ['independent', 'cup & lid system'],
      issuingBody: 'Independent laboratory (ISO/IEC 17025 accredited)',
      versions: [{ version: 'v1.0', issue: '2026-10-20', expiry: null, status: 'approved', note: 'First issue', data: { products: [cup, lid], tests: rows.length ? rows : synthTests([cup, lid], '2026-10-20') } }] });
    d.testIds = rows.map(x => x.id);
  }
  const groups = {};
  for (const x of tests) { if (deckTests.includes(x)) continue; (groups[`${x.product_id}|${x.test_date.slice(0, 4)}`] ||= []).push(x); }
  const perfProducts = new Set();
  const latestYear = {};
  for (const key of Object.keys(groups)) { const [pid, year] = key.split('|'); if (!latestYear[pid] || year > latestYear[pid]) latestYear[pid] = year; }
  for (const [key, rows] of Object.entries(groups)) {
    const [pid, year] = key.split('|'); const p = byPid[pid];
    if (lacks(p.sku, 'perf-test') && year !== latestYear[pid]) continue;       // missing evidence: only the latest report, pending approval
    const pending = lacks(p.sku, 'perf-test');
    const last = rows.at(-1).test_date;
    const issue = pending ? addDays(AS_AT, -R.int(4, 9)) : minD(addDays(last, R.int(4, 10)), addDays(AS_AT, -2));
    perfProducts.add(p.sku);
    const d = add({ type: 'perf-test', name: `Performance Test Report – ${tile(p)} (${year})`, ref: ref('perf-test', p, `-${year}`), products: [p], site: sites[p.site_id], tags: ['testing', year],
      issuingBody: rows.some(r => r.independent) ? 'Independent laboratory (ISO/IEC 17025 accredited)' : 'Zeus QA laboratory',
      versions: [{ version: 'v1.0', issue, expiry: null, status: pending ? 'pending' : 'approved', note: 'First issue', data: { products: [p], tests: rows } }] });
    d.testIds = rows.map(x => x.id);
  }
  if (!tests.length) {   // no tests table data: one synthesised report per product (except missing evidence)
    for (const p of products) {
      if (lacks(p.sku, 'perf-test') && p.sku !== 'CK-LID-08') continue;
      add({ type: 'perf-test', name: `Performance Test Report – ${tile(p)} (2026)`, ref: ref('perf-test', p, '-2026'), products: [p], site: sites[p.site_id],
        versions: [{ version: 'v1.0', issue: olderDate('2026-03-01', '2026-11-30'), expiry: null, status: lacks(p.sku, 'perf-test') ? 'pending' : 'approved', note: 'First issue', data: { products: [p], tests: synthTests([p], '2026-06-15') } }] });
    }
  }
  function synthTests(list, date) {
    const out = [];
    for (const p of list) for (const tt of W.TEST_REQUIREMENTS[p.category_id] || []) {
      if (tt.startsWith('migration')) continue;
      const def = W.TEST_TYPES.find(x => x[0] === tt);
      out.push({ test_type_id: tt, test_name: def[1], method: def[2], sku: p.sku, unit: def[3], value: def[4] ? null : null, result_text: 'Conforms', spec_text: 'Per specification', outcome: 'pass', test_date: date, lab: 'Zeus QA laboratory (in-house)' });
    }
    return out;
  }

  // ═════════ 5. Factory QC records (batches by product and year) ═════════
  const batches = safeAll('SELECT * FROM batches ORDER BY produced, id');
  const checksByBatch = {};
  for (const c of safeAll('SELECT * FROM batch_checks ORDER BY id')) (checksByBatch[c.batch_id] ||= []).push(c);
  for (const p of products) {
    const mine = batches.filter(b => b.product_id === p.id);
    const periods = lacks(p.sku, 'qc-record')
      ? [{ label: '2026 year to date', from: '2026-01-01', to: AS_AT, issue: addDays('2026-12-04', R.int(0, 6)), status: 'pending', year: '2026' }]
      : [{ label: '2025', from: '2025-01-01', to: '2025-12-31', issue: addDays('2026-01-12', R.int(0, 8)), status: 'approved', year: '2025' },
        { label: 'January–June 2026', from: '2026-01-01', to: '2026-06-30', issue: addDays('2026-07-08', R.int(0, 8)), status: 'approved', year: '2026-H1' }];
    for (const per of periods) {
      const bs = batches.length ? mine.filter(b => b.produced >= per.from && b.produced <= per.to) : synthBatches(p, per);
      if (batches.length && !bs.length && per.status === 'approved') continue;   // nothing produced in the period
      add({ type: 'qc-record', name: `Factory QC Record – ${tile(p)} (${per.label})`, ref: ref('qc-record', p, `-${per.year}`), products: [p], site: sites[p.site_id], tags: ['QC', per.label],
        issuingBody: sites[p.site_id]?.name, versions: [{ version: 'v1.0', issue: per.issue, expiry: null, status: per.status, note: 'Batch QC summary', data: { product: p, site: sites[p.site_id], period: per, batches: bs } }] });
    }
  }
  function synthBatches(p, per) {
    const n = 6; const out = [];
    for (let i = 0; i < n; i++) { const produced = addDays(per.from, Math.round(((D(minD(per.to, AS_AT)) - D(per.from)) / DAY) * (i + 0.5) / n)); const insp = 3000; const def = R.int(0, 1);
      out.push({ batch: `${(sites[p.site_id]?.code || 'X').slice(-1)}${produced.slice(2, 4)}-${p.sku.slice(3, 6)}${String(i + 1).padStart(3, '0')}`, produced, qty_cases: R.int(400, 1600), inspected: insp, defects: def, defects_ppm: Math.round((def / insp) * 1e6), result: 'released' }); }
    return out;
  }

  // ═════════ 6. Certificates of analysis (released batches since mid-June 2026) ═════════
  const coaBatches = batches.filter(b => b.result === 'released' && b.produced >= '2026-06-15');
  const pendingCoa = new Set(coaBatches.slice(-5).map(b => b.id));
  for (const b of coaBatches) {
    const p = byPid[b.product_id];
    const issue = minD(b.released_at ? b.released_at.slice(0, 10) : addDays(b.produced, 2), AS_AT);
    add({ type: 'coa', name: `Certificate of Analysis – ${tile(p)} – Batch ${b.batch}`, ref: `COA-${b.batch}`, products: [p], site: sites[b.site_id || p.site_id], tags: ['CoA', b.batch],
      versions: [{ version: 'v1.0', issue, expiry: null, status: pendingCoa.has(b.id) ? 'pending' : 'approved', note: 'Batch release', data: { product: p, site: sites[b.site_id || p.site_id], batch: b, checks: checksByBatch[b.id] } }],
      backfill: { table: 'batches', id: b.id, col: 'coa_document_id' } });
  }

  // ═════════ 7. Programme documents ═════════
  const allP = products;
  // Agreements
  let agreements = safeAll('SELECT * FROM agreements ORDER BY id');
  const synthAgreements = !agreements.length;
  if (synthAgreements) agreements = [
    { id: null, title: 'Packaging Supply Agreement 2026–2028', kind: 'supply', scope: 'All Circle K European markets', start_date: '2026-01-01', end_date: '2028-12-31', notice_days: 180, status: 'active', value_minor: 1260000000, currency: 'EUR' },
    { id: null, title: 'Quality Agreement — Food-Contact Packaging', kind: 'quality', scope: 'All products in the Circle K range', start_date: '2025-06-01', end_date: null, notice_days: 90, status: 'active' },
    { id: null, title: 'Service Level Agreement — Supply & Distribution', kind: 'sla', scope: 'All markets and wholesalers', start_date: '2026-01-01', end_date: '2028-12-31', notice_days: 90, status: 'active' },
  ];
  for (const a of agreements) {
    const issue = minD(a.start_date || (a.created_at || '2026-01-01').slice(0, 10), AS_AT);
    add({ type: 'agreement', name: a.title, ref: `AGR-${String(a.id || agreements.indexOf(a) + 1).padStart(3, '0')}`, products: [], allProducts: true, visibility: 'commercial', tags: ['agreement', a.kind].filter(Boolean),
      versions: [{ version: 'v1.0', issue, expiry: null, status: 'approved', note: 'Executed agreement', data: { agreement: a } }], backfill: a.id ? { table: 'agreements', id: a.id } : null });
  }
  // Price lists 2025 and 2026 (PDF + XLSX) and an internal cost build-up
  const priceItems = year => products.map(p => ({ sku: p.sku, name: p.name, category: p.category_label, case_qty: p.case_qty,
    price_minor: year === 2026 ? p.price_minor : Math.round(p.price_minor / W.YOY.price), prior_minor: year === 2026 ? Math.round(p.price_minor / W.YOY.price) : null }));
  for (const [year, issue] of [[2025, '2024-12-02'], [2026, '2025-12-01']]) {
    for (const format of ['pdf', 'xlsx']) {
      add({ type: 'price-list', name: `Price List ${year}${format === 'xlsx' ? ' (Excel)' : ''}`, ref: `PL-${year}${format === 'xlsx' ? '-X' : ''}`, products: [], allProducts: true, visibility: 'commercial', tags: ['price list', String(year)],
        versions: [{ version: 'v1.0', issue, expiry: null, status: 'approved', note: `Agreed prices ${year}`, data: { format, validFrom: `${year}-01-01`, validTo: `${year}-12-31`, items: priceItems(year) } }] });
    }
  }
  add({ type: 'price-list', name: 'Price Build-up 2026 (Zeus internal)', ref: 'PL-2026-INT', products: [], allProducts: true, visibility: 'zeus_internal', tags: ['internal'],
    versions: [{ version: 'v1.0', issue: '2025-11-20', expiry: null, status: 'approved', note: 'Internal cost and margin build-up', data: { format: 'xlsx', validFrom: '2026-01-01', validTo: '2026-12-31', items: priceItems(2026).map(i => ({ ...i, prior_minor: Math.round(i.price_minor * 0.83) })) } }] });
  // Price notices
  for (const n of safeAll("SELECT * FROM price_notices WHERE status NOT IN ('draft','withdrawn') ORDER BY id")) {
    const lines = safeAll('SELECT l.*, p.sku, p.name FROM price_notice_lines l JOIN products p ON p.id = l.product_id WHERE l.notice_id = ?', n.id);
    const issue = minD((n.issued_at || n.created_at || n.effective).slice(0, 10), AS_AT);
    add({ type: 'price-notice', name: `Price Notice ${n.ref} – ${n.title}`, ref: n.ref, products: lines.map(l => byPid[l.product_id]).filter(Boolean), visibility: 'commercial', tags: ['price notice'],
      versions: [{ version: `v${n.revision || 1}.0`, issue, expiry: null, status: 'approved', note: n.reason || 'Price notice', data: { notice: n, lines } }] });
  }
  // Policies
  for (const pol of POLICIES) {
    const n = pol.versions || 1;
    const vs = versionsFor('policy', { n, lastIssue: pol.issue, firstFrom: '2022-03-01', status: pol.status || 'approved', notes: ['First issue', 'Annual review — no change of substance', 'Updated for PPWR and EUDR', 'Responsibilities updated'] });
    add({ type: 'policy', name: pol.title, ref: pol.ref, products: [], allProducts: true, visibility: pol.visibility || 'all', tags: ['policy'], versions: vs.map(v => ({ ...v, data: { policy: pol } })) });
  }
  // QBR packs from reports
  const reports = safeAll("SELECT * FROM reports WHERE status = 'published' ORDER BY period_from, id");
  const userName = id => { const u = get('SELECT first_name, last_name FROM users WHERE id = ?', id); return u ? `${u.first_name} ${u.last_name}` : null; };
  for (const r of reports) {
    const sections = safeAll('SELECT * FROM report_sections WHERE report_id = ? ORDER BY sort, id', r.id);
    const actions = safeAll('SELECT * FROM report_actions WHERE report_id = ? ORDER BY COALESCE(due, \'9999\'), id', r.id).map(a => ({ ...a, owner: a.owner_id ? userName(a.owner_id) : a.owner_text }));
    const issue = (r.published_at || r.updated_at || AS_AT).slice(0, 10);
    add({ type: 'qbr', name: r.title, ref: `RPT-${String(r.id).padStart(4, '0')}`, products: [], allProducts: true, tags: ['QBR', r.period_label].filter(Boolean),
      versions: [{ version: 'v1.0', issue, expiry: null, status: 'approved', note: 'Published pack', data: { report: { ...r, marketsLabel: 'All markets' }, sections, actions, meta: { scope: 'Circle K — all markets' } } }] });
  }
  // Sustainability reports Q1–Q3 2026 and carbon reports
  const initiatives = safeAll('SELECT * FROM initiatives ORDER BY sort, id');
  const quarters = [['Q1 2026', '2026-01', '2026-03', '2026-04-20'], ['Q2 2026', '2026-04', '2026-06', '2026-07-20'], ['Q3 2026', '2026-07', '2026-09', '2026-10-19']];
  for (const [label, from, to, issue] of quarters) {
    const now = footprint(from, to), ly = footprint(`2025${from.slice(4)}`, `2025${to.slice(4)}`);
    const pct = (a, b) => (b ? (a / b) * 100 : 0);
    add({ type: 'sus-report', name: `Sustainability Report – ${label}`, ref: `SUS-${label.replace(' ', '-')}`, products: [], allProducts: true, tags: ['sustainability', label],
      versions: [{ version: 'v1.0', issue, expiry: null, status: 'approved', note: 'Quarterly report', data: { period: { label },
        kpis: { units: now.units, tonnes: now.tonnes, tco2e: now.tco2e, recycled: pct(now.recycled, now.plastic), recyclability: pct(now.recyclable, now.tonnes), certifiedFibre: pct(now.certified, now.fibre), tonnesPrior: ly.tonnes, tco2ePrior: ly.tco2e },
        monthly: Object.values(now.monthly).sort((a, b) => a.month.localeCompare(b.month)), byMaterial: Object.values(now.mix).sort((a, b) => b.tonnes - a.tonnes), initiatives } }] });
  }
  const CAT_NAME = Object.fromEntries(W.CATEGORIES.map(c => [c[0], c[1]]));
  for (const [label, from, to, issue, prior] of [['2025', '2025-01', '2025-12', '2026-02-10', null], ['January–September 2026', '2026-01', '2026-09', '2026-10-26', ['2025-01', '2025-09']]]) {
    const f = footprint(from, to), pf = prior ? footprint(...prior) : null;
    add({ type: 'carbon', name: `Carbon Footprint Report – ${label}`, ref: `CO2-${from.slice(0, 4)}${prior ? '-Q3' : ''}`, products: [], allProducts: true, tags: ['CO2e', label],
      versions: [{ version: 'v1.0', issue, expiry: null, status: 'approved', note: 'Annual / year-to-date footprint', data: { period: { label },
        byMaterial: Object.values(f.mix).map(m => ({ ...m, factor: m.tonnes ? m.tco2e / m.tonnes : 0 })).sort((a, b) => b.tco2e - a.tco2e),
        byCategory: Object.values(f.cat).map(c => ({ ...c, name: CAT_NAME[c.name] || c.name })).sort((a, b) => b.tco2e - a.tco2e),
        monthly: Object.values(f.monthly).sort((a, b) => a.month.localeCompare(b.month)), prior: pf ? { tonnes: pf.tonnes, tco2e: pf.tco2e } : null } }] });
  }
  // Minutes
  for (const m of MINUTES) {
    add({ type: 'minutes', name: m.title, ref: m.ref, products: [], visibility: m.visibility || 'all', ownerOrg: m.ownerOrg || 'zeus', uploader: m.ownerOrg === 'circle_k' ? U.clara : U.admin, tags: ['minutes'],
      versions: [{ version: 'v1.0', issue: m.issue, expiry: null, status: m.status || 'approved', note: 'Minutes', data: { meeting: m } }] });
  }

  // ═════════ 8. Render every version ═════════
  const tr = Date.now();
  let files = 0;
  for (const d of docs) {
    for (const v of d.versions) {
      const p1 = d.products.length === 1 ? d.products[0] : null;
      const meta = { title: d.name, ref: d.ref, version: v.version, issueDate: v.issue, expiryDate: v.expiry, product: p1 ? { sku: p1.sku, name: p1.name } : null,
        site: d.site ? { code: d.site.code, name: d.site.name } : null, status: v.status === 'superseded' ? 'approved' : v.status,
        scope: d.products.length > 1 ? `${d.products.length} products` : d.allProducts ? 'All Circle K products' : 'Circle K programme' };
      const data = { ...v.data, meta: { ...meta, ...(v.data.meta || {}) } };
      const buf = await renderDocument(d.type, data);
      const fmt = outputFormat(d.type, data);
      v.file = { ...storeBuffer(buf, Number(v.issue.slice(0, 4))), mime: fmt.mime, file_name: `${d.name.replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim()} ${v.version}.${fmt.ext}` };
      files++;
    }
  }
  const renderMs = Date.now() - tr;

  // ═════════ 9. Write rows ═════════
  const stDoc = db.prepare(`INSERT INTO documents (name, category_id, type_id, family_id, all_products, markets, regulations, issuing_body, reference_no, language, tags, visibility, status,
      no_expiry, archive_reason, owner_org, created_by, created_at, updated_at, source) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'seed')`);
  const stVer = db.prepare(`INSERT INTO document_versions (document_id, version, issue_date, expiry_date, change_note, status, reject_reason, file_path, file_name, mime, size, sha256,
      uploaded_by, uploaded_at, approved_by, approved_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  const stDp = db.prepare('INSERT OR IGNORE INTO document_products (document_id, product_id) VALUES (?, ?)');
  const stEv = db.prepare('INSERT INTO events (entity, entity_id, kind, from_status, to_status, comment, user_id, created_at) VALUES (?,?,?,?,?,?,?,?)');
  const counts = { documents: 0, versions: 0, byStatus: {}, byCategory: {} };
  tx(() => {
    for (const d of docs) {
      const ty = TYPE[d.type];
      const last = d.versions.at(-1);
      const status = d.archived ? 'archived' : last.status === 'superseded' ? 'approved' : last.status;
      const uploader = d.uploader || U.admin;
      const approver = approverOf(d.type);
      const created = ts(d.versions[0].issue, 9, 10);
      const regs = d.regulations?.length ? JSON.stringify(d.regulations) : null;
      const docId = Number(stDoc.run(d.name, ty.cat, d.type, d.family ?? fam(d.products), d.allProducts ? 1 : 0, d.markets?.length ? JSON.stringify(d.markets) : null, regs,
        d.issuingBody || (d.site ? d.site.name : 'Zeus Packaging'), d.ref, 'en', d.tags?.length ? JSON.stringify(d.tags) : null, d.visibility || 'all', status,
        ty.expires && !last.expiry ? 1 : 0, d.archived || null, d.ownerOrg || 'zeus', uploader, created, ts(last.issue, 9, 10)).lastInsertRowid);
      d.id = docId;
      let current = null, currentApproved = null;
      for (const v of d.versions) {
        const approvedAt = ['approved', 'superseded'].includes(v.status) ? ts(minD(addDays(v.issue, v.issue >= RECENT_FROM ? R.int(0, 2) : R.int(1, 3)), AS_AT), 14, 20) : null;
        const vid = Number(stVer.run(docId, v.version, v.issue, v.expiry, v.note, v.status, v.status === 'rejected' ? v.rejectReason || 'Does not meet requirements' : null,
          v.file.file_path, v.file.file_name, v.file.mime, v.file.size, v.file.sha256, uploader, ts(v.issue, 9, 10), approvedAt ? approver : null, approvedAt).lastInsertRowid);
        current = vid; if (approvedAt) currentApproved = vid;
        stEv.run('document', docId, 'status', null, 'pending', `Uploaded ${v.version} (${v.file.file_name})`, uploader, ts(v.issue, 9, 10));
        if (approvedAt) stEv.run('document', docId, 'status', 'pending', 'approved', `${v.version} approved`, approver, approvedAt);
        if (v.status === 'rejected') stEv.run('document', docId, 'status', 'pending', 'rejected', `${v.version} rejected: ${v.rejectReason || ''}`, approver, ts(addDays(v.issue, 2), 15));
        counts.versions++;
      }
      if (d.archived) stEv.run('document', docId, 'status', 'approved', 'archived', d.archived, U.marta, ts(minD(addDays(last.issue, 365), AS_AT), 11));
      run('UPDATE documents SET current_version_id = ? WHERE id = ?', status === 'approved' || status === 'archived' ? currentApproved ?? current : current, docId);
      for (const p of d.products) stDp.run(docId, p.id);
      // Back-fill references
      if (d.backfill) run(`UPDATE ${d.backfill.table} SET ${d.backfill.col || 'document_id'} = ? WHERE id = ?`, docId, d.backfill.id);
      if (d.testIds?.length) run(`UPDATE tests SET document_id = ? WHERE id IN (${d.testIds.map(() => '?').join(',')})`, docId, ...d.testIds);
      counts.documents++;
      if (status !== 'archived') { counts.byStatus[status] = (counts.byStatus[status] || 0) + 1; counts.byCategory[ty.cat] = (counts.byCategory[ty.cat] || 0) + 1; }
    }

    // Credentials → the document that evidences them
    const latestOf = (type, where = '') => get(`SELECT d.id FROM documents d JOIN document_versions v ON v.id = d.current_version_id WHERE d.type_id = ? AND d.status = 'approved' ${where} ORDER BY v.issue_date DESC, d.id LIMIT 1`, type)?.id || null;
    const fscA = docs.find(d => d.type === 'fsc-cert' && d.site?.code === 'MFG-A')?.id;
    for (const c of safeAll('SELECT * FROM credentials WHERE document_id IS NULL')) {
      const n = `${c.name} ${c.description || ''}`;
      const id = /FSC/i.test(n) ? fscA : /PEFC/i.test(n) ? latestOf('pefc-cert') : /14001/.test(n) ? latestOf('iso-cert', "AND d.name LIKE '%14001%'") : /ISO|9001/.test(n) ? latestOf('iso-cert')
        : /BRC/i.test(n) ? latestOf('brc-cert') : /PPWR|recycl/i.test(n) ? latestOf('ppwr-assess') : /carbon|CO2|CO₂|climate|emission/i.test(n) ? latestOf('carbon') : /EUDR|deforest/i.test(n) ? latestOf('eudr-statement') : latestOf('sus-report');
      if (id) run('UPDATE credentials SET document_id = ? WHERE id = ?', id, c.id);
    }
    // Product–regulation records → the product's evidence document for that regulation
    const docOfType = {};
    for (const r of all(`SELECT dp.product_id, d.type_id, d.id FROM documents d JOIN document_products dp ON dp.document_id = d.id WHERE d.status = 'approved' ORDER BY d.id`)) docOfType[`${r.product_id}|${r.type_id}`] = r.id;
    for (const pr of safeAll('SELECT pr.product_id, pr.regulation_id, g.code, g.short_name, g.name FROM product_regulations pr JOIN regulations g ON g.id = pr.regulation_id WHERE pr.document_id IS NULL')) {
      const n = `${pr.code} ${pr.short_name} ${pr.name}`;
      const type = /PPWR|2025\/40|packaging waste/i.test(n) ? 'ppwr-assess' : /EUDR|1115|deforest/i.test(n) ? 'eudr-statement' : /PFAS|bisphenol/i.test(n) ? 'pfas-bpa'
        : /10\/2011|plastic.*food/i.test(n) ? 'migration' : /1935|food.contact|FCM/i.test(n) ? 'doc' : /REACH|1907/i.test(n) ? 'reach' : /EPR/i.test(n) ? 'epr-data' : /SUP|2019\/904/i.test(n) ? 'ppwr-assess' : null;
      const id = type && (docOfType[`${pr.product_id}|${type}`] || (type === 'migration' ? docOfType[`${pr.product_id}|doc`] : null));
      if (id) run('UPDATE product_regulations SET document_id = ? WHERE product_id = ? AND regulation_id = ?', id, pr.product_id, pr.regulation_id);
    }

    // Category access defaults (spec 1.6/1.7, plan OQ-28) and default subscriptions (DOC-043)
    const commercialRoles = ['ck_category', 'ck_viewer', 'zeus_am', 'zeus_admin'];
    const uploaders = ['ck_category', 'ck_compliance', 'zeus_am', 'zeus_qa', 'zeus_admin'];
    for (const [cat, , , , commercial] of W.DOC_CATEGORIES) for (const role of ['ck_category', 'ck_ops', 'ck_compliance', 'ck_viewer', 'zeus_am', 'zeus_qa', 'zeus_admin']) {
      let level = commercial && !commercialRoles.includes(role) ? 'none' : !uploaders.includes(role) ? 'view' : role.startsWith('ck_') ? (['other', 'technical-artwork'].includes(cat) ? 'upload' : 'view') : 'upload';
      run('INSERT OR REPLACE INTO category_access (category_id, role, level) VALUES (?, ?, ?)', cat, role, level);
    }
    const subs = { [U.sanna]: ['regulatory', 'ppwr', 'eudr', 'epr', 'certificates', 'food-contact'], [U.clara]: ['specifications', 'commercial'],
      [U.marta]: W.DOC_CATEGORIES.filter(c => !c[4]).map(c => c[0]), [U.conor]: ['commercial', 'technical-artwork'] };
    for (const [uid, cats] of Object.entries(subs)) for (const c of cats) if (uid && uid !== 'undefined') run('INSERT OR IGNORE INTO document_subscriptions (user_id, target, target_id) VALUES (?, ?, ?)', Number(uid), 'category', c);
    if (U.clara) run('INSERT OR IGNORE INTO document_subscriptions (user_id, target, target_id) VALUES (?, ?, ?)', U.clara, 'product', String(bySku['CK-CUP-12'].id));

    // Pinned items (HOME-011, SUS-008)
    run('DELETE FROM pinned_items');
    const pin = (place, label, kind, o, sort) => run('INSERT INTO pinned_items (place, label, kind, document_id, query, generator, sort) VALUES (?,?,?,?,?,?,?)', place, label, kind, o.document_id ?? null, o.query ?? null, o.generator ?? null, sort);
    const docByName = n => docs.find(d => d.name === n)?.id ?? null;
    pin('home_docs', 'Product Specifications (PDF)', 'collection', { query: 'type=spec' }, 1);
    pin('home_docs', 'Test Reports – Cups & Lids', 'collection', { query: 'type=perf-test&family=coffee-cups-lids' }, 2);
    pin('home_docs', 'Declarations of Compliance (DoC)', 'collection', { query: 'type=doc' }, 3);
    pin('home_docs', 'PPWR / EPR Reporting Data', 'collection', { query: 'category=ppwr,epr' }, 4);
    pin('home_docs', 'Sustainability Report (Q3)', 'document', { document_id: docByName('Sustainability Report – Q3 2026') }, 5);
    pin('sustainability_reports', 'PPWR Compliance Pack', 'collection', { query: 'category=ppwr' }, 1);
    pin('sustainability_reports', 'EPR Data (by country)', 'generated', { generator: 'epr-by-country' }, 2);
    pin('sustainability_reports', 'Packaging Weight & Material Report', 'generated', { generator: 'weight-material' }, 3);
    pin('sustainability_reports', 'CO2e Emissions Report', 'document', { document_id: docByName('Carbon Footprint Report – January–September 2026') }, 4);
    const q3 = get("SELECT id FROM reports WHERE rtype = 'qbr' AND status = 'published' ORDER BY period_to DESC, id DESC LIMIT 1");
    if (q3) pin('sustainability_reports', 'Sustainability QBR (Report)', 'report', { query: String(q3.id) }, 5);
    else pin('sustainability_reports', 'Sustainability QBR (Report)', 'document', { document_id: docByName('Sustainability Report – Q3 2026') }, 5);

    recomputeProductChecks();
  });

  // ───────── summary ─────────
  const recent = get(`SELECT COUNT(*) AS n FROM documents d JOIN document_versions v ON v.id = d.current_version_id
    WHERE d.status = 'approved' AND v.approved_at >= ? AND EXISTS (SELECT 1 FROM document_versions o WHERE o.document_id = d.id AND o.id <> v.id)`, `${addDays(AS_AT, -90)}T00:00:00Z`).n;
  const exp = get(`SELECT SUM(CASE WHEN v.expiry_date < ? THEN 1 ELSE 0 END) AS expired, SUM(CASE WHEN v.expiry_date >= ? AND v.expiry_date <= ? THEN 1 ELSE 0 END) AS expiring
    FROM documents d JOIN document_versions v ON v.id = d.current_version_id WHERE d.status = 'approved'`, AS_AT, AS_AT, addDays(AS_AT, 90));
  const review = all("SELECT p.sku, GROUP_CONCAT(c.check_type) AS checks FROM product_checks c JOIN products p ON p.id = c.product_id WHERE c.status IN ('review_required','action_required') GROUP BY p.sku");
  console.log(`  documents ${counts.documents} (versions ${counts.versions}, files rendered ${files} in ${(renderMs / 1000).toFixed(1)} s; source ${fromOrders ? 'orders' : 'drivers'})`);
  console.log(`  status ${Object.entries(counts.byStatus).map(([k, v]) => `${k} ${v}`).join(', ')}, archived ${docs.filter(d => d.archived).length}; expired ${exp.expired}, expiring<=90d ${exp.expiring}, revised<=90d ${recent}`);
  console.log(`  by category ${Object.entries(counts.byCategory).map(([k, v]) => `${k} ${v}`).join(', ')}`);
  console.log(`  checks needing review: ${review.map(r => `${r.sku} [${r.checks}]`).join('; ')}`);
  console.log(`  documents step ${((Date.now() - t0) / 1000).toFixed(1)} s`);
}

// ───────── programme content ─────────
const POLICIES = [
  { title: 'Quality Policy', ref: 'POL-QA-01', issue: '2026-02-02', versions: 3, purpose: 'Zeus Packaging supplies food-contact packaging that is safe, legal and consistently to specification, and continually improves the quality of its products and services to Circle K.',
    statements: ['Every product has an approved specification, Declaration of Compliance and test evidence before first supply.', 'Partner sites hold BRCGS Packaging (grade A or above) and ISO 9001 certification.', 'Non-conforming product is held, investigated and never shipped knowingly.', 'Complaints are acknowledged within 1 working day and closed with a verified corrective action.', 'Quality objectives are set annually and reviewed at the Quarterly Business Review.'],
    responsibilities: [['Managing Director', 'Owns the policy and provides resources.'], ['QA & Regulatory Manager', 'Maintains the quality system, approves technical documents and releases.'], ['Site QA leads', 'Batch release, in-process control and records at each site.']] },
  { title: 'Environmental Policy', ref: 'POL-ENV-01', issue: '2025-11-17', versions: 2, purpose: 'Zeus Packaging reduces the environmental impact of the packaging it supplies and of its own operations.',
    statements: ['Design packaging for recycling and minimise material weight (PPWR Articles 6 and 10).', 'Increase recycled content in plastics and use only certified or recycled fibre.', 'Measure and report packaging tonnage, CO2e and EPR data per market each quarter.', 'Operate distribution centres to ISO 14001.'], responsibilities: [['Sustainability lead', 'Targets, reporting and initiatives.'], ['QA & Regulatory Manager', 'Regulatory compliance (PPWR, EUDR, SUPD).']], owner: 'qa' },
  { title: 'Food Safety & Hygiene Policy', ref: 'POL-FS-01', issue: '2026-03-09', versions: 2, purpose: 'Packaging supplied to Circle K is manufactured, stored and transported under conditions that protect food safety.',
    statements: ['Hazard analysis (HACCP) covers every food-contact product line.', 'Glass, brittle plastic, metal and foreign-body controls are in place at every site.', 'Pest control and hygiene are verified by monthly GMP inspections.', 'Allergen-free and odour-free storage at Zeus distribution centres.'] },
  { title: 'Responsible Sourcing Policy (Forest Products)', ref: 'POL-RS-01', issue: '2026-05-18', versions: 2, purpose: 'All wood and fibre used in Circle K packaging is legally harvested, deforestation-free and certified or recycled.',
    statements: ['100% of fibre is FSC or PEFC certified, or recycled.', 'Due diligence under the EUDR is carried out before placing products on the market.', 'Suppliers provide geolocation and legality evidence on request.'], owner: 'qa' },
  { title: 'Supplier Code of Conduct', ref: 'POL-SCC-01', issue: '2025-10-06', versions: 2, purpose: 'Sets the minimum standards for labour, health and safety, environment and business ethics for all Zeus partner sites.',
    statements: ['No forced, bonded or child labour.', 'Safe and healthy workplaces with freedom of association.', 'Zero tolerance of bribery and corruption.', 'Independent social audits (SMETA) every two years.'], owner: 'am' },
  { title: 'Business Continuity Policy', ref: 'POL-BC-01', issue: '2026-01-19', versions: 1, purpose: 'Keeps supply to Circle K stores running through disruption at a site, carrier or port.',
    statements: ['8–12 weeks of stock cover for core products at Zeus distribution centres.', 'Dual-site qualification for top-volume products where feasible.', 'Crisis team on call; Circle K informed within 4 hours of a supply-affecting incident.'], owner: 'am' },
  { title: 'Product Recall & Crisis Management Procedure (Zeus internal)', ref: 'POL-REC-01', issue: '2026-06-22', versions: 1, visibility: 'zeus_internal', purpose: 'Internal procedure for withdrawal and recall of packaging and for crisis communication.',
    statements: ['Recall decision within 2 hours of a confirmed food-safety risk.', 'Batch-level traceability through Zeus Trace to wholesalers and markets.', 'Mock recall twice a year per site.'] },
  { title: 'Packaging Sustainability Policy', ref: 'POL-PKS-01', issue: '2026-12-08', versions: 1, status: 'pending', purpose: 'Joint commitments for Circle K packaging towards PPWR 2030 targets.',
    statements: ['All packaging recyclable at grade C or better by 2029.', '30% recycled content in contact-sensitive PET by 2029.', 'Phase out PS lids in favour of rPET by end of 2027.'] },
];

const ATT = { ck: ['Clara Kelly (Circle K)', 'Sanna Lind (Circle K)', 'Erik Dahl (Circle K)'], zeus: ['Conor Walsh (Zeus)', 'Marta Nowak (Zeus)'] };
const MINUTES = [
  { title: 'QBR Meeting Minutes – Q4 2025', ref: 'MIN-QBR-2025Q4', issue: '2026-01-23', date: '2026-01-22', attendees: [...ATT.ck, ...ATT.zeus], agenda: ['Q4 2025 performance', 'Lightweighting rollout', '2026 price agreement', 'PPWR readiness'],
    discussion: [{ topic: 'Performance', notes: 'OTIF and availability above service levels for the quarter; December peak handled without stock-outs.' }, { topic: 'Lightweighting', notes: 'Hot-cup lightweighting to go live in all markets from January 2026.' }],
    decisions: ['2026 price list agreed (-2.0% average).', 'Lightweighted cups approved for all markets.'], actions: [{ action: 'Publish 2026 price list in Zeus 360', owner: 'Conor Walsh', due: '2026-01-31' }, { action: 'Share PPWR gap analysis by product', owner: 'Marta Nowak', due: '2026-03-15' }], next: '2026-04-23' },
  { title: 'QBR Meeting Minutes – Q1 2026', ref: 'MIN-QBR-2026Q1', issue: '2026-04-24', date: '2026-04-23', attendees: [...ATT.ck, ...ATT.zeus], agenda: ['Q1 2026 performance', 'rPET dome lid', 'EUDR due diligence'],
    discussion: [{ topic: 'Quality', notes: 'Batch defect rate below 150 ppm on average; one lid-fit complaint investigated.' }, { topic: 'rPET', notes: 'Dome lid moving to 50% rPET from May.' }],
    decisions: ['Approve rPET 50% dome lid.'], actions: [{ action: 'Provide EUDR statements for all fibre products', owner: 'Marta Nowak', due: '2026-06-30' }], next: '2026-07-23' },
  { title: 'QBR Meeting Minutes – Q2 2026', ref: 'MIN-QBR-2026Q2', issue: '2026-07-24', date: '2026-07-23', attendees: [...ATT.ck, ...ATT.zeus], agenda: ['Q2 2026 performance', 'Summer cold-drink peak', 'Sustainability report'],
    discussion: [{ topic: 'Supply', notes: 'Cold-cup demand peaked in July; stock cover held above 8 weeks.' }], decisions: ['Quarterly sustainability report format agreed.'], actions: [{ action: 'Add EPR data by market to the Document Centre', owner: 'Conor Walsh', due: '2026-10-15' }], next: '2026-10-22' },
  { title: 'QBR Meeting Minutes – Q3 2026', ref: 'MIN-QBR-2026Q3', issue: '2026-10-23', date: '2026-10-22', ownerOrg: 'circle_k', by: 'Clara Kelly, Circle K', attendees: [...ATT.ck, ...ATT.zeus], agenda: ['Q3 2026 performance', 'Independent cup & lid tests', 'FSC certificate renewal (Site A)', 'Q4 priorities'],
    discussion: [{ topic: 'Testing', notes: 'Independent heat-retention and lid-fit results reviewed: 70.8 °C at 20 min, 46 N lid retention — all pass.' }, { topic: 'Certificates', notes: 'Site A FSC CoC expires 29 Jan 2027; recertification audit booked for January.' }],
    decisions: ['Proceed with PS → rPET lid evaluation (NPD-2026-004).'], actions: [{ action: 'Upload renewed FSC certificate when issued', owner: 'Marta Nowak', due: '2027-02-05' }, { action: 'Confirm Q4 QBR date', owner: 'Conor Walsh', due: '2026-11-30' }], next: '2027-01-21' },
  { title: 'Monthly Operations Call – November 2026', ref: 'MIN-OPS-2026-11', issue: '2026-11-20', date: '2026-11-19', attendees: ['Olav Berg (Circle K)', 'Aoife Byrne (Circle K)', 'Conor Walsh (Zeus)'], agenda: ['Stock cover by market', 'Ireland 12oz cup cover', 'Christmas ordering'],
    discussion: [{ topic: 'Ireland', notes: 'CK-CUP-12 cover in Ireland is low while the delayed Site A shipment is in transit; allocation agreed.' }], decisions: ['Prioritise Ireland allocation for CK-CUP-12.'], actions: [{ action: 'Daily cover update for CK-CUP-12 (IE) until shipment arrives', owner: 'Conor Walsh', due: '2026-12-18' }], next: '2026-12-17' },
  { title: 'Monthly Operations Call – December 2026', ref: 'MIN-OPS-2026-12', issue: '2026-12-11', date: '2026-12-10', status: 'pending', attendees: ['Olav Berg (Circle K)', 'Aoife Byrne (Circle K)', 'Conor Walsh (Zeus)'], agenda: ['Holiday deliveries', 'Q1 2027 forecast'],
    discussion: [{ topic: 'Holidays', notes: 'Delivery calendar for 24 Dec – 2 Jan confirmed with all wholesalers.' }], decisions: [], actions: [{ action: 'Circulate Q1 2027 forecast', owner: 'Conor Walsh', due: '2027-01-08' }], next: '2027-01-14' },
  { title: 'Internal QBR Preparation – Q3 2026 (Zeus internal)', ref: 'MIN-INT-2026Q3', issue: '2026-10-16', date: '2026-10-15', visibility: 'zeus_internal', attendees: ATT.zeus, agenda: ['Margin review', 'Risks to raise with Circle K'],
    discussion: [{ topic: 'Risks', notes: 'Site A FSC renewal timing and the PS lid PPWR position to be raised proactively.' }], decisions: ['Lead the QBR with the independent test results.'], actions: [{ action: 'Prepare PS lid transition options', owner: 'Marta Nowak', due: '2026-10-21' }], next: null },
];
