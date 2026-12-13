// Test Matrix (spec 4.7.2, TST-010..013): products × required tests, keyboard grid, collapsible family groups, Excel export.
import { Link } from 'react-router-dom';
import { useRef, useState, Fragment } from 'react';
import { FlaskConical, ChevronDown, ChevronRight, Download } from 'lucide-react';
import { PageHeader, GlobalFilters, useFilters, Card, Async, Select, Button, SeedNote, EmptyState, cx } from '@/components/ui';
import { linkTo } from '@/lib/links.js';
import { useApi, useParam, useReference } from '@/lib/hooks.js';
import { download } from '@/lib/api.js';
import { useAuth } from '@/lib/auth.jsx';
import { date } from '@/lib/format.js';
import { TestTabs } from '@/components/quality/common.jsx';

const SHORT = { 'heat-retention': 'Heat retention', 'external-temp': 'External temp.', 'lid-retention': 'Lid retention', leakage: 'Leakage', compression: 'Compression',
  'migration-overall': 'Migration', 'grease-resistance': 'Grease', cobb: 'Cobb60', 'seam-strength': 'Seam', sensory: 'Odour / taint', splinter: 'Splinters' };
const TONE = { fail: 'font-medium text-danger-fg', overdue: 'font-medium text-danger-fg', never: 'font-medium text-danger-fg', due: 'font-medium text-warning-fg' };
const LEGEND = [['pass', 'Pass', 'text-ink-700'], ['due', 'Due ≤ 90 days', 'font-medium text-warning-fg'], ['overdue', 'Overdue', 'font-medium text-danger-fg'],
  ['fail', 'Fail', 'font-medium text-danger-fg'], ['never', 'Never tested', 'font-medium text-danger-fg']];
const cellText = c => c.state === 'never' ? 'Not tested' : c.state === 'due' || c.state === 'overdue' ? date(c.due)?.replace(/ \d{4}$/, '') : c.result ?? '–';
import { TestDrawer, TestForm } from '@/components/quality/testing.jsx';
import { TestingActions, FamilySelect } from './Overview.jsx';

export default function Matrix() {
  const gf = useFilters(['category']);
  const [family, setFamily] = useParam('family', '');
  const [testType, setTestType] = useParam('testType', '');
  const [id, setId] = useParam('id', '');
  const [adding, setAdding] = useState(false);
  const [collapsed, setCollapsed] = useState({});
  const ref = useReference(); const { user } = useAuth();
  const query = { category: gf.query.category, family: family || undefined, testType: testType || undefined };
  const q = useApi('test-matrix', '/testing/matrix', query);
  const canExport = ['ck_category', 'ck_compliance', 'zeus_am', 'zeus_qa', 'zeus_admin'].includes(user?.role);
  const gridRef = useRef(null);

  // Arrow-key navigation across cells (role="grid", TST-011)
  const onKey = e => {
    const cell = e.target.closest('[data-r]'); if (!cell) return;
    let r = +cell.dataset.r, c = +cell.dataset.c;
    const moves = { ArrowRight: [0, 1], ArrowLeft: [0, -1], ArrowDown: [1, 0], ArrowUp: [-1, 0] };
    if (!moves[e.key]) return;
    e.preventDefault();
    r += moves[e.key][0]; c += moves[e.key][1];
    gridRef.current?.querySelector(`[data-r="${r}"][data-c="${c}"]`)?.focus();
  };

  return (
    <>
      <PageHeader section="testing" title="Testing"
        filters={<GlobalFilters gf={gf} show={['category']} extra={<>
          <FamilySelect value={family} onChange={setFamily} />
          <div className="w-52"><Select label="Test type" value={testType} onChange={setTestType} placeholder="All tests" options={(ref?.testTypes || []).map(t => ({ value: t.id, label: t.name }))} /></div>
        </>} />}
        actions={<TestingActions onAdd={() => setAdding(true)} />} nav={<TestTabs />} />
      <Card>
        <Async q={q}>{m => {
          if (!m.groups.length) return <EmptyState title="No products for these filters" />;
          let r = 0;
          const counts = m.counts || {};
          return (
            <>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                <ul className="flex flex-wrap items-center gap-x-5 gap-y-1 text-small" aria-label="Legend">
                  {LEGEND.map(([k, label, cls]) => <li key={k} className="whitespace-nowrap"><span className={cls}>{label}</span> <span className="tnum text-ink-500">{counts[k] || 0}</span></li>)}
                  <li className="whitespace-nowrap"><span className="text-ink-400">n/a</span> <span className="text-ink-500">not required</span></li>
                </ul>
                {canExport && <Button variant="secondary" size="sm" icon={Download} onClick={() => download('/testing/matrix', { ...query, format: 'xlsx' })}>Export</Button>}
              </div>
              <div className="max-h-[70vh] overflow-auto scrollbar-thin rounded-md border border-line">
                <table role="grid" ref={gridRef} onKeyDown={onKey} style={{ width: 160 + m.testTypes.length * 108, minWidth: '100%' }} className="table-fixed border-collapse text-body" aria-label="Test matrix: products by required test">
                  <thead className="sticky top-0 z-[2] bg-canvas">
                    <tr>
                      <th scope="col" style={{ width: 160 }} className="sticky left-0 z-[3] border-b border-line bg-canvas px-3 py-2 text-left text-caption font-medium text-ink-500">Product</th>
                      {m.testTypes.map(t => <th key={t.id} scope="col" title={t.name} className="whitespace-nowrap border-b border-line px-2 py-2 text-right text-caption font-medium text-ink-500">{SHORT[t.id] || t.name}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {m.groups.map(g => {
                      const closed = collapsed[g.familyId];
                      return (
                        <Fragment key={g.familyId}>
                          <tr className="bg-canvas">
                            <th colSpan={m.testTypes.length + 1} scope="rowgroup" className="px-3 py-1.5 text-left"><span className="sticky left-3">
                              <button type="button" aria-expanded={!closed} onClick={() => setCollapsed(x => ({ ...x, [g.familyId]: !closed }))}
                                className="inline-flex items-center gap-1.5 text-small font-semibold text-ink-900 hover:text-blue-600">
                                {closed ? <ChevronRight size={16} aria-hidden /> : <ChevronDown size={16} aria-hidden />}{g.family}<span className="font-normal text-ink-500">{g.rows.length}</span>
                              </button></span>
                            </th>
                          </tr>
                          {!closed && g.rows.map(row => {
                            const ri = r++;
                            return (
                              <tr key={row.sku} className="border-b border-line-soft">
                                <th scope="row" title={row.name} className="sticky left-0 z-[1] whitespace-nowrap bg-surface px-3 py-2 text-left text-body font-medium"><Link to={linkTo.product(row.sku)} className="text-blue-600 hover:underline">{row.sku}</Link></th>
                                {m.testTypes.map((t, ci) => {
                                  const c = row.cells[t.id];
                                  if (!c) return <td key={t.id} role="gridcell" className="px-3 py-2 text-right text-small text-ink-400" aria-label={`${row.sku} ${t.name}: not required`}>n/a</td>;
                                  const tip = [`${t.name}: ${c.result ?? 'Not tested'}`, c.spec && `Specification ${c.spec}`, c.date && `Tested ${date(c.date)}`, c.lab, c.due && `Next due ${date(c.due)}`].filter(Boolean).join(' · ');
                                  return (
                                    <td key={t.id} role="gridcell" className="px-1 py-1 text-right">
                                      <button type="button" data-r={ri} data-c={ci} tabIndex={ri === 0 && ci === 0 ? 0 : -1} title={tip} aria-label={`${row.sku} ${t.name}: ${c.label}. ${tip}`}
                                        onClick={() => c.testId && setId(String(c.testId))}
                                        className={cx('tnum whitespace-nowrap rounded px-2 py-1 text-small focus-visible:shadow-focus', TONE[c.state] || 'text-ink-700', c.testId ? 'hover:bg-canvas' : 'cursor-default')}>
                                        {cellText(c)}
                                      </button>
                                    </td>
                                  );
                                })}
                              </tr>
                            );
                          })}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <p className="mt-2 text-caption text-ink-500">Latest result per required test; due and overdue cells show the due date. Retest every 12 months (migration tests 36 months).</p>
            </>
          );
        }}</Async>
      </Card>
      <SeedNote />
      {id && <TestDrawer id={id} onClose={() => setId('')} />}
      {adding && <TestForm onClose={() => setAdding(false)} />}
    </>
  );
}
