// Compliance Matrix (spec 4.8.3, REG-020..023): products × regulations, grouped by store zone.
import { Fragment } from 'react';
import { Link } from 'react-router-dom';
import { Download } from 'lucide-react';
import { Card, Async, GlobalFilters, useFilters, Select, Checkbox, Button, EmptyState, FilterEmpty, cx } from '@/components/ui';
import { useApi, useListParams, useReference } from '@/lib/hooks.js';
import { download } from '@/lib/api.js';
import { num, date } from '@/lib/format.js';
import { ComplianceHeader, LegalFooter, CellIcon, cellText, PR_OPTIONS } from '@/components/compliance/Section.jsx';
import { RecordDrawer } from '@/components/compliance/RecordDrawer.jsx';
import { linkTo } from '@/lib/links.js';

export default function Matrix() {
  const gf = useFilters(['market', 'category']);
  const ref = useReference();
  const [p, set] = useListParams({ zone: '', material: '', regulation: '', status: '', attention: '', cell: '' });
  const query = { ...gf.query, zone: p.zone || undefined, material: p.material || undefined, regulation: p.regulation || undefined, status: p.status || undefined, attention: p.attention || undefined };
  const q = useApi('compliance-matrix', '/compliance/matrix', query);
  const sel = 'h-8 w-auto min-w-[140px] text-small';
  const extra = (
    <>
      <div><Select aria-label="Store zone" className={sel} value={p.zone} onChange={v => set({ zone: v })} placeholder="All zones"
        options={[...(ref?.zones || []).map(z => ({ value: z.id, label: z.name })), { value: 'reference', label: 'Reference range' }]} /></div>
      <div><Select aria-label="Material" className={sel} value={p.material} onChange={v => set({ material: v })} placeholder="All materials"
        options={(ref?.materialGroups || []).map(m => ({ value: m.id, label: m.name }))} /></div>
      <div><Select aria-label="Regulation" className={sel} value={p.regulation} onChange={v => set({ regulation: v })} placeholder="All regulations"
        options={(q.data?.regulations || []).map(r => ({ value: r.slug, label: r.code }))} /></div>
      <div><Select aria-label="Status" className={sel} value={p.status} onChange={v => set({ status: v })} placeholder="All statuses" options={PR_OPTIONS} /></div>
      <Checkbox className="ml-2 text-small" checked={p.attention === '1'} onChange={v => set({ attention: v ? '1' : '' })} label="Only items needing attention" />
    </>
  );
  return (
    <>
      <ComplianceHeader tab="matrix" packQuery={{ ...gf.query, regulation: p.regulation || undefined }} filters={<GlobalFilters gf={gf} show={['market', 'category']} extra={extra} />} />
      <Card padded={false}>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
          <div>
            <h2 className="text-section text-ink-900">Products by regulation</h2>
            {q.data && <p className="text-caption text-ink-500">{num(q.data.totals.products)} products · {num(q.data.totals.attention)} needing attention</p>}
          </div>
          <div className="flex items-center gap-4">
            <Key />
            <Button variant="secondary" size="sm" icon={Download} onClick={() => download('/compliance/matrix', { ...query, format: 'xlsx' })}>Export</Button>
          </div>
        </div>
        <Async q={q}>{d => <Table d={d} onCell={(sku, code) => set({ cell: `${sku}:${code}` })} reset={() => set({ zone: '', material: '', regulation: '', status: '', attention: '' })} />}</Async>
      </Card>
      <RecordDrawer value={p.cell} onClose={() => set({ cell: '' })} />
      <LegalFooter />
    </>
  );
}

function Table({ d, onCell, reset }) {
  if (!d.regulations.length) return <EmptyState title="No regulations recorded yet" />;
  if (!d.groups.length) return <FilterEmpty onReset={reset} />;
  const cols = 1 + d.regulations.length + 3;
  return (
    <div className="overflow-x-auto scrollbar-thin">
      <table className="w-full border-collapse text-body">
        <thead>
          <tr className="border-b border-line bg-canvas">
            <th scope="col" className="sticky left-0 z-[3] h-9 min-w-[260px] bg-canvas px-3 text-left text-caption font-medium text-ink-500">Product</th>
            {d.regulations.map(r => <th key={r.slug} scope="col" className="whitespace-nowrap px-2 text-center text-caption font-medium text-ink-500" title={r.name}><Link to={linkTo.regulation(r.slug)} className="hover:text-blue-600 hover:underline">{r.shortName || r.code}</Link></th>)}
            <th scope="col" className="whitespace-nowrap border-l border-line px-3 text-left text-caption font-medium text-ink-500">Recyclable</th>
            <th scope="col" className="whitespace-nowrap px-3 text-right text-caption font-medium text-ink-500">Recycled content</th>
            <th scope="col" className="whitespace-nowrap px-3 text-left text-caption font-medium text-ink-500">Certified fibre</th>
          </tr>
        </thead>
        <tbody>
          {d.groups.map(g => (
            <Fragment key={g.zone}>
              <tr className="bg-canvas-alt">
                <th scope="colgroup" colSpan={cols} className="sticky left-0 h-8 bg-canvas-alt px-3 text-left text-small font-medium text-ink-700">{zoneLabel(g.zoneName)} <span className="ml-1 font-normal text-ink-400">{g.rows.length}</span></th>
              </tr>
              {g.rows.map(r => (
                <tr key={r.sku} className="group h-10 border-b border-line-soft">
                  <th scope="row" className="sticky left-0 z-[1] whitespace-nowrap bg-surface px-3 text-left font-normal group-hover:bg-canvas">
                    <Link to={`${linkTo.product(r.sku)}?tab=compliance`} className="font-medium text-blue-600 hover:underline">{r.sku}</Link> <span className="ml-1 text-small text-ink-500">{r.name}</span>
                  </th>
                  {d.regulations.map(reg => {
                    const c = r.cells[reg.slug];
                    const tip = c ? `${reg.code}: ${cellText(c)}${c.basis ? ` · ${c.basis}` : ''}${c.documentName ? ` · ${c.documentName}` : ''}${c.expiry ? ` (expires ${date(c.expiry)})` : ''}` : `${reg.code}: not tracked`;
                    return (
                      <td key={reg.slug} className="px-2 text-center">
                        {c ? (
                          <button type="button" onClick={() => onCell(r.sku, reg.slug)} title={tip} className="inline-flex h-8 w-8 items-center justify-center rounded hover:bg-canvas-alt">
                            <CellIcon cell={c} /><span className="sr-only">{tip}</span>
                          </button>
                        ) : <span className="text-ink-400" title={tip}>–<span className="sr-only">{tip}</span></span>}
                      </td>
                    );
                  })}
                  <td className="whitespace-nowrap border-l border-line px-3 text-ink-700">{r.recyclable === 1 ? 'Yes' : r.recyclable === 0 ? 'No' : <span className="text-ink-500">To confirm</span>}</td>
                  <td className="tnum whitespace-nowrap px-3 text-right text-ink-700">{r.recycledPct == null ? <span className="text-ink-500">To confirm</span> : `${num(r.recycledPct)}%`}</td>
                  <td className="whitespace-nowrap px-3 text-ink-700">{r.fibreCert === 'none' ? <span className="text-ink-400">–</span> : r.fibreCert ? r.fibreCert : <span className="text-ink-500">To confirm</span>}</td>
                </tr>
              ))}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Key() {
  const items = [['compliant', 'Compliant'], ['review_required', 'Review / expiring'], ['action_required', 'Action required'], ['not_applicable', 'Not applicable']];
  return (
    <div className="hidden items-center gap-3 text-caption text-ink-700 lg:flex" aria-hidden>
      {items.map(([s, l]) => <span key={s} className="flex items-center gap-1.5"><CellIcon cell={{ status: s }} size={8} />{l}</span>)}
    </div>
  );
}

/** Sentence case for zone names, keeping brand tokens such as K-Freeze. */
const zoneLabel = n => String(n || '').split(' ').map((w, i) => i === 0 || /^[A-Z]-|^[A-Z]{2,}$/.test(w) ? w : w.toLowerCase()).join(' ');
