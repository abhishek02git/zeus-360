// Renders one report section's widgets from its data (snapshot when published, live otherwise). Spec RPT-011/012.
import { Link } from 'react-router-dom';
import { cx, StatusBadge, TC, KpiTile, ChartFrame, ComboChart, C, LegendKey } from '@/components/ui';
import { num, pct, money, date, monthYear, month, signed, sentence } from '@/lib/format.js';
import { ZeusLogo, Zeus360Mark, CircleKMark } from '@/components/brand/Brand.jsx';
import { linkTo } from '@/lib/links.js';

export const RTYPE_OPTIONS = [
  { value: 'qbr', label: 'QBR pack' }, { value: 'monthly', label: 'Monthly performance pack' }, { value: 'sustainability', label: 'Sustainability report' },
  { value: 'compliance', label: 'Compliance pack' }, { value: 'epr', label: 'EPR data pack' }, { value: 'complaints', label: 'Complaints and CAPA summary' }, { value: 'adhoc', label: 'Ad hoc' },
];
export const STATUS_OPTIONS = [{ value: 'draft', label: 'Draft' }, { value: 'in_review', label: 'In review' }, { value: 'published', label: 'Published' }, { value: 'archived', label: 'Archived' }];
export const reportStatus = s => ({ in_review: { status: 'pending', label: 'In review' } }[s] || { status: s });

const fmtUnit = (v, unit) => v == null ? null : unit === '%' ? pct(v) : unit === 'EUR' ? money(v, { compact: true }) : unit === 't' ? `${num(v, 1)} t` : num(v, unit === 'count' ? 0 : 1);
/** Y range for percentage trends near 100 %: start a little below the lowest value so movement is visible. */
const pctDomain = (rows, keys) => {
  const v = rows.flatMap(r => keys.map(k => r[k])).filter(x => x != null);
  return v.length ? [Math.max(0, Math.floor(Math.min(...v) - 1)), 100] : [0, 100];
};
/** "Delivery Performance (OTIF)" → "Delivery performance (OTIF)": lower-case capitalised words after the first, keep acronyms. */
const sentenceCase = t => String(t || '').replace(/(^|\s)([A-Z])([a-z]+)/g, (m, sp, a, b, off) => off === 0 ? m : `${sp}${a.toLowerCase()}${b}`);
const RAG = { green: ['bg-success-solid', 'On target'], amber: ['bg-warning-solid', 'Close to target'], red: ['bg-danger-solid', 'Below target'] };
const NOWRAP = /^(date|due|promised|delivered|raised|closed|effective|published|expiry|launched|submittedAt|ref|marketCode|market|version|nextDue|skus|gate|status|severity|impact|result)$/;

function Table({ columns, rows, empty = 'None in this period.' }) {
  if (!rows?.length) return <p className="py-2 text-small text-ink-500">{empty}</p>;
  return (
    <div className="relative overflow-x-auto scrollbar-thin">
      <table className="w-full border-collapse text-small">
        <thead><tr className="border-b border-line">{columns.map(c => <th key={c.key} scope="col" className={cx('h-8 whitespace-nowrap px-2 text-left text-caption font-medium text-ink-500', c.right && 'text-right')}>{c.label}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => (
          <tr key={i} className="h-8 border-b border-line-soft last:border-0">
            {columns.map(c => <td key={c.key} className={cx('px-2 py-1.5 text-ink-700', c.right && 'tnum text-right', (c.right || NOWRAP.test(c.key)) && 'whitespace-nowrap')}>{c.render ? c.render(r) : <TC value={r[c.key]} />}</td>)}
          </tr>))}</tbody>
      </table>
    </div>
  );
}
/** Sorted bar list: every bar carries its label and value (no axis to read). */
function BarList({ title, rows, fmt = v => num(v), empty = 'None in this period.' }) {
  const items = (rows || []).filter(r => r.value != null).sort((a, b) => b.value - a.value);
  const max = Math.max(1, ...items.map(r => r.value));
  return (
    <div>
      <Sub>{title}</Sub>
      {!items.length ? <p className="py-2 text-small text-ink-500">{empty}</p> : (
        <ul className="space-y-2">{items.map(r => (
          <li key={r.label} className="grid grid-cols-[minmax(0,10rem)_1fr_auto] items-center gap-3 text-small">
            <span className="truncate text-ink-700" title={r.label}>{r.label}</span>
            <span className="h-2 rounded-pill bg-canvas-alt"><span className="block h-2 rounded-pill bg-blue-600" style={{ width: `${(100 * r.value) / max}%` }} /></span>
            <span className="tnum w-16 text-right text-ink-900">{fmt(r.value)}</span>
          </li>))}</ul>)}
    </div>
  );
}
const Sub = ({ children }) => <h4 className="mb-2 mt-5 text-subtitle text-ink-900 first:mt-0">{children}</h4>;
const Kpis = ({ children }) => <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">{children}</div>;
const K = props => <KpiTile className="min-h-[76px] shadow-none" {...props} />;

function Cover({ d, report }) {
  return (
    <div className="-m-6 flex min-h-[420px] flex-col justify-between rounded-lg bg-navy-900 p-10 text-white print:m-0">
      <div className="flex items-center gap-6"><ZeusLogo /><span className="h-9 w-px bg-white/30" aria-hidden /><CircleKMark /><span className="h-9 w-px bg-white/30" aria-hidden /><Zeus360Mark /></div>
      <div>
        <p className="text-small text-navy-text">{report?.rtypeLabel}</p>
        <h1 className="mt-2 text-[36px] font-semibold leading-tight tracking-tight">{report?.title}</h1>
        <p className="mt-2 text-[18px] text-navy-text">{d.periodLabel || report?.periodLabel} · {(d.markets || []).join(', ')}</p>
      </div>
      <div className="flex flex-wrap justify-between gap-4 text-small text-navy-text">
        <span>{d.preparedBy}</span>
        <span>{report?.publishedAt ? `Published ${date(report.publishedAt)}` : `Data to ${date(d.asAt)}`}</span>
      </div>
    </div>
  );
}

function ExecSummary({ d }) {
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-1 text-small text-ink-500">
        <p>Scorecard {d.comparisonLabel} ({date(d.comparisonPeriod?.from)} – {date(d.comparisonPeriod?.to)})</p>
        <p className="flex flex-wrap items-center gap-x-4" aria-label="Legend">{Object.values(RAG).map(([bg, label]) => <span key={label} className="inline-flex items-center gap-1.5"><span className={cx('h-2 w-2 rounded-pill', bg)} aria-hidden />{label}</span>)}</p>
      </div>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
        {(d.scorecard || []).map(k => {
          const r = RAG[k.rag];
          const good = k.delta == null ? null : (k.op === '<=' ? k.delta <= 0 : k.delta >= 0);
          return (
            <div key={k.metric} className="flex flex-col rounded-md border border-line p-3">
              <div className="flex min-h-[32px] items-start justify-between gap-2">
                <p className="text-caption font-medium text-ink-500">{sentenceCase(k.name)}</p>
                {r && <span className={cx('mt-1 h-2 w-2 shrink-0 rounded-pill', r[0])} role="img" aria-label={r[1]} title={r[1]} />}
              </div>
              <p className="kpi mt-1 text-kpi-sm text-ink-900"><TC value={fmtUnit(k.value, k.unit)} /></p>
              <div className="mt-auto pt-1 text-caption text-ink-500">
                <p>{k.changePct != null ? <><span className={good ? 'text-success-fg' : 'text-danger-fg'}>{signed(k.changePct, 1, '%')}</span> vs prev.</>
                  : k.delta != null ? (k.unit === 'EUR' ? `Prev. ${fmtUnit(k.prev, k.unit)}` : <><span className={k.delta === 0 ? 'text-ink-700' : good ? 'text-success-fg' : 'text-danger-fg'}>{signed(k.delta, k.unit === 'count' ? 0 : 1, k.unit === '%' ? 'pp' : '')}</span> vs prev.</>) : 'No comparison'}</p>
                <p className="min-h-[16px]">{k.target != null && <>Target {k.op === '<=' ? '≤' : '≥'} {fmtUnit(k.target, k.unit)}</>}</p>
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}

function Supply({ d }) {
  const k = d.kpis || {};
  const trend = (d.trend || []).map(t => ({ ...t, label: month(t.month), target: d.targets?.otif }));
  return (
    <>
      <Kpis>
        <K label="OTIF" value={pct(k.otif)} sub={`Target ≥ ${pct(d.targets?.otif)}`} />
        <K label="Stock availability" value={pct(k.availability)} sub={`Target ≥ ${pct(d.targets?.availability)}`} />
        <K label="Orders delivered" value={num(k.ordersDelivered)} sub={`${num(k.lateOrders)} late · ${num(k.shortOrders)} short`} />
        <K label="Units delivered" value={num(k.units)} sub={k.leadTimeDays != null ? `Avg lead time ${num(k.leadTimeDays, 1)} days` : null} />
      </Kpis>
      <div className="mt-4 grid grid-cols-1 gap-6 xl:grid-cols-2">
        <ChartFrame title="OTIF and availability by month" summary="Monthly OTIF and availability against target" data={trend} height={200}
          legend={<LegendKey items={[{ label: 'OTIF', color: C.c1, line: true }, { label: 'Availability', color: C.c2, line: true }, { label: 'OTIF target', color: C.neutral, dashed: true }]} />}
          columns={[{ key: 'label', label: 'Month' }, { key: 'otif', label: 'OTIF %' }, { key: 'availability', label: 'Availability %' }]}>
          <ComboChart data={trend} yFmt={v => `${v}%`} domain={pctDomain(trend, ['otif', 'availability', 'target'])} series={[{ key: 'otif', name: 'OTIF', type: 'line', color: C.c1 }, { key: 'availability', name: 'Availability', type: 'line', color: C.c2 }, { key: 'target', name: 'Target', type: 'line', color: C.neutral, dashed: true }]} height={200} />
        </ChartFrame>
        <div>
          <Sub>Stock by market (cases, current)</Sub>
          <Table rows={d.stock} columns={[{ key: 'market', label: 'Market' }, { key: 'cases', label: 'Cases', right: true, render: r => num(r.cases) }, { key: 'weeksCover', label: 'Weeks cover', right: true, render: r => <TC value={num(r.weeksCover, 1)} /> }]} empty="No stock records." />
        </div>
      </div>
      <Sub>Late or short orders</Sub>
      <Table rows={d.exceptions} columns={[{ key: 'ref', label: 'Order' }, { key: 'marketCode', label: 'Market' }, { key: 'wholesaler', label: 'Wholesaler' },
        { key: 'promised', label: 'Promised', render: r => date(r.promised) }, { key: 'delivered', label: 'Delivered', render: r => date(r.delivered) },
        { key: 'issue', label: 'Issue', render: r => [r.onTime === 0 && 'Late', r.inFull === 0 && 'Short'].filter(Boolean).join(' & ') }, { key: 'reason', label: 'Reason' }]} empty="No late or short orders in this period." />
    </>
  );
}

function Quality({ d }) {
  const k = d.kpis || {};
  const trend = (d.trend || []).map(t => ({ ...t, label: month(t.month), target: d.target }));
  return (
    <>
      <Kpis>
        <K label="Quality acceptance" value={pct(k.acceptance, 2)} sub={`Target ≥ ${pct(d.target)}`} />
        <K label="Average defect rate" value={k.defectPpm != null ? `${num(k.defectPpm)} ppm` : null} sub="Limit ≤ 250 ppm" />
        <K label="Batches produced" value={num(k.batches)} sub={`${num(k.onHold)} on hold · ${num(k.rejected)} rejected`} />
        <K label="Test pass rate" value={pct(k.testPassRate)} sub={`${num(k.testsPassed)} passed · ${num(k.testsFailed)} failed`} />
      </Kpis>
      <div className="mt-4 grid grid-cols-1 gap-6 xl:grid-cols-2">
        <ChartFrame title="Acceptance by month" summary="Monthly quality acceptance" data={trend} height={200}
          legend={<LegendKey items={[{ label: 'Acceptance', color: C.c2, line: true }, { label: 'Target', color: C.neutral, dashed: true }]} />} columns={[{ key: 'label', label: 'Month' }, { key: 'acceptance', label: 'Acceptance %' }, { key: 'defectPpm', label: 'Defects ppm' }]}>
          <ComboChart data={trend} yFmt={v => `${v}%`} domain={pctDomain(trend, ['acceptance', 'target'])} series={[{ key: 'acceptance', name: 'Acceptance', type: 'line', color: C.c2 }, { key: 'target', name: 'Target', type: 'line', color: C.neutral, dashed: true }]} height={200} />
        </ChartFrame>
        <BarList title="Defects by type" rows={(d.defects || []).map(x => ({ label: sentence(x.type), value: x.defects }))} empty="No defects recorded." />
      </div>
      <Sub>Audits in the period</Sub>
      <Table rows={d.audits} columns={[{ key: 'date', label: 'Date', render: r => date(r.date) }, { key: 'site', label: 'Site' }, { key: 'type', label: 'Audit' }, { key: 'auditor', label: 'Auditor' },
        { key: 'result', label: 'Result', render: r => r.result ? <StatusBadge status={r.result} /> : <TC /> }, { key: 'grade', label: 'Grade / score', render: r => r.grade || r.score || '–' },
        { key: 'f', label: 'Major / minor', right: true, render: r => `${r.majors ?? 0} / ${r.minors ?? 0}` }]} />
    </>
  );
}

function Complaints({ d }) {
  const k = d.kpis || {};
  return (
    <>
      <Kpis>
        <K label="Complaints raised" value={num(k.raised)} sub={`${num(k.closed)} closed in period`} />
        <K label="Per million units" value={num(k.perMillion, 2)} sub={`Target ≤ ${num(d.target?.perMillion, 1)}`} />
        <K label="Open at period end" value={num(k.open)} />
        <K label="Open CAPA actions" value={num(d.openCapa?.length)} sub={`${num((d.openCapa || []).filter(a => a.overdue).length)} overdue`} />
      </Kpis>
      <div className="mt-4 grid grid-cols-1 gap-6 xl:grid-cols-2">
        <div><Sub>By type</Sub><Table rows={d.byType} columns={[{ key: 'type', label: 'Type', render: r => sentence(r.type) }, { key: 'count', label: 'Count', right: true }]} /></div>
        <div><Sub>By severity</Sub><Table rows={d.bySeverity} columns={[{ key: 'severity', label: 'Severity', render: r => <StatusBadge status={r.severity} /> }, { key: 'count', label: 'Count', right: true }]} /></div>
      </div>
      <Sub>Open CAPA actions</Sub>
      <Table rows={d.openCapa} columns={[{ key: 'ref', label: 'Complaint' }, { key: 'kind', label: 'Type', render: r => sentence(r.kind) }, { key: 'description', label: 'Action' },
        { key: 'due', label: 'Due', render: r => <span className={r.overdue ? 'text-danger-fg' : ''}>{date(r.due)}</span> }, { key: 'status', label: 'Status', render: r => <StatusBadge status={r.overdue ? 'overdue' : r.status} /> }]} empty="No open CAPA actions." />
      <Sub>Closed in the period</Sub>
      <Table rows={d.closed} columns={[{ key: 'ref', label: 'Complaint' }, { key: 'type', label: 'Type', render: r => sentence(r.type) }, { key: 'severity', label: 'Severity', render: r => <StatusBadge status={r.severity} /> },
        { key: 'marketCode', label: 'Market' }, { key: 'raised', label: 'Raised', render: r => date(r.raised) }, { key: 'closed', label: 'Closed', render: r => date(r.closed) }, { key: 'rootCause', label: 'Root cause', render: r => <TC value={r.rootCause && sentence(r.rootCause)} /> }]} />
    </>
  );
}

function Compliance({ d }) {
  const k = d.kpis || {};
  return (
    <>
      <Kpis>
        <K label="Compliance coverage" value={pct(k.coveragePct)} sub={`${num(k.inPlace)} of ${num(k.required)} required documents`} />
        <K label="Regulatory updates" value={num(k.updates)} sub="Published in the period" />
        <K label="Documents expiring" value={num(k.expiring90)} sub="Within 90 days of period end" />
      </Kpis>
      <div className="mt-4">
        <Sub>Regulation status</Sub><Table rows={d.regulations} columns={[{ key: 'shortName', label: 'Regulation', render: r => <span className="whitespace-nowrap">{r.shortName}</span> }, { key: 'status', label: 'Status', render: r => <StatusBadge inline status={r.status} label={r.statusLabel || undefined} /> }, { key: 'reference', label: 'Reference', render: r => <span className="whitespace-nowrap text-ink-500">{r.reference}</span> }]} empty="No regulations recorded." />
        <Sub>Updates in the period</Sub><Table rows={d.updates} columns={[{ key: 'regulation', label: 'Regulation', render: r => <span className="whitespace-nowrap">{r.regulation}</span> }, { key: 'title', label: 'Update' }, { key: 'published', label: 'Published', render: r => date(r.published) }, { key: 'impact', label: 'Impact', render: r => <span className="text-ink-700">{sentence(r.impact)}</span> }]} />
      </div>
      <Sub>Documents expiring</Sub>
      <Table rows={d.expiring} columns={[{ key: 'name', label: 'Document', render: r => <Link className="text-blue-600 hover:text-blue-700" to={linkTo.document(r.id)}>{r.name}</Link> }, { key: 'type', label: 'Type' }, { key: 'skus', label: 'SKUs' }, { key: 'version', label: 'Version' }, { key: 'expiry', label: 'Expires', render: r => date(r.expiry) }]} empty="No documents expire within 90 days." />
    </>
  );
}

function Sustainability({ d }) {
  const k = d.kpis || {};
  const mix = (d.mix || []).map(m => ({ label: m.label, value: m.tonnes }));
  return (
    <>
      <p className="mb-3 text-small text-ink-500">Changes {d.comparisonLabel}</p>
      <Kpis>
        <K label="Packaging supplied" value={k.tonnes != null ? `${num(k.tonnes, 1)} t` : null} delta={signed(k.tonnesChangePct, 1, '%')} deltaGood={k.tonnesChangePct == null ? null : k.tonnesChangePct <= 0} />
        <K label="Packaging CO₂e" value={k.tco2e != null ? `${num(k.tco2e, 1)} t` : null} delta={signed(k.tco2eChangePct, 1, '%')} deltaGood={k.tco2eChangePct == null ? null : k.tco2eChangePct <= 0} sub={k.tco2eReduction != null ? `${num(k.tco2eReduction, 1)} t reduction` : null} />
        <K label="Material reduction" value={k.materialReduction != null ? `${num(k.materialReduction, 1)} t` : null} sub="Initiatives, annualised" />
        <K label="Recycled content" sub="Plastics" value={pct(k.recycledContent)} delta={signed(k.recycledContentDelta, 1, 'pp')} deltaGood={k.recycledContentDelta == null ? null : k.recycledContentDelta >= 0} />
        <K label="Recyclability (by weight)" value={pct(k.recyclability)} />
        <K label="Certified fibre (FSC/PEFC)" value={pct(k.certifiedFibre)} />
      </Kpis>
      <div className="mt-4 grid grid-cols-1 gap-6 xl:grid-cols-2">
        <BarList title="Material mix" rows={mix} fmt={v => `${num(v, 1)} t`} empty="No material data." />
      </div>
      <div className="mt-2"><div><Sub>Initiatives</Sub><Table rows={d.initiatives} columns={[{ key: 'title', label: 'Initiative' }, { key: 'status', label: 'Status', render: r => <StatusBadge inline status={r.status} /> }, { key: 'tonnesSaved', label: 't saved p.a.', right: true, render: r => <TC value={num(r.tonnesSaved, 1)} /> }, { key: 'tco2eSaved', label: 'tCO₂e p.a.', right: true, render: r => <TC value={num(r.tco2eSaved, 1)} /> }]} empty="No initiatives recorded." /></div>
      </div>
    </>
  );
}

function Commercial({ d }) {
  const k = d.kpis || {};
  return (
    <>
      <Kpis>
        <K label="Spend in period" value={money(k.spend, { compact: true })} delta={signed(k.spendChangePct, 1, '%')} deltaGood={k.spendChangePct == null ? null : k.spendChangePct <= 0} sub={`Same period last year ${money(k.spendPriorYear, { compact: true }) ?? '–'}`} />
        <K label="Savings delivered" value={money(k.savingsDelivered, { compact: true })} sub="Cumulative" />
        <K label="Price notices" value={num(d.notices?.length)} sub="Effective or issued in period" />
      </Kpis>
      <div className="mt-4 grid grid-cols-1 gap-6 xl:grid-cols-2">
        <BarList title="Spend by market" rows={(d.byMarket || []).map(x => ({ label: x.market, value: x.spend }))} fmt={v => money(v, { compact: true })} empty="No spend in this period." />
      </div>
      <div className="mt-2"><div><Sub>Savings</Sub><Table rows={d.savings} columns={[{ key: 'title', label: 'Saving' }, { key: 'status', label: 'Status', render: r => <StatusBadge status={r.status} /> }, { key: 'annual', label: 'Annual', right: true, render: r => money(r.annual, { compact: true }) }, { key: 'delivered', label: 'Delivered', right: true, render: r => r.delivered ? money(r.delivered, { compact: true }) : '–' }]} empty="No savings recorded." /></div>
      </div>
      <Sub>Price changes</Sub>
      <Table rows={d.notices} columns={[{ key: 'ref', label: 'Notice' }, { key: 'title', label: 'Title' }, { key: 'effective', label: 'Effective', render: r => date(r.effective) }, { key: 'status', label: 'Status', render: r => <StatusBadge status={r.status} /> }]} empty="No price changes in this period." />
    </>
  );
}

const STAGE_LABEL = { idea: 'Idea', feasibility: 'Feasibility', development: 'Development', trial: 'Sampling and trial', approval: 'Approval', launch: 'Launch', launched: 'Launched', on_hold: 'On hold', rejected: 'Rejected' };
function Innovation({ d }) {
  const k = d.kpis || {};
  const pipe = (d.pipeline || []).map(p => ({ label: STAGE_LABEL[p.stage] || p.stage, value: p.count }));
  return (
    <>
      <Kpis><K label="Active projects" value={num(k.active)} /><K label="Launched in period" value={num(k.launched)} /><K label="Decisions needed" value={num(k.decisionsNeeded)} sub="Gates awaiting Circle K" /></Kpis>
      <div className="mt-4 grid grid-cols-1 gap-6 xl:grid-cols-2">
        <div>
          <Sub>Pipeline by stage</Sub>
          <Table rows={pipe.filter(p => p.value)} columns={[{ key: 'label', label: 'Stage' }, { key: 'value', label: 'Projects', right: true }]} empty="No projects." />
        </div>
        <div>
          <Sub>Decisions needed</Sub>
          <Table rows={d.decisions} columns={[{ key: 'ref', label: 'Project', render: r => <Link className="whitespace-nowrap text-blue-600 hover:text-blue-700" to={linkTo.npd(r.ref)}>{r.ref}</Link> }, { key: 'title', label: 'Title' }, { key: 'gate', label: 'Gate' }, { key: 'submittedAt', label: 'Submitted', render: r => date(r.submittedAt) }]} empty="No gate decisions pending." />
          <Sub>Launched in the period</Sub>
          <Table rows={d.launches} columns={[{ key: 'ref', label: 'Project' }, { key: 'title', label: 'Title' }, { key: 'launched', label: 'Launched', render: r => date(r.launched) }]} />
        </div>
      </div>
    </>
  );
}

function Actions({ d }) {
  return (
    <>
      <Kpis><K label="Open actions" value={num(d.kpis?.open)} /><K label="Overdue" value={num(d.kpis?.overdue)} /><K label="Done since last review" value={num(d.kpis?.done)} /></Kpis>
      <Sub>Actions from reviews</Sub>
      <Table rows={d.items} columns={[{ key: 'action', label: 'Action' }, { key: 'raisedIn', label: 'Raised in' }, { key: 'owner', label: 'Owner', render: r => <TC value={r.owner || r.ownerText} /> },
        { key: 'due', label: 'Due', render: r => date(r.due) }, { key: 'displayStatus', label: 'Status', render: r => <StatusBadge status={r.displayStatus} /> }]} empty="No actions recorded." />
    </>
  );
}

function Appendix({ d }) {
  return <Table rows={d.definitions} columns={[{ key: 'name', label: 'KPI' }, { key: 'unit', label: 'Unit' }, { key: 'target', label: 'Target', render: r => r.target != null ? `${r.targetOp || ''} ${r.target}` : '–' }, { key: 'definition', label: 'Definition' }]} />;
}

function Epr({ d }) {
  return (
    <>
      <Sub>Schemes</Sub>
      <Table rows={d.schemes} columns={[{ key: 'market', label: 'Market' }, { key: 'scheme', label: 'Scheme' }, { key: 'registration', label: 'Registration' }, { key: 'status', label: 'Status', render: r => <StatusBadge status={r.status} /> }, { key: 'nextDue', label: 'Next report due', render: r => <TC value={date(r.nextDue)} /> }]} empty="No EPR schemes recorded." />
      <Sub>Material data {d.year}</Sub>
      <Table rows={d.data} columns={[{ key: 'marketCode', label: 'Market' }, { key: 'material', label: 'Material' }, { key: 'tonnes', label: 'Tonnes', right: true, render: r => num(r.tonnes, 2) },
        ...(d.data?.some(r => 'fee' in r) ? [{ key: 'fee', label: 'Fee', right: true, render: r => money(r.fee) }] : [])]} empty="No EPR data for this year." />
    </>
  );
}

const RENDER = { cover: Cover, exec_summary: ExecSummary, supply: Supply, quality: Quality, complaints: Complaints, compliance: Compliance,
  sustainability: Sustainability, commercial: Commercial, innovation: Innovation, actions: Actions, appendix: Appendix, epr: Epr };

export function SectionBody({ section, report }) {
  const R = RENDER[section.kind];
  if (!R) return null;
  if (!section.data || section.data.error) return <p className="text-body text-ink-500">No data for this period.</p>;
  return <R d={section.data} report={report} />;
}

export function Highlights({ items }) {
  if (!items?.length) return null;
  return (
    <ul className="mb-4 list-disc space-y-1 pl-5 text-body text-ink-900 marker:text-ink-400">
      {items.map((h, i) => <li key={i}>{h}</li>)}
    </ul>
  );
}

export const periodText = r => r.periodLabel || (r.periodFrom ? `${date(r.periodFrom)} – ${date(r.periodTo)}` : '–');
export { monthYear };
