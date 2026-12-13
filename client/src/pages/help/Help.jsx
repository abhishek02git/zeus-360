// Help (spec 4.20 GEN-010): Zeus contacts, how-to guides (Markdown files in components/platform/guides), FAQs,
// KPI definitions, Ask Zeus, portal version and release notes.
import { Fragment, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown } from 'lucide-react';
import { PageHeader, Card, Grid, Col, Button, Async, SectionHeader, cx } from '@/components/ui';
import { useApi } from '@/lib/hooks.js';
import { date } from '@/lib/format.js';

const guideFiles = import.meta.glob('../../components/platform/guides/*.md', { query: '?raw', import: 'default', eager: true });
const GUIDES = Object.keys(guideFiles).sort().map(k => {
  const text = guideFiles[k];
  const title = (/^#\s+(.+)$/m.exec(text) || [])[1] || k;
  return { id: k.split('/').pop().replace(/\.md$/, ''), title, body: text.replace(/^#\s+.+$/m, '').trim() };
});

const FAQS = [
  ['Why do some fields say “To confirm”?', 'They are values Zeus is still confirming with Circle K (for example GTINs from the Product & Specs workbook). They are filled in as soon as they are agreed.'],
  ['Why can I not see prices or spend?', 'Commercial data is shown only to category, executive and Zeus account roles. Ask your administrator if your role should include it.'],
  ['Why do I only see one market?', 'Your account is scoped to the markets you work in. Every list, KPI and search result is limited to that scope.'],
  ['How quickly will Zeus answer my enquiry?', 'The first response is due within 1 working day (urgent: 4 working hours) and a resolution within 5 working days (urgent: 2). The thread shows the due time.'],
  ['Where do the numbers come from?', 'Every KPI is computed from the operational records behind it — orders, deliveries, batches, tests and documents — so a tile always adds up to its drill-down. See the KPI definitions below.'],
  ['Who approves documents I upload?', 'Zeus QA approves technical documents; the Zeus account manager approves commercial documents and artwork. You are notified when it is approved or rejected.'],
];

const RELEASES = [
  { version: '1.0.0', date: '2026-12-15', notes: ['First release of Zeus 360° for Circle K: home dashboard, catalogue, supply chain, quality, compliance, sustainability, commercial, NPD, complaints, reports, documents and Ask Zeus.', 'Demonstration data generated from one consistent mock world.'] },
];

/** Minimal Markdown: numbered/bulleted lists, paragraphs, **bold**, *italic*, `code`. */
function Md({ text }) {
  // [label](/in-app/path) renders as an in-app link to the page the guide describes.
  const inline = s => s.split(/(\[[^\]]+\]\(\/[^)]*\)|\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g).map((p, i) =>
    p.startsWith('[') ? (m => <Link key={i} to={m[2]} className="font-medium text-blue-600 hover:underline">{m[1]}</Link>)(/^\[([^\]]+)\]\(([^)]+)\)$/.exec(p))
      : p.startsWith('**') ? <strong key={i}>{p.slice(2, -2)}</strong> : p.startsWith('`') ? <code key={i} className="rounded bg-canvas-alt px-1 text-small">{p.slice(1, -1)}</code>
      : p.startsWith('*') && p.length > 2 ? <em key={i}>{p.slice(1, -1)}</em> : <Fragment key={i}>{p}</Fragment>);
  const blocks = []; let list = null;
  for (const line of text.split('\n')) {
    const m = /^\s*(\d+\.|[-*])\s+(.*)$/.exec(line);
    if (m) { const ordered = /\d/.test(m[1]); if (!list || list.ordered !== ordered) { list = { ordered, items: [] }; blocks.push(list); } list.items.push(m[2]); }
    else if (line.trim()) { list = null; blocks.push({ p: line.trim() }); } else list = null;
  }
  return blocks.map((b, i) => b.items
    ? (b.ordered ? <ol key={i} className="ml-5 list-decimal space-y-1.5 text-body text-ink-700">{b.items.map((x, j) => <li key={j}>{inline(x)}</li>)}</ol>
      : <ul key={i} className="ml-5 list-disc space-y-1.5 text-body text-ink-700">{b.items.map((x, j) => <li key={j}>{inline(x)}</li>)}</ul>)
    : <p key={i} className="text-body text-ink-700">{inline(b.p)}</p>);
}

function Expandable({ title, children, defaultOpen }) {
  const [open, setOpen] = useState(!!defaultOpen);
  return (
    <div className="border-b border-line-soft last:border-0">
      <button type="button" aria-expanded={open} onClick={() => setOpen(o => !o)} className="flex w-full items-center justify-between gap-3 py-2.5 text-left text-body text-ink-900 hover:text-blue-600">
        {title}<ChevronDown size={16} className={cx('shrink-0 text-ink-400 transition-transform', open && 'rotate-180')} aria-hidden />
      </button>
      {open && <div className="space-y-2 pb-4">{children}</div>}
    </div>
  );
}

const fmtTarget = k => k.target == null ? '—' : `${k.targetOp || ''} ${k.unit === '%' ? `${k.target}%` : k.unit === 'EUR' ? `€${k.target}` : `${k.target} ${k.unit || ''}`}`.trim();

export default function Help() {
  const q = useApi(['help'], '/help', undefined, { staleTime: 300_000 });
  return (
    <>
      <PageHeader title="Help"
        actions={<Button to="/enquiries/new">Send an enquiry</Button>} />
      <Async q={q}>{d => (
        <Grid>
          <Col span={12}>
            <Card>
              <SectionHeader title="Zeus contacts" sub={d.emergencyPhone ? `Urgent supply or safety issue out of hours: ${d.emergencyPhone}` : undefined} />
              <div className="grid gap-x-8 gap-y-4 md:grid-cols-3">
                {d.contacts.map(c => (
                  <div key={c.key} className="min-w-0">
                    <p className="text-small text-ink-500">{c.role}</p>
                    <p className="text-body font-medium text-ink-900">{c.name}</p>
                    <p className="text-caption text-ink-500">{c.topics}</p>
                    {c.email && <a href={`mailto:${c.email}`} className="mt-1 block truncate text-small text-blue-600 hover:text-blue-700">{c.email}</a>}
                    {c.phone && <a href={`tel:${c.phone.replace(/\s/g, '')}`} className="tnum block text-small text-ink-700">{c.phone}</a>}
                  </div>
                ))}
              </div>
            </Card>
          </Col>
          <Col span={7}>
            <Card>
              <SectionHeader title="Guides" />
              {GUIDES.map((g, i) => <Expandable key={g.id} title={g.title} defaultOpen={i === 0}><Md text={g.body} /></Expandable>)}
            </Card>
            <Card className="mt-4">
              <SectionHeader title="Frequently asked questions" />
              {FAQS.map(([qq, a]) => <Expandable key={qq} title={qq}><p className="text-body text-ink-700">{a}</p></Expandable>)}
            </Card>
          </Col>
          <Col span={5}>
            <Card>
              <SectionHeader title="KPI definitions" />
              {d.kpis.length ? d.kpis.map(k => (
                <Expandable key={k.metric} title={<span className="flex flex-1 items-center justify-between gap-3"><span>{k.name}</span><span className="text-caption font-normal text-ink-500">Target {fmtTarget(k)}</span></span>}>
                  <p className="text-body text-ink-700">{k.definition}</p>
                  {k.method && <p className="text-small text-ink-500">{k.method}</p>}
                  <p className="text-caption text-ink-500">Unit {k.unit} · {k.goodDirection === 'up' ? 'higher is better' : 'lower is better'}{k.pillar ? ` · ${k.pillar.replace(/_/g, ' ')}` : ''}</p>
                </Expandable>
              )) : <p className="text-body text-ink-500">No KPI definitions yet.</p>}
            </Card>
            <Card className="mt-4">
              <SectionHeader title="About Zeus 360°" />
              <p className="text-body text-ink-700">Version {d.version}{d.environment ? ` · ${d.environment}` : ''}{d.asAt ? ` · data as at ${date(d.asAt)}` : ''}</p>
              {d.supportEmail && <p className="mt-1 text-small text-ink-500">Portal support: <a className="text-blue-600 hover:text-blue-700" href={`mailto:${d.supportEmail}`}>{d.supportEmail}</a></p>}
              {RELEASES.map(r => (
                <div key={r.version} className="mt-3">
                  <p className="text-small font-medium text-ink-900">Release {r.version} · {date(r.date)}</p>
                  <ul className="ml-5 mt-1 list-disc space-y-1 text-small text-ink-700">{r.notes.map(n => <li key={n}>{n}</li>)}</ul>
                </div>
              ))}
            </Card>
          </Col>
        </Grid>
      )}</Async>
    </>
  );
}
