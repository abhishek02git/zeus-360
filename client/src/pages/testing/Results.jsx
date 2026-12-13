// Testing & Performance — Results (spec 4.7.3, TST-020..023): filterable table, result drawer (?id=), add result.
import { useState } from 'react';
import { FlaskConical, Download } from 'lucide-react';
import { PageHeader, GlobalFilters, useFilters, Card, DataTable, Select, SearchInput, SeedNote, FilterEmpty, EmptyState, Button, drawerSteps } from '@/components/ui';
import { useApi, useListParams, useReference } from '@/lib/hooks.js';
import { download } from '@/lib/api.js';
import { useAuth } from '@/lib/auth.jsx';
import { TestTabs } from '@/components/quality/common.jsx';
import { FilteredBy } from '@/components/supply/common.jsx';
import { TestDrawer, TestForm } from '@/components/quality/testing.jsx';
import { TestingActions, FamilySelect, resultColumns } from './Overview.jsx';

export default function Results() {
  const gf = useFilters(['category', 'range']);
  const [p, set] = useListParams({ sort: 'date:desc', page: '1' });
  const ref = useReference(); const { user } = useAuth();
  const [adding, setAdding] = useState(false);
  const query = { ...gf.query, family: p.family, testType: p.testType, lab: p.lab, outcome: p.outcome, sku: p.sku, q: p.q, sort: p.sort, page: p.page, pageSize: p.pageSize };
  const q = useApi('tests', '/tests', query, { placeholderData: prev => prev });
  const canExport = ['ck_category', 'ck_compliance', 'zeus_am', 'zeus_qa', 'zeus_admin'].includes(user?.role);
  const filtered = p.family || p.testType || p.lab || p.outcome || p.sku || p.q;
  return (
    <>
      <PageHeader section="testing" title="Testing"
        filters={<GlobalFilters gf={gf} show={['category', 'range']} />} actions={<TestingActions onAdd={() => setAdding(true)} />} nav={<TestTabs />} />
      <Card>
        <div className="mb-4 flex flex-wrap items-end gap-4" role="group" aria-label="Result filters">
          <SearchInput className="w-64" value={p.q} onChange={v => set({ q: v })} placeholder="Search SKU, product or laboratory" />
          <FamilySelect className="w-48" value={p.family} onChange={v => set({ family: v })} />
          <div className="w-44"><Select label="Test type" value={p.testType} onChange={v => set({ testType: v })} placeholder="All tests" options={(ref?.testTypes || []).map(t => ({ value: t.id, label: t.name }))} /></div>
          <div className="w-36"><Select label="Laboratory" value={p.lab} onChange={v => set({ lab: v })} placeholder="All" options={[{ value: 'independent', label: 'Independent' }, { value: 'in_house', label: 'In-house' }]} /></div>
          <div className="w-36"><Select label="Result" value={p.outcome} onChange={v => set({ outcome: v })} placeholder="All" options={[{ value: 'pass', label: 'Pass' }, { value: 'fail', label: 'Fail' }, { value: 'info', label: 'Information only' }, { value: 'due', label: 'Due ≤ 90 days' }]} /></div>
          {canExport && <Button className="ml-auto" variant="secondary" size="sm" icon={Download} onClick={() => download('/tests', { ...query, page: undefined, format: 'xlsx' })}>Export</Button>}
        </div>
        <FilteredBy items={[{ key: 'sku', label: 'Product', value: p.sku }]} onRemove={k => set({ [k]: undefined })} />
        <DataTable data={q.data} loading={q.isLoading} error={q.error} onRetry={q.refetch} sort={p.sort} onSort={s => set({ sort: s })}
          onPage={n => set({ page: String(n) })} onPageSize={n => set({ pageSize: String(n) })} onRow={r => set({ id: String(r.id), page: p.page })} selectedKey={Number(p.id)}
          empty={filtered ? <FilterEmpty onReset={() => set({ family: undefined, testType: undefined, lab: undefined, outcome: undefined, sku: undefined, q: undefined })} /> : <EmptyState compact title="No test results in this period" />}
          columns={[...resultColumns(true), { key: 'report', label: 'Report', render: r => r.documentId
            ? <button type="button" className="text-blue-600 hover:underline" onClick={e => { e.stopPropagation(); download(`/documents/${r.documentId}/download`); }}>PDF</button> : <span className="text-ink-500">–</span> }]} />
      </Card>
      <SeedNote />
      {p.id && <TestDrawer id={p.id} onClose={() => set({ id: undefined, page: p.page })} steps={drawerSteps(q.data, p.id, r => r.id, v => set({ id: String(v), page: p.page }))} />}
      {adding && <TestForm onClose={() => setAdding(false)} onSaved={r => set({ id: String(r.id) })} />}
    </>
  );
}
