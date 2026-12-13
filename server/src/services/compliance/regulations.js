// Regulations (REG-010..015), product–regulation records (REG-021, WF-1001..1003).
import { all, get, run, insert, tx, nowIso } from '../../db.js';
import { today, addDays, notFound, badRequest, ruleViolation, json } from '../../lib/http.js';
import { audit, event, eventsFor } from '../../lib/activity.js';
import { can } from '../../auth/permissions.js';
import {
  slug, mapFor, regulations, regulationByCode, scopedProducts, records, bucket, regulationDocuments, regTone, userName,
  docDisplay, docVisibilitySql, PR_STATUSES, daysLeft,
} from './common.js';
import { listUpdates } from './updates.js';

/** Next milestone on/after today. */
function nextMilestone(regId) {
  return get(`SELECT due, due_label, title, status FROM regulation_milestones WHERE regulation_id = ? AND due >= ? ORDER BY due LIMIT 1`, regId, today());
}

export function regSummary(reg, recs, productIds) {
  const key = slug(reg.code);
  const counts = { success: 0, warning: 0, danger: 0, neutral: 0 };
  let inScope = 0;
  for (const pid of productIds) {
    const b = bucket(recs[pid]?.[key]);
    if (!b) continue;
    counts[b]++;
    if (b !== 'neutral') inScope++;
  }
  const nm = nextMilestone(reg.id);
  return {
    id: reg.id, code: reg.code, slug: key, shortName: reg.short_name, name: reg.name, reference: reg.reference, referenceUrl: reg.reference_url,
    status: reg.status, statusLabel: reg.status_label, tone: regTone(reg.status), scope: reg.scope, markets: json(reg.markets, reg.markets ? [reg.markets] : []),
    productsInScope: inScope, counts,
    compliantPct: inScope ? (counts.success / inScope) * 100 : null,
    nextMilestone: nm ? { due: nm.due, dueLabel: nm.due_label, title: nm.title, status: nm.status, daysRemaining: daysLeft(nm.due) } : null,
    reviewedAt: reg.reviewed_at, reviewedBy: userName(reg.reviewed_by),
  };
}

export function listRegulations(req, { category } = {}) {
  const products = scopedProducts(req, { category });
  const ids = products.map(p => p.id);
  const recs = records(ids);
  return regulations().map(r => regSummary(r, recs, ids));
}

export function getRegulation(req, code) {
  const reg = regulationByCode(code);
  if (!reg) throw notFound();
  const products = scopedProducts(req, {});
  const ids = products.map(p => p.id);
  const recs = records(ids);
  const key = slug(reg.code);
  const rows = products.filter(p => recs[p.id]?.[key]).map(p => {
    const r = recs[p.id][key];
    return { sku: p.sku, name: p.name, tileLabel: p.tile_label, material: p.material, materialGroup: p.material_group, art: p.art, zone: p.zone_name,
      status: r.status, evidence: r.evidence, basis: r.basis, documentId: r.documentId, documentName: r.documentName, expiry: r.expiry,
      reviewedAt: r.reviewedAt, reviewedBy: r.reviewedBy, nextReview: r.nextReview, reviewDue: r.reviewDue };
  });
  const milestones = all('SELECT * FROM regulation_milestones WHERE regulation_id = ? ORDER BY due, id', reg.id).map(m => ({
    id: m.id, due: m.due, dueLabel: m.due_label, title: m.title, description: m.description, status: m.status, verified: !!m.verified, daysRemaining: daysLeft(m.due),
  }));
  const owner = reg.owner_id ? get('SELECT id, first_name, last_name, job_title, role FROM users WHERE id = ?', reg.owner_id) : null;
  const ups = listUpdates(req, { regulation: reg.code, pageSize: 5 });
  return {
    ...regSummary(reg, recs, ids),
    whatRequires: reg.what_requires, whatMeans: reg.what_means, howComplies: reg.how_complies, evidenceNote: reg.evidence_note,
    owner: owner ? { id: owner.id, name: `${owner.first_name} ${owner.last_name}`, jobTitle: owner.job_title, role: owner.role } : null,
    milestones, products: rows, documents: regulationDocuments(req, reg, { limit: 5 }), updates: ups.items,
    canEdit: can(req.user, 'regulations.edit'),
  };
}

const REG_FIELDS = { whatRequires: 'what_requires', whatMeans: 'what_means', howComplies: 'how_complies', evidenceNote: 'evidence_note',
  status: 'status', statusLabel: 'status_label', scope: 'scope', reference: 'reference', referenceUrl: 'reference_url', ownerId: 'owner_id', name: 'name' };

export function patchRegulation(req, code, body) {
  const reg = regulationByCode(code);
  if (!reg) throw notFound();
  const row = {};
  for (const [k, c] of Object.entries(REG_FIELDS)) if (k in body) row[c] = body[k] === '' ? null : body[k];
  if ('markets' in body) row.markets = JSON.stringify(body.markets || []);
  if (row.status && regTone(row.status) === 'success') {
    const bad = get(`SELECT COUNT(*) AS n FROM product_regulations WHERE regulation_id = ? AND status = 'action_required'`, reg.id).n;
    if (bad) throw ruleViolation(`${bad} product${bad > 1 ? 's are' : ' is'} Action required for ${reg.code}; the regulation cannot be saved as Compliant.`);
  }
  tx(() => {
    const at = nowIso();
    const keys = Object.keys(row);
    if (keys.length) run(`UPDATE regulations SET ${keys.map(k => `${k} = ?`).join(', ')}, reviewed_at = ?, reviewed_by = ?, updated_at = ? WHERE id = ?`,
      ...keys.map(k => row[k]), at, req.user.id, at, reg.id);
    if (Array.isArray(body.milestones)) {
      const keep = body.milestones.filter(m => m.id).map(m => Number(m.id));
      run(`DELETE FROM regulation_milestones WHERE regulation_id = ?${keep.length ? ` AND id NOT IN (${keep.map(() => '?').join(',')})` : ''}`, reg.id, ...keep);
      for (const m of body.milestones) {
        if (!m.title) throw badRequest('Some fields are not valid.', { milestones: 'Each milestone needs a title.' });
        const vals = { due: m.due || null, due_label: m.dueLabel || null, title: m.title, description: m.description || null, status: m.status || 'upcoming', verified: m.verified ? 1 : 0 };
        if (m.id) run('UPDATE regulation_milestones SET due=?, due_label=?, title=?, description=?, status=?, verified=? WHERE id = ? AND regulation_id = ?',
          vals.due, vals.due_label, vals.title, vals.description, vals.status, vals.verified, Number(m.id), reg.id);
        else insert('regulation_milestones', { regulation_id: reg.id, ...vals });
      }
    }
    event('regulation', reg.id, row.status && row.status !== reg.status ? { from: reg.status, to: row.status, userId: req.user.id } : { kind: 'edit', userId: req.user.id });
    audit(req, 'update', 'regulation', reg.id, reg.code, reg, row);
  });
  return getRegulation(req, code);
}

// ───────── product–regulation record ─────────

function productBySku(req, sku) {
  const p = scopedProducts(req, {}).find(x => x.sku === sku);
  if (!p) throw notFound();
  return p;
}

/** Valid evidence documents (approved, unexpired) of the regulation's types for a product. */
function evidenceDocs(req, product, reg) {
  const m = mapFor(reg.code);
  if (!m.types.length) return [];
  return all(`SELECT d.id, d.name, d.type_id, d.status, v.version, v.issue_date, v.expiry_date, v.mime FROM documents d
      JOIN document_products dp ON dp.document_id = d.id AND dp.product_id = ?
      LEFT JOIN document_versions v ON v.id = d.current_version_id
    WHERE d.type_id IN (${m.types.map(() => '?').join(',')}) AND ${docVisibilitySql(req)}
    ORDER BY COALESCE(v.expiry_date, '9999-12-31') DESC`, product.id, ...m.types)
    .map(d => ({ id: d.id, name: d.name, typeId: d.type_id, version: d.version, issueDate: d.issue_date, expiryDate: d.expiry_date, mime: d.mime,
      displayStatus: docDisplay(d.status, d.expiry_date), valid: d.status === 'approved' && (!d.expiry_date || d.expiry_date >= today()) }));
}

export function getRecord(req, sku, code) {
  const p = productBySku(req, sku);
  const reg = regulationByCode(code);
  if (!reg) throw notFound();
  const rec = records([p.id])[p.id]?.[slug(reg.code)] || null;
  return {
    product: { sku: p.sku, name: p.name, material: p.material, materialGroup: p.material_group, art: p.art },
    regulation: { code: reg.code, slug: slug(reg.code), shortName: reg.short_name, name: reg.name },
    record: rec, evidence: evidenceDocs(req, p, reg), history: eventsFor(`product_regulation:${reg.id}`, p.id),
    canEdit: can(req.user, 'regulations.edit'),
  };
}

export function putRecord(req, sku, code, body) {
  const p = productBySku(req, sku);
  const reg = regulationByCode(code);
  if (!reg) throw notFound();
  const { status, basis, documentId, nextReview, reason } = body || {};
  const fields = {};
  if (!PR_STATUSES.includes(status)) fields.status = 'Choose a status.';
  if (!reason || !String(reason).trim()) fields.reason = 'Enter a reason for the change.';
  if (status === 'not_applicable' && !basis) fields.basis = 'Give the basis (for example "Out of scope").';
  if (nextReview && !/^\d{4}-\d{2}-\d{2}$/.test(nextReview)) fields.nextReview = 'Use a date.';
  if (Object.keys(fields).length) throw badRequest('Some fields are not valid.', fields);
  let docId = documentId ? Number(documentId) : null;
  if (status === 'compliant') {
    const ev = evidenceDocs(req, p, reg).filter(d => d.valid);
    if (docId && !ev.some(d => d.id === docId)) throw ruleViolation('The evidence document must be Approved, not expired and linked to this product.');
    if (!docId) docId = ev[0]?.id ?? null;
    if (!docId) throw ruleViolation('Compliant needs at least one Approved, unexpired evidence document.');
  }
  const before = get('SELECT * FROM product_regulations WHERE product_id = ? AND regulation_id = ?', p.id, reg.id);
  const at = nowIso();
  tx(() => {
    run(`INSERT INTO product_regulations (product_id, regulation_id, status, basis, document_id, reviewed_by, reviewed_at, next_review)
         VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(product_id, regulation_id) DO UPDATE SET status = excluded.status, basis = excluded.basis,
         document_id = excluded.document_id, reviewed_by = excluded.reviewed_by, reviewed_at = excluded.reviewed_at, next_review = excluded.next_review`,
      p.id, reg.id, status, basis ?? before?.basis ?? null, docId, req.user.id, at, nextReview || addDays(today(), 365));
    event(`product_regulation:${reg.id}`, p.id, { from: before?.status || null, to: status, comment: String(reason).trim(), userId: req.user.id });
    audit(req, 'update', 'product_regulation', `${p.sku}:${reg.code}`, `${p.sku} ${reg.code} → ${status}`, before, { status, basis, documentId: docId, nextReview });
  });
  return getRecord(req, sku, code);
}
