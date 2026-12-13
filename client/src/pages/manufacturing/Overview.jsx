// Manufacturing & QC — Overview (spec 4.6.1, MFG-001..006).
import { Link, useNavigate } from 'react-router-dom';
import { Factory, Plus } from 'lucide-react';
import {
  PageHeader, GlobalFilters, useFilters, Grid, Col, Card, SectionHeader, Async, DataTable, Select, Menu, Button, SeedNote, EmptyState,
  ChartFrame, ComboChart, LegendKey, C, TC,
} from '@/components/ui';
import { linkTo } from '@/lib/links.js';
import { useApi, useReference, useParam } from '@/lib/hooks.js';
import { useAuth } from '@/lib/auth.jsx';
import { num, pct, date } from '@/lib/format.js';
import { MfgTabs, ApiKpiRow, CertChip, ResultBadge, Country, markToDate, roundDomain, AxisUnit } from '@/components/quality/common.jsx';

export function SiteFilter({ value, onChange }) {
  const ref = useReference();
  const sites = (ref?.sites || []).filter(s => s.kind === 'manufacturing');
  return <Select aria-label="Site" className="h-8 w-auto min-w-[150px] text-small" value={value} onChange={onChange} placeholder="All sites" options={sites.map(s => ({ value: String(s.id), label: s.name }))} />;
}

export function AddRecordMenu() {
  const navigate = useNavigate();
  const { can } = useAuth();
  if (!can('quality.edit')) return null;
  return <Menu trigger={({ toggle }) => <Button icon={Plus} onClick={toggle}>Add record</Button>} items={[
    { label: 'Audit', onClick: () => navigate('/manufacturing/audits?new=1') },
    { label: 'Batch', onClick: () => navigate('/manufacturing/batches?new=1') },
  ]} />;
}

export default function Overview() {
  const gf = useFilters(['market', 'category', 'range']);
  const [site, setSite] = useParam('site', '');
  const q = useApi('mfg-overview', '/manufacturing/overview', { ...gf.query, site: site || undefined });
  const navigate = useNavigate();
  const keep = s => { const p = new URLSearchParams(); if (gf.filters.range && gf.filters.range !== '12m') p.set('range', gf.filters.range); if (site) p.set('site', site); return s + (p.toString() ? `${s.includes('?') ? '&' : '?'}${p}` : ''); };

  return (
    <>
      <PageHeader section="manufacturing" title="Manufacturing and QC"
        filters={<GlobalFilters gf={gf} show={['market', 'category', 'range']} extra={<SiteFilter value={site} onChange={setSite} />} />}
        actions={<AddRecordMenu />} nav={<MfgTabs />} />

      <Async q={q}>{d => (
        <div className="space-y-4">
          <ApiKpiRow kpis={d.kpis} links={{
            approved_sites: '#sites', quality: keep('/manufacturing/batches?result=rejected,on_hold'), batches_inspected: keep('/manufacturing/batches'),
            defect_ppm: keep('/manufacturing/batches?sort=defectsPpm:desc'), audits_passed: '/manufacturing/audits?status=completed',
          }} />

          <Card id="sites" padded={false}>
            <div className="px-5 pt-5"><SectionHeader title="Sites" /></div>
            <div className="overflow-x-auto">
              <table className="w-full text-body">
                <thead><tr className="border-y border-line bg-canvas text-left text-caption font-medium text-ink-500">
                  <th className="px-5 py-2 font-medium">Site</th><th className="px-3 py-2 font-medium">Certifications</th>
                  <th className="px-3 py-2 font-medium">Last audit</th><th className="px-3 py-2 text-right font-medium">Batches</th><th className="px-5 py-2 text-right font-medium">Acceptance</th>
                </tr></thead>
                <tbody>{d.sites.map(s => (
                  <tr key={s.id} onClick={() => navigate(linkTo.site(s.id))} className="cursor-pointer border-b border-line-soft align-top last:border-0 hover:bg-canvas">
                    <td className="px-5 py-3">
                      <Link to={linkTo.site(s.id)} onClick={e => e.stopPropagation()} className="font-medium text-blue-600 hover:underline">{s.displayName.replace(/\s*\([A-Z]{2}\)$/, '')}</Link>
                      <p className="text-caption text-ink-500">{s.city ? `${s.city}, ` : ''}{COUNTRY[s.country] || s.country}</p>
                    </td>
                    <td className="w-[40%] px-3 py-3 text-small leading-6 text-ink-700">
                      <ul className="flex flex-wrap gap-x-4">{s.certifications.map(c => (
                        <li key={c.id} className="whitespace-nowrap">{shortCert(c)}
                          {c.status !== 'current' && <span className="ml-1 text-warning-fg">(expires {date(c.expires)})</span>}</li>
                      ))}</ul>
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 text-small">
                      {s.lastAudit ? <><span className="text-ink-900">{s.lastAudit.auditType}{s.lastAudit.grade ? ` · ${s.lastAudit.grade}` : ''}</span><span className="block text-caption text-ink-500">{date(s.lastAudit.auditDate)}</span></> : <TC />}
                    </td>
                    <td className="tnum px-3 py-3 text-right text-ink-700">{num(s.batches)}</td>
                    <td className="tnum px-5 py-3 text-right font-medium text-ink-900">{s.acceptance == null ? '–' : pct(s.acceptance)}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          </Card>

          <Grid className="items-start">
            <Col span={8}>
              <Card className="h-full">
                <ChartFrame title="Defect rate" summary="Monthly defect rate in parts per million across inspected batches"
                  data={d.acceptanceTrend.filter(x => x.batches)} height={240}
                  columns={[{ key: 'label', label: 'Month' }, { key: 'ppm', label: 'Defects (ppm)', fmt: v => v == null ? '–' : num(v) }, { key: 'acceptance', label: 'Acceptance %', fmt: v => v == null ? '–' : pct(v, 2) }, { key: 'batches', label: 'Batches' }]}>
                  <AxisUnit>ppm</AxisUnit>
                  <ComboChart data={markToDate(d.acceptanceTrend)} height={220} domain={roundDomain(d.acceptanceTrend, 'ppm')} allTicks yFmt={v => num(v)} series={[{ key: 'ppm', name: 'Defects (ppm)', type: 'bar', color: C.c1 }]} />
                </ChartFrame>
              </Card>
            </Col>
            <Col span={4}>
              <Card>
                <SectionHeader title="Defects by type" sub="Batches with defects" />
                {d.defectsByType.length ? <ParetoBars rows={d.defectsByType} onPick={t => navigate(keep(`/manufacturing/batches?defectType=${t}`))} />
                  : <EmptyState compact title="No defects recorded in this period" />}
              </Card>
            </Col>
          </Grid>

          <Grid className="items-start">
            <Col span={5}>
              <Card>
                <SectionHeader title="Upcoming audits" link="/manufacturing/audits" />
                <DataTable compact data={d.audits.upcoming} rowKey={r => `u${r.id}`} onRow={r => navigate(linkTo.audit(r.id))} columns={[
                  { key: 'site', label: 'Site', render: r => <span className="whitespace-nowrap">{r.site?.split(' · ')[0]}</span> },
                  { key: 'auditType', label: 'Audit', render: r => <span className="whitespace-nowrap">{r.auditType}</span> },
                  { key: 'due', label: 'Due', align: 'right', render: r => <span className="whitespace-nowrap">{date(r.dueDate)}</span> },
                ]} empty={<EmptyState compact title="Nothing scheduled" />} />
              </Card>
            </Col>
            <Col span={7}>
              <Card>
                <SectionHeader title="Recent batches" link="/manufacturing/batches" />
                <DataTable compact data={d.batches} rowTo={r => linkTo.batch(r.batch)} columns={[
                  { key: 'batch', label: 'Batch', render: r => <span className="whitespace-nowrap">{r.batch}</span> },
                  { key: 'sku', label: 'SKU', render: r => <span className="whitespace-nowrap">{r.sku}</span> },
                  { key: 'site', label: 'Site', render: r => <span className="whitespace-nowrap">{r.site?.split(' · ')[0]}</span> },
                  { key: 'produced', label: 'Produced', render: r => <span className="whitespace-nowrap">{date(r.produced)}</span> },
                  { key: 'defectsPpm', label: 'ppm', align: 'right', render: r => <span className="tnum">{num(r.defectsPpm)}</span> },
                  { key: 'result', label: 'Result', render: r => <ResultBadge status={r.result} /> },
                ]} empty={<EmptyState compact title="No batches yet" />} />
              </Card>
            </Col>
          </Grid>
          <SeedNote />
        </div>
      )}</Async>
    </>
  );
}

const COUNTRY = { PL: 'Poland', PT: 'Portugal', LT: 'Lithuania', IE: 'Ireland', SE: 'Sweden' };
const shortCert = c => String(c.label || c.scheme)
  .replace('BRCGS Packaging Materials', 'BRCGS').replace('BRCGS Packaging', 'BRCGS').replace(' – Grade ', ' ').replace(' Chain of Custody', ' CoC').replace(':2015', '');

function auditCols(upcoming) {
  return [
    { key: 'site', label: 'Site', render: r => <span className="whitespace-nowrap">{r.site?.split(' · ')[0]}</span> },
    { key: 'auditType', label: 'Audit type' },
    { key: 'date', label: upcoming ? 'Due' : 'Date', render: r => <span className="whitespace-nowrap">{date(upcoming ? r.dueDate : r.auditDate)}</span> },
    { key: 'result', label: 'Result', render: r => upcoming ? <ResultBadge status={r.status === 'scheduled' ? r.displayStatus : 'scheduled'} label={r.status === 'scheduled' ? undefined : 'Next due'} /> : <ResultBadge status={r.result} /> },
    { key: 'nc', label: 'NCs', align: 'right', render: r => upcoming ? '–' : <span className="tnum" title="major / minor">{r.majors} / {r.minors}</span> },
  ];
}

/** MFG-004 Pareto as keyboard-accessible bars. */
function ParetoBars({ rows, onPick }) {
  const max = Math.max(...rows.map(r => r.batches), 1);
  return (
    <ul className="space-y-2" aria-label="Defects by type">
      {rows.map(r => (
        <li key={r.type}>
          <button type="button" onClick={() => onPick(r.type)} className="group grid w-full grid-cols-[150px_1fr_40px] items-center py-0.5 gap-3 rounded text-left hover:bg-blue-50 focus-visible:shadow-focus"
            aria-label={`${r.label}: ${r.batches} batches, ${r.defects} defects`}>
            <span className="line-clamp-2 text-small leading-tight text-ink-900">{r.label}</span>
            <span className="h-4 rounded-sm bg-line-soft"><span className="block h-4 rounded-sm bg-chart-1 group-hover:bg-blue-600" style={{ width: `${(r.batches / max) * 100}%` }} /></span>
            <span className="tnum text-right text-small font-semibold text-ink-900">{num(r.batches)}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
