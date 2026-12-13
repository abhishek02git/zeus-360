// Upload Document modal (spec 4.14.4, DOC-030..039), and "Upload new version" mode when `document` is given.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { CloudUpload, X, CircleCheck, OctagonAlert, TriangleAlert } from 'lucide-react';
import { Modal, Button, Field, Input, Select, Checkbox, TextArea, Chip, FileTypeIcon, useToast, cx } from '@/components/ui';
import { useApi, useReference } from '@/lib/hooks.js';
import { api } from '@/lib/api.js';
import { bytes } from '@/lib/format.js';
import { linkTo } from '@/lib/links.js';

const ACCEPT = '.pdf,.docx,.xlsx,.csv,.png,.jpg,.jpeg,.webp';
const MAX = 50 * 1024 * 1024;

function nextMinor(v) {
  const m = /^v?(\d+)\.(\d+)$/.exec(String(v || '').trim());
  return m ? `v${m[1]}.${+m[2] + 1}` : 'v1.1';
}

export default function UploadModal({ open, onClose, document: doc, defaults = {}, onDone }) {
  const opts = useApi(['documents', 'upload-options'], '/documents/upload-options', undefined, { enabled: open });
  const ref = useReference();
  const qc = useQueryClient();
  const toast = useToast();
  const o = opts.data;
  const today = o?.asAt || ref?.asAt;
  const fileRef = useRef(null);
  const [files, setFiles] = useState([]);
  const [names, setNames] = useState({});
  const [f, setF] = useState({});
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [skuQuery, setSkuQuery] = useState('');
  const [drag, setDrag] = useState(false);
  const versionMode = !!doc;

  useEffect(() => {
    if (!open) return;
    setFiles([]); setNames({}); setErrors({}); setResult(null); setSkuQuery('');
    setF(versionMode
      ? { version: nextMinor(doc.version), issueDate: '', expiryDate: '', noExpiry: false, changeNote: '', approveNow: false }
      : { categoryId: defaults.categoryId || '', typeId: '', productSkus: defaults.productSkus || [], scope: 'products', markets: [], version: 'v1.0',
        issueDate: '', expiryDate: '', noExpiry: false, issuingBody: '', referenceNo: '', tags: '', visibility: 'all', approveNow: false, confirmDuplicates: false });
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (k, v) => setF(x => ({ ...x, [k]: v }));
  const types = useMemo(() => (o?.types || []).filter(t => versionMode ? t.id === doc.typeId : t.categoryId === f.categoryId), [o, f.categoryId, versionMode, doc]);
  const type = versionMode ? { ...(o?.types || []).find(t => t.id === doc.typeId), expires: doc.type?.expires, productLevel: doc.type?.productLevel } : types.find(t => t.id === f.typeId);
  const canApproveNow = !!(versionMode ? o?.types?.find(t => t.id === doc.typeId)?.canApprove : type?.canApprove);

  const addFiles = list => {
    const arr = [...list];
    setFiles(prev => versionMode ? arr.slice(0, 1) : [...prev, ...arr].slice(0, 20));
  };
  const removeFile = i => setFiles(prev => prev.filter((_, j) => j !== i));

  const validate = () => {
    const e = {};
    if (!files.length) e.files = 'Add at least one file.';
    if (files.some(x => x.size > MAX)) e.files = 'Files can be up to 50 MB each.';
    if (!versionMode) {
      if (!f.categoryId) e.categoryId = 'Choose a category.';
      if (!f.typeId) e.typeId = 'Choose a document type.';
      if (type?.productLevel && f.scope === 'products' && !f.productSkus.length) e.productSkus = 'Choose the products, or "Applies to all products".';
    } else {
      if (!String(f.version || '').trim()) e.version = 'Enter the version.';
      if (!String(f.changeNote || '').trim()) e.changeNote = 'Describe what changed.';
    }
    if (!f.issueDate) e.issueDate = 'Enter the issue date.';
    else if (today && f.issueDate > today) e.issueDate = 'Cannot be in the future.';
    if (f.expiryDate && f.issueDate && f.expiryDate <= f.issueDate) e.expiryDate = 'Must be after the issue date.';
    if (type?.expires && !f.expiryDate && !f.noExpiry) e.expiryDate = 'This type expires: enter a date or tick "does not expire".';
    setErrors(e);
    return !Object.keys(e).length;
  };

  const submit = async () => {
    if (!validate()) return;
    setBusy(true);
    try {
      if (versionMode) {
        const fd = new FormData();
        fd.append('file', files[0]);
        for (const k of ['version', 'issueDate', 'expiryDate', 'changeNote']) fd.append(k, f[k] || '');
        fd.append('noExpiry', f.noExpiry ? '1' : '0'); fd.append('approveNow', f.approveNow ? '1' : '0');
        await api(`/documents/${doc.id}/versions`, { method: 'POST', body: fd });
        toast(f.approveNow ? `Version ${f.version} approved and now current.` : `Version ${f.version} uploaded — awaiting approval.`);
        qc.invalidateQueries({ queryKey: ['documents'] });
        onDone?.(); onClose();
        return;
      }
      const fd = new FormData();
      files.forEach(x => fd.append('files', x));
      const meta = {
        categoryId: f.categoryId, typeId: f.typeId, version: f.version, issueDate: f.issueDate, expiryDate: f.expiryDate || null, noExpiry: f.noExpiry,
        productSkus: f.scope === 'products' ? f.productSkus : [], allProducts: f.scope === 'all', notProductSpecific: f.scope === 'none',
        markets: f.markets, issuingBody: f.issuingBody || null, referenceNo: f.referenceNo || null,
        tags: f.tags ? f.tags.split(',').map(s => s.trim()).filter(Boolean) : [], visibility: f.visibility, approveNow: f.approveNow,
        confirmDuplicates: f.confirmDuplicates, names: Object.fromEntries(files.map((x, i) => [i, names[i] ?? x.name.replace(/\.[^.]+$/, '')])),
      };
      fd.append('meta', JSON.stringify(meta));
      const r = await api('/documents', { method: 'POST', body: fd });
      setResult(r);
      qc.invalidateQueries({ queryKey: ['documents'] });
      if (r.created.length && !r.failed.length && !r.duplicates.length) {
        toast(`${r.created.length} document${r.created.length > 1 ? 's' : ''} uploaded${f.approveNow ? ' and approved' : ' — awaiting approval'}.`);
        onDone?.(r); onClose();
      }
    } catch (e) {
      setErrors({ ...(e.fields || {}), _: e.message });
    } finally { setBusy(false); }
  };

  const products = (o?.products || []).filter(p => !f.productSkus?.includes(p.sku) && (!skuQuery || `${p.sku} ${p.name}`.toLowerCase().includes(skuQuery.toLowerCase()))).slice(0, 8);
  const title = versionMode ? `Upload new version — ${doc.name}` : 'Upload documents';

  return (
    <Modal open={open} onClose={onClose} title={title} width={880} footer={<>
      <Button variant="tertiary" onClick={onClose}>Cancel</Button>
      <Button icon={CloudUpload} loading={busy} onClick={submit} disabled={!o}>{versionMode ? 'Upload version' : `Upload${files.length > 1 ? ` ${files.length} files` : ''}`}</Button>
    </>}>
      {errors._ && <p className="mb-4 flex items-center gap-2 rounded-md bg-danger-bg px-3 py-2 text-small text-danger-fg" role="alert"><OctagonAlert size={16} />{errors._}</p>}
      {result && (result.failed.length > 0 || result.duplicates.length > 0) && (
        <div className="mb-4 space-y-2 rounded-md border border-line p-3 text-small" role="status">
          {result.created.map(c => <p key={c.id} className="flex items-center gap-2 text-success-fg"><CircleCheck size={16} />Uploaded: <Link className="underline" to={linkTo.document(c.id)}>{c.name}</Link></p>)}
          {result.failed.map((x, i) => <p key={i} className="flex items-center gap-2 text-danger-fg"><OctagonAlert size={16} />{x.fileName}: {x.message}</p>)}
          {result.duplicates.map((x, i) => (
            <p key={i} className="flex items-center gap-2 text-warning-fg"><TriangleAlert size={16} />
              {x.fileName}: this file is already in the document centre as “<Link className="underline" to={linkTo.document(x.documentId)}>{x.name}</Link>” {x.version}.</p>))}
          {result.duplicates.length > 0 && <Checkbox checked={f.confirmDuplicates} onChange={v => set('confirmDuplicates', v)} label="Upload the duplicate files anyway" />}
          {result.created.length > 0 && <p className="text-ink-500">Files already uploaded are not sent again — remove them before retrying.</p>}
        </div>
      )}

      {/* DOC-030 drop zone */}
      <div
        onDragOver={e => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
        onDrop={e => { e.preventDefault(); setDrag(false); addFiles(e.dataTransfer.files); }}
        className={cx('flex flex-col items-center justify-center rounded-lg border border-dashed px-4 py-5 text-center', drag ? 'border-blue-500 bg-blue-50' : 'border-line bg-surface', errors.files && 'border-danger-solid')}>
        
        <p className="text-body text-ink-900">Drag {versionMode ? 'the file' : 'files'} here, or <button type="button" className="font-semibold text-blue-600 hover:underline" onClick={() => fileRef.current?.click()}>browse</button></p>
        <p className="text-caption text-ink-500">PDF, DOCX, XLSX, CSV, PNG, JPEG, WebP · up to 50 MB each{versionMode ? '' : ' · up to 20 files'}</p>
        <input ref={fileRef} type="file" className="sr-only" accept={ACCEPT} multiple={!versionMode} onChange={e => { addFiles(e.target.files); e.target.value = ''; }} aria-label="Choose files" />
      </div>
      {errors.files && <p className="mt-1 text-small text-danger-fg" role="alert">{errors.files}</p>}
      {files.length > 0 && (
        <ul className="mt-3 divide-y divide-line-soft rounded-md border border-line">
          {files.map((x, i) => (
            <li key={i} className="flex items-center gap-3 px-3 py-2">
              <FileTypeIcon name={x.name} mime={x.type} />
              {versionMode ? <span className="flex-1 truncate text-body">{x.name}</span> : (
                <Input aria-label={`Document name for ${x.name}`} className="h-8 flex-1" value={names[i] ?? x.name.replace(/\.[^.]+$/, '')} onChange={e => setNames(n => ({ ...n, [i]: e.target.value }))} />)}
              <span className={cx('text-caption', x.size > MAX ? 'text-danger-fg' : 'text-ink-500')}>{bytes(x.size)}</span>
              <button type="button" onClick={() => removeFile(i)} aria-label={`Remove ${x.name}`} className="rounded p-1 text-ink-500 hover:bg-canvas-alt"><X size={16} /></button>
            </li>))}
        </ul>
      )}

      <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
        {!versionMode && <>
          <Field label="Category" required error={errors.categoryId}>
            <Select value={f.categoryId} onChange={v => { set('categoryId', v); set('typeId', ''); }} placeholder="Choose…" options={(o?.categories || []).map(c => ({ value: c.id, label: c.name }))} aria-label="Category" />
          </Field>
          <Field label="Document type" required error={errors.typeId}>
            <Select value={f.typeId} onChange={v => set('typeId', v)} placeholder={f.categoryId ? 'Choose…' : 'Choose a category first'} disabled={!f.categoryId}
              options={types.map(t => ({ value: t.id, label: t.name }))} aria-label="Document type" />
          </Field>
          <Field label="Products" required={type?.productLevel} error={errors.productSkus} className="md:col-span-2">
            <div className="mb-2 flex flex-wrap gap-4">
              {[['products', 'Selected products'], ['all', 'Applies to all products'], ['none', 'Not product-specific']].map(([v, l]) => (
                <label key={v} className="inline-flex items-center gap-2 text-body"><input type="radio" name="scope" className="accent-blue-600" checked={f.scope === v} onChange={() => set('scope', v)} />{l}</label>))}
            </div>
            {f.scope === 'products' && <>
              <div className="mb-2 flex flex-wrap gap-1.5">{f.productSkus.map(s => <Chip key={s} onRemove={() => set('productSkus', f.productSkus.filter(x => x !== s))}>{s}</Chip>)}</div>
              <Input placeholder="Search SKU or product name…" value={skuQuery} onChange={e => setSkuQuery(e.target.value)} aria-label="Search products" />
              {skuQuery && (
                <ul className="mt-1 max-h-48 overflow-y-auto rounded-md border border-line bg-surface shadow-raised">
                  {products.map(p => <li key={p.sku}><button type="button" className="w-full px-3 py-1.5 text-left text-body hover:bg-blue-50" onClick={() => { set('productSkus', [...f.productSkus, p.sku]); setSkuQuery(''); }}><span className="font-semibold">{p.sku}</span> – {p.name}</button></li>)}
                  {!products.length && <li className="px-3 py-1.5 text-small text-ink-500">No matching products</li>}
                </ul>)}
            </>}
          </Field>
          <Field label="Markets" help="Leave empty for all markets.">
            <div className="flex flex-wrap gap-x-4 gap-y-1">{(ref?.markets || []).map(m => (
              <Checkbox key={m.code} label={m.name} checked={(f.markets || []).includes(m.code)} onChange={on => set('markets', on ? [...(f.markets || []), m.code] : (f.markets || []).filter(x => x !== m.code))} />))}</div>
          </Field>
        </>}
        <Field label="Version" required error={errors.version} help={versionMode ? `Current version ${doc.version}` : undefined}>
          <Input value={f.version || ''} onChange={e => set('version', e.target.value)} invalid={!!errors.version} />
        </Field>
        <Field label="Issue date" required error={errors.issueDate}>
          <Input type="date" max={today} value={f.issueDate || ''} onChange={e => set('issueDate', e.target.value)} invalid={!!errors.issueDate} />
        </Field>
        <Field label="Expiry date" error={errors.expiryDate} help={type?.expires ? `This type expires${type.validityMonths ? ` (usually ${type.validityMonths} months)` : ''}.` : 'Optional.'}>
          <Input type="date" value={f.expiryDate || ''} disabled={f.noExpiry} onChange={e => set('expiryDate', e.target.value)} invalid={!!errors.expiryDate} />
          {type?.expires && <Checkbox className="mt-2" checked={f.noExpiry} onChange={v => { set('noExpiry', v); if (v) set('expiryDate', ''); }} label="This document does not expire" />}
        </Field>
        {versionMode && (
          <Field label="Change note" required error={errors.changeNote} className="md:col-span-2">
            <TextArea rows={3} value={f.changeNote} onChange={e => set('changeNote', e.target.value)} invalid={!!errors.changeNote} />
          </Field>)}
        {!versionMode && <>
          <Field label="Issuing body / laboratory"><Input value={f.issuingBody} onChange={e => set('issuingBody', e.target.value)} /></Field>
          <Field label="Reference number"><Input value={f.referenceNo} onChange={e => set('referenceNo', e.target.value)} /></Field>
          <Field label="Tags" help="Comma-separated."><Input value={f.tags} onChange={e => set('tags', e.target.value)} /></Field>
          {o?.zeus ? (
            <Field label="Visibility"><Select value={f.visibility} onChange={v => set('visibility', v)} options={[{ value: 'all', label: 'All users' }, { value: 'commercial', label: 'Commercial roles only' }, { value: 'zeus_internal', label: 'Zeus internal' }]} aria-label="Visibility" /></Field>
          ) : <p className="self-end text-small text-ink-500">Circle K uploads are visible to all users and are reviewed by Zeus before release.</p>}
        </>}
      </div>
      {canApproveNow && <Checkbox className="mt-4" checked={f.approveNow} onChange={v => set('approveNow', v)} label="Approve now (you are an approver for this document type)" />}
      {!canApproveNow && (versionMode || type) && <p className="mt-4 text-small text-ink-500">After upload the document is <strong>Pending approval</strong>; the approvers for this type are notified.</p>}
    </Modal>
  );
}
