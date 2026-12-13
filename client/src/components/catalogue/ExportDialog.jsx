// CAT-060..063: Export Catalogue dialog — scope, format, content groups.
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { FileSpreadsheet, FileText, Printer } from 'lucide-react';
import { Modal, Button, Checkbox, cx, useToast } from '@/components/ui';
import { api, download } from '@/lib/api.js';
import { useAuth } from '@/lib/auth.jsx';

const FORMATS = [
  { value: 'xlsx', label: 'Excel (.xlsx)', icon: FileSpreadsheet },
  { value: 'csv', label: 'CSV', icon: FileText },
  { value: 'pdf', label: 'PDF (print)', icon: Printer },
];

/**
 * filters: current page filters (q, zone, category, material, status, market, favourites).
 * product: selected product { sku, name } (detail page) — enables "Selected product only".
 */
export function ExportDialog({ open, onClose, filters = {}, product }) {
  const { can } = useAuth(); const toast = useToast();
  const commercial = can('commercial.view');
  const [scope, setScope] = useState('filters');
  const [format, setFormat] = useState('xlsx');
  const [content, setContent] = useState(['specs', 'logistics', 'compliance']);
  const [busy, setBusy] = useState(false);
  const clean = Object.fromEntries(Object.entries(filters).filter(([, v]) => v));
  const counts = useQuery({ queryKey: ['catalogue-export-counts', clean], queryFn: () => api('/catalogue/export/counts', { query: clean }), enabled: open });
  useEffect(() => { if (open) { setScope('filters'); setBusy(false); } }, [open]);

  const toggle = k => setContent(c => (c.includes(k) ? c.filter(x => x !== k) : [...c, k]));
  const n = counts.data;
  const scopes = [
    { value: 'filters', label: `Current filters${n ? ` (${n.filters} products)` : ''}` },
    product && { value: 'product', label: `Selected product only (${product.name})` },
    { value: 'favourites', label: `Favourites${n ? ` (${n.favourites})` : ''}`, disabled: n && !n.favourites },
    { value: 'all', label: `Whole catalogue${n ? ` (${n.all})` : ''}` },
  ].filter(Boolean);
  const groups = [
    { value: 'specs', label: 'Specifications' }, { value: 'logistics', label: 'Logistics' }, { value: 'compliance', label: 'Compliance and sustainability' },
    commercial && { value: 'pricing', label: 'Pricing' },
  ].filter(Boolean);

  const query = { scope, format: format === 'pdf' ? 'html' : format, content: content.join(','), sku: scope === 'product' ? product?.sku : undefined, ...(scope === 'filters' ? clean : {}) };

  const go = async () => {
    if (!content.length) { toast('Choose at least one content group.', 'warning'); return; }
    setBusy(true);
    try {
      if (format === 'pdf') {
        // WF-804: open the print layout in a new tab; it calls window.print() once loaded.
        const w = window.open('', '_blank');
        const res = await api('/catalogue/export', { query, raw: true });
        const html = await res.text();
        const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
        if (w) w.location.href = url; else window.location.href = url;
        toast(`Catalogue print view opened (${res.headers.get('x-row-count') || ''} products)`);
      } else {
        await download('/catalogue/export', query);
        const count = scope === 'product' ? 1 : scope === 'favourites' ? n?.favourites : scope === 'all' ? n?.all : n?.filters;
        toast(`Catalogue exported${count != null ? ` (${count} products)` : ''}`);
      }
      onClose();
    } catch (e) {
      toast(`${e.message}${e.requestId ? ` (ref ${e.requestId})` : ''}`, 'error');
    } finally { setBusy(false); }
  };

  return (
    <Modal open={open} onClose={onClose} title="Export Catalogue" width={640} footer={<>
      <Button variant="tertiary" onClick={onClose}>Cancel</Button>
      <Button icon={format === 'pdf' ? Printer : FileSpreadsheet} loading={busy} onClick={go}>Export</Button></>}>
      <fieldset>
        <legend className="label">Scope</legend>
        <div className="space-y-2">
          {scopes.map(s => (
            <label key={s.value} className={cx('flex cursor-pointer items-center gap-2 text-body text-ink-900', s.disabled && 'cursor-not-allowed opacity-50')}>
              <input type="radio" name="scope" className="h-4 w-4 accent-blue-600" checked={scope === s.value} disabled={s.disabled} onChange={() => setScope(s.value)} />{s.label}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className="mt-5">
        <legend className="label">Format</legend>
        <div className="grid grid-cols-3 gap-2" role="radiogroup">
          {FORMATS.map(f => (
            <button key={f.value} type="button" role="radio" aria-checked={format === f.value} onClick={() => setFormat(f.value)}
              className={cx('flex h-10 items-center justify-center rounded-md border text-body font-medium transition-colors',
                format === f.value ? 'border-blue-600 bg-blue-50 text-ink-900' : 'border-line bg-surface text-ink-700 hover:bg-canvas')}>
              {f.label}
            </button>
          ))}
        </div>
        {format === 'pdf' && <p className="mt-2 text-small text-ink-500">A print view opens in a new tab. Choose “Save as PDF” in the print window.</p>}
      </fieldset>
      <fieldset className="mt-5">
        <legend className="label">Content</legend>
        <div className="grid grid-cols-2 gap-2">
          {groups.map(g => <Checkbox key={g.value} label={g.label} checked={content.includes(g.value)} onChange={() => toggle(g.value)} />)}
        </div>
        <p className="mt-3 text-small text-ink-500">Missing values are shown as “To confirm”; provisional values are marked “(provisional)”. The export contains only what you may see{commercial ? '' : ' — pricing is not included for your role'}.</p>
      </fieldset>
    </Modal>
  );
}
