// Product compliance checks are COMPUTED from evidence (plan OQ-05): a check is current only if an approved,
// unexpired document of the required type is linked to the product. Used by the seed and after document workflows.
import { all, get, run } from '../db.js';
import { today, addDays } from './http.js';

/** check_type → document type id (doc_types.id) */
export const CHECK_DOC = {
  food_contact_doc: 'doc', ppwr: 'ppwr-assess', eudr: 'eudr-statement', epr: 'epr-data', pfas_bpa: 'pfas-bpa',
  factory_qc: 'qc-record', independent_tests: 'perf-test', zeus_trace: null,
};
export const CHECK_LABELS = {
  food_contact_doc: 'Food-Contact DoC', ppwr: 'PPWR Information', eudr: 'EUDR Applicability', epr: 'EPR Data',
  pfas_bpa: 'PFAS / BPA Statement', factory_qc: 'Factory QC Records', independent_tests: 'Independent Tests', zeus_trace: 'Zeus Trace',
};

/** Latest approved version of a document type linked to a product. */
function evidence(productId, typeId) {
  return get(`SELECT d.id AS document_id, v.expiry_date FROM documents d
      JOIN document_products dp ON dp.document_id = d.id AND dp.product_id = ?
      JOIN document_versions v ON v.id = d.current_version_id
    WHERE d.type_id = ? AND d.status = 'approved' AND v.status = 'approved'
    ORDER BY COALESCE(v.expiry_date, '9999-12-31') DESC LIMIT 1`, productId, typeId);
}

export function computeChecks(product) {
  const t = today(); const warn = addDays(t, 90);
  const fibre = ['paper_board', 'wood', 'compostable'].includes(product.material_group) || product.fibre_cert !== 'none';
  const out = {};
  for (const [check, type] of Object.entries(CHECK_DOC)) {
    if (check === 'eudr' && !fibre) { out[check] = { status: 'not_applicable', document_id: null }; continue; }
    if (check === 'zeus_trace') {
      const b = get("SELECT COUNT(*) AS n FROM batches WHERE product_id = ? AND result = 'released'", product.id);
      out[check] = { status: b.n > 0 ? 'current' : 'review_required', document_id: null }; continue;
    }
    const e = evidence(product.id, type);
    if (!e) out[check] = { status: 'review_required', document_id: null };
    else if (e.expiry_date && e.expiry_date < t) out[check] = { status: 'action_required', document_id: e.document_id };
    else if (e.expiry_date && e.expiry_date <= warn) out[check] = { status: 'expiring', document_id: e.document_id };
    else out[check] = { status: 'current', document_id: e.document_id };
  }
  return out;
}

/** Recompute and store product_checks (and the product's overall status) for one or all products. */
export function recomputeProductChecks(productId = null, reviewerId = null) {
  const products = productId ? all('SELECT * FROM products WHERE id = ?', productId) : all('SELECT * FROM products');
  const at = new Date().toISOString();
  for (const p of products) {
    const checks = computeChecks(p);
    for (const [type, c] of Object.entries(checks)) {
      run(`INSERT INTO product_checks (product_id, check_type, status, document_id, reviewed_by, reviewed_at) VALUES (?,?,?,?,?,?)
           ON CONFLICT(product_id, check_type) DO UPDATE SET status = excluded.status, document_id = excluded.document_id,
           reviewed_by = COALESCE(excluded.reviewed_by, product_checks.reviewed_by), reviewed_at = excluded.reviewed_at`,
        p.id, type, c.status, c.document_id, reviewerId, at);
    }
    const bad = Object.values(checks).some(c => ['review_required', 'action_required'].includes(c.status));
    if (p.status !== 'discontinued' && p.status !== 'in_development') run('UPDATE products SET status = ? WHERE id = ?', bad ? 'review_required' : 'approved', p.id);
  }
}

/** Compliance coverage KPI: required documents in place and current ÷ required (document_requirements × products). */
export function complianceCoverage({ productIds = null } = {}) {
  const products = all("SELECT * FROM products WHERE status <> 'discontinued'").filter(p => !productIds || productIds.includes(p.id));
  let required = 0, ok = 0;
  for (const p of products) {
    const reqs = all('SELECT type_id, applies_if FROM document_requirements WHERE category_id = ?', p.category_id);
    for (const r of reqs) {
      if (r.applies_if === 'plastic' && p.material_group !== 'plastic') continue;
      if (r.applies_if === 'fibre' && !['paper_board', 'wood', 'compostable'].includes(p.material_group)) continue;
      required++;
      const e = evidence(p.id, r.type_id);
      if (e && (!e.expiry_date || e.expiry_date >= today())) ok++;
    }
  }
  return { required, ok, pct: required ? (ok / required) * 100 : 100 };
}
