// Pricing & Commercial – Agreements (spec 4.10.3, COM-020..022). Drawer via ?id=.
import { Card, DataTable, Drawer, Async, StatusBadge, DefList, Segmented, DocRow, Timeline, cx, RelatedPanel, drawerSteps } from '@/components/ui';
import { DrawerAsync } from '@/components/supply/common.jsx';
import { linkTo } from '@/lib/links.js';
import { useApi, useListParams, useParam } from '@/lib/hooks.js';
import { money, num, date, sentence } from '@/lib/format.js';
import { CommercialHeader, CommercialFooter } from '@/components/commercial/Section.jsx';

const STATUSES = [{ value: '', label: 'All' }, { value: 'active', label: 'Active' }, { value: 'expiring', label: 'Expiring' }, { value: 'expired', label: 'Expired' }, { value: 'draft', label: 'Draft' }];
const scopeText = s => !s ? null : typeof s === 'string' ? s : [s.markets?.length ? (Array.isArray(s.markets) ? s.markets.join(', ') : s.markets) : null, s.zones ? (Array.isArray(s.zones) ? s.zones.join(', ') : s.zones) : null].filter(Boolean).join(' · ') || JSON.stringify(s);

export default function Agreements() {
  const [lp, setLp] = useListParams({ status: '' });
  const [id, setId] = useParam('id', '');
  const q = useApi(['agreements', 'list'], '/agreements');
  const all = q.data?.items || [];
  const items = lp.status ? all.filter(r => r.status === lp.status) : all;
  const count = v => (v ? all.filter(r => r.status === v).length : all.length);
  const options = STATUSES.filter(s => !q.data || !s.value || count(s.value) || lp.status === s.value)
    .map(s => ({ ...s, label: <>{s.label}<span className="tnum font-normal text-ink-400">{q.data ? count(s.value) : ''}</span></> }));
  const showValue = all.filter(r => r.value?.amount).length > all.length / 2;
  const columns = [
    { key: 'title', label: 'Title', render: r => <span className="font-medium">{r.title}</span> },
    { key: 'kindLabel', label: 'Type' },
    { key: 'scope', label: 'Scope', render: r => <span className="block max-w-[200px] truncate">{scopeText(r.scope) || '–'}</span> },
    { key: 'startDate', label: 'Start', render: r => date(r.startDate) || '–' },
    { key: 'endDate', label: 'End', render: r => date(r.endDate) || '–' },
    { key: 'daysRemaining', label: 'Remaining', align: 'right', render: r => (r.daysRemaining != null && r.daysRemaining >= 0 ? `${num(r.daysRemaining)} d` : '–') },
    { key: 'noticeDays', label: 'Notice', align: 'right', render: r => (r.noticeDays != null ? `${r.noticeDays} d` : '–') },
    { key: 'status', label: 'Status', render: r => <StatusBadge status={r.status} /> },
    showValue && { key: 'value', label: 'Value (annual)', align: 'right', render: r => <span className="tnum">{money(r.value, { compact: true }) ?? '–'}</span> },
    { key: 'document', label: 'Document', render: r => r.document ? <span className="text-blue-600">Signed copy</span> : <span className="text-ink-500">None</span> },
  ].filter(Boolean);
  return (
    <>
      <CommercialHeader />
      <Card>
        <DataTable title="Agreements" columns={columns} data={items} loading={q.isLoading} error={q.error} onRetry={q.refetch}
          onRow={r => setId(String(r.id))} selectedKey={id ? Number(id) : null}
          toolbar={<Segmented label="Status" value={lp.status} onChange={v => setLp({ status: v })} options={options} />} />
        <p className="mt-3 text-caption text-ink-500">Expiring = ends within 180 days. Category managers and the Zeus account manager are alerted 180, 90 and 30 days before the end date.{showValue ? '' : ' Annual values are shown on each agreement where recorded.'}</p>
      </Card>
      <AgreementDrawer id={id} onClose={() => setId('')} steps={drawerSteps(items, id, r => r.id, v => setId(String(v)))} />
      <CommercialFooter />
    </>
  );
}

function AgreementDrawer({ id, onClose, steps }) {
  const q = useApi(['agreements', 'detail', id], `/agreements/${id}`, undefined, { enabled: !!id });
  return (
    <Drawer {...steps} open={!!id} onClose={onClose} width={680} title={q.data?.title || 'Agreement'} subtitle={q.data?.kindLabel}>
      {id && <DrawerAsync q={q} onClose={onClose} noun="agreement" id={`Agreement ${id}`}>{a => {
        const terms = a.terms && typeof a.terms === 'object' ? a.terms : null;
        const flat = terms ? Object.entries(terms).filter(([k, v]) => k !== 'contacts' && k !== 'serviceLevels' && typeof v !== 'object') : [];
        const sl = terms?.serviceLevels || terms?.service_levels;
        const contacts = terms?.contacts;
        return (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center gap-2"><StatusBadge status={a.status} />{a.daysRemaining != null && a.daysRemaining >= 0 && <span className="text-small text-ink-700">{num(a.daysRemaining)} days remaining</span>}</div>
            <DefList cols={2} rows={[
              ['Start date', date(a.startDate)], ['End date', date(a.endDate)], ['Notice period', a.noticeDays != null ? `${a.noticeDays} days` : null],
              ['Annual value', money(a.value, { compact: true })], ['Scope', scopeText(a.scope)],
            ]} />
            {(flat.length > 0 || typeof a.terms === 'string') && (
              <section><h3 className="mb-1 text-subtitle text-ink-900">Key terms</h3>
                {typeof a.terms === 'string' ? <p className="whitespace-pre-line text-body text-ink-700">{a.terms}</p> : <DefList rows={flat.map(([k, v]) => [sentence(k.replace(/([A-Z])/g, ' $1').toLowerCase()), String(v)])} />}
              </section>
            )}
            {sl && (
              <section><h3 className="mb-1 text-subtitle text-ink-900">Service levels</h3>
                <DefList rows={Array.isArray(sl) ? sl.map(s => [s.name || s.metric, s.target || s.value]) : Object.entries(sl).map(([k, v]) => [sentence(k), String(v)])} />
              </section>
            )}
            {contacts && (
              <section><h3 className="mb-1 text-subtitle text-ink-900">Contacts</h3>
                <DefList rows={Array.isArray(contacts) ? contacts.map(c => [c.side || c.org || c.role, [c.name, c.role, c.email].filter(Boolean).join(' · ')]) : Object.entries(contacts).map(([k, v]) => [sentence(k), typeof v === 'object' ? [v.name, v.role].filter(Boolean).join(' · ') : String(v)])} />
              </section>
            )}
            {a.notes && <section><h3 className="mb-1 text-subtitle text-ink-900">Notes</h3><p className="whitespace-pre-line text-body text-ink-700">{a.notes}</p></section>}
            <section><h3 className="mb-1 text-subtitle text-ink-900">Documents</h3>
              {a.document ? <DocRow doc={a.document} /> : <p className="text-body text-ink-500">No signed copy linked.</p>}
            </section>
            <section><h3 className="mb-2 text-subtitle text-ink-900">Renewal timeline</h3>
              <ol className="space-y-2">{a.timeline.map((e, i) => (
                <li key={i} className="flex items-center gap-3 text-body">
                  <span className={cx('h-2.5 w-2.5 shrink-0 rounded-pill', e.past ? 'bg-neutral-solid' : 'bg-info-solid')} aria-hidden />
                  <span className="w-28 shrink-0 tnum text-ink-700">{date(e.date)}</span><span className={e.past ? 'text-ink-500' : 'text-ink-900'}>{e.title}</span>
                </li>))}</ol>
            </section>
            {a.events?.length > 0 && <section><h3 className="mb-2 text-subtitle text-ink-900">History</h3><Timeline events={a.events} /></section>}
            <RelatedPanel compact groups={[
              a.document && { key: 'documents', label: 'Documents', items: [{ to: linkTo.document(a.document.id), title: a.document.name }] },
              { key: 'prices', label: 'Prices', items: [{ to: '/commercial/prices', title: 'Price list' }, { to: '/commercial/notices', title: 'Price notices' }] },
            ]} />
          </div>
        );
      }}</DrawerAsync>}
    </Drawer>
  );
}
