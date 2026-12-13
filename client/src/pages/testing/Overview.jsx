// Testing & Performance — Overview (spec 4.7.1, TST-001..006).
import { Link } from 'react-router-dom';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FlaskConical, Plus, MessageCircleQuestion } from 'lucide-react';
import {
  PageHeader, GlobalFilters, useFilters, Grid, Col, Card, SectionHeader, Async, DataTable, Select, Button, SeedNote, EmptyState, TextLink, cx,
} from '@/components/ui';
import { linkTo } from '@/lib/links.js';
import { useApi, useReference, useParam } from '@/lib/hooks.js';
import { useAuth } from '@/lib/auth.jsx';
import { date, num } from '@/lib/format.js';
import { TestTabs, ApiKpiRow } from '@/components/quality/common.jsx';
import { HeatCurve, TestDrawer, TestForm, OutcomeBadge } from '@/components/quality/testing.jsx';

export function TestingActions({ onAdd }) {
  const { can } = useAuth();
  return <>
    <Button variant="secondary" icon={MessageCircleQuestion} to={`/enquiries/new?category=quality&subject=${encodeURIComponent('Test request')}`}>Request a test</Button>
    {can('quality.edit') && <Button icon={Plus} onClick={onAdd}>Add test result</Button>}
  </>;
}
export function FamilySelect({ value, onChange, label = 'Product family', placeholder = 'All families', families, className = 'w-52', inline = false }) {
  const ref = useReference();
  const list = families || (ref?.families || []).filter(f => f.id !== 'gloves-ppe');
  if (inline) return <Select aria-label={label} className="h-8 w-auto min-w-[150px] text-small" value={value} onChange={onChange} placeholder={placeholder} options={list.map(f => ({ value: f.id, label: f.name }))} />;
  return <div className={className}><Select label={label} value={value} onChange={onChange} placeholder={placeholder} options={list.map(f => ({ value: f.id, label: f.name }))} /></div>;
}

export default function Overview() {
  const gf = useFilters(['category', 'range']);
  const [family, setFamily] = useParam('family', '');
  const [featured, setFeatured] = useParam('featured', '');
  const [id, setId] = useParam('id', '');
  const [adding, setAdding] = useState(false);
  const q = useApi('testing-overview', '/testing/overview', { ...gf.query, family: family || undefined, featured: featured || undefined });
  const navigate = useNavigate();

  return (
    <>
      <PageHeader section="testing" title="Testing"
        filters={<GlobalFilters gf={gf} show={['category', 'range']} extra={<FamilySelect inline value={family} onChange={setFamily} />} />}
        actions={<TestingActions onAdd={() => setAdding(true)} />} nav={<TestTabs />} />
      <Async q={q}>{d => (
        <div className="space-y-4">
          <ApiKpiRow kpis={d.kpis} links={{
            tests_completed: '/testing/results', pass_rate: '/testing/results?outcome=fail', independent: '/testing/results?lab=independent',
            covered: `/testing/matrix${family ? `?family=${family}` : ''}`, due: '/testing/results?outcome=due', retests: '/testing/results?outcome=fail',
          }} />

          <Grid>
            <Col span={5}>
              <Card className="h-full">
                <SectionHeader title="Product performance"
                  actions={<div className="w-44"><Select aria-label="Featured family" value={d.featured.familyId} onChange={setFeatured} options={d.families.map(f => ({ value: f.id, label: f.name }))} /></div>} />
                {d.featured.product ? (
                  <div>
                    <p className="text-small text-ink-500">{d.featured.product.sku} · {d.featured.product.name}{d.featured.product.pair?.length ? ` · with ${d.featured.product.pair.map(p => p.sku).join(', ')}` : ''}</p>
                    <p className="mb-2 text-caption text-ink-500">{d.featured.lab}</p>
                    <ul className="divide-y divide-line-soft">
                      {d.featured.rows.map(r => (
                        <li key={r.id}>
                          <button type="button" onClick={() => setId(String(r.id))} className="flex w-full items-start gap-3 py-2 text-left hover:bg-canvas">
                            <span className="line-clamp-2 min-w-0 flex-1 text-body text-ink-700" title={r.testName}>{r.testName}{r.testTypeId === 'heat-retention' ? ' (20 min)' : r.testTypeId === 'external-temp' ? ' (5 min)' : ''}</span>
                            <span className={cx('tnum whitespace-nowrap text-body font-medium', r.outcome === 'fail' ? 'text-danger-fg' : 'text-ink-900')}>{r.result}</span>
                            <span className="line-clamp-2 w-40 shrink-0 pt-0.5 text-right text-caption leading-tight text-ink-500" title={r.spec ? `Specification ${r.spec}` : undefined}>{r.spec}</span>
                          </button>
                        </li>))}
                    </ul>
                    {d.featured.document ? <TextLink className="mt-3" to={linkTo.document(d.featured.document.id)}>View full test report</TextLink>
                      : d.featured.rows[0] && <button type="button" className="mt-3 text-small font-medium text-blue-600 hover:underline" onClick={() => setId(String(d.featured.rows[0].id))}>View test details</button>}
                  </div>) : <EmptyState compact title="No performance tests for this family" />}
              </Card>
            </Col>
            <Col span={7}>
              <Card className="h-full">
                {d.curve ? <HeatCurve curve={d.curve} title={`Heat retention curve – ${d.curve.product.sku}`} height={250} />
                  : <><SectionHeader title="Latest results for this family" />
                    <DataTable compact data={d.featured.rows} onRow={r => setId(String(r.id))} columns={[{ key: 'testName', label: 'Test' }, { key: 'result', label: 'Result' }, { key: 'spec', label: 'Specification' }, { key: 'date', label: 'Date', render: r => date(r.date) }, { key: 'outcome', label: 'Outcome', render: r => <OutcomeBadge outcome={r.outcome} /> }]} /></>}
              </Card>
            </Col>
          </Grid>

          <Grid className="items-start">
            <Col span={6}>
              <Card>
                <SectionHeader title="Coverage by family" link="/testing/matrix" linkLabel="View matrix" />
                <DataTable compact stickyFirst={false} data={d.coverage} rowKey={r => r.familyId} rowTo={r => `/testing/matrix?family=${r.familyId}`} columns={[
                  { key: 'family', label: 'Family' },
                  { key: 'current', label: 'Current', align: 'right', render: r => <span className="tnum">{r.current}</span> },
                  { key: 'due', label: 'Due ≤ 90 d', align: 'right', render: r => <span className={cx('tnum', r.due ? 'font-medium text-warning-fg' : 'text-ink-500')}>{r.due}</span> },
                  { key: 'danger', label: 'Action', align: 'right', render: r => <span className={cx('tnum', r.danger ? 'font-medium text-danger-fg' : 'text-ink-500')}>{r.danger}</span> },
                  { key: 'total', label: 'Total', align: 'right', render: r => <span className="tnum">{r.total}</span> },
                ]} />
                <p className="mt-2 text-caption text-ink-500">Action: failed, overdue or never tested.</p>
              </Card>
            </Col>
            <Col span={6}>
              <Card>
                <SectionHeader title="Tests due" sub="Next 90 days and overdue" />
                <DataTable compact data={d.due} rowKey={r => `${r.productId}-${r.testTypeId}`} onRow={r => r.testId && setId(String(r.testId))} columns={[
                  { key: 'sku', label: 'Product', render: r => <span title={r.productName}>{r.sku}</span> },
                  { key: 'testName', label: 'Test', wrap: true, render: r => <span className="line-clamp-2 max-w-[220px]" title={r.testName}>{r.testName}</span> },
                  { key: 'dueDate', label: 'Due', render: r => <span className={cx(r.daysRemaining < 0 ? 'font-medium text-danger-fg' : r.daysRemaining <= 30 ? 'font-medium text-warning-fg' : 'text-ink-700')} title={r.daysRemaining < 0 ? `${-r.daysRemaining} days overdue` : `In ${r.daysRemaining} days`}>{date(r.dueDate)}{r.daysRemaining < 0 ? ' · overdue' : ''}</span> },
                ]} empty={<EmptyState compact title="No tests due in the next 90 days" />} />
              </Card>
            </Col>
          </Grid>

          <Card>
            <SectionHeader title="Latest results" link="/testing/results" />
            <DataTable compact data={d.latest} onRow={r => setId(String(r.id))} columns={resultColumns(false, true)} />
          </Card>
          <SeedNote />
        </div>
      )}</Async>
      {id && <TestDrawer id={id} onClose={() => setId('')} />}
      {adding && <TestForm onClose={() => setAdding(false)} onSaved={r => navigate(`/testing/results?id=${r.id}`)} />}
    </>
  );
}

/** Short method code: "Zeus TM-05: top-load compression…" → "Zeus TM-05". */
export const methodCode = m => (m || '').split(':')[0].trim() || null;

export function resultColumns(sortable = true, brief = false) {
  return [
    { key: 'date', label: 'Date', sortable, render: r => date(r.date) },
    { key: 'sku', label: 'Product', sortable, render: r => <Link to={linkTo.product(r.sku)} onClick={e => e.stopPropagation()} className="font-medium text-blue-600 hover:underline" title={r.productName}>{r.sku}</Link> },
    { key: 'test', label: 'Test', sortable, wrap: true, render: r => <span className="line-clamp-2">{r.testName}</span> },
    !brief && { key: 'method', label: 'Method', render: r => <span title={r.method}>{methodCode(r.method) || '–'}</span> },
    { key: 'value', label: 'Value', align: 'right', render: r => <span className={cx('tnum font-medium', r.outcome === 'fail' ? 'text-danger-fg' : 'text-ink-900')} title={r.outcome === 'fail' ? 'Fail' : r.outcome === 'info' ? 'Information only' : 'Pass'}>{r.value != null ? num(r.value, r.value % 1 ? 1 : 0) : (r.resultText || r.result)}</span> },
    { key: 'unit', label: 'Unit', render: r => r.value != null ? <span className="text-ink-500">{r.unit}</span> : null },
    { key: 'spec', label: 'Specification', wrap: true, render: r => r.spec ? <span className="line-clamp-2 min-w-[120px] max-w-[200px] text-ink-700" title={r.spec}>{r.spec}</span> : <span className="text-ink-500">–</span> },
    { key: 'lab', label: 'Laboratory', sortable, render: r => r.independent ? 'Independent' : 'In-house' },
  ].filter(Boolean);
}
