// Home dashboard cards (spec 4.2 HOME-005..011), design rules v2: no decorative icons, colour only for status.
// Each card renders its own error (HOME-021).
import { Link } from 'react-router-dom';
import { Card, SectionHeader, TextLink, EmptyState, NotFiltered, StatusBadge, FileTypeIcon, cx, TC, Skeleton } from '@/components/ui';
import { download } from '@/lib/api.js';
import { num, money, date } from '@/lib/format.js';
import { linkTo } from '@/lib/links.js';

/** Card body or its own error state. */
export function Part({ data, loading, children, rows = 4 }) {
  if (loading) return <div className="space-y-2">{Array.from({ length: rows }).map((_, i) => <Skeleton key={i} className="h-5 w-full" />)}</div>;
  if (!data) return null;
  if (data.error) return <p className="py-4 text-small text-danger-fg" role="alert">{data.error.message}</p>;
  return children(data);
}

const DOT = { danger: 'bg-danger-solid', warning: 'bg-warning-solid', info: 'bg-info-solid', ok: 'bg-success-solid' };
export const Dot = ({ level, label }) => <span className={cx('inline-block h-2 w-2 shrink-0 rounded-pill', DOT[level] || DOT.info)} role="img" aria-label={label || level} />;

// ───────── Alerts (HOME-005) ─────────
// Titles arrive as "<kind> – <item>"; show the item first, then kind · detail, wrapping rather than truncating.
export function splitAlert(a) {
  const t = String(a.title || ''); const i = t.indexOf(' – ');
  if (i < 0) return { head: t, sub: a.detail };
  return { head: t.slice(i + 3), sub: [t.slice(0, i), a.detail].filter(Boolean).join(' · ') };
}
export function AlertRow({ a, meta }) {
  const { head, sub } = splitAlert(a);
  const inner = (
    <>
      <span className="pt-[7px]"><Dot level={a.level} label={{ danger: 'Action needed', warning: 'Warning', info: 'Information' }[a.level]} /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-body text-ink-900">{head}</span>
        {sub && <span className="block text-small text-ink-500">{sub}</span>}
      </span>
      {meta && <span className="shrink-0 whitespace-nowrap text-right text-small text-ink-500">{meta}</span>}
    </>
  );
  const cls = 'flex items-start gap-3 py-2';
  return a.link ? <Link to={a.link} className={cx(cls, 'hover:bg-canvas')}>{inner}</Link> : <div className={cls}>{inner}</div>;
}
export function AlertsCard({ q, d }) {
  const al = d?.alerts;
  return (
    <Card className="h-full">
      <SectionHeader title={<>Alerts {al && !al.error && <span className="ml-1 font-normal text-ink-500">{num(al.total)}</span>}</>}
        link={al?.total > 3 ? '/notifications?tab=alerts' : undefined} linkLabel="All alerts" />
      <Part data={al} loading={q.isLoading} rows={3}>{x => x.items.length
        ? <div className="divide-y divide-line-soft">{x.items.map(a => <AlertRow key={a.id} a={a} />)}</div>
        : <p className="py-4 text-small text-ink-500">No open alerts.</p>}</Part>
    </Card>
  );
}

// ───────── Supply chain stages (HOME-003) ─────────
// Plain counts; a status dot only where the stage has an open alert (its title on hover).
export function StagesTable({ nodes, query = '' }) {
  return (
    <table className="w-full text-body">
      <tbody>{nodes.map(n => {
        const alert = n.status === 'danger' || n.status === 'warning';
        return (
          <tr key={n.node} className="h-10 border-b border-line-soft last:border-0">
            <td className="whitespace-nowrap pr-2"><Link to={`${n.url}${query ? (n.url.includes('?') ? '&' : '?') + query : ''}`} className="text-ink-900 hover:text-blue-600">{n.label}</Link></td>
            <td className="tnum whitespace-nowrap text-right text-ink-700">{n.countLabel}</td>
            <td className="w-5 pl-3 text-right">{alert && <span title={n.alertTitle}><Dot level={n.status} label={n.alertTitle} /></span>}</td>
          </tr>);
      })}</tbody>
    </table>
  );
}

// ───────── Product performance (HOME-006) ─────────
const SHORT_TEST = { 'Leakage (static & dynamic)': 'Leakage', 'Cup strength (compression)': 'Cup strength' };
export function PerformanceCard({ q, d, notFiltered }) {
  const p = d?.performance;
  return (
    <Card className="h-full">
      <SectionHeader title="Performance tests" sub={p?.product ? (p.product.tileLabel || p.product.name) : undefined}
        link={p?.family ? `/testing?family=${p.family}` : undefined} linkLabel="Test results" />
      {notFiltered && <NotFiltered by={notFiltered} />}
      <Part data={p} loading={q.isLoading} rows={5}>{x => !x.product || !x.results.length ? <p className="py-4 text-small text-ink-500">No test results yet.</p> : (
        <>
          <table className="w-full text-body">
            <thead><tr className="border-b border-line text-small text-ink-500">
              <th scope="col" className="py-1.5 text-left font-medium">Test</th>
              <th scope="col" className="py-1.5 pl-3 text-right font-medium">Result</th>
              <th scope="col" className="py-1.5 pl-3 text-right font-medium">Condition</th>
            </tr></thead>
            <tbody>{x.results.map(r => {
              const raw = /^(pass|fail)$/i.test(r.value || '') ? '' : String(r.value || '');
              const [val, cond] = raw.includes(' at ') ? raw.split(' at ') : [raw, ''];
              const fail = /fail/i.test(r.outcome || '');
              return (
                <tr key={r.testId} className="border-b border-line-soft last:border-0">
                  <td className="whitespace-nowrap py-1.5 text-ink-700" title={r.spec ? `Specification ${r.spec}` : undefined}>{SHORT_TEST[r.name] || r.name}</td>
                  <td className={cx('tnum whitespace-nowrap py-1.5 pl-3 text-right', fail ? 'font-medium text-danger-fg' : 'text-ink-900')}>{val || (fail ? 'Fail' : 'Pass')}</td>
                  <td className="tnum whitespace-nowrap py-1.5 pl-3 text-right text-ink-500">{cond || '–'}</td>
                </tr>);
            })}</tbody></table>
          <p className="mt-2 text-small text-ink-500">{x.results[0]?.independent ? 'Independent laboratory' : 'Zeus laboratory'}, {date(x.testedOn)}</p>
        </>
      )}</Part>
    </Card>
  );
}

// ───────── Sustainability (HOME-007) ─────────
const SUS_LABEL = { material: 'Material reduction', recycled: 'Recycled content', fibre: 'Certified fibre', recyclability: 'Recyclable' };
export function SustainabilityCard({ q, d }) {
  const s = d?.sustainability;
  return (
    <Card className="h-full">
      <SectionHeader title="Sustainability" link="/sustainability" linkLabel="Details" />
      <Part data={s} loading={q.isLoading}>{x => (
        <>
          <p className="text-small text-ink-500">Packaging CO₂e vs prior year</p>
          <p className="kpi mt-0.5 text-kpi text-ink-900">{x.ring.formatted ?? '–'}</p>
          <div className="mt-2 h-1.5 w-full rounded-pill bg-line-soft" role="progressbar" aria-valuenow={Math.round((x.ring.fill || 0) * 100)} aria-valuemin={0} aria-valuemax={100} aria-label="Progress to target">
            <div className="h-full rounded-pill bg-ink-500" style={{ width: `${(x.ring.fill || 0) * 100}%` }} /></div>
          <p className="mt-1 text-small text-ink-500">Target {x.ring.targetFormatted}</p>
          <table className="mt-3 w-full text-body"><tbody>{x.rows.map(r => (
            <tr key={r.key} className="h-9 border-b border-line-soft last:border-0"><td className="whitespace-nowrap pr-3 text-ink-700" title={r.label}>{SUS_LABEL[r.key] || r.label}</td><td className="tnum whitespace-nowrap text-right text-ink-900"><TC value={r.value} /></td></tr>))}</tbody></table>
        </>
      )}</Part>
    </Card>
  );
}

// ───────── Regulatory (HOME-008) ─────────
const REG_TONE = s => (/compliant|registered|current|reporting/i.test(s) ? 'success' : /action|non|overdue|fail/i.test(s) ? 'danger' : 'warning');
export function RegulatoryCard({ q, d, notFiltered }) {
  return (
    <Card className="h-full">
      <SectionHeader title="Regulatory compliance" link="/compliance" linkLabel="Compliance" />
      {notFiltered && <NotFiltered by={notFiltered} />}
      <Part data={d?.regulatory} loading={q.isLoading} rows={5}>{rows => !rows.length ? <p className="py-4 text-small text-ink-500">No regulations tracked yet.</p> : (
        <table className="w-full table-fixed text-body"><tbody>{rows.slice(0, 6).map(r => (
          <tr key={r.code} className="border-b border-line-soft last:border-0">
            <td className="w-[38%] truncate py-1.5 pr-2"><Link to={r.url} className="text-ink-900 hover:text-blue-600" title={r.reference}>{r.label || r.code}</Link></td>
            <td className="py-1.5 text-left"><StatusBadge inline tone={REG_TONE(`${r.status} ${r.statusLabel}`)} label={r.statusLabel} /></td>
          </tr>))}</tbody></table>
      )}</Part>
    </Card>
  );
}

// ───────── Featured products (HOME-009) ─────────
export function QuickViewCard({ q, d, commercial }) {
  return (
    <Card className="h-full">
      <SectionHeader title="Featured products" link="/catalogue/products" linkLabel="Catalogue" />
      <Part data={d?.quickView} loading={q.isLoading}>{rows => (
        <table className="w-full text-body">
          <thead><tr className="border-b border-line text-small text-ink-500">
            {['SKU', 'Description', commercial ? 'Price / case' : 'Case qty'].map((h, i) =>
              <th key={h} scope="col" className={cx('whitespace-nowrap py-1.5 font-medium', i >= 2 ? 'text-right' : 'text-left')}>{h}</th>)}
          </tr></thead>
          <tbody>{rows.map(p => (
            <tr key={p.sku} className="border-b border-line-soft last:border-0">
              <td className="whitespace-nowrap py-1.5 pr-2"><Link to={linkTo.product(p.sku)} className="text-ink-900 hover:text-blue-600">{p.sku}</Link></td>
              <td className="w-full max-w-0 py-1.5 pr-3 text-ink-700" title={`${p.name}${p.size ? `, ${p.size}` : ''} · ${p.material} · ${num(p.caseQty)} per case, ${num(p.palletCases)} cases per pallet`}><span className="line-clamp-2 leading-5">{p.name}</span></td>
              <td className="tnum whitespace-nowrap py-1.5 text-right">{commercial ? <TC value={p.price ? money(p.price) : null} /> : num(p.caseQty)}</td>
            </tr>))}</tbody>
        </table>
      )}</Part>
    </Card>
  );
}

// ───────── Key documents (HOME-011) ─────────
export function KeyDocumentsCard({ q, d, notFiltered }) {
  return (
    <Card className="h-full">
      <SectionHeader title="Documents" link="/documents" linkLabel="All documents" />
      {notFiltered && <NotFiltered by={notFiltered} />}
      <Part data={d?.keyDocuments} loading={q.isLoading} rows={5}>{rows => !rows.length ? <p className="py-4 text-small text-ink-500">No pinned documents.</p> : (
        <ul>{rows.map(r => (
          <li key={r.id} className="grid grid-cols-[16px_minmax(0,1fr)_auto] items-start gap-3 border-b border-line-soft py-2 last:border-0">
            <span className="pt-0.5"><FileTypeIcon mime={r.mime} size={16} /></span>
            <Link to={r.url} className="line-clamp-2 text-body leading-5 text-ink-900 hover:text-blue-600" title={r.label}>{r.label}</Link>
            <span className="w-[60px] text-right">{r.documentId && <button type="button" onClick={() => download(`/documents/${r.documentId}/download`)} className="text-small leading-5 text-blue-600 hover:underline" aria-label={`Download ${r.label}`}>Download</button>}</span>
          </li>))}</ul>
      )}</Part>
    </Card>
  );
}

// ───────── My work (HOME-023, Zeus roles) ─────────
export function MyWork({ items }) {
  if (!items?.length || items.error) return null;
  return (
    <Card className="mb-5" padded={false}>
      <div className="grid grid-cols-2 divide-x divide-line-soft md:grid-cols-5">
        {items.map(i => (
          <Link key={i.key} to={i.url} className="px-4 py-3 hover:bg-canvas">
            <span className={cx('block text-kpi-sm tnum', i.count ? 'text-ink-900' : 'text-ink-500')}>{num(i.count)}</span>
            <span className="block text-small text-ink-500">{i.label}</span>
          </Link>
        ))}
      </div>
    </Card>
  );
}
export { EmptyState, TextLink };
