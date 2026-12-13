// Compliance overview (REG-001..006) and matrix (REG-020..023).
import { all, get } from '../../db.js';
import { today, addMonths, addDays } from '../../lib/http.js';
import { complianceCoverage } from '../../lib/compliance.js';
import { marketSql } from '../../lib/scope.js';
import {
  slug, mapFor, regulations, scopedProducts, records, bucket, docDisplay, docVisibilitySql, TYPE_REG, daysLeft, in90,
} from './common.js';
import { regSummary } from './regulations.js';
import { listUpdates } from './updates.js';

const REG_CHECKS = ['food_contact_doc', 'ppwr', 'eudr', 'epr', 'pfas_bpa'];
const COMPLIANCE_CATEGORIES = ['food-contact', 'regulatory', 'ppwr', 'eudr', 'epr', 'certificates'];

/** Evidence documents expiring within 90 days or expired (REG-006). */
export function expiringEvidence(req, productIds = null, limit = 50) {
  const rows = all(`SELECT d.id, d.name, d.type_id, d.category_id, d.status, d.owner_org, d.created_by, v.expiry_date, v.version,
      (SELECT GROUP_CONCAT(p.sku) FROM document_products dp JOIN products p ON p.id = dp.product_id WHERE dp.document_id = d.id) AS skus,
      (SELECT GROUP_CONCAT(dp.product_id) FROM document_products dp WHERE dp.document_id = d.id) AS pids,
      u.first_name || ' ' || u.last_name AS owner_name
    FROM documents d JOIN document_versions v ON v.id = d.current_version_id LEFT JOIN users u ON u.id = d.created_by
    WHERE d.status = 'approved' AND v.expiry_date IS NOT NULL AND v.expiry_date <= ?
      AND d.category_id IN (${COMPLIANCE_CATEGORIES.map(() => '?').join(',')}) AND ${docVisibilitySql(req)}
    ORDER BY v.expiry_date, d.name`, in90(), ...COMPLIANCE_CATEGORIES);
  const regs = regulations();
  const items = rows.filter(r => !productIds || !r.pids || r.pids.split(',').some(id => productIds.includes(Number(id))))
    .map(r => {
      const rs = TYPE_REG[r.type_id] ? regs.find(x => slug(x.code) === TYPE_REG[r.type_id]) : null;
      const skus = r.skus ? r.skus.split(',') : [];
      return { id: r.id, name: r.name, typeId: r.type_id, categoryId: r.category_id, version: r.version,
        sku: skus[0] || null, skuCount: skus.length, regulation: rs?.code || ({ certificates: 'Certification', regulatory: 'Regulatory' }[r.category_id] ?? null),
        expiryDate: r.expiry_date, daysRemaining: daysLeft(r.expiry_date), displayStatus: docDisplay(r.status, r.expiry_date),
        owner: r.owner_name || (r.owner_org === 'zeus' ? 'Zeus QA & Compliance' : 'Circle K') };
    });
  return { total: items.length, items: items.slice(0, limit) };
}

export function overview(req, q) {
  const products = scopedProducts(req, { category: q.category });
  const ids = products.map(p => p.id);
  const recs = records(ids);
  const regs = regulations();
  const byRegulation = regs.map(r => regSummary(r, recs, ids));

  // KPIs
  const cov = complianceCoverage({ productIds: ids });
  let compliant = 0;
  for (const p of products) {
    const rs = Object.values(recs[p.id] || {});
    if (rs.length && rs.every(r => ['success', 'neutral'].includes(bucket(r)))) compliant++;
  }
  const exp = expiringEvidence(req, ids, 1000);
  const allExpiring = get(`SELECT COUNT(*) AS n FROM documents d JOIN document_versions v ON v.id = d.current_version_id
    WHERE d.status = 'approved' AND v.expiry_date >= ? AND v.expiry_date <= ? AND ${docVisibilitySql(req)}`, today(), in90()).n;
  const gaps = ids.length ? get(`SELECT COUNT(*) AS n FROM product_checks WHERE product_id IN (${ids.map(() => '?').join(',')})
    AND check_type IN (${REG_CHECKS.map(() => '?').join(',')}) AND status IN ('review_required','action_required')`, ...ids, ...REG_CHECKS).n : 0;
  const expired = exp.items.filter(e => e.daysRemaining < 0).length;
  const ups = listUpdates(req, { market: q.market, pageSize: 5 });

  const kpis = {
    coverage: { name: 'Compliance Coverage', value: cov.pct, required: cov.required, inPlace: cov.ok, subLabel: `${cov.ok.toLocaleString('en-GB')} of ${cov.required.toLocaleString('en-GB')} required documents` },
    regulations: { name: 'Regulations Tracked', value: regs.length },
    productsCompliant: { name: 'Products Compliant', value: compliant, total: products.length },
    documentsExpiring: { name: 'Documents Expiring', value: allExpiring, subLabel: 'within 90 days' },
    actionsRequired: { name: 'Actions Required', value: gaps + expired, evidenceGaps: gaps, expired, subLabel: 'evidence gaps and expired documents' },
    updatesToReview: { name: 'Updates to Review', value: ups.toReview },
  };

  // Timeline: next 24 months of milestones + EPR reporting deadlines
  const t = today(); const end = `${addMonths(t.slice(0, 7), 24)}-28`;
  const timeline = all(`SELECT m.*, r.code FROM regulation_milestones m JOIN regulations r ON r.id = m.regulation_id
    WHERE m.due >= ? AND m.due <= ? ORDER BY m.due`, addDays(t, -60), end)
    .map(m => ({ regulation: m.code, slug: slug(m.code), due: m.due, dueLabel: m.due_label, title: m.title, description: m.description,
      status: m.status, verified: !!m.verified, daysRemaining: daysLeft(m.due), kind: 'milestone' }));
  const ms = marketSql(req, 'market_code');
  const eprReg = regs.find(r => slug(r.code) === 'epr');
  for (const s of all(`SELECT * FROM epr_schemes WHERE next_due IS NOT NULL AND next_due >= ? AND next_due <= ? AND ${ms.sql}`, t, end, ...ms.params))
    timeline.push({ regulation: eprReg?.code || 'EPR', slug: 'epr', due: s.next_due, title: `EPR report due – ${s.country}`, description: s.scheme,
      status: 'upcoming', verified: !!s.verified, daysRemaining: daysLeft(s.next_due), kind: 'epr', market: s.market_code });
  timeline.sort((a, b) => a.due.localeCompare(b.due));

  return { asAt: t, kpis, regulations: byRegulation, byRegulation, updates: ups.items, timeline, expiringEvidence: { total: exp.total, items: exp.items.slice(0, 12) } };
}

// ───────── matrix ─────────

export function matrix(req, q) {
  const products = scopedProducts(req, { category: q.category, zone: q.zone, material: q.material });
  const ids = products.map(p => p.id);
  const recs = records(ids);
  let regs = regulations();
  const regFilter = q.regulation ? regs.find(r => slug(r.code) === slug(q.regulation)) : null;
  const groups = [];
  const index = {};
  const totals = { products: 0, attention: 0 };
  for (const p of products) {
    const cells = {};
    for (const r of regs) {
      const rec = recs[p.id]?.[slug(r.code)];
      cells[slug(r.code)] = rec ? { status: rec.status, evidence: rec.evidence, bucket: bucket(rec), basis: rec.basis, documentId: rec.documentId,
        documentName: rec.documentName, expiry: rec.expiry, reviewDue: rec.reviewDue } : null;
    }
    const considered = regFilter ? [cells[slug(regFilter.code)]] : Object.values(cells);
    const attention = considered.some(c => c && ['warning', 'danger'].includes(c.bucket));
    if (q.attention === '1' && !attention) continue;
    if (q.status && !considered.some(c => c && c.status === q.status)) continue;
    if (regFilter && !cells[slug(regFilter.code)]) continue;
    const zoneKey = p.zone_id || 'reference';
    if (!index[zoneKey]) { index[zoneKey] = { zone: zoneKey, zoneName: p.zone_name || 'Reference range', rows: [] }; groups.push(index[zoneKey]); }
    index[zoneKey].rows.push({ sku: p.sku, name: p.name, tileLabel: p.tile_label, material: p.material, materialGroup: p.material_group, art: p.art,
      cells, attention, recyclable: p.recyclable, recycledPct: p.recycled_pct, fibreCert: p.fibre_cert });
    totals.products++; if (attention) totals.attention++;
  }
  return { regulations: regs.map(r => ({ code: r.code, slug: slug(r.code), shortName: r.short_name, name: r.name })), groups, totals };
}

/** Flat rows for the matrix Excel export (text values). */
export function matrixExportRows(m) {
  const label = { compliant: 'Compliant', not_applicable: 'Not applicable', review_required: 'Review required', action_required: 'Action required' };
  const rows = [];
  for (const g of m.groups) for (const r of g.rows) {
    const o = { zone: g.zoneName, sku: r.sku, name: r.name, material: r.material,
      recyclable: r.recyclable === 1 ? 'Yes' : r.recyclable === 0 ? 'No' : 'To confirm', recycledPct: r.recycledPct,
      fibreCert: r.fibreCert === 'none' ? '–' : r.fibreCert || 'To confirm' };
    for (const reg of m.regulations) {
      const c = r.cells[reg.slug];
      o[reg.slug] = c ? `${label[c.status] || c.status}${c.evidence === 'expiring' ? ' (evidence expiring)' : ''}` : '–';
    }
    rows.push(o);
  }
  const columns = [{ key: 'zone', label: 'Store zone' }, { key: 'sku', label: 'SKU' }, { key: 'name', label: 'Product' }, { key: 'material', label: 'Material' },
    ...m.regulations.map(r => ({ key: r.slug, label: r.code })),
    { key: 'recyclable', label: 'Recyclable' }, { key: 'recycledPct', label: 'Recycled content %' }, { key: 'fibreCert', label: 'Certified fibre' }];
  return { columns, rows };
}

/** Current evidence documents for the compliance pack (approved, unexpired, linked to filtered products). */
export function packDocuments(req, q) {
  const products = scopedProducts(req, { category: q.category });
  const ids = products.map(p => p.id);
  if (!ids.length) return [];
  const regs = regulations();
  const reg = q.regulation ? regs.find(r => slug(r.code) === slug(q.regulation)) : null;
  const types = reg ? mapFor(reg.code).types : Object.keys(TYPE_REG);
  return all(`SELECT DISTINCT d.id, d.name, d.type_id, v.version, v.issue_date, v.expiry_date, v.file_path, v.file_name, v.mime,
      (SELECT GROUP_CONCAT(p.sku, ' ') FROM document_products dp2 JOIN products p ON p.id = dp2.product_id WHERE dp2.document_id = d.id) AS skus
    FROM documents d JOIN document_versions v ON v.id = d.current_version_id JOIN document_products dp ON dp.document_id = d.id
    WHERE d.status = 'approved' AND (v.expiry_date IS NULL OR v.expiry_date >= ?) AND d.type_id IN (${types.map(() => '?').join(',')})
      AND dp.product_id IN (${ids.map(() => '?').join(',')}) AND ${docVisibilitySql(req)}
    ORDER BY d.type_id, d.name`, today(), ...types, ...ids)
    .map(d => ({ ...d, regulation: regs.find(r => slug(r.code) === TYPE_REG[d.type_id])?.code || null }));
}

