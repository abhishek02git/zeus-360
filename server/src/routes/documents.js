// Document Centre API (spec 6.5.12). SQL lives in services/documents/*.
import { Router } from 'express';
import multer from 'multer';
import { all, get, insert, nowIso } from '../db.js';
import { today, h, paging, sortClause, list, sendExport, notFound, badRequest, forbidden, conflict } from '../lib/http.js';
import { sendStored, MAX_FILE_BYTES } from '../lib/files.js';
import { audit } from '../lib/activity.js';
import { requirePermission } from '../auth/auth.js';
import { can, ROLE_LABELS } from '../auth/permissions.js';
import * as S from '../services/documents/documents.js';
import * as W from '../services/documents/workflow.js';
import { canSeeDocument, canApproveType, levelsForRole, defaultLevel, ALL_ROLES, isZeus, CK_ROLES } from '../services/documents/access.js';

export const mountPath = '/documents';
const r = Router();
const section = requirePermission('section.documents');
const up = multer({ storage: multer.memoryStorage(), limits: { fileSize: Math.max(MAX_FILE_BYTES, 50 * 1024 * 1024), files: 20 } });
const canExport = user => user.role !== 'ck_ops';   // Document Centre: ck_ops has V without X (spec 1.6)

// Expiry job at start-up and daily (WF-410..414). Errors never stop the API.
setTimeout(() => { try { W.runExpiryJob(); } catch (e) { console.warn('document expiry job:', e.message); } }, 3000).unref?.();
setInterval(() => { try { W.runExpiryJob(); } catch (e) { console.warn('document expiry job:', e.message); } }, 24 * 3600e3).unref?.();

function load(req, id, { allowArchived = true } = {}) {
  const d = get('SELECT * FROM documents WHERE id = ?', +id);
  if (!d || !canSeeDocument(req, d) || (!allowArchived && d.status === 'archived')) throw notFound('Document not found.');
  return d;
}

r.use(section);

r.get('/overview', h(async (req, res) => res.json(S.overview(req, req.query))));
r.get('/key', h(async (req, res) => res.json(S.keyDocuments(req, req.query))));
r.get('/products', h(async (_req, res) => res.json({ items: all("SELECT sku, name, family_id AS familyId, category_id AS categoryId FROM products WHERE status <> 'discontinued' ORDER BY sku") })));
r.get('/upload-options', requirePermission('documents.upload'), h(async (req, res) => {
  const lv = levelsForRole(req.user.role);
  const types = all('SELECT * FROM doc_types ORDER BY priority');
  res.json({
    categories: all('SELECT id, name, icon FROM doc_categories ORDER BY sort').filter(c => lv[c.id] === 'upload'),
    types: types.filter(t => lv[t.category_id] === 'upload').map(t => ({ id: t.id, name: t.name, categoryId: t.category_id, expires: !!t.expires,
      validityMonths: t.validity_months, productLevel: !!t.product_level, canApprove: canApproveType(req.user, t) })),
    products: all("SELECT sku, name, family_id AS familyId FROM products WHERE status <> 'discontinued' ORDER BY sku"),
    families: all('SELECT id, name FROM families ORDER BY sort'),
    zeus: isZeus(req.user), asAt: today(),
  });
}));
r.get('/facets', h(async (req, res) => res.json(S.facets(req, req.query))));

r.get('/alerts', requirePermission('documents.alerts'), h(async (req, res) => res.json(S.alerts(req))));
r.put('/subscriptions', requirePermission('documents.alerts'), h(async (req, res) => { W.subscribe(req.user.id, req.body?.target, req.body?.targetId, true); res.status(204).end(); }));
r.delete('/subscriptions', requirePermission('documents.alerts'), h(async (req, res) => {
  const b = req.body && Object.keys(req.body).length ? req.body : req.query;
  W.subscribe(req.user.id, b.target, b.targetId, false); res.status(204).end();
}));

// ───────── Manage access (DOC-050..052) ─────────
r.get('/access', requirePermission('documents.manage_access'), h(async (req, res) => {
  const cats = all('SELECT * FROM doc_categories ORDER BY sort');
  const overrides = all('SELECT * FROM category_access');
  const matrix = [];
  for (const role of ALL_ROLES) {
    const lv = levelsForRole(role);
    for (const c of cats) {
      const approve = !CK_ROLES.includes(role) && can({ role }, 'documents.approve') && lv[c.id] !== 'none' &&
        (role === 'zeus_admin' || all('SELECT 1 AS x FROM doc_types WHERE category_id = ? AND approver = ?', c.id, role).length > 0);
      matrix.push({ categoryId: c.id, role, level: approve ? 'approve' : lv[c.id], baseLevel: lv[c.id], default: defaultLevel(role, c),
        overridden: overrides.some(o => o.category_id === c.id && o.role === role), editable: CK_ROLES.includes(role) });
    }
  }
  res.json({ categories: cats.map(c => ({ id: c.id, name: c.name, icon: c.icon, commercial: !!c.commercial })),
    roles: ALL_ROLES.map(r => ({ role: r, label: ROLE_LABELS[r], org: r.startsWith('ck_') ? 'circle_k' : 'zeus' })), matrix });
}));
r.put('/access', requirePermission('documents.manage_access'), h(async (req, res) => { W.setCategoryAccess(req, req.body || {}); res.status(204).end(); }));
r.get('/access/people', requirePermission('documents.manage_access'), h(async (req, res) => {
  const users = all("SELECT id, first_name, last_name, email, org, role, all_markets FROM users WHERE status = 'active' ORDER BY org DESC, role, last_name");
  let doc = null; if (req.query.documentId) doc = get('SELECT * FROM documents WHERE id = ?', +req.query.documentId);
  const out = users.filter(u => {
    const lv = levelsForRole(u.role);
    if (req.query.categoryId) return lv[req.query.categoryId] && lv[req.query.categoryId] !== 'none';
    if (doc) {
      const fake = { user: u, scope: u.all_markets ? all('SELECT code FROM markets').map(m => m.code) : all('SELECT market_code AS code FROM user_markets WHERE user_id = ?', u.id).map(m => m.code), query: {} };
      return canSeeDocument(fake, doc);
    }
    return false;
  }).map(u => ({ id: u.id, name: `${u.first_name} ${u.last_name}`, email: u.email, org: u.org, role: u.role, roleLabel: ROLE_LABELS[u.role] }));
  res.json({ items: out });
}));

// ───────── Register ─────────
r.get('/', h(async (req, res) => {
  const pg = paging(req.query);
  const order = sortClause(req.query, S.SORTS, 'dv.issue_date DESC');
  if (req.query.format) {
    if (!canExport(req.user)) throw forbidden('You cannot export from the Document Centre.');
    const { items } = S.browse(req, req.query, { order });
    audit(req, 'export', 'document', null, `Exported ${items.length} documents`);
    return sendExport(res, req.query.format, 'zeus360-documents', [
      { key: 'id', label: 'ID' }, { key: 'name', label: 'Document name' }, { key: 'skusText', label: 'Products' }, { key: 'categoryName', label: 'Category' },
      { key: 'typeName', label: 'Document type' }, { key: 'version', label: 'Version' }, { key: 'issueDate', label: 'Issue date' }, { key: 'expiryDate', label: 'Expiry date' },
      { key: 'displayStatus', label: 'Status' }, { key: 'uploadedBy', label: 'Uploaded by' },
    ], items.map(i => ({ ...i, skusText: i.skus.join(', ') })));
  }
  const { total, items } = S.browse(req, req.query, { limit: pg.limit, offset: pg.offset, order });
  res.json(list(items, total, pg, { canExport: canExport(req.user) }));
}));

r.post('/', requirePermission('documents.upload'), up.array('files', 20), h(async (req, res) => {
  let meta = req.body?.meta;
  if (typeof meta === 'string') { try { meta = JSON.parse(meta); } catch { throw badRequest('The upload details could not be read.'); } }
  meta = meta || {};
  if (req.body?.approveNow !== undefined) meta.approveNow = ['1', 'true', true].includes(req.body.approveNow);
  const out = W.upload(req, req.files || [], meta);
  const cte = S.baseCte(req);
  const created = out.created.length ? all(`${cte.sql} SELECT * FROM dv WHERE dv.id IN (${out.created.map(() => '?').join(',')})`, ...cte.params, ...out.created).map(S.summary) : [];
  res.status(created.length ? 201 : 200).json({ created, failed: out.failed, duplicates: out.duplicates });
}));

r.post('/zip', h(async (req, res) => {
  if (!canExport(req.user)) throw forbidden('You cannot download several documents at once.');
  const buf = W.zipDocuments(req, (req.body?.ids || []).map(Number));
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', `attachment; filename="zeus360-documents-${nowIso().slice(0, 10)}.zip"`);
  res.send(buf);
}));

r.get('/:id', h(async (req, res) => res.json(S.detail(req, load(req, req.params.id)))));

r.patch('/:id', requirePermission('documents.approve'), h(async (req, res) => {
  const d = load(req, req.params.id);
  W.patchProperties(req, d, req.body || {});
  res.json(S.detail(req, load(req, d.id)));
}));

r.put('/:id/visibility', requirePermission('documents.manage_access'), h(async (req, res) => {
  const d = load(req, req.params.id);
  W.setVisibility(req, d, req.body || {});
  res.json(S.detail(req, load(req, d.id)));
}));

r.post('/:id/versions', requirePermission('documents.upload'), up.single('file'), h(async (req, res) => {
  const d = load(req, req.params.id, { allowArchived: false });
  const b = req.body || {};
  W.newVersion(req, d, req.file, { version: b.version, issueDate: b.issueDate, expiryDate: b.expiryDate || null, noExpiry: ['1', 'true'].includes(b.noExpiry),
    changeNote: b.changeNote, approveNow: ['1', 'true'].includes(b.approveNow) });
  res.status(201).json(S.detail(req, load(req, d.id)));
}));

r.post('/:id/transitions', h(async (req, res) => {
  const d = load(req, req.params.id);
  const { to, comment, versionId, force, restore } = req.body || {};
  if (to === 'approved' && (restore || d.status === 'archived')) W.restore(req, d, comment);
  else if (to === 'approved') W.approve(req, d, versionId, comment);
  else if (to === 'rejected') W.reject(req, d, versionId, comment);
  else if (to === 'archived') W.archive(req, d, comment, !!force);
  else throw conflict(`Cannot move a document to "${to}".`, 'invalid_transition');
  res.json(S.detail(req, load(req, d.id)));
}));

/** HTTP header-safe file name (sendStored writes it raw; non-ASCII such as an en dash would throw). */
const asciiName = n => String(n).replace(/[\u2013\u2014]/g, '-').normalize('NFKD').replace(/[^\x20-\x7E]/g, '').replace(/\s+/g, ' ').trim() || 'document';

function versionFor(req, d) {
  const v = req.query.version
    ? get('SELECT * FROM document_versions WHERE document_id = ? AND (id = ? OR version = ?)', d.id, +req.query.version || -1, String(req.query.version))
    : get('SELECT * FROM document_versions WHERE id = ?', d.current_version_id);
  if (!v) throw notFound('Version not found.');
  if (!isZeus(req.user) && !['approved', 'superseded'].includes(v.status) && v.uploaded_by !== req.user.id) throw notFound('Version not found.');
  return v;
}

r.get('/:id/download', h(async (req, res) => {
  const d = load(req, req.params.id);
  const v = versionFor(req, d);
  insert('document_downloads', { version_id: v.id, user_id: req.user.id, created_at: nowIso() });
  audit(req, 'download', 'document', d.id, `Downloaded "${d.name}" ${v.version}`);
  const ext = (v.file_name.match(/\.[^.]+$/) || [''])[0];
  sendStored(res, { file_path: v.file_path, file_name: asciiName(`${d.name} ${v.version}${ext}`), mime: v.mime }, false);
}));

r.get('/:id/preview', h(async (req, res) => {
  const d = load(req, req.params.id);
  const v = versionFor(req, d);
  if (!/^(application\/pdf|image\/(png|jpeg|webp))$/.test(v.mime)) throw badRequest('Preview is available for PDF and image files only.');
  sendStored(res, { file_path: v.file_path, file_name: asciiName(v.file_name), mime: v.mime }, true);
}));

export default r;
