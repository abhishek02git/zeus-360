// Pricing & Commercial – Price Notices (spec 4.10.5, workflow 5.11). Drawer via ?ref=.
import { useState } from 'react';
import { FilePlus2 } from 'lucide-react';
import { Card, DataTable, StatusBadge, Segmented, Button, drawerSteps } from '@/components/ui';
import { useApi, useListParams, useParam, useReference } from '@/lib/hooks.js';
import { useAuth } from '@/lib/auth.jsx';
import { date, num } from '@/lib/format.js';
import { CommercialHeader, CommercialFooter, ChangePct } from '@/components/commercial/Section.jsx';
import { NoticeDrawer } from '@/components/commercial/NoticeDrawer.jsx';
import { NoticeForm } from '@/components/commercial/NoticeForm.jsx';
import { FilteredBy } from '@/components/supply/common.jsx';

export default function Notices() {
  const { can } = useAuth(); const ref = useReference();
  const [lp, setLp] = useListParams({ status: '', sku: '' });
  const [sel, setSel] = useParam('ref', '');
  const [newOpen, setNewOpen] = useState(false);
  const q = useApi(['price-notices', 'list'], '/price-notices', { status: lp.status || undefined, sku: lp.sku || undefined });
  const statuses = [{ value: '', label: 'All' }, ...(can('prices.publish') ? [{ value: 'draft', label: 'Draft' }] : []),
    { value: 'issued', label: 'Issued' }, { value: 'acknowledged', label: 'Acknowledged' }, { value: 'queried', label: 'Queried' },
    { value: 'effective', label: 'Effective' }, { value: 'withdrawn', label: 'Withdrawn' }];
  const columns = [
    { key: 'ref', label: 'Reference', className: 'normal-nums', render: r => <span className="font-medium">{r.ref}</span> },
    { key: 'title', label: 'Title', wrap: true, className: 'min-w-[260px]', render: r => <span className="block">{r.title}{r.revision > 1 && <span className="ml-2 text-caption text-ink-500">Revised {date(r.revisedAt)}</span>}</span> },
    { key: 'issuedAt', label: 'Issued', render: r => date(r.issuedAt) || '–' },
    { key: 'effective', label: 'Effective', render: r => <span>{date(r.effective)}{['issued', 'acknowledged', 'queried'].includes(r.status) && r.daysToEffective >= 0 && <span className="ml-2 text-caption text-ink-500">in {num(r.daysToEffective)} {r.daysToEffective === 1 ? 'day' : 'days'}</span>}</span> },
    { key: 'products', label: 'Products', align: 'right', render: r => num(r.products) },
    { key: 'avgChangePct', label: 'Average change', align: 'right', render: r => <ChangePct value={r.avgChangePct} /> },
    { key: 'status', label: 'Status', render: r => <span className="inline-flex items-center gap-1.5"><StatusBadge status={r.status} tone={r.status === 'effective' ? 'success' : 'neutral'} />{r.blocked && <StatusBadge status="action_required" label="Not applied" />}</span> },
  ];
  return (
    <>
      <CommercialHeader actions={can('prices.publish') && <Button icon={FilePlus2} onClick={() => setNewOpen(true)}>New price notice</Button>} />
      <Card>
        <FilteredBy items={[{ key: 'sku', label: 'Product', value: lp.sku }]} onRemove={k => setLp({ [k]: '' })} />
        <DataTable title="Price notices" columns={columns} data={q.data} loading={q.isLoading} error={q.error} onRetry={q.refetch} rowKey={r => r.ref}
          onRow={r => setSel(r.ref)} selectedKey={sel || null}
          toolbar={<Segmented label="Status" value={lp.status} onChange={v => setLp({ status: v })} options={statuses} />} />
        <p className="mt-3 text-caption text-ink-500">
          {can('prices.acknowledge') ? 'Open a notice to acknowledge receipt or raise a query. ' : ''}
          Issued and acknowledged notices take effect on their effective date and update the price list; a notice still queried on that date does not take effect.
        </p>
      </Card>
      <NoticeDrawer noticeRef={sel || null} onClose={() => setSel('')} asAt={ref?.asAt} steps={drawerSteps(q.data, sel, r => r.ref, v => setSel(v))} />
      <NoticeForm open={newOpen} onClose={() => setNewOpen(false)} asAt={ref?.asAt} onSaved={d => setSel(d.ref)} />
      <CommercialFooter />
    </>
  );
}
