// CAT-023..056: product detail pane — header block, seven tabs (in ?tab=), key documents on every tab.
import { useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Download } from 'lucide-react';
import {
  Card, SectionHeader, StatusBadge, Tabs, RelatedCard, TC, ProductArt, Button, TextLink, DataTable, EmptyState, Modal, Input, cx,
  ChartFrame, TrendLine, C, FileTypeIcon, Select,
} from '@/components/ui';
import { useAuth } from '@/lib/auth.jsx';
import { useParam } from '@/lib/hooks.js';
import { linkTo } from '@/lib/links.js';
import { api, download } from '@/lib/api.js';
import { num, money, date, pct, signed, bytes } from '@/lib/format.js';
import { ProductDimensions } from './ProductDimensions.jsx';
import { ProvisionalTag, productName, sentenceCase } from './shared.jsx';
import { EditDrawer, HistoryDrawer } from './EditDrawer.jsx';
import { AskAboutButton } from '@/components/assistant/Panel.jsx';

export const TABS = [
  { value: 'specifications', label: 'Specifications' }, { value: 'logistics', label: 'Logistics' }, { value: 'pricing', label: 'Pricing', commercial: true },
  { value: 'quality', label: 'Quality and testing' }, { value: 'compliance', label: 'Compliance' }, { value: 'trace', label: 'Zeus Trace' },
  { value: 'documents', label: 'Artwork and documents' },
];

const mm = (v, tol) => (v == null ? null : `${num(v, Number.isInteger(+v) ? 0 : 1)} mm${tol ? ` ${tol}` : ''}`);
const yesNo = v => (v == null ? null : v ? 'Yes' : 'No');

/** Value with "to confirm" tag when the column is provisional (CAT-031). */
function V({ p, col, children }) {
  const prov = col && p.provisionalFields?.includes(col);
  return <><TC value={children} />{prov && children != null && children !== '' && <ProvisionalTag />}</>;
}

/** Two-column key–value table, label cells on blue-50 (CAT-032). */
function KvTable({ rows, p }) {
  return (
    <table className="w-full border-collapse text-body">
      <tbody>
        {rows.filter(Boolean).map(([k, v, col]) => (
          <tr key={k} className="border-b border-line-soft last:border-0">
            <th scope="row" className="w-[44%] px-3 py-2 text-left font-normal text-ink-500">{k}</th>
            <td className="px-3 py-2 text-ink-900">{typeof v === 'object' && v !== null && !Array.isArray(v) && v.$$typeof ? v : <V p={p} col={col}>{v}</V>}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// ───────── Header block (CAT-023) ─────────
function DetailHeader({ p, onEdit, onHistory }) {
  const { can, user } = useAuth();
  const commercial = can('commercial.view');
  const [zoom, setZoom] = useState(false);
  const zeus = user?.org === 'zeus';
  return (
    <Card className="flex flex-wrap items-start gap-x-6 gap-y-4">
      <button type="button" onClick={() => setZoom(true)} className="shrink-0 rounded-md border border-line-soft" aria-label={`Enlarge image of ${p.name}`}>
        <ProductArt product={p} size={96} className="bg-surface" />
      </button>
      <div className="min-w-[260px] flex-1">
        <h2 className="text-page-title text-ink-900">{productName(p.name)}</h2>
        <dl className="mt-2 grid grid-cols-[88px_1fr] gap-x-3 gap-y-0.5 text-body">
          <dt className="text-ink-500">SKU</dt><dd className="whitespace-nowrap text-ink-900">{p.sku}{p.skuProvisional && <ProvisionalTag />}</dd>
          <dt className="text-ink-500">Category</dt><dd className="text-ink-900"><TC value={p.application ? `${p.application}${p.categoryLabel ? ` (${p.categoryLabel})` : ''}` : p.categoryLabel} /></dd>
          <dt className="text-ink-500">Material</dt><dd className="text-ink-900"><TC value={p.material} /></dd>
          {p.zoneName && <><dt className="text-ink-500">Store zone</dt><dd><Link to={`/catalogue?zone=${p.zoneId}`} className="text-ink-900 hover:text-blue-600">{sentenceCase(p.zoneName)}</Link></dd></>}
        </dl>
        <div className="mt-2 flex gap-3">
          <AskAboutButton entity="product" refId={p.sku} label={productName(p.name)} to={linkTo.product(p.sku)} />
        {zeus && (<>
            {(can('products.edit.technical') || can('products.edit.commercial')) && <Button variant="tertiary" size="sm" onClick={onEdit}>Edit</Button>}
            <Button variant="tertiary" size="sm" onClick={onHistory}>History</Button>
        </>)}
        </div>
      </div>
      <dl className="grid min-w-[260px] grid-cols-[auto_1fr] content-start gap-x-4 gap-y-0.5 border-l border-line pl-6 text-body">
        <dt className="text-ink-500">Status</dt>
        <dd><StatusBadge status={p.status} />{p.status === 'review_required' && <span className="ml-2 text-caption text-ink-500">{p.checks.filter(c => ['review_required', 'action_required'].includes(c.status)).length} of {p.checks.length} checks open</span>}</dd>
        <dt className="text-ink-500">Barcode (GTIN)</dt><dd className="tnum text-ink-900"><V p={p} col="gtin">{p.header.gtin}</V></dd>
        <dt className="text-ink-500">Case quantity</dt><dd className="tnum text-ink-900"><V p={p} col="case_qty">{p.header.caseQty != null ? `${num(p.header.caseQty)} units` : null}</V></dd>
        {commercial && <><dt className="text-ink-500">Agreed price</dt><dd className="tnum text-ink-900"><V p={p} col="price_minor">{p.header.agreedPrice ? `${money(p.header.agreedPrice)} / case` : null}</V></dd>
          <dt className="text-ink-500">Currency</dt><dd className="text-ink-900"><TC value={p.header.currency} /></dd></>}
      </dl>
      <Modal open={zoom} onClose={() => setZoom(false)} title={productName(p.name)} width={520}>
        <div className="flex justify-center"><ProductArt product={p} size={360} /></div>
        <p className="mt-3 text-center text-small text-ink-500">Illustration. Product photographs will be added from the Circle K Product & Specs workbook.</p>
      </Modal>
    </Card>
  );
}

// ───────── Key documents (CAT-025/026) ─────────
/** Fixed two-line tile: title, then status with the document count on the right — same layout in every tile. */
function KeyDocTile({ title, status, sub, to }) {
  return (
    <Link to={to} className="group flex h-full flex-col justify-between gap-2 rounded-lg border border-line bg-surface px-3 py-2.5 transition-colors hover:border-ink-400/60">
      <p className="truncate text-body font-medium text-ink-900 group-hover:text-blue-600" title={title}>{title}</p>
      <p className="flex items-center justify-between gap-2"><StatusBadge status={status} inline />{sub && <span className="truncate text-caption text-ink-500">{sub}</span>}</p>
    </Link>
  );
}

function KeyDocuments({ p, tabHref }) {
  const [ask, setAsk] = useState(null);
  const target = c => {
    if (c.type === 'factory_qc') return tabHref('quality');
    if (c.type === 'zeus_trace') return tabHref('trace');
    if (c.documentIds.length === 1) return linkTo.document(c.documentIds[0]);
    if (c.documentIds.length > 1 || c.status !== 'review_required') return `/documents/browse?sku=${encodeURIComponent(p.sku)}${c.documentType ? `&type=${c.documentType}` : ''}`;
    return null;
  };
  return (
    <section className="mt-5" aria-labelledby="keydocs">
      <h3 id="keydocs" className="mb-3 text-section text-ink-900">Key documents</h3>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {p.checks.map(c => {
          const to = target(c);
          const sub = c.type === 'zeus_trace' ? 'By batch' : c.documentIds.length > 1 ? `${c.documentIds.length} documents` : undefined;
          if (to) return <KeyDocTile key={c.type} title={c.label} status={c.status} sub={sub} to={to} />;
          // No evidence yet: same tile, but it opens the "being reviewed" note instead of navigating (CAT-026).
          return (
            <div key={c.type} className="h-full" onClickCapture={e => { e.preventDefault(); e.stopPropagation(); setAsk(c); }}>
              <KeyDocTile title={c.label} status={c.status} sub={sub} to={`/enquiries/new?sku=${encodeURIComponent(p.sku)}&category=compliance`} />
            </div>
          );
        })}
      </div>
      <Modal open={!!ask} onClose={() => setAsk(null)} title={ask?.label || ''} width={440} footer={<>
        <Button variant="tertiary" onClick={() => setAsk(null)}>Close</Button>
        <Button to={`/enquiries/new?sku=${encodeURIComponent(p.sku)}&category=compliance`}>Send an enquiry</Button></>}>
        <p className="text-body text-ink-700">This item is being reviewed by Zeus QA. Send an enquiry for an update.</p>
      </Modal>
    </section>
  );
}

// ───────── Tab: Specifications (CAT-032..034) ─────────
function SpecsTab({ p }) {
  const s = p.specs;
  const shape = p.shapeClass;
  const dims = [];
  if (shape === 'round' || (s.diameterMm && !shape)) { dims.push(['Width (Diameter)', mm(s.diameterMm, s.dimTol), 'diameter_mm'], ['Height', mm(s.heightMm, s.dimTol), 'height_mm']); if (s.widthMm) dims.push(['Width', mm(s.widthMm, s.dimTol), 'width_mm']); }
  else if (shape === 'flat') dims.push(['Width', mm(s.widthMm, s.dimTol), 'width_mm'], ['Length', mm(s.lengthMm, s.dimTol), 'length_mm']);
  else if (shape === 'box') { dims.push(['Length', mm(s.lengthMm, s.dimTol), 'length_mm'], ['Width', mm(s.widthMm, s.dimTol), 'width_mm']); dims.push(['Height', mm(s.heightMm, s.dimTol), 'height_mm']); }
  else if (shape === 'bag') dims.push(['Width', mm(s.widthMm, s.dimTol), 'width_mm'], ['Gusset', mm(s.gussetMm, s.dimTol), 'gusset_mm'], ['Height', mm(s.lengthMm, s.dimTol), 'length_mm']);
  else if (shape === 'stick') { dims.push(['Length', mm(s.lengthMm, s.dimTol), 'length_mm']); if (s.diameterMm) dims.push(['Diameter', mm(s.diameterMm, s.dimTol), 'diameter_mm']); }
  else { for (const [k, l, c] of [['diameterMm', 'Diameter', 'diameter_mm'], ['widthMm', 'Width', 'width_mm'], ['lengthMm', 'Length', 'length_mm'], ['heightMm', 'Height', 'height_mm']]) if (s[k]) dims.push([l, mm(s[k], s.dimTol), c]); if (!dims.length) dims.push(['Dimensions', null]); }
  const rows = [
    ['Product', s.product], ['Application', s.application, 'application'], ['Material', p.materialShort, 'material'],
    ['Weight', s.weightG != null ? `${num(s.weightG, 1)} g${s.weightTol ? ` ${s.weightTol}` : ''}` : null, 'weight_g'],
    ...dims,
    s.size && ['Size', s.size, 'size'], s.capacityMl && ['Capacity', `${num(s.capacityMl)} ml`, 'capacity_ml'], s.colour && ['Colour', s.colour, 'colour'],
    s.print && ['Print', s.print, 'print'], s.gsm && ['Board / paper weight', `${s.gsm} g/m²`, 'gsm'], s.wall && ['Wall type', s.wall === 'double' ? 'Double wall' : 'Single wall', 'wall'],
  ];
  const keyInfo = [
    s.fits && { label: 'Fits', value: s.fitsSku ? <Link to={linkTo.product(s.fitsSku)} className="link">{s.fits}</Link> : s.fits },
    { label: 'Use', value: s.use || s.application },
    { label: 'Recyclability', wide: true, value: s.recyclable == null ? null : s.recyclable ? `Recyclable · ${p.sustainability.recyclingStream || 'stream to confirm'}` : `Not recyclable · ${p.sustainability.recyclingStream || ''}` },
    { label: 'Notes', wide: true, value: s.notes },
  ].filter(Boolean);
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      <Card className="lg:col-span-7" padded={false}>
        <h3 className="px-4 pb-2 pt-3 text-section text-ink-900">Details</h3>
        <div className="px-2 pb-2"><KvTable p={p} rows={rows} /></div>
      </Card>
      <div className="flex flex-col gap-4 lg:col-span-5">
        <Card className="py-4">
          <h3 className="mb-1 text-section text-ink-900">Dimensions</h3>
          <div className="mx-auto max-w-[320px]"><ProductDimensions product={p} /></div>
        </Card>
        <Card className="flex-1">
          <h3 className="mb-3 text-section text-ink-900">Key information</h3>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
            {keyInfo.map(k => (
              <div key={k.label} className={cx('text-body', k.wide && 'col-span-2')}>
                <dt className="text-small text-ink-500">{k.label}</dt>
                <dd className="text-ink-900"><TC value={k.value} /></dd>
              </div>
            ))}
          </dl>
        </Card>
      </div>
      <ProductRelated p={p} className="lg:col-span-12" />
    </div>
  );
}

/** Related records for a product (UI-FLOW 3.7): at the end of the Specifications tab. */
function ProductRelated({ p, className }) {
  const { can } = useAuth();
  const sku = encodeURIComponent(p.sku);
  const c = p.complaints || {};
  const fallback = [
    can('section.supply_chain') && { key: 'orders', label: 'Orders', items: [{ to: `/supply-chain/orders?chip=open&sku=${sku}`, title: 'Open orders for this product' }] },
    can('section.supply_chain') && { key: 'shipments', label: 'Shipments', items: [{ to: `/supply-chain/shipments?status=in_transit&sku=${sku}`, title: 'Shipments in transit' }] },
    can('section.supply_chain') && { key: 'stock', label: 'Stock', items: [{ to: `/supply-chain/stock?sku=${sku}`, title: 'Stock and cover by market' }] },
    { key: 'batches', label: 'Batches', total: p.batches?.length, allTo: `/manufacturing/batches?sku=${sku}`, allLabel: 'All batches',
      items: (p.batches || []).map(b => ({ to: linkTo.batch(b.batch), title: b.batch, sub: `${b.siteName || ''} · ${date(b.produced)}`, status: b.result })) },
    { key: 'complaints', label: 'Complaints', total: c.open?.length, allTo: `/complaints?view=all&sku=${sku}`, allLabel: 'All complaints',
      items: (c.open || []).map(r => ({ to: linkTo.complaint(r.ref), title: r.ref, sub: `${r.marketCode} · ${date(r.raisedAt)}`, status: r.status })) },
    { key: 'regulations', label: 'Regulations', items: (p.regulations || []).map(r => ({ to: linkTo.regulation(r.code), title: r.shortName || r.code, sub: r.name, status: r.status })) },
    { key: 'documents', label: 'Documents', total: p.documents?.length, allTo: `/documents/browse?sku=${sku}`,
      items: (p.documents || []).map(d => ({ to: linkTo.document(d.id), title: d.name, sub: d.typeName })) },
    can('commercial.view') && { key: 'notices', label: 'Price notices', items: [{ to: `/commercial/notices?sku=${sku}`, title: 'Price notices for this product' }] },
  ].filter(Boolean);
  return <RelatedCard entity="product" id={p.sku} className={className} fallback={fallback} />;
}

// ───────── Tab: Logistics (CAT-035..037) ─────────
const STOCK_STATUS = { low: ['danger', 'Low'], watch: ['warning', 'Watch'], healthy: ['success', 'Healthy'], no_usage: ['neutral', 'No usage data'] };
function LogisticsTab({ p }) {
  const l = p.logistics; const { can } = useAuth();
  const caseDims = l.caseLMm && l.caseWMm && l.caseHMm ? `${num(l.caseLMm)} × ${num(l.caseWMm)} × ${num(l.caseHMm)}` : null;
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <Card padded={false}>
        <h3 className="px-4 pb-2 pt-3 text-section text-ink-900">Packing</h3>
        <div className="px-2 pb-2"><KvTable p={p} rows={[
          ['Units per sleeve', num(l.unitsPerSleeve), 'units_per_sleeve'], ['Sleeves per case', num(l.sleevesPerCase)], ['Case quantity (units)', num(l.caseQty), 'case_qty'],
          ['Case dimensions L × W × H (mm)', caseDims, 'case_l_mm'], ['Case gross weight (kg)', l.caseWeightKg != null ? num(l.caseWeightKg, 1) : null, 'case_weight_kg'],
          ['Case volume (CBM)', l.caseCbm != null ? num(l.caseCbm, 4) : null], ['Pallet volume (CBM)', l.palletCbm != null ? num(l.palletCbm, 2) : null, 'cbm'],
          ['Cases per layer', num(l.casesPerLayer), 'cases_per_layer'], ['Layers per pallet', num(l.layersPerPallet), 'layers_per_pallet'],
          ['Cases per pallet', num(l.palletCases), 'pallet_cases'], ['Pallet type', l.palletType, 'pallet_type'], ['Pallet height (mm)', l.palletHeightMm ? num(l.palletHeightMm) : null],
          ['Barcode (GTIN, unit)', l.gtin, 'gtin'], ['Barcode (case, ITF-14)', l.caseGtin, 'case_gtin'],
        ]} /></div>
      </Card>
      <div className="flex flex-col gap-4">
        <Card padded={false}>
          <h3 className="px-4 pb-2 pt-3 text-section text-ink-900">Supply</h3>
          <div className="px-2 pb-2"><KvTable p={p} rows={[
            ['Country of origin', l.origin, 'origin'],
            ['Manufacturing site', l.site ? <Link to={linkTo.site(l.site.id)} className="link">{l.site.name}</Link> : null],
            ['HS / commodity code', l.hsCode, 'hs_code'], ['Lead time (days)', num(l.leadTimeDays), 'lead_time_days'], ['Minimum order quantity (cases)', num(l.moqCases), 'moq_cases'],
            ['Shelf life / storage', l.storage, 'storage'],
            ['Available in markets', p.markets.length ? p.markets.map(m => m.name).join(', ') : null],
          ]} /></div>
        </Card>
      </div>
      <div className="lg:col-span-2">
        <Card>
          <SectionHeader title="Stock" actions={can('orders.request') && <TextLink to={`/supply-chain/orders/new?sku=${encodeURIComponent(p.sku)}`}>Reorder</TextLink>} />
          <DataTable compact data={p.stock} rowKey={r => `${r.market}-${r.location}`} empty={<EmptyState compact title="No stock records yet">Stock positions appear here once the supply data is loaded.</EmptyState>} columns={[
            { key: 'marketName', label: 'Market', render: r => <span className="whitespace-nowrap">{r.marketName}</span> }, { key: 'location', label: 'Location', render: r => <span className="text-small">{r.location}</span> },
            { key: 'cases', label: 'Stock (cases)', align: 'right', render: r => num(r.cases) }, { key: 'weeklyUsage', label: 'Weekly usage', align: 'right', render: r => <TC value={num(r.weeklyUsage)} /> },
            { key: 'daysCover', label: 'Days of cover', align: 'right', render: r => (r.daysCover == null ? '–' : num(r.daysCover)) },
            { key: 'status', label: 'Status', render: r => <StatusBadge tone={STOCK_STATUS[r.status][0]} label={STOCK_STATUS[r.status][1]} dot /> },
          ]} />
        </Card>
      </div>
    </div>
  );
}

// ───────── Tab: Pricing (CAT-038..040) ─────────
function PricingTab({ p }) {
  const pr = p.pricing;
  if (!pr) return null;
  const hist = pr.history || [];
  const chart = hist.map(h => ({ label: date(h.effective), price: h.price?.amount }));
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
      <Card padded={false}>
        <h3 className="px-4 pb-2 pt-3 text-section text-ink-900">Current price</h3>
        <div className="px-2 pb-2"><KvTable p={p} rows={[
          ['Agreed price per case', pr.agreedPrice ? money(pr.agreedPrice) : null, 'price_minor'], ['Per 1,000 units', pr.per1000 ? money(pr.per1000) : null],
          ['Currency', pr.currency], ['Valid from', date(pr.validFrom)], ['Valid to', date(pr.validTo)], ['Price basis', pr.basis],
          ['Agreement', pr.agreement ? <span><Link to={linkTo.agreement(pr.agreement.id)} className="link">{pr.agreement.title}</Link> · <Link to="/commercial/agreements" className="link">All agreements</Link></span> : null],
        ]} /></div>
      </Card>
      <Card className="lg:col-span-2">
        <SectionHeader title="Price history" link={`/commercial/notices?sku=${encodeURIComponent(p.sku)}`} linkLabel="Price notices for this product" />
        {hist.length ? (
          <>
            <ChartFrame title="Price per case" summary={`Price per case from ${date(hist[0].effective)} to ${date(hist[hist.length - 1].effective)}`} data={chart} columns={[{ key: 'label', label: 'Effective' }, { key: 'price', label: 'Price' }]} height={180}>
              <TrendLine data={chart} series={[{ key: 'price', name: 'Price per case', color: C.c1 }]} height={180} yFmt={v => money(v, { dp: 2 })} />
            </ChartFrame>
            <DataTable compact className="mt-3" data={[...hist].reverse()} rowKey={r => `${r.effective}-${r.market}`} columns={[
              { key: 'effective', label: 'Effective', render: r => <span className="whitespace-nowrap">{date(r.effective)}</span> }, { key: 'price', label: 'Price', align: 'right', render: r => money(r.price) },
              { key: 'changePct', label: 'Change %', align: 'right', render: r => (r.changePct == null ? '–' : signed(r.changePct, 1, '%')) },
              { key: 'reason', label: 'Reason', render: r => <TC value={r.reason} /> }, { key: 'noticeRef', label: 'Notice', render: r => (r.noticeRef ? <Link className="link" to={linkTo.notice(r.noticeRef)}>{r.noticeRef}</Link> : '–') },
            ]} />
          </>
        ) : <EmptyState compact title="No price history yet" />}
      </Card>
      <Card className="lg:col-span-3">
        <SectionHeader title="Volume and spend" sub="Last 12 months, delivered orders, in your market filter" />
        {pr.volume ? (
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            {[['Cases', num(pr.volume.cases)], ['Units', num(pr.volume.units)], ['Spend', money(pr.volume.spend, { compact: true })], ['Share of total spend', pr.volume.sharePct != null ? pct(pr.volume.sharePct, 2) : null]].map(([k, v]) => (
              <div key={k}><p className="text-small text-ink-500">{k}</p><p className="tnum text-kpi-sm text-ink-900"><TC value={v} /></p></div>
            ))}
          </div>
        ) : <EmptyState compact title="No order data" />}
      </Card>
    </div>
  );
}

// ───────── Tab: Quality & Testing (CAT-041..043) ─────────
function QualityTab({ p }) {
  const [hist, setHist] = useState(false);
  const tests = hist ? p.tests : p.tests.filter(t => t.latest);
  const c = p.complaints;
  return (
    <div className="grid grid-cols-1 gap-4">
      <Card>
        <SectionHeader title="Test results" actions={<>
          {p.tests.some(t => !t.latest) && <Button variant="tertiary" size="sm" onClick={() => setHist(h => !h)}>{hist ? 'Latest only' : 'Show history'}</Button>}
          <TextLink to={`/enquiries/new?sku=${encodeURIComponent(p.sku)}&category=quality`}>Request a test</TextLink></>} />
        <DataTable compact data={tests} empty={<EmptyState compact title="No test results yet" />} columns={[
          { key: 'test', label: 'Test', render: t => <span className={cx(!t.latest && 'text-ink-500')}>{t.test}</span> }, { key: 'method', label: 'Method / standard', render: t => <span className="text-small"><TC value={t.method} /></span> },
          { key: 'result', label: 'Result', className: 'whitespace-nowrap', render: t => <TC value={t.result} /> }, { key: 'specification', label: 'Specification', render: t => <TC value={t.specification} /> },
          { key: 'outcome', label: 'Outcome', render: t => <StatusBadge status={t.outcome} /> }, { key: 'date', label: 'Date', className: 'whitespace-nowrap', render: t => date(t.date) },
          { key: 'lab', label: 'Laboratory', render: t => <span className="text-small"><TC value={t.lab} /></span> }, { key: 'independent', label: 'Independent', render: t => (t.independent ? 'Yes' : 'No') },
          { key: 'documentId', label: 'Report', align: 'center', render: t => (t.documentId ? <button type="button" className="rounded p-1 text-ink-500 hover:bg-canvas-alt hover:text-ink-900" aria-label={`Download ${t.test} report`} onClick={() => download(`/documents/${t.documentId}/download`)}><Download size={16} /></button> : '–') },
        ]} />
      </Card>
      <Card>
        <SectionHeader title="Factory QC" sub="Last 10 batches" link={`/manufacturing/batches?sku=${encodeURIComponent(p.sku)}`} linkLabel="All batches" />
        <DataTable compact data={p.batches} rowKey={b => b.batch} rowTo={b => linkTo.batch(b.batch)} empty={<EmptyState compact title="No batches recorded yet" />} columns={[
          { key: 'batch', label: 'Batch', render: b => <span className="whitespace-nowrap">{b.batch}</span> }, { key: 'siteName', label: 'Site' }, { key: 'produced', label: 'Produced', render: b => <span className="whitespace-nowrap">{date(b.produced)}</span> },
          { key: 'qtyCases', label: 'Cases', align: 'right', render: b => num(b.qtyCases) }, { key: 'inspected', label: 'Inspected', align: 'right', render: b => <TC value={num(b.inspected)} /> },
          { key: 'defectsPpm', label: 'Defects (ppm)', align: 'right', render: b => <TC value={num(b.defectsPpm)} /> }, { key: 'result', label: 'Result', render: b => <StatusBadge status={b.result} /> },
          { key: 'coa', label: 'CoA', align: 'center', render: b => (b.coaDocumentId ? <button type="button" className="rounded p-1 text-ink-500 hover:bg-canvas-alt hover:text-ink-900" aria-label={`Download certificate of analysis for ${b.batch}`} onClick={e => { e.stopPropagation(); download(`/documents/${b.coaDocumentId}/download`); }}><Download size={16} /></button> : '–') },
        ]} />
      </Card>
      <Card>
        <SectionHeader title="Complaints" link={`/complaints/new?sku=${encodeURIComponent(p.sku)}`} linkLabel="Raise a complaint" />
        <div className="mb-3 flex flex-wrap gap-8">
          <div><p className="text-small text-ink-500">Last 12 months</p><p className="tnum text-kpi-sm text-ink-900">{num(c.last12m)}</p></div>
          <div><p className="text-small text-ink-500">Per million units</p><p className="tnum text-kpi-sm text-ink-900">{c.perMillion == null ? '–' : num(c.perMillion, 2)}</p></div>
        </div>
        {c.open.length ? (
          <DataTable compact data={c.open} rowKey={r => r.ref} rowTo={r => linkTo.complaint(r.ref)} columns={[
            { key: 'ref', label: 'Reference', render: r => <span className="whitespace-nowrap">{r.ref}</span> }, { key: 'ctype', label: 'Type', render: r => String(r.ctype).replace(/_/g, ' ') }, { key: 'severity', label: 'Severity', render: r => <StatusBadge status={r.severity} /> },
            { key: 'marketCode', label: 'Market' }, { key: 'raisedAt', label: 'Raised', render: r => date(r.raisedAt) }, { key: 'status', label: 'Status', render: r => <StatusBadge status={r.status} /> },
          ]} />
        ) : <p className="text-body text-ink-500">No open complaints for this product.</p>}
      </Card>
    </div>
  );
}

// ───────── Tab: Compliance (CAT-044..046) ─────────
function ComplianceTab({ p }) {
  const s = p.sustainability;
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <Card className="lg:col-span-2">
        <SectionHeader title="Regulation status" link="/compliance" linkLabel="Compliance" />
        <DataTable compact data={p.regulations} rowKey={r => r.code} empty={<EmptyState compact title="Regulation status not yet assessed">Zeus QA records the status of each regulation for this product. See the key documents below for the evidence in place.</EmptyState>} columns={[
          { key: 'shortName', label: 'Regulation', render: r => <Link className="link" to={linkTo.regulation(r.code)}>{r.shortName}</Link> },
          { key: 'status', label: 'Status', render: r => <StatusBadge status={r.status} /> }, { key: 'basis', label: 'Basis', render: r => <span className="text-small"><TC value={r.basis} /></span> },
          { key: 'documentId', label: 'Evidence', render: r => (r.documentId ? <Link className="link" to={linkTo.document(r.documentId)}>Open</Link> : '–') },
          { key: 'reviewedAt', label: 'Last reviewed', render: r => (r.reviewedAt ? `${date(r.reviewedAt)}${r.reviewedBy ? ` · ${r.reviewedBy}` : ''}` : <TC />) },
          { key: 'nextReview', label: 'Next review', render: r => <TC value={date(r.nextReview)} /> },
        ]} />
      </Card>
      <Card>
        <SectionHeader title="Material and sustainability" />
        {s.components.length > 0 && (
          <DataTable compact className="mb-3" data={s.components} rowKey={c => c.component} columns={[
            { key: 'component', label: 'Component' }, { key: 'material', label: 'Material' }, { key: 'weightG', label: 'Weight (g)', align: 'right', render: c => num(c.weightG, 2) },
            { key: 'pct', label: '%', align: 'right', render: c => (c.pct == null ? '–' : pct(c.pct, 0)) }, { key: 'recycledPct', label: 'Recycled', align: 'right', render: c => (c.recycledPct == null ? <TC /> : `${c.recycledPct}%`) },
          ]} />
        )}
        <KvTable p={p} rows={[
          ['Material group', s.materialGroupName], ['Recycled content', s.recycledPct != null ? `${s.recycledPct}%` : null, 'recycled_pct'],
          ['Recyclable', yesNo(s.recyclable), 'recyclable'], ['Recycling stream', s.recyclingStream, 'recycling_stream'],
          ['Certified fibre', s.fibreCert === 'none' ? 'None (not a fibre product)' : s.fibreCertificate ? <span>{s.fibreCert} · {s.fibreCertificate.certNumber}{s.fibreCertificate.documentId && <> · <Link className="link" to={linkTo.document(s.fibreCertificate.documentId)}>Certificate</Link></>}<span className="text-caption text-ink-500"> (valid to {date(s.fibreCertificate.expires)})</span></span> : s.fibreCert, 'fibre_cert'],
          ['PPWR status', s.ppwrStatus, 'ppwr_status'], ['Carbon footprint', s.co2eKgPer1000 != null ? `${num(s.co2eKgPer1000, 2)} kg CO₂e per 1,000 units` : null, 'co2e_kg_per_1000'],
        ]} />
      </Card>
      <Card>
        <SectionHeader title="EPR data" actions={p.epr.length > 0 && <Button variant="secondary" size="sm" icon={Download} onClick={() => download(`/products/${encodeURIComponent(p.sku)}/epr`, { format: 'csv' })}>EPR data (CSV)</Button>} />
        <DataTable compact data={p.epr} rowKey={r => `${r.market}-${r.country}`} empty={<EmptyState compact title="No EPR schemes recorded yet" />} columns={[
          { key: 'marketName', label: 'Market', render: r => `${r.marketName}${r.country && r.country !== r.marketName ? ` (${r.country})` : ''}` },
          { key: 'packagingCategory', label: 'Packaging category', render: r => <TC value={r.packagingCategory} /> }, { key: 'material', label: 'Material', render: r => <span className="text-small">{p.materialShort}</span> },
          { key: 'weightG', label: 'Weight / unit', align: 'right', render: r => (r.weightG == null ? <TC /> : `${num(r.weightG, 1)} g`) },
          { key: 'feeBand', label: 'Fee band', align: 'right', render: r => (r.feeBand ? `${money(r.feeBand, { dp: 3 })}/kg` : <span className="text-ink-500">Not known</span>) },
        ]} />
      </Card>
    </div>
  );
}

// ───────── Tab: Zeus Trace (CAT-047..049) ─────────
function TraceTab({ p }) {
  const [code, setCode] = useState(''); const [miss, setMiss] = useState(false); const [busy, setBusy] = useState(false); const navigate = useNavigate();
  const trace = async e => {
    e.preventDefault();
    const c = code.trim().toUpperCase(); if (!c) return;
    setBusy(true);
    try {
      const all = await api(`/products/${encodeURIComponent(p.sku)}/batches`, { query: { limit: 100 } });
      const hit = all.find(b => b.batch.toUpperCase() === c || (b.materialLot || '').toUpperCase() === c);
      if (hit) { setMiss(false); navigate(linkTo.batch(hit.batch)); } else setMiss(true);
    } catch { setMiss(true); } finally { setBusy(false); }
  };
  return (
    <div className="grid grid-cols-1 gap-4">
      <Card>
        <SectionHeader title="Trace lookup" />
        <form onSubmit={trace} className="flex max-w-xl flex-wrap items-end gap-3">
          <div className="min-w-[260px] flex-1">
            <label htmlFor="trace-code" className="label">Enter a batch or lot code from the case label</label>
            <Input id="trace-code" value={code} onChange={e => { setCode(e.target.value); setMiss(false); }} placeholder={p.batches[0]?.batch || 'e.g. B-2611-0421'} />
          </div>
          <Button type="submit" loading={busy}>Trace</Button>
        </form>
        {miss && <p className="mt-2 text-small text-danger-fg" role="alert">No batch found with that code. Check the label or ask Zeus.</p>}
      </Card>
      <Card>
        <SectionHeader title="Recent batches" sub="Where each batch was made, how it was released and where it went" link={`/manufacturing/batches?sku=${encodeURIComponent(p.sku)}`} linkLabel="All batches" />
        <DataTable compact data={p.batches} rowKey={b => b.batch} rowTo={b => linkTo.batch(b.batch)} empty={<EmptyState compact title="No batches recorded yet">Batches appear once production records are loaded.</EmptyState>} columns={[
          { key: 'batch', label: 'Batch', render: b => <span className="font-semibold">{b.batch}</span> }, { key: 'siteName', label: 'Site' }, { key: 'produced', label: 'Produced', render: b => date(b.produced) },
          { key: 'qtyCases', label: 'Cases', align: 'right', render: b => num(b.qtyCases) }, { key: 'result', label: 'QC result', render: b => <StatusBadge status={b.result} /> },
          { key: 'shipments', label: 'Shipments', align: 'right', render: b => num(b.shipments) },
          { key: 'markets', label: 'Markets', render: b => (b.markets.length ? <span>{b.markets.map(m => m.name).join(', ')}</span> : <span className="text-ink-500">{b.shipments ? 'At Zeus DC (not yet delivered to your markets)' : 'Not yet shipped'}</span>) },
        ]} />
      </Card>
      <p className="text-small text-ink-500">
        Zeus Trace links each batch to its factory, QC record, shipment and destination market. Case-level scanning is planned.</p>
    </div>
  );
}

// ───────── Tab: Artwork & Documents (CAT-050/051) ─────────
function DocumentsTab({ p }) {
  const { can } = useAuth();
  const [type, setType] = useState('');
  const art = p.documents.filter(d => /artwork/i.test(d.typeId || '') || /artwork/i.test(d.typeName || ''));
  const current = art.find(d => d.documentStatus === 'approved');
  const types = [...new Map(p.documents.map(d => [d.typeId, d.typeName])).entries()];
  const docs = type ? p.documents.filter(d => d.typeId === type) : p.documents;
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
      <Card>
        <SectionHeader title="Artwork" />
        {current ? (
          <div>
            <div className="flex aspect-[4/3] items-center justify-center rounded-md border border-line bg-canvas"><ProductArt product={p} size={140} className="bg-transparent" /></div>
            <p className="mt-2 text-body font-medium text-ink-900">{current.name}</p>
            <p className="text-caption text-ink-500">Version {current.version} · approved {date(current.approvedAt) || date(current.issueDate)}{current.approvedBy ? ` by ${current.approvedBy}` : ''}</p>
            <div className="mt-2 flex items-center justify-between"><StatusBadge status="approved" /><Button variant="secondary" size="sm" icon={Download} onClick={() => download(`/documents/${current.id}/download`)}>Download</Button></div>
            {art.filter(d => d !== current).map(d => <p key={d.id} className="mt-2 flex items-center justify-between text-small"><Link className="link" to={linkTo.document(d.id)}>{d.name} v{d.version}</Link><StatusBadge status={d.documentStatus === 'approved' ? 'superseded' : d.documentStatus} /></p>)}
          </div>
        ) : <EmptyState compact title="No approved artwork yet">Artwork for this product appears here once approved.</EmptyState>}
      </Card>
      <Card className="lg:col-span-2">
        <SectionHeader title="Documents" count={p.documents.length} actions={<>
          {types.length > 1 && <div className="w-48"><Select className="h-8 text-small" aria-label="Filter by type" value={type} onChange={setType} placeholder="All types" options={types.map(([v, l]) => ({ value: v, label: l }))} /></div>}
          {can('documents.upload') && <Button variant="secondary" size="sm" to={`/documents/browse?sku=${encodeURIComponent(p.sku)}&upload=1`}>Upload</Button>}
        </>} />
        <DataTable compact data={docs} empty={<EmptyState compact title="No documents linked yet">Documents appear here once they are approved in the document centre.</EmptyState>} columns={[
          { key: 'name', label: 'Name', render: d => <span className="flex items-center gap-2"><FileTypeIcon mime={d.mime} size={16} /><Link className="hover:text-blue-600" to={linkTo.document(d.id)}>{d.name}</Link></span> },
          { key: 'typeName', label: 'Type', render: d => <span className="text-small">{d.typeName}</span> }, { key: 'version', label: 'Version' },
          { key: 'issueDate', label: 'Issued', render: d => <span className="whitespace-nowrap">{date(d.issueDate)}</span> }, { key: 'expiryDate', label: 'Expires', render: d => <span className="whitespace-nowrap">{date(d.expiryDate) || 'No expiry'}</span> },
          { key: 'status', label: 'Status', render: d => <StatusBadge status={d.status} /> },
          { key: 'dl', label: <span className="relative block"><span className="sr-only">Download</span></span>, align: 'center', render: d => <button type="button" className="rounded p-1 text-ink-500 hover:bg-canvas-alt hover:text-ink-900" aria-label={`Download ${d.name}${d.size ? ` (${bytes(d.size)})` : ''}`} onClick={() => download(`/documents/${d.id}/download`)}><Download size={16} /></button> },
        ]} />
        <div className="mt-3"><TextLink to={`/documents/browse?sku=${encodeURIComponent(p.sku)}`}>Open in document centre</TextLink></div>
      </Card>
    </div>
  );
}

// ───────── Detail pane ─────────
export function ProductDetail({ p }) {
  const { can } = useAuth();
  const loc = useLocation();
  const [tab, setTab] = useParam('tab', 'specifications');
  const [edit, setEdit] = useState(false); const [hist, setHist] = useState(false);
  const tabs = useMemo(() => TABS.filter(t => !t.commercial || can('commercial.view')), [can]);
  const active = tabs.some(t => t.value === tab) ? tab : 'specifications';
  const tabHref = t => { const q = new URLSearchParams(loc.search); if (t === 'specifications') q.delete('tab'); else q.set('tab', t); return `${loc.pathname}?${q}`; };
  return (
    <div className="min-w-0">
      <DetailHeader p={p} onEdit={() => setEdit(true)} onHistory={() => setHist(true)} />
      <Tabs className="mt-4" value={active} onChange={v => setTab(v)} tabs={tabs} />
      <div className="mt-4" role="tabpanel" aria-label={tabs.find(t => t.value === active)?.label}>
        {active === 'specifications' && <SpecsTab p={p} />}
        {active === 'logistics' && <LogisticsTab p={p} />}
        {active === 'pricing' && <PricingTab p={p} />}
        {active === 'quality' && <QualityTab p={p} />}
        {active === 'compliance' && <ComplianceTab p={p} />}
        {active === 'trace' && <TraceTab p={p} />}
        {active === 'documents' && <DocumentsTab p={p} />}
      </div>
      <KeyDocuments p={p} tabHref={tabHref} />
      <EditDrawer open={edit} onClose={() => setEdit(false)} p={p} tab={active} />
      <HistoryDrawer open={hist} onClose={() => setHist(false)} p={p} />
    </div>
  );
}

