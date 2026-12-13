// Document Centre write side (spec 5.4): upload, new version, approve / reject / archive / restore, properties,
// visibility, category access, subscriptions, expiry job (WF-410..414). Product checks are recomputed after every
// change that can alter evidence (compliance.js).
import path from 'node:path';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { all, get, run, insert, update, tx, nowIso } from '../../db.js';
import { today, addDays, daysBetween, badRequest, forbidden, notFound, conflict, ruleViolation, ApiError, json } from '../../lib/http.js';
import { storeBuffer, ALLOWED_MIME, absPath } from '../../lib/files.js';
import { audit, event, notify, raiseAlert, resolveAlert } from '../../lib/activity.js';
import { recomputeProductChecks } from '../../lib/compliance.js';
import { can } from '../../auth/permissions.js';
import { canUploadTo, canApproveType, canSeeDocument, fourEyes, isZeus, CK_ROLES, thresholds } from './access.js';
import { baseCte } from './documents.js';

const EXT_MIME = { pdf: 'application/pdf', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', csv: 'text/csv' };
const BLOCKED_EXT = /\.(exe|bat|cmd|com|msi|js|mjs|vbs|ps1|sh|jar|scr|dll|html?|php|py)$/i;

/** Validate one uploaded file against the allow-list: extension, declared MIME and magic bytes (NFR-012). */
export function checkFile(file) {
  const ext = path.extname(file.originalname || '').slice(1).toLowerCase();
  if (BLOCKED_EXT.test(file.originalname || '')) return { code: 'unsupported_file_type', message: 'Executable and script files are not accepted.' };
  const mime = EXT_MIME[ext];
  if (!mime || !ALLOWED_MIME[mime]) return { code: 'unsupported_file_type', message: `.${ext || '?'} files are not accepted. Allowed: PDF, DOCX, XLSX, CSV, PNG, JPEG, WebP.` };
  const b = file.buffer;
  const magic = {
    pdf: () => b.slice(0, 5).toString('latin1') === '%PDF-',
    png: () => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47,
    jpg: () => b[0] === 0xff && b[1] === 0xd8, jpeg: () => b[0] === 0xff && b[1] === 0xd8,
    webp: () => b.slice(0, 4).toString('latin1') === 'RIFF' && b.slice(8, 12).toString('latin1') === 'WEBP',
    xlsx: () => b[0] === 0x50 && b[1] === 0x4b, docx: () => b[0] === 0x50 && b[1] === 0x4b,
    csv: () => !b.slice(0, 2048).includes(0),
  }[ext];
  if (!b?.length) return { code: 'validation_failed', message: 'The file is empty.' };
  if (magic && !magic()) return { code: 'unsupported_file_type', message: `The file content does not match its .${ext} extension.` };
  return { mime };
}

const types = () => Object.fromEntries(all('SELECT * FROM doc_types').map(t => [t.id, t]));
const productIds = skus => (skus || []).map(s => { const p = get('SELECT id FROM products WHERE sku = ?', s); if (!p) throw badRequest(`Unknown product ${s}.`, { productSkus: `Unknown product ${s}` }); return p.id; });

/** Approvers for a type, for notifications. */
function approversFor(type) {
  return all(`SELECT id FROM users WHERE status = 'active' AND (role = 'zeus_admin' OR role = ?)`, type.approver).map(r => r.id);
}
/** Subscribers to a document: document, its products, its category, its families. */
export function subscribersOf(docId) {
  const d = get('SELECT * FROM documents WHERE id = ?', docId);
  if (!d) return [];
  const prods = all('SELECT p.id, p.sku, p.family_id FROM document_products dp JOIN products p ON p.id = dp.product_id WHERE dp.document_id = ?', docId);
  const fams = new Set([d.family_id, ...prods.map(p => p.family_id)].filter(Boolean));
  const rows = all('SELECT user_id, target, target_id FROM document_subscriptions');
  return [...new Set(rows.filter(s =>
    (s.target === 'document' && s.target_id === String(docId)) || (s.target === 'category' && s.target_id === d.category_id) ||
    (s.target === 'family' && fams.has(s.target_id)) || (s.target === 'product' && prods.some(p => p.sku === s.target_id || String(p.id) === s.target_id)),
  ).map(s => s.user_id))];
}

function recomputeFor(docId) {
  for (const p of all('SELECT product_id FROM document_products WHERE document_id = ?', docId)) recomputeProductChecks(p.product_id);
}

function validateDates({ issueDate, expiryDate, noExpiry }, type) {
  const t = today();
  if (!issueDate || !/^\d{4}-\d{2}-\d{2}$/.test(issueDate)) throw badRequest('Enter the issue date.', { issueDate: 'Required' });
  if (issueDate > t) throw badRequest('The issue date cannot be in the future.', { issueDate: 'Cannot be in the future' });
  if (expiryDate && !/^\d{4}-\d{2}-\d{2}$/.test(expiryDate)) throw badRequest('The expiry date is not valid.', { expiryDate: 'Not a date' });
  if (expiryDate && expiryDate <= issueDate) throw badRequest('The expiry date must be after the issue date.', { expiryDate: 'Must be after the issue date' });
  if (type.expires && !expiryDate && !noExpiry) throw badRequest('This type of document expires: enter an expiry date or tick "This document does not expire".', { expiryDate: 'Required for this type' });
}

/**
 * POST /documents (WF-401, WF-402). files: multer files; meta: parsed JSON. Each file becomes one document.
 * Returns { created, failed, duplicates }.
 */
export function upload(req, files, meta) {
  const u = req.user; const T = types();
  const type = T[meta.typeId];
  if (!meta.categoryId) throw badRequest('Choose a category.', { categoryId: 'Required' });
  if (!type || type.category_id !== meta.categoryId) throw badRequest('Choose a document type of this category.', { typeId: 'Required' });
  if (!canUploadTo(u, meta.categoryId)) throw forbidden('You cannot upload to this category.');
  if (!files?.length) throw badRequest('Add at least one file.', { files: 'Required' });
  if (files.length > 20) throw badRequest('Up to 20 files per upload.', { files: 'Too many files' });
  validateDates(meta, type);
  const notSpecific = !!meta.notProductSpecific; const allProducts = !!meta.allProducts;
  const pids = productIds(meta.productSkus);
  if (type.product_level && !pids.length && !allProducts && !notSpecific) throw badRequest('Choose the products this document covers.', { productSkus: 'Required for this type' });
  const markets = Array.isArray(meta.markets) && meta.markets.length ? meta.markets : null;
  const visibility = isZeus(u) && ['all', 'commercial', 'zeus_internal'].includes(meta.visibility) ? meta.visibility
    : (get('SELECT commercial FROM doc_categories WHERE id = ?', meta.categoryId)?.commercial ? 'commercial' : 'all');
  const approveNow = !!meta.approveNow && canApproveType(u, type);
  const version = String(meta.version || 'v1.0').trim().slice(0, 20);
  const names = meta.names || {};
  const created = []; const failed = []; const duplicates = [];
  const cte = baseCte(req, { includeArchived: true });

  files.forEach((f, i) => {
    const chk = checkFile(f);
    if (chk.code) { failed.push({ fileName: f.originalname, code: chk.code, message: chk.message }); return; }
    if (f.size > 50 * 1024 * 1024) { failed.push({ fileName: f.originalname, code: 'file_too_large', message: 'Files can be up to 50 MB.' }); return; }
    const stored = storeBuffer(f.buffer);
    const dup = get(`${cte.sql} SELECT dv.id, dv.name, v.version FROM dv JOIN document_versions v ON v.document_id = dv.id WHERE v.sha256 = ? LIMIT 1`, ...cte.params, stored.sha256);
    if (dup && !meta.confirmDuplicates) { duplicates.push({ fileName: f.originalname, documentId: dup.id, name: dup.name, version: dup.version }); return; }
    const name = String(names[i] ?? names[f.originalname] ?? path.basename(f.originalname, path.extname(f.originalname))).trim().slice(0, 200) || f.originalname;
    const at = nowIso();
    const id = tx(() => {
      const docId = insert('documents', {
        name, category_id: meta.categoryId, type_id: type.id, family_id: meta.familyId || null, all_products: allProducts ? 1 : 0,
        markets: markets ? JSON.stringify(markets) : null, regulations: meta.regulations?.length ? JSON.stringify(meta.regulations) : null,
        issuing_body: meta.issuingBody || null, reference_no: meta.referenceNo || null, language: meta.language || 'en',
        tags: meta.tags?.length ? JSON.stringify(meta.tags) : null, visibility, status: approveNow ? 'approved' : 'pending',
        no_expiry: meta.noExpiry ? 1 : 0, owner_org: u.org, created_by: u.id, created_at: at, updated_at: at, source: 'upload',
      });
      const vid = insert('document_versions', {
        document_id: docId, version, issue_date: meta.issueDate, expiry_date: meta.expiryDate || null, change_note: meta.changeNote || 'First issue',
        status: approveNow ? 'approved' : 'pending', file_path: stored.file_path, file_name: f.originalname, mime: chk.mime, size: stored.size,
        sha256: stored.sha256, uploaded_by: u.id, uploaded_at: at, approved_by: approveNow ? u.id : null, approved_at: approveNow ? at : null,
      });
      run('UPDATE documents SET current_version_id = ? WHERE id = ?', vid, docId);
      for (const pid of pids) run('INSERT OR IGNORE INTO document_products (document_id, product_id) VALUES (?, ?)', docId, pid);
      event('document', docId, { kind: 'status', from: null, to: 'pending', comment: `Uploaded ${version} (${f.originalname})`, userId: u.id });
      if (approveNow) event('document', docId, { kind: 'status', from: 'pending', to: 'approved', comment: 'Approved on upload', userId: u.id });
      audit(req, 'create', 'document', docId, `Uploaded "${name}" ${version}${approveNow ? ' (approved now)' : ''}`, null, { sha256: stored.sha256, typeId: type.id });
      return docId;
    });
    if (approveNow) { recomputeFor(id); notify(subscribersOf(id), { type: 'document_new', group: 'documents', title: `New document: ${name}`, link: `/documents/${id}`, entity: 'document', entityId: id, exclude: u.id }); }
    else notify(approversFor(type), { type: 'document_pending', group: 'documents', title: `Document awaiting approval: ${name}`, detail: `${type.name} · ${version}`, link: `/documents/${id}`, entity: 'document', entityId: id, exclude: u.id, dedupeKey: `doc-pending:${id}` });
    created.push(id);
  });
  return { created, failed, duplicates };
}

/** POST /documents/:id/versions (WF-405 and new versions). */
export function newVersion(req, d, file, meta) {
  const u = req.user; const type = types()[d.type_id];
  if (!can(u, 'documents.upload') || !canUploadTo(u, d.category_id)) throw forbidden('You cannot upload to this category.');
  if (d.status === 'archived') throw ruleViolation('Restore the document before uploading a new version.');
  if (!file) throw badRequest('Add the file.', { file: 'Required' });
  const chk = checkFile(file);
  if (chk.code) throw new ApiError(chk.code === 'unsupported_file_type' ? 415 : 400, chk.code, chk.message);
  const version = String(meta.version || '').trim().slice(0, 20);
  if (!version) throw badRequest('Enter the version.', { version: 'Required' });
  if (!String(meta.changeNote || '').trim()) throw badRequest('Describe what changed.', { changeNote: 'Required for a new version' });
  validateDates(meta, type);
  const existing = get('SELECT id, status, uploaded_by FROM document_versions WHERE document_id = ? AND version = ?', d.id, version);
  // WF-405: a rejected version may be re-uploaded under the same number by its uploader.
  if (existing && !(existing.status === 'rejected' && existing.uploaded_by === u.id)) throw conflict(`Version ${version} already exists for this document.`, 'duplicate');
  const stored = storeBuffer(file.buffer);
  const approveNow = !!meta.approveNow && canApproveType(u, type);
  const at = nowIso();
  const vid = tx(() => {
    if (existing) run('DELETE FROM document_versions WHERE id = ? AND status = \'rejected\'', existing.id);
    // A newer pending version replaces an older pending one.
    run(`UPDATE document_versions SET status = 'rejected', reject_reason = 'Replaced by a newer upload' WHERE document_id = ? AND status = 'pending'`, d.id);
    const id = insert('document_versions', {
      document_id: d.id, version, issue_date: meta.issueDate, expiry_date: meta.expiryDate || null, change_note: String(meta.changeNote).trim(),
      status: 'pending', file_path: stored.file_path, file_name: file.originalname, mime: chk.mime, size: stored.size, sha256: stored.sha256,
      uploaded_by: u.id, uploaded_at: at,
    });
    if (d.status !== 'approved') update('documents', d.id, { current_version_id: id, status: 'pending', no_expiry: meta.noExpiry ? 1 : 0, updated_at: at });
    else update('documents', d.id, { updated_at: at });
    event('document', d.id, { kind: 'status', from: d.status, to: 'pending', comment: `New version ${version} uploaded: ${String(meta.changeNote).trim()}`, userId: u.id });
    audit(req, 'create', 'document_version', id, `New version ${version} of "${d.name}"`, null, { sha256: stored.sha256 });
    return id;
  });
  if (approveNow) approve(req, get('SELECT * FROM documents WHERE id = ?', d.id), vid, 'Approved on upload', { skipFourEyes: true });
  else notify(approversFor(type), { type: 'document_pending', group: 'documents', title: `New version awaiting approval: ${d.name}`, detail: `${version}`, link: `/documents/${d.id}`, entity: 'document', entityId: d.id, exclude: u.id, dedupeKey: `doc-pending:${d.id}:${vid}` });
  return vid;
}

/** WF-403: approve a pending version; previous approved version becomes superseded in the same transaction. */
export function approve(req, d, versionId, comment, { skipFourEyes = false } = {}) {
  const u = req.user; const type = types()[d.type_id];
  if (!canApproveType(u, type)) throw forbidden(`Only ${type.approver === 'zeus_am' ? 'the Zeus account manager' : 'Zeus QA'} can approve this type of document.`);
  const v = versionId ? get('SELECT * FROM document_versions WHERE id = ? AND document_id = ?', versionId, d.id)
    : get("SELECT * FROM document_versions WHERE document_id = ? AND status = 'pending' ORDER BY uploaded_at DESC LIMIT 1", d.id);
  if (!v || v.status !== 'pending') throw conflict('There is no version awaiting approval.', 'invalid_transition');
  if (!skipFourEyes && fourEyes() && v.uploaded_by === u.id && u.role !== 'zeus_admin') throw ruleViolation('Four-eyes rule: a different approver must approve your own upload.');
  const at = nowIso();
  tx(() => {
    const prev = d.current_version_id && d.current_version_id !== v.id ? get('SELECT * FROM document_versions WHERE id = ?', d.current_version_id) : null;
    if (prev && prev.status === 'approved') run("UPDATE document_versions SET status = 'superseded' WHERE id = ?", prev.id);
    run("UPDATE document_versions SET status = 'approved', approved_by = ?, approved_at = ? WHERE id = ?", u.id, at, v.id);
    update('documents', d.id, { status: 'approved', current_version_id: v.id, no_expiry: v.expiry_date ? 0 : d.no_expiry, updated_at: at });
    event('document', d.id, { kind: 'status', from: 'pending', to: 'approved', comment: `${v.version} approved${comment ? `: ${comment}` : ''}${prev ? ` (supersedes ${prev.version})` : ''}`, userId: u.id });
    audit(req, 'approve', 'document', d.id, `Approved "${d.name}" ${v.version}`, { status: d.status, version: prev?.version }, { status: 'approved', version: v.version });
  });
  resolveAlert(`doc-expiry:${d.id}`, u.id);
  recomputeFor(d.id);
  if (v.uploaded_by !== u.id) notify([v.uploaded_by], { type: 'document_approved', group: 'documents', title: `Approved: ${d.name} ${v.version}`, link: `/documents/${d.id}`, entity: 'document', entityId: d.id });
  notify(subscribersOf(d.id), { type: 'document_version', group: 'documents', title: `New version available: ${d.name} ${v.version}`, link: `/documents/${d.id}`, entity: 'document', entityId: d.id, exclude: u.id, dedupeKey: `doc-ver:${v.id}` });
}

/** WF-404 */
export function reject(req, d, versionId, reason) {
  const u = req.user; const type = types()[d.type_id];
  if (!canApproveType(u, type)) throw forbidden();
  if (!String(reason || '').trim()) throw badRequest('Give the reason for rejecting.', { comment: 'Required' });
  const v = versionId ? get('SELECT * FROM document_versions WHERE id = ? AND document_id = ?', versionId, d.id)
    : get("SELECT * FROM document_versions WHERE document_id = ? AND status = 'pending' ORDER BY uploaded_at DESC LIMIT 1", d.id);
  if (!v || v.status !== 'pending') throw conflict('There is no version awaiting approval.', 'invalid_transition');
  tx(() => {
    run("UPDATE document_versions SET status = 'rejected', reject_reason = ? WHERE id = ?", reason.trim(), v.id);
    const hasApproved = get("SELECT 1 AS x FROM document_versions WHERE document_id = ? AND status = 'approved'", d.id);
    if (!hasApproved) update('documents', d.id, { status: 'rejected', updated_at: nowIso() });
    event('document', d.id, { kind: 'status', from: 'pending', to: 'rejected', comment: `${v.version} rejected: ${reason.trim()}`, userId: u.id });
    audit(req, 'reject', 'document', d.id, `Rejected "${d.name}" ${v.version}: ${reason.trim()}`);
  });
  notify([v.uploaded_by], { type: 'document_rejected', group: 'documents', priority: 'immediate', title: `Rejected: ${d.name} ${v.version}`, detail: reason.trim(), link: `/documents/${d.id}`, entity: 'document', entityId: d.id, exclude: u.id });
}

/** WF-406 archive (with "only evidence" guard) and WF-407 restore. */
export function archive(req, d, reason, force) {
  const u = req.user;
  if (!can(u, 'documents.archive')) throw forbidden();
  if (d.status === 'archived') throw conflict('The document is already archived.', 'invalid_transition');
  if (!String(reason || '').trim()) throw badRequest('Give the reason for archiving.', { comment: 'Required' });
  const evidence = all("SELECT p.sku, pc.check_type FROM product_checks pc JOIN products p ON p.id = pc.product_id WHERE pc.document_id = ? AND pc.status IN ('current','expiring')", d.id);
  const regs = all('SELECT p.sku FROM product_regulations pr JOIN products p ON p.id = pr.product_id WHERE pr.document_id = ?', d.id);
  if ((evidence.length || regs.length) && !force) {
    const e = ruleViolation(`This document is the evidence for ${evidence.length + regs.length} product check(s) (${[...new Set([...evidence, ...regs].map(x => x.sku))].slice(0, 5).join(', ')}). Archiving makes them "Review required". Confirm "Archive anyway" to continue.`);
    e.code = 'evidence_in_use'; throw e;
  }
  tx(() => {
    update('documents', d.id, { status: 'archived', archive_reason: reason.trim(), updated_at: nowIso() });
    event('document', d.id, { kind: 'status', from: d.status, to: 'archived', comment: reason.trim(), userId: u.id });
    audit(req, 'archive', 'document', d.id, `Archived "${d.name}": ${reason.trim()}`, { status: d.status }, { status: 'archived' });
  });
  resolveAlert(`doc-expiry:${d.id}`, u.id);
  recomputeFor(d.id);
  notify(subscribersOf(d.id), { type: 'document_archived', group: 'documents', title: `Archived: ${d.name}`, detail: reason.trim(), link: `/documents/${d.id}`, entity: 'document', entityId: d.id, exclude: u.id });
}
export function restore(req, d, reason) {
  if (req.user.role !== 'zeus_admin') throw forbidden('Only a Zeus administrator can restore an archived document.');
  if (d.status !== 'archived') throw conflict('Only archived documents can be restored.', 'invalid_transition');
  if (!String(reason || '').trim()) throw badRequest('Give the reason for restoring.', { comment: 'Required' });
  const v = d.current_version_id ? get('SELECT status FROM document_versions WHERE id = ?', d.current_version_id) : null;
  const to = v?.status === 'approved' ? 'approved' : 'pending';
  tx(() => {
    update('documents', d.id, { status: to, archive_reason: null, updated_at: nowIso() });
    event('document', d.id, { kind: 'status', from: 'archived', to, comment: `Restored: ${reason.trim()}`, userId: req.user.id });
    audit(req, 'restore', 'document', d.id, `Restored "${d.name}": ${reason.trim()}`);
  });
  recomputeFor(d.id);
}

/** PATCH /documents/:id properties (approvers of the type). */
export function patchProperties(req, d, body) {
  const type = types()[d.type_id];
  if (!canApproveType(req.user, type)) throw forbidden('Only approvers of this document type can edit its properties.');
  const ch = {};
  if (body.name !== undefined) { const n = String(body.name).trim(); if (!n) throw badRequest('Enter a name.', { name: 'Required' }); ch.name = n.slice(0, 200); }
  for (const [k, col] of [['issuingBody', 'issuing_body'], ['referenceNo', 'reference_no'], ['language', 'language'], ['familyId', 'family_id']])
    if (body[k] !== undefined) ch[col] = body[k] || null;
  if (body.tags !== undefined) ch.tags = body.tags?.length ? JSON.stringify(body.tags) : null;
  if (body.regulations !== undefined) ch.regulations = body.regulations?.length ? JSON.stringify(body.regulations) : null;
  if (body.markets !== undefined) ch.markets = body.markets?.length ? JSON.stringify(body.markets) : null;
  const before = { ...d };
  let affected = all('SELECT product_id FROM document_products WHERE document_id = ?', d.id).map(r => r.product_id);
  tx(() => {
    if (Object.keys(ch).length) update('documents', d.id, { ...ch, updated_at: nowIso() });
    if (Array.isArray(body.productSkus)) {
      const pids = productIds(body.productSkus);
      run('DELETE FROM document_products WHERE document_id = ?', d.id);
      for (const pid of pids) run('INSERT OR IGNORE INTO document_products (document_id, product_id) VALUES (?, ?)', d.id, pid);
      affected = [...new Set([...affected, ...pids])];
    }
    event('document', d.id, { kind: 'edit', comment: 'Properties edited', userId: req.user.id });
    audit(req, 'update', 'document', d.id, `Edited properties of "${d.name}"`, before, ch);
  });
  for (const pid of affected) recomputeProductChecks(pid);
}

/** PUT /documents/:id/visibility (DOC-051). */
export function setVisibility(req, d, { visibility, markets, reason }) {
  if (!can(req.user, 'documents.manage_access')) throw forbidden();
  if (!['all', 'commercial', 'zeus_internal'].includes(visibility)) throw badRequest('Choose a visibility.', { visibility: 'Required' });
  if (!String(reason || '').trim()) throw badRequest('Give the reason for the change.', { reason: 'Required' });
  const m = Array.isArray(markets) && markets.length ? JSON.stringify(markets) : null;
  tx(() => {
    update('documents', d.id, { visibility, markets: m, updated_at: nowIso() });
    event('document', d.id, { kind: 'edit', comment: `Visibility set to ${visibility}${m ? ` (${markets.join(', ')})` : ''}: ${reason.trim()}`, userId: req.user.id });
    audit(req, 'access', 'document', d.id, `Visibility of "${d.name}" → ${visibility}: ${reason.trim()}`, { visibility: d.visibility, markets: d.markets }, { visibility, markets: m });
  });
}

/** PUT /documents/access (DOC-050): View / View and upload per category for Circle K roles. */
export function setCategoryAccess(req, { categoryId, role, level, reason }) {
  if (!can(req.user, 'documents.manage_access')) throw forbidden();
  if (!CK_ROLES.includes(role)) throw ruleViolation('Access for Zeus roles is fixed by the permission table.');
  if (!['none', 'view', 'upload'].includes(level)) throw badRequest('Choose a level.', { level: 'Required' });
  const cat = get('SELECT * FROM doc_categories WHERE id = ?', categoryId);
  if (!cat) throw notFound('No such category.');
  if (cat.commercial && level !== 'none' && !can({ role }, 'commercial.view')) throw ruleViolation('Commercial documents are visible to commercial roles only.');
  if (level === 'upload' && !can({ role }, 'documents.upload')) throw ruleViolation('This role cannot upload documents.');
  if (!String(reason || '').trim()) throw badRequest('Give the reason for the change.', { reason: 'Required' });
  const before = get('SELECT level FROM category_access WHERE category_id = ? AND role = ?', categoryId, role);
  run(`INSERT INTO category_access (category_id, role, level) VALUES (?, ?, ?) ON CONFLICT(category_id, role) DO UPDATE SET level = excluded.level`, categoryId, role, level);
  audit(req, 'access', 'doc_category', categoryId, `${role} → ${level} on "${cat.name}": ${reason.trim()}`, before, { level });
}

export function subscribe(userId, target, targetId, on) {
  if (!['document', 'product', 'category', 'family'].includes(target) || !targetId) throw badRequest('Choose what to subscribe to.', { target: 'Required' });
  if (on) run('INSERT OR IGNORE INTO document_subscriptions (user_id, target, target_id) VALUES (?, ?, ?)', userId, target, String(targetId));
  else run('DELETE FROM document_subscriptions WHERE user_id = ? AND target = ? AND target_id = ?', userId, target, String(targetId));
}

// ───────── ZIP (stored, no compression; PDFs are already compressed) ─────────
export function zipBuffer(entries) {
  const local = []; const central = []; let offset = 0;
  const used = new Set();
  for (const e of entries) {
    let name = e.name.replace(/[\\/:*?"<>|]/g, '_');
    while (used.has(name)) name = name.replace(/(\.[^.]*)?$/, m => `_1${m}`);
    used.add(name);
    const nameBuf = Buffer.from(name, 'utf8'); const data = e.data; const crc = zlib.crc32(data) >>> 0;
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(0, 8);
    h.writeUInt32LE(0, 10); h.writeUInt32LE(crc, 14); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(nameBuf.length, 26); h.writeUInt16LE(0, 28);
    local.push(h, nameBuf, data);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(0, 10);
    c.writeUInt32LE(0, 12); c.writeUInt32LE(crc, 16); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(nameBuf.length, 28);
    c.writeUInt32LE(offset, 42);
    central.push(c, nameBuf);
    offset += 30 + nameBuf.length + data.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, cd, end]);
}

export function zipDocuments(req, ids) {
  if (!Array.isArray(ids) || !ids.length) throw badRequest('Select documents.', { ids: 'Required' });
  if (ids.length > 50) throw ruleViolation('Up to 50 files can be downloaded as one ZIP.');
  const entries = []; let total = 0;
  for (const id of ids) {
    const d = get('SELECT * FROM documents WHERE id = ?', id);
    if (!d || !canSeeDocument(req, d) || !d.current_version_id) continue;
    const v = get('SELECT * FROM document_versions WHERE id = ?', d.current_version_id);
    total += v.size; if (total > 200 * 1024 * 1024) throw ruleViolation('The selection is larger than 200 MB.');
    const ext = path.extname(v.file_name) || '';
    entries.push({ name: `${d.name} ${v.version}${ext}`, data: fs.readFileSync(absPath(v.file_path)) });
    insert('document_downloads', { version_id: v.id, user_id: req.user.id, created_at: nowIso() });
  }
  if (!entries.length) throw notFound('None of the selected documents can be downloaded.');
  audit(req, 'download', 'document', ids.join(','), `Downloaded ${entries.length} documents as ZIP`);
  return zipBuffer(entries);
}

// ───────── Expiry job (WF-410, WF-411, WF-412) ─────────
/** Raise/resolve document expiry alerts and send threshold notifications. Safe to run repeatedly. */
export function runExpiryJob() {
  if (!get("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'documents'")) return { raised: 0 };
  const t = today(); const th = thresholds();
  const rows = all(`SELECT d.id, d.name, d.category_id, d.markets, v.expiry_date, d.created_by,
      EXISTS (SELECT 1 FROM document_versions nv WHERE nv.document_id = d.id AND nv.id <> v.id AND nv.status = 'pending') AS has_pending
    FROM documents d JOIN document_versions v ON v.id = d.current_version_id
    WHERE d.status = 'approved' AND v.expiry_date IS NOT NULL AND v.expiry_date <= ?`, addDays(t, th.expiring));
  const qa = all("SELECT id FROM users WHERE status = 'active' AND role IN ('zeus_qa','zeus_admin')").map(r => r.id);
  const ckc = all("SELECT id FROM users WHERE status = 'active' AND role = 'ck_compliance'").map(r => r.id);
  let raised = 0;
  const open = new Set();
  for (const r of rows) {
    const days = daysBetween(t, r.expiry_date);
    const mk = json(r.markets, null);
    const market = mk && mk.length === 1 ? mk[0] : null;
    const cert = r.category_id === 'certificates';
    if (days < 0) {
      raiseAlert({ sourceKey: `doc-expiry:${r.id}`, level: 'danger', pillar: 'compliance', title: `Document expired – ${r.name}`, detail: `Expired ${-days} days ago`, link: `/documents/${r.id}`, market, ownerSide: 'zeus' });
      notify([...qa, ...ckc, ...subscribersOf(r.id)], { type: 'document_expired', group: 'documents', priority: 'critical', title: `Document expired – ${r.name}`, link: `/documents/${r.id}`, entity: 'document', entityId: r.id, dedupeKey: `doc-expired:${r.id}:${r.expiry_date}` });
      open.add(r.id); raised++;
    } else if (days <= th.action && !r.has_pending) {
      raiseAlert({ sourceKey: `doc-expiry:${r.id}`, level: 'warning', pillar: 'compliance', title: cert ? 'Certificate expiry' : `${r.name} – expiry`, detail: `${r.name} – Expires in ${days} days`, link: `/documents/${r.id}`, market, ownerSide: 'zeus' });
      open.add(r.id); raised++;
    }
    for (const mark of [90, 60, 30, 7]) if (days <= mark && days >= 0) {
      notify([...qa, ...subscribersOf(r.id)], { type: 'document_expiring', group: 'documents', title: `${r.name} – expires in ${days} days`, link: `/documents/${r.id}`, entity: 'document', entityId: r.id, dedupeKey: `doc-exp:${r.id}:${r.expiry_date}:${mark}` });
      break;
    }
  }
  for (const a of all("SELECT source_key FROM alerts WHERE source_key LIKE 'doc-expiry:%' AND resolved_at IS NULL")) {
    const id = +a.source_key.split(':')[1];
    if (!open.has(id)) resolveAlert(a.source_key);
  }
  return { raised };
}
