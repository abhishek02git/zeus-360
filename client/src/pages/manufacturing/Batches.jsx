// Batches register (spec 4.6.4, MFG-030): filters, sort, export, add batch for quality.edit (?new=1).
import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Factory, Plus, Download } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import {
  PageHeader, GlobalFilters, useFilters, Card, DataTable, Select, SearchInput, Modal, Button, EmptyState, FilterEmpty, SeedNote, useToast,
} from '@/components/ui';
import { useApi, useListParams, useReference } from '@/lib/hooks.js';
import { api, download } from '@/lib/api.js';
import { useAuth } from '@/lib/auth.jsx';
import { num, date } from '@/lib/format.js';
import { MfgTabs, ResultBadge } from '@/components/quality/common.jsx';
import { FilteredBy } from '@/components/supply/common.jsx';
import { linkTo } from '@/lib/links.js';
import { siteParts } from '@/components/quality/fields.jsx';
import { FInput, FSelect } from '@/components/quality/form.jsx';
import { AddRecordMenu } from './Overview.jsx';

export const DEFECT_TYPES = [
  { value: 'print', label: 'Print / registration' }, { value: 'dimensional', label: 'Dimensional' }, { value: 'seam', label: 'Seam / seal' },
  { value: 'contamination', label: 'Contamination / foreign matter' }, { value: 'count', label: 'Count / packing' }, { value: 'damage', label: 'Damage' }, { value: 'other', label: 'Other' },
];
const RESULTS = [{ value: 'released', label: 'Released' }, { value: 'on_hold', label: 'On hold' }, { value: 'rejected', label: 'Rejected' }];

export default function Batches() {
  const gf = useFilters(['market', 'category', 'range']);
  const [p, set] = useListParams({ sort: 'produced:desc', page: '1' });
  const ref = useReference(); const { can, user } = useAuth();
  const navigate = useNavigate();
  const sites = (ref?.sites || []).filter(s => s.kind === 'manufacturing');
  const query = { ...gf.query, site: p.site, sku: p.sku, result: p.result, defectType: p.defectType, q: p.q, sort: p.sort, page: p.page, pageSize: p.pageSize };
  const q = useApi('batches', '/batches', query, { placeholderData: prev => prev });
  const [adding, setAdding] = useState(false);
  useEffect(() => { if (p.new === '1') { setAdding(true); set({ new: undefined }); } }, [p.new]); // eslint-disable-line react-hooks/exhaustive-deps
  const canExport = ['ck_category', 'ck_compliance', 'zeus_am', 'zeus_qa', 'zeus_admin'].includes(user?.role);
  const filtered = p.site || p.sku || p.result || p.defectType || p.q;

  return (
    <>
      <PageHeader section="manufacturing" title="Manufacturing and QC"
        filters={<GlobalFilters gf={gf} show={['market', 'category', 'range']} />}
        actions={<>{can('quality.edit') && <Button variant="secondary" icon={Plus} onClick={() => setAdding(true)}>Add batch</Button>}<AddRecordMenu /></>} nav={<MfgTabs />} />
      <Card>
        <div className="mb-4 flex flex-wrap items-end gap-4" role="group" aria-label="Batch filters">
          <SearchInput className="w-80" value={p.q} onChange={v => set({ q: v })} placeholder="Search batch code, SKU or product" />
          <div className="w-56"><Select label="Site" value={p.site} onChange={v => set({ site: v })} placeholder="All sites" options={sites.map(s => ({ value: String(s.id), label: s.name }))} /></div>
          <div className="w-40"><Select label="Result" value={RESULTS.some(r => r.value === p.result) ? p.result : ''} onChange={v => set({ result: v })} placeholder="All results" options={RESULTS} /></div>
          <div className="w-52"><Select label="Defect type" value={p.defectType} onChange={v => set({ defectType: v })} placeholder="All defect types" options={DEFECT_TYPES} /></div>
          {canExport && <Button className="ml-auto" variant="secondary" size="sm" icon={Download} onClick={() => download('/batches', { ...query, page: undefined, format: 'xlsx' })}>Export</Button>}
        </div>
        <FilteredBy items={[{ key: 'site', label: 'Site', value: p.site && (sites.find(s => String(s.id) === String(p.site))?.name || p.site) },
          { key: 'sku', label: 'Product', value: p.sku },
          { key: 'result', label: 'Result', value: p.result && p.result.split(',').map(r => RESULTS.find(x => x.value === r)?.label || r).join(' or ') },
          { key: 'defectType', label: 'Defect type', value: p.defectType && (DEFECT_TYPES.find(d => d.value === p.defectType)?.label || p.defectType) }]}
          onRemove={k => set({ [k]: undefined })} onClear={() => set({ site: undefined, sku: undefined, result: undefined, defectType: undefined })} />
        <DataTable data={q.data} loading={q.isLoading} error={q.error} onRetry={q.refetch} sort={p.sort} onSort={s => set({ sort: s })}
          onPage={n => set({ page: String(n) })} onPageSize={n => set({ pageSize: String(n) })}
          rowTo={r => linkTo.batch(r.batch)}
          empty={filtered ? <FilterEmpty onReset={() => set({ site: undefined, sku: undefined, result: undefined, defectType: undefined, q: undefined })} /> : <EmptyState compact title="No batches in this period" />}
          columns={[
            { key: 'batch', label: 'Batch', sortable: true },
            { key: 'sku', label: 'SKU', sortable: true, render: r => <Link to={linkTo.product(r.sku)} className="hover:text-blue-600 hover:underline">{r.sku}</Link> },
            { key: 'productName', label: 'Product', render: r => <span className="block max-w-[200px] truncate" title={r.productName}>{r.productName}</span> },
            !p.site && { key: 'site', label: 'Site', sortable: true, render: r => <span title={r.site}>{siteParts(r.site).short}</span> },
            { key: 'produced', label: 'Produced', sortable: true, render: r => date(r.produced) },
            { key: 'qtyCases', label: 'Cases', sortable: true, align: 'right', render: r => <span className="tnum">{num(r.qtyCases)}</span> },
            { key: 'inspected', label: 'Inspected', align: 'right', render: r => <span className="tnum">{num(r.inspected) ?? '–'}</span> },
            { key: 'defectsPpm', label: 'Defect ppm', sortable: true, align: 'right', render: r => <span className="tnum">{num(r.defectsPpm) ?? '–'}</span> },
            { key: 'result', label: 'Result', sortable: true, render: r => r.result === 'released' ? <span className="text-ink-500">Released</span> : <ResultBadge status={r.result} /> },
            { key: 'coa', label: 'CoA', render: r => r.coaDocumentId ? <button type="button" className="text-blue-600 hover:underline" onClick={e => { e.stopPropagation(); download(`/documents/${r.coaDocumentId}/download`); }}>PDF</button> : <span className="text-ink-500">–</span> },
          ].filter(Boolean)} />
      </Card>
      <SeedNote />
      {adding && <BatchForm onClose={() => setAdding(false)} onSaved={b => navigate(linkTo.batch(b.batch))} />}
    </>
  );
}

export function BatchForm({ batch, onClose, onSaved }) {
  const opts = useApi('complaint-form-options', '/complaints/form-options');
  const [f, setF] = useState({ batch: batch?.batch || '', sku: batch?.sku || '', produced: batch?.produced || '', qtyCases: batch?.qtyCases ?? '', line: batch?.line || '', shift: batch?.shift || '',
    materialLot: batch?.trace?.rawMaterial?.lot || '', materialSupplier: batch?.trace?.rawMaterial?.supplier || '', materialClaim: batch?.trace?.rawMaterial?.claim || '',
    inspected: batch?.inspected ?? '', defects: batch?.defects ?? '', defectType: batch?.defectType || '', aql: batch?.aql || 'AQL 0.65 / II', result: batch?.result || 'released', resultReason: '' });
  const [err, setErr] = useState({}); const [busy, setBusy] = useState(false);
  const qc = useQueryClient(); const toast = useToast();
  const s = k => v => setF(x => ({ ...x, [k]: v?.target ? v.target.value : v }));
  const n = v => v === '' || v == null ? null : Number(v);
  const save = async () => {
    const e = {};
    if (!batch) { if (!f.batch.trim()) e.batch = 'Required'; if (!f.sku) e.sku = 'Required'; if (!f.produced) e.produced = 'Required'; }
    if (f.result !== 'released' && !f.resultReason.trim() && f.result !== batch?.result) e.resultReason = 'Give a reason';
    if (batch && batch.result !== 'released' && f.result !== batch.result && !f.resultReason.trim()) e.resultReason = 'Give a reason to change the result';
    setErr(e); if (Object.keys(e).length) return;
    setBusy(true);
    try {
      const body = { line: f.line || null, shift: f.shift || null, materialLot: f.materialLot || null, materialSupplier: f.materialSupplier || null, materialClaim: f.materialClaim || null,
        inspected: n(f.inspected), defects: n(f.defects), defectType: f.defectType || null, aql: f.aql || null, result: f.result, resultReason: f.resultReason || null,
        ...(batch ? {} : { batch: f.batch.trim(), sku: f.sku, produced: f.produced, qtyCases: n(f.qtyCases) ?? 0 }) };
      const b = await api(batch ? `/batches/${encodeURIComponent(batch.batch)}` : '/batches', { method: batch ? 'PATCH' : 'POST', body });
      qc.invalidateQueries({ queryKey: ['batches'] }); qc.invalidateQueries({ queryKey: ['batch'] }); qc.invalidateQueries({ queryKey: ['mfg-overview'] });
      toast(batch ? 'Batch updated' : 'Batch added'); onSaved?.(b); onClose();
    } catch (x) { setErr(x.fields || {}); toast(x.message, 'error'); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title={batch ? `Update batch ${batch.batch}` : 'Add batch'} width={880} footer={<><Button variant="tertiary" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={save}>Save batch</Button></>}>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {!batch && <>
          <FInput label="Batch / lot code" required error={err.batch} value={f.batch} onChange={s('batch')} maxLength={40} />
          <FSelect label="Product" required error={err.sku} value={f.sku} onChange={s('sku')} placeholder="Choose a product" options={(opts.data?.products || []).map(p => ({ value: p.sku, label: `${p.sku} · ${p.name}` }))} />
          <FInput label="Production date" required type="date" error={err.produced} value={f.produced} onChange={s('produced')} />
          <FInput label="Quantity (cases)" type="number" min={0} value={f.qtyCases} onChange={s('qtyCases')} />
        </>}
        <FInput label="Line" value={f.line} onChange={s('line')} />
        <FInput label="Shift" value={f.shift} onChange={s('shift')} />
        <FInput label="Material supplier" value={f.materialSupplier} onChange={s('materialSupplier')} />
        <FInput label="Material lot" value={f.materialLot} onChange={s('materialLot')} />
        <FInput label="FSC / PEFC claim" value={f.materialClaim} onChange={s('materialClaim')} />
        <FInput label="Units inspected" type="number" min={0} value={f.inspected} onChange={s('inspected')} />
        <FInput label="Defects found" type="number" min={0} value={f.defects} onChange={s('defects')} />
        <FSelect label="Main defect type" value={f.defectType} onChange={s('defectType')} placeholder="None" options={DEFECT_TYPES} />
        <FInput label="AQL applied" value={f.aql} onChange={s('aql')} />
        <FSelect label="Result" value={f.result} onChange={s('result')} options={RESULTS} />
        <FInput label="Reason" className="md:col-span-2" error={err.resultReason} value={f.resultReason} onChange={s('resultReason')} help="Required for On hold, Rejected, or releasing a held batch" />
      </div>
    </Modal>
  );
}
