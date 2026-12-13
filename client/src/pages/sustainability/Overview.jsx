// Sustainability overview (spec 4.9.1, SUS-001..009; design rules v2). Every figure is computed by the API.
import { Link } from 'react-router-dom';
import { Download } from 'lucide-react';
import { Card, SectionHeader, Grid, Col, Async, KpiRow, StatusBadge, SeedNote, DataTable, FileTypeIcon, NotFiltered, useFilters } from '@/components/ui';
import { useApi, useParam } from '@/lib/hooks.js';
import { download } from '@/lib/api.js';
import { num, pct, signed, date } from '@/lib/format.js';
import { SusHeader, InfoKpi, RecyclableCell, FibreCell, PpwrCell, GoalPanel } from '@/components/sustainability/parts.jsx';
import { MaterialMix, TrendChart, Circularity } from '@/components/sustainability/charts.jsx';
import { linkTo } from '@/lib/links.js';

export default function Overview() {
  const gf = useFilters(['market', 'category', 'range']);
  const q = useApi('sustainability-overview', '/sustainability/overview', gf.query);
  const [trendMode, setTrendMode] = useParam('trend', 'rolling');
  return (
    <>
      <SusHeader gf={gf} />
      <Async q={q}>{d => <Body d={d} gf={gf} trendMode={trendMode} setTrendMode={setTrendMode} />}</Async>
      <p className="mt-4 text-caption text-ink-500">Calculated from delivered volumes and product weights held by Zeus. CO₂e uses cradle-to-gate material emission factors plus freight.</p>
      <SeedNote />
    </>
  );
}

function Body({ d, gf, trendMode, setTrendMode }) {
  const k = Object.fromEntries(d.kpis.map(x => [x.key, x]));
  const per = `${date(d.period.from)} – ${date(d.period.to)}, compared with ${date(d.period.priorFrom)} – ${date(d.period.priorTo)}.`;
  const detail = x => ({ ...x, detail: per });
  return (
    <div className="space-y-5">
      <KpiRow cols={6}>
        <InfoKpi label="Packaging weight" kpi={detail(k.weight)} value={signed(k.weight.value, 1, '%')}
          sub={k.weight.tonnesChange != null ? `${signed(k.weight.tonnesChange, 0)} t vs prior year` : 'vs prior year'} />
        <InfoKpi label="Recycled plastic" kpi={detail(k.recycled)} value={k.recycled.value == null ? null : signed(k.recycled.value, 0)} unit={k.recycled.value == null ? null : ' pts'}
          sub={k.recycled.currentPct != null ? `Now ${pct(k.recycled.currentPct, 0)} of plastics` : null} />
        <InfoKpi label="Certified fibre" kpi={detail(k.fibre)} value={pct(k.fibre.value, 0)} sub="FSC or PEFC, by weight" />
        <InfoKpi label="Packaging CO₂e" kpi={detail(k.co2e)} value={signed(k.co2e.value, 1, '%')}
          sub={k.co2e.tonnesChange != null ? `${signed(k.co2e.tonnesChange, 0)} t vs prior year` : null} />
        <InfoKpi label="Recyclable" kpi={detail(k.recyclability)} value={pct(k.recyclability.value, 0)} sub="By weight" />
        <InfoKpi label="PPWR readiness" kpi={{ ...k.ppwr, detail: `${k.ppwr.compliant} of ${k.ppwr.inScope} in-scope products compliant.` }} value={pct(k.ppwr.value, 0)}
          sub={`${k.ppwr.compliant} of ${k.ppwr.inScope} products`} to="/compliance/regulations/PPWR" />
      </KpiRow>
      {gf.filters.category && <p className="text-caption text-ink-500">PPWR readiness counts products in the selected category.</p>}

      <Grid>
        <Col span={4}>
          <Card className="h-full">
            <SectionHeader title="Material mix" sub={`${num(d.materialMix?.totalTonnes)} t supplied, by weight`} />
            <MaterialMix mix={d.materialMix} />
          </Card>
        </Col>
        <Col span={8}>
          <Card className="h-full"><TrendChart trend={d.trend} mode={trendMode} onMode={setTrendMode} /></Card>
        </Col>

        <Col span={8}>
          <Card className="h-full">
            <SectionHeader title="Reduction initiatives" count={d.initiatives.length}
              sub={d.initiativeTotals.tonnesSaved != null ? `Circle K range, delivered and in progress: ${num(d.initiativeTotals.tonnesSaved)} t less material a year` : null}
              link="/sustainability/initiatives" linkLabel="All initiatives" />
            <DataTable compact stickyFirst={false} data={d.initiatives} rowTo={i => `/sustainability/initiatives?id=${i.id}`}
              empty={<p className="py-6 text-center text-body text-ink-500">No initiatives recorded.</p>}
              columns={[
                { key: 'title', label: 'Initiative', wrap: true, className: 'min-w-[200px]' },
                { key: 'changeLabel', label: 'Change', wrap: true, className: 'min-w-[200px] normal-nums text-ink-700' },
                { key: 'tonnesSaved', label: 't / year', align: 'right', render: i => (i.tonnesSaved == null ? '–' : num(i.tonnesSaved, 0)) },
                { key: 'status', label: 'Status', render: i => <StatusBadge status={i.status} /> },
              ]} />
          </Card>
        </Col>
        <Col span={4}>
          <GoalPanel goal={d.goal} />
        </Col>

        <Col span={8}>
          <Card className="h-full">
            <SectionHeader title="Product profile" sub="Featured Circle K products" link="/sustainability/products" linkLabel="All products" />
            {(gf.filters.market || gf.filters.category) && <NotFiltered by="market or category" />}
            <DataTable compact stickyFirst={false} data={d.profile} rowKey={r => r.sku}
              rowTo={r => `${linkTo.product(r.sku)}?tab=compliance`}
              columns={[
                { key: 'name', label: 'Product', className: 'py-1.5', render: r => (
                  <span className="block leading-tight"><span className="block">{r.name}</span><span className="block text-caption font-normal normal-nums text-ink-500">{r.sku}</span></span>) },
                { key: 'material', label: 'Material' },
                { key: 'recycledPct', label: 'Recycled', align: 'right', render: r => (r.recycledPct == null ? <span className="text-ink-500">To confirm</span> : pct(r.recycledPct, 0)) },
                { key: 'weightG', label: 'Weight', align: 'right', render: r => (r.weightG == null ? <span className="text-ink-500">To confirm</span> : `${num(r.weightG, 1)} g`) },
                { key: 'recyclable', label: 'Recyclable', render: r => <RecyclableCell value={r.recyclable} /> },
                { key: 'fibreCert', label: 'FSC/PEFC', render: r => <FibreCell value={r.fibreCert} /> },
                { key: 'ppwrStatus', label: 'PPWR', render: r => <PpwrCell status={r.ppwrStatus} /> },
              ]} />
          </Card>
        </Col>
        <Col span={4}>
          <Card className="h-full">
            <SectionHeader title="Reports" />
            <Downloads items={d.downloads} query={gf.query} />
          </Card>
        </Col>

        <Col span={6}>
          <Card className="h-full">
            <SectionHeader title="Credentials" />
            <Credentials items={d.credentials} />
          </Card>
        </Col>
        <Col span={6}>
          <Card className="h-full">
            <SectionHeader title="Circularity" sub="How Zeus applies each step to the Circle K range" />
            <Circularity />
          </Card>
        </Col>
      </Grid>
    </div>
  );
}

/** Credentials: one row style — name and status on one line, full description below. */
function Credentials({ items }) {
  if (!items.length) return <p className="py-6 text-center text-body text-ink-500">No credentials recorded.</p>;
  return (
    <ul>
      {items.map(c => {
        // "Compliant (41 of 44; 3 under review)" → "41 of 44 compliant": one short label per row.
        const m = String(c.statusLabel || '').match(/^(.+?) \((\d+ of \d+)/);
        const label = m ? `${m[2]} ${m[1].toLowerCase()}` : c.statusLabel || undefined;
        const inner = (
          <>
            <span className="flex items-baseline justify-between gap-3">
              <span className="text-body font-medium text-ink-900">{c.name}</span>
              <StatusBadge status={c.status} label={label} inline title={c.statusLabel} className="shrink-0" />
            </span>
            <span className="block text-caption text-ink-500">{c.description}</span>
          </>
        );
        return (
          <li key={c.id} className="border-b border-line-soft last:border-0">
            {c.documentId
              ? <Link to={linkTo.document(c.documentId)} title={c.documentName} className="block py-2 hover:bg-canvas">{inner}</Link>
              : <div className="py-2">{inner}</div>}
          </li>
        );
      })}
    </ul>
  );
}

function Downloads({ items, query }) {
  if (!items?.length) return <p className="text-body text-ink-500">No reports pinned.</p>;
  return (
    <ul>
      {items.map(it => {
        let name, onDl, file = 'x.pdf';
        if (it.kind === 'generated') { file = 'x.xlsx'; name = <button type="button" className="text-left hover:text-blue-600 hover:underline" onClick={() => download(it.href, query)}>{it.label}</button>; onDl = () => download(it.href, query); }
        else if (it.kind === 'document') { file = it.mime || file; name = <Link to={linkTo.document(it.documentId)} className="hover:text-blue-600 hover:underline" title={it.documentName}>{it.label}</Link>; onDl = () => download(`/documents/${it.documentId}/download`); }
        else if (it.kind === 'report') { name = <Link to={linkTo.report(it.reportId)} className="hover:text-blue-600 hover:underline">{it.label}</Link>; }
        else if (it.kind === 'collection') {
          name = <Link to={`/documents/browse?${it.query || ''}`} className="hover:text-blue-600 hover:underline">{it.label}</Link>;
          // The PPWR pack downloads as the compliance evidence ZIP for PPWR (spec 6.5.7 /compliance/pack).
          if (/ppwr/i.test(`${it.label} ${it.query}`)) { file = 'x.zip'; onDl = () => download('/compliance/pack', { regulation: 'PPWR', market: query.market, category: query.category }); }
        }
        else name = <span className="text-ink-500">{it.label} (not yet available)</span>;
        return (
          <li key={it.label} className="flex h-10 items-center gap-3 border-b border-line-soft last:border-0">
            <FileTypeIcon name={file} mime={file} size={18} />
            <span className="min-w-0 flex-1 truncate text-body text-ink-900" title={it.label}>{name}</span>
            {onDl && <button type="button" onClick={onDl} aria-label={`Download ${it.label}`} className="rounded p-1.5 text-ink-500 hover:bg-canvas-alt hover:text-blue-600"><Download size={16} aria-hidden /></button>}
          </li>
        );
      })}
    </ul>
  );
}
