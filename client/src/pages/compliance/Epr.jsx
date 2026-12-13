// EPR by Country (spec 4.8.4, REG-030..032).
import { Fragment } from 'react';
import { Link } from 'react-router-dom';
import { Download } from 'lucide-react';
import { Card, SectionHeader, Async, StatusBadge, GlobalFilters, useFilters, Select, Button, EmptyState, DataTable, cx } from '@/components/ui';
import { useApi, useParam } from '@/lib/hooks.js';
import { download } from '@/lib/api.js';
import { useAuth } from '@/lib/auth.jsx';
import { num, date, money } from '@/lib/format.js';
import { ComplianceHeader, LegalFooter } from '@/components/compliance/Section.jsx';

const STATUS = { registered: ['success', 'Registered & reporting'], registered_reporting: ['success', 'Registered & reporting'],
  registration_pending: ['pending', 'Registration pending'], not_required: ['neutral', 'Not required'] };
const schemeStatus = s => STATUS[s] || [null, null];
const periodLabel = p => /^\d{4}-Q\d$/.test(p) ? p.replace('-', ' ') : p;

const countryOf = s => (/\(([^)]+)\)\s*$/.exec(s?.scheme || '') || [])[1] || s?.country;
const schemeName = s => s ? String(s).split(' – ')[0] : null;
const eur = m => money(m, { dp: 2 });
/** EPR evidence for one market in the document centre (spec 4.6: country row → documents). */
const eprDocs = market => `/documents/browse?category=epr${market ? `&market=${encodeURIComponent(market)}` : ''}`;
const cellLink = 'text-blue-600 hover:underline';

export default function Epr() {
  const gf = useFilters(['market']);
  const [period, setPeriod] = useParam('period', '');
  const schemes = useApi('epr-schemes', '/epr/schemes', gf.query);
  const data = useApi('epr-data', '/epr/data', { ...gf.query, period: period || undefined });
  const { can } = useAuth();
  const commercial = can('commercial.view');
  const names = Object.fromEntries((schemes.data?.items || []).map(s => [s.country, countryOf(s)]));
  return (
    <>
      <ComplianceHeader tab="epr" packQuery={gf.query} filters={<GlobalFilters gf={gf} show={['market']} />} />
      <Card>
        <SectionHeader title="Registrations" count={schemes.data?.items?.length} />
        <Async q={schemes}>{({ items }) => items.length ? <Registrations items={items} /> : <EmptyState title="No EPR schemes recorded for your markets" compact />}</Async>
      </Card>

      <Card className="mt-5">
        <SectionHeader title="Placed on the market" sub={data.data ? `${data.data.method}${commercial ? ' Fees in EUR.' : ''}` : undefined}
          actions={<>
            <Select aria-label="Reporting period" className="h-8 w-32 text-small" value={data.data?.period || period} onChange={setPeriod}
              options={(data.data?.periods || []).map(p => ({ value: p, label: periodLabel(p) }))} />
            <Button variant="secondary" size="sm" icon={Download} onClick={() => download('/epr/data', { ...gf.query, period: data.data?.period, format: 'xlsx' })}>Export</Button>
          </>} />
        <Async q={data}>{d => d.byMarket.length ? (
          <div className="overflow-x-auto rounded-md border border-line scrollbar-thin">
            <table className="w-full border-collapse text-body">
              <thead><tr className="h-9 border-b border-line bg-canvas text-caption font-medium text-ink-500">
                <th scope="col" className="px-3 text-left font-medium">Market</th><th scope="col" className="px-3 text-left font-medium">Country</th><th scope="col" className="px-3 text-left font-medium">Material category</th>
                <th scope="col" className="px-3 text-right font-medium">Units</th><th scope="col" className="px-3 text-right font-medium">Weight (kg)</th>
                {commercial && <><th scope="col" className="px-3 text-right font-medium">Fee rate per tonne</th><th scope="col" className="px-3 text-right font-medium">Estimated fee</th></>}
              </tr></thead>
              <tbody>
                {d.byMarket.map(m => (
                  <Fragment key={m.market}>
                    {m.rows.map((r, i) => {
                      const c = r.country || m.market; const prev = m.rows[i - 1];
                      return (
                        <tr key={i} className="h-9 whitespace-nowrap border-b border-line-soft text-ink-700">
                          <td className="px-3 font-medium text-ink-900">{i === 0 ? <Link className={cellLink} to={eprDocs(m.market)} title={`EPR documents for ${m.marketName}`}>{m.marketName}</Link> : ''}</td>
                          <td className="px-3">{!prev || (prev.country || m.market) !== c ? (names[c] || c) : ''}</td>
                          <td className="px-3">{r.materialCategory}</td>
                          <td className="tnum px-3 text-right">{num(r.units)}</td>
                          <td className="tnum px-3 text-right">{num(r.weightKg, 0)}</td>
                          {commercial && <><td className="tnum px-3 text-right">{r.feeRate ? eur(r.feeRate) : <span className="text-ink-400">–</span>}</td>
                            <td className="tnum px-3 text-right">{r.fee ? eur(r.fee) : <span className="text-ink-400">–</span>}</td></>}
                        </tr>
                      );
                    })}
                    <tr className="h-9 whitespace-nowrap border-b border-line bg-canvas font-medium text-ink-900">
                      <td className="px-3" colSpan={3}>Total {m.marketName}</td>
                      <td className="tnum px-3 text-right">{num(m.totals.units)}</td><td className="tnum px-3 text-right">{num(m.totals.weightKg, 0)}</td>
                      {commercial && <><td /><td className="tnum px-3 text-right">{m.totals.fee ? eur(m.totals.fee) : ''}</td></>}
                    </tr>
                  </Fragment>
                ))}
                <tr className="h-10 whitespace-nowrap font-semibold text-ink-900">
                  <td className="px-3" colSpan={3}>All markets · {periodLabel(d.period)}</td>
                  <td className="tnum px-3 text-right">{num(d.totals.units)}</td><td className="tnum px-3 text-right">{num(d.totals.weightKg, 0)}</td>
                  {commercial && <><td /><td className="tnum px-3 text-right">{d.totals.fee ? eur(d.totals.fee) : ''}</td></>}
                </tr>
              </tbody>
            </table>
          </div>
        ) : <EmptyState compact title="No deliveries in this period" />}</Async>
      </Card>
      <LegalFooter />
    </>
  );
}

function Registrations({ items }) {
  const unverified = items.some(s => !s.verified);
  const allRegistered = items.every(s => schemeStatus(s.status)[0] === 'success');
  const oneScheme = new Set(items.map(s => schemeName(s.scheme))).size === 1 ? schemeName(items[0].scheme) : null;
  const ckParty = items.every(s => /^Circle K entity/.test(s.obligatedParty || ''));
  return (
    <>
      <DataTable compact data={items} rowKey={s => s.id} columns={[
        { key: 'country', label: 'Country', render: s => <Link className={cellLink} to={eprDocs(s.marketCode || s.market)} title="EPR documents for this country">{countryOf(s)}</Link> },
        ...(oneScheme ? [] : [{ key: 'scheme', label: 'Scheme', render: s => schemeName(s.scheme) || <span className="text-ink-500">To confirm</span> }]),
        { key: 'registration', label: 'Registration no.', render: s => s.registration || <span className="text-ink-500">To confirm</span> },
        ...(ckParty ? [] : [{ key: 'obligatedParty', label: 'Obligated party' }]),
        { key: 'feeBasis', label: 'Fee basis', wrap: true, className: 'min-w-[240px] text-small', render: s => s.feeBasis || <span className="text-ink-500">To confirm</span> },
        { key: 'lastReport', label: 'Last report', render: s => s.lastReport ? <>{periodLabel(s.lastReport)}{s.lastReportDate && <span className="text-ink-500"> · {date(s.lastReportDate)}</span>}</> : '–' },
        { key: 'nextDue', label: 'Next report due', render: s => s.nextDue ? <>{date(s.nextDue)} <span className={cx(s.daysRemaining != null && s.daysRemaining <= 30 ? 'font-medium text-warning-fg' : 'text-ink-500')}>· {s.daysRemaining < 0 ? `${-s.daysRemaining} days overdue` : `in ${s.daysRemaining} days`}</span></> : '–' },
        ...(allRegistered ? [] : [{ key: 'status', label: 'Status', render: s => { const [t, l] = schemeStatus(s.status); return <StatusBadge status={s.status} tone={t || undefined} label={l || undefined} />; } }]),
      ]} />
      <p className="mt-3 text-caption text-ink-500">
        {oneScheme ? `${oneScheme} in each country. ` : ''}{allRegistered ? 'All registered and reporting. ' : ''}{ckParty ? 'Obligated party: the Circle K entity in each country.' : ''}{unverified ? ' Scheme details are to be verified by Zeus QA.' : ''}
        {' '}<Link className={cellLink} to="/compliance/regulations/EPR">EPR regulation</Link> · <Link className={cellLink} to={eprDocs()}>All EPR documents</Link>
      </p>
    </>
  );
}
