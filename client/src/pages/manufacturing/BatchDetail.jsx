// Batch detail and Zeus Trace (spec 4.6.4, MFG-031..035).
import { useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { Boxes, Download, MessageSquareWarning, Pencil } from 'lucide-react';
import { PageHeader, Grid, Col, Card, SectionHeader, RecordAsync, RelatedCard, DataTable, Button, EmptyState, DocRow, StatusBadge, ProductArt } from '@/components/ui';
import { useApi } from '@/lib/hooks.js';
import { download } from '@/lib/api.js';
import { useAuth } from '@/lib/auth.jsx';
import { num, date } from '@/lib/format.js';
import { ResultBadge, ComplaintStatus, SeverityBadge } from '@/components/quality/common.jsx';
import { TraceChain } from '@/components/quality/TraceChain.jsx';
import { BatchForm } from './Batches.jsx';
import { Fields } from '@/components/quality/fields.jsx';
import { AskAboutButton } from '@/components/assistant/Panel.jsx';
import { linkTo } from '@/lib/links.js';

export default function BatchDetail() {
  const { batch } = useParams();
  const q = useApi(['batch', batch], `/batches/${encodeURIComponent(batch)}`);
  const { can } = useAuth();
  const navigate = useNavigate();
  const [editing, setEditing] = useState(false);
  return (
    <RecordAsync q={q} section="manufacturing" list={{ to: '/manufacturing/batches', label: 'Batches' }} noun="Batch" id={batch}>{b => (
      <>
        <PageHeader section="manufacturing" title={`Batch ${b.batch}`} trail={[{ label: 'Batches', to: '/manufacturing/batches' }, { label: b.batch }]}
          description={<span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <Link className="text-blue-600 hover:underline" to={linkTo.product(b.product.sku)}>{b.product.sku} · {b.product.name}</Link>
            {b.site && <Link className="text-blue-600 hover:underline" to={linkTo.site(b.site.id)}>{b.site.displayName}</Link>}
            <span>Produced {date(b.produced)}</span><ResultBadge status={b.result} /></span>}
          actions={<>
            <AskAboutButton entity="batch" refId={b.batch} label={b.product?.name} />
            {can('quality.edit') && <Button variant="secondary" icon={Pencil} onClick={() => setEditing(true)}>Update batch</Button>}
            {b.coaDocumentId && <Button variant="secondary" icon={Download} onClick={() => download(`/documents/${b.coaDocumentId}/download`)}>Download certificate of analysis</Button>}
            {can('complaints.raise') && <Button icon={MessageSquareWarning} onClick={() => navigate(`/complaints/new?batch=${encodeURIComponent(b.batch)}&sku=${b.product.sku}`)}>Raise complaint</Button>}
          </>} />

        {b.result !== 'released' && (
          <div className="mb-4 flex items-start gap-3 rounded-lg border border-line bg-surface p-3" role="status">
            <ResultBadge status={b.result} />
            <p className="text-body text-ink-900">{b.resultReason || (b.result === 'rejected' ? 'Rejected' : 'On hold')}.
              {b.result === 'rejected' ? (b.shippedCases ? ` ${num(b.shippedCases)} cases had already shipped.` : ' Not shipped.') : ' Under investigation by Zeus QA.'}</p>
          </div>
        )}

        <Card className="mb-4">
          <SectionHeader title="Zeus Trace" />
          <TraceChain trace={b.trace} product={b.product} />
        </Card>

        <Grid>
          <Col span={8} className="space-y-4">
            <Card>
              <SectionHeader title="QC record" />
              <div className="mb-3 grid grid-cols-2 gap-4 md:grid-cols-4">
                {[['Units inspected', num(b.inspected)], ['Defects found', num(b.defects)], ['Defect rate', b.defectsPpm == null ? '–' : `${num(b.defectsPpm)} ppm`], ['Result', b.result === 'released' ? 'Released' : b.result === 'on_hold' ? 'On hold' : 'Rejected']].map(([k, v]) => (
                  <div key={k} className="rounded-md bg-canvas p-3"><p className="text-caption text-ink-500">{k}</p><p className="tnum text-kpi-sm text-ink-900">{v ?? '–'}</p></div>))}
              </div>
              <DataTable compact data={b.checks} columns={[
                { key: 'check', label: 'Check' }, { key: 'spec', label: 'Specification' }, { key: 'result', label: 'Result' },
                { key: 'pass', label: 'Pass / fail', render: r => r.pass == null ? <span className="text-ink-500">–</span> : r.pass ? <span className="text-ink-500">Pass</span> : <ResultBadge status="fail" /> },
              ]} empty={<EmptyState compact title="No individual checks recorded" />} />
              <p className="mt-2 text-small text-ink-700">AQL applied: <span className="font-semibold">{b.aql || '–'}</span>{b.defectTypeLabel && <> · Main defect type: <span className="font-semibold">{b.defectTypeLabel}</span></>}</p>
            </Card>

            {b.trace.shipments.length > 5 && <Card>
              <SectionHeader title="Shipments containing this batch" count={b.trace.shipments.length} countTone="neutral" />
              <DataTable compact data={b.trace.shipments} rowTo={r => linkTo.shipment(r.ref)} columns={[
                { key: 'ref', label: 'Shipment' },
                { key: 'route', label: 'To', render: r => <span className="block max-w-[260px] truncate" title={`${r.origin} → ${r.destination}${r.mode ? ` (${r.mode})` : ''}`}>{r.destination}</span> },
                { key: 'departed', label: 'Departed', render: r => date(r.departed) || '–' },
                { key: 'arrived', label: 'Arrived', render: r => r.arrived ? date(r.arrived) : <span className="text-ink-500">ETA {date(r.eta) || '–'}</span> },
                { key: 'cases', label: 'Cases', align: 'right', render: r => <span className="tnum">{num(r.cases)}</span> },
                ...(b.trace.shipments.some(r => r.delayed || r.status !== 'delivered') ? [{ key: 'status', label: 'Status', render: r => r.delayed ? <StatusBadge status="delayed" /> : r.status !== 'delivered' ? <StatusBadge status={r.status} /> : null }] : []),
              ]} empty={<EmptyState compact title="Not shipped" />} />
            </Card>}

            <Card>
              <SectionHeader title="Delivered to markets" />
              <DataTable compact data={b.trace.markets} rowKey={r => `${r.market}-${r.wholesaler}`} columns={[
                { key: 'marketName', label: 'Market' }, { key: 'wholesaler', label: 'Wholesaler' },
                { key: 'cases', label: 'Cases', align: 'right', render: r => num(r.cases) }, { key: 'delivered', label: 'Delivered', render: r => date(r.delivered) || '–' },
              ]} empty={<EmptyState compact title="No deliveries to wholesalers recorded" />} />
              {b.orders.length > 5 && <>
                <h3 className="mb-2 mt-5 text-subtitle text-ink-900">Orders delivered from this batch</h3>
                <DataTable compact data={b.orders} rowTo={r => linkTo.order(r.ref)} columns={[
                  { key: 'ref', label: 'Order' }, { key: 'marketName', label: 'Market' }, { key: 'wholesaler', label: 'Wholesaler' },
                  { key: 'deliveredDate', label: 'Delivered', render: r => date(r.deliveredDate) || '–' },
                ]} />
              </>}
            </Card>
          </Col>

          <Col span={4} className="space-y-4">
            <Card>
              <div className="flex items-center gap-3"><ProductArt product={b.product} size={64} />
                <div><p className="text-section text-ink-900">{b.product.name}</p><p className="text-caption text-ink-500">{b.product.sku} · {b.product.materialLong || b.product.material}</p></div></div>
              <Fields className="mt-4" rows={[['Site', b.site?.displayName, true], ['Line / shift', [b.line, b.shift].filter(Boolean).join(' / ') || null, true],
                ['Produced', date(b.produced)], ['Released', date(b.releasedAt)], ['Quantity', `${num(b.qtyCases)} cases`], ['Material lot', b.trace.rawMaterial?.lot],
                ['Material supplier', b.trace.rawMaterial?.supplier, true], ['Fibre claim', b.trace.rawMaterial?.claim, true]]} />
            </Card>
            <RelatedCard entity="batch" id={b.batch} fallback={[
              { key: 'product', label: 'Product', items: [{ to: linkTo.product(b.product.sku), title: b.product.sku, sub: b.product.name }] },
              b.site && { key: 'site', label: 'Site', items: [{ to: linkTo.site(b.site.id), title: b.site.displayName }] },
              { key: 'shipments', label: 'Shipments', allTo: `/supply-chain/shipments?batch=${encodeURIComponent(b.batch)}`,
                items: b.trace.shipments.map(r => ({ to: linkTo.shipment(r.ref), title: r.ref, sub: `${r.destination} · ${num(r.cases)} cases`, status: r.delayed ? 'delayed' : r.status })) },
              { key: 'orders', label: 'Orders', allTo: `/supply-chain/orders?chip=all&batch=${encodeURIComponent(b.batch)}`,
                items: b.orders.map(r => ({ to: linkTo.order(r.ref), title: r.ref, sub: `${r.wholesaler} · ${r.marketName}` })) },
              { key: 'complaints', label: 'Complaints', allTo: `/complaints?view=all&batch=${encodeURIComponent(b.batch)}`,
                items: b.complaints.map(c => ({ to: linkTo.complaint(c.ref), title: c.ref, sub: `${date(c.raisedAt)} · ${c.market}`, statusEl: <ComplaintStatus status={c.status} severity={c.severity} /> })) },
            ].filter(Boolean)} />
            <Card>
              <SectionHeader title="Documents" />
              {b.documents.length ? b.documents.map(d => <DocRow key={d.id} doc={d} meta={d.kind === 'coa' ? 'CoA' : undefined} />)
                : <p className="text-body text-ink-500">No certificate of analysis linked yet.</p>}
            </Card>
          </Col>
        </Grid>
        {editing && <BatchForm batch={b} onClose={() => setEditing(false)} />}
      </>
    )}</RecordAsync>
  );
}
