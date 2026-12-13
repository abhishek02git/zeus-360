// Regulatory & Compliance section chrome: header with tabs, legal footer, shared status helpers.
import { useLocation } from 'react-router-dom';
import { ShieldCheck, Download, Plus } from 'lucide-react';
import { PageHeader, SectionNav, Button, SeedNote, StatusBadge, cx } from '@/components/ui';
import { date } from '@/lib/format.js';
import { useAuth } from '@/lib/auth.jsx';
import { download } from '@/lib/api.js';
import { TONE } from '@/lib/statusStyles.js';

const TABS = [
  { value: 'overview', label: 'Overview', path: '/compliance' },
  { value: 'matrix', label: 'Compliance matrix', path: '/compliance/matrix' },
  { value: 'epr', label: 'EPR by country', path: '/compliance/epr' },
  { value: 'updates', label: 'Updates', path: '/compliance/updates' },
];

/** Keep the global filters (market, category) when moving between tabs. */
function carry(search) {
  const p = new URLSearchParams(search); const keep = new URLSearchParams();
  for (const k of ['market', 'category', 'range']) if (p.get(k)) keep.set(k, p.get(k));
  const s = keep.toString(); return s ? `?${s}` : '';
}

export function ComplianceTabs() {
  return <SectionNav section="compliance" />;
}

/** Section header (REG header block). packQuery = filters for "Download compliance pack". */
export function ComplianceHeader({ tab, filters, packQuery, title, description, trail, extraActions, docTitle }) {
  const { can } = useAuth();
  const { search } = useLocation();
  const actions = (
    <>
      {extraActions}
      {can('regulations.edit') && <Button variant="secondary" icon={Plus} to={`/compliance/updates?new=1${carry(search).replace('?', '&')}`}>Add update</Button>}
      <Button icon={Download} onClick={() => download('/compliance/pack', packQuery)}>Download compliance pack</Button>
    </>
  );
  return (
    <PageHeader section="compliance" title={title || 'Regulatory'} docTitle={docTitle}
      description={description}
      filters={filters} actions={actions} trail={trail} nav={tab ? <ComplianceTabs /> : null} />
  );
}

export function LegalFooter({ seed = true }) {
  return (
    <>
      <p className="mt-6 text-caption text-ink-500">Information provided by Zeus Packaging for guidance. It is not legal advice.</p>
      {seed && <SeedNote>Demonstration data: regulation names, references, dates and scheme names are placeholders for layout; Zeus QA & Compliance verifies each before go-live.</SeedNote>}
    </>
  );
}

// ───────── status helpers ─────────
export const PR_LABEL = { compliant: 'Compliant', not_applicable: 'Not applicable', review_required: 'Review required', action_required: 'Action required' };
export const PR_OPTIONS = Object.entries(PR_LABEL).map(([value, label]) => ({ value, label }));

/** Tone of a regulation status (REG-015). */
export function regTone(status) {
  const s = String(status || '').toLowerCase().replace(/[^a-z]/g, '');
  if (['compliant', 'compliantwhereapplicable', 'registered', 'registeredreporting'].includes(s)) return 'success';
  if (s === 'reviewrequired') return 'warning';
  if (s === 'actionrequired') return 'danger';
  return 'neutral';
}
export const regLabel = r => r.statusLabel || PR_LABEL[r.status] || String(r.status || '').replace(/_/g, ' ').replace(/^\w/, c => c.toUpperCase());

/** Tone for a matrix cell / record bucket. */
export const cellTone = c => !c ? null : c.bucket || (c.status === 'compliant' ? 'success' : c.status === 'review_required' ? 'warning' : c.status === 'action_required' ? 'danger' : 'neutral');
export function cellText(c) {
  if (!c) return 'Not tracked';
  const base = PR_LABEL[c.status] || c.status;
  if (c.status === 'compliant' && c.evidence === 'expiring') return `${base} – evidence expiring`;
  if (c.status === 'compliant' && c.evidence === 'action_required') return `${base} – evidence expired`;
  return base;
}

/** Matrix glyph: one dot per cell in the status colour; a dash for not applicable / not tracked. */
export function CellIcon({ cell, size = 10 }) {
  const tone = cellTone(cell);
  if (!tone || tone === 'neutral') return <span className="text-ink-400" aria-hidden>–</span>;
  return <span className={cx('inline-block rounded-pill', TONE[tone].solid)} style={{ width: size, height: size }} aria-hidden />;
}


/** Review state of a regulatory update (REG-040). */
export function ReviewState({ u }) {
  if (!u.review) return <StatusBadge status="draft" />;
  if (u.review === 'reviewed') return <span className="shrink-0 whitespace-nowrap text-right text-caption text-ink-500" title={`Reviewed by ${u.reviewedBy} on ${date(u.reviewedAt)}`}>Reviewed {date(u.reviewedAt)}</span>;
  return <StatusBadge tone="warning" label="To review" className="shrink-0" />;
}

