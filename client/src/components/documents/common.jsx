// Document centre private helpers: displayed-status badge, download/preview actions, table styles.
import { StatusBadge } from '@/components/ui';
import { api, download } from '@/lib/api.js';

/** Plain table header / cell styles shared by the document tables (match DataTable). */
export const TH = 'h-9 whitespace-nowrap px-3 text-left text-caption font-medium text-ink-500';
export const TD = 'px-3';

/** Screen-reader-only header text that cannot leak outside a scrolling table. */
export const SrOnly = ({ children }) => <span className="relative block"><span className="sr-only">{children}</span></span>;

export const DISPLAY_LABEL = {
  current: 'Current', expiring: 'Expiring', action_required: 'Action required', pending: 'Pending approval', rejected: 'Rejected',
  draft: 'Draft', archived: 'Archived', superseded: 'Superseded',
};
/** Displayed status (DOC-040). inline = dot + text. */
export function DocStatus({ status, inline = false, className }) {
  return <StatusBadge status={status} label={DISPLAY_LABEL[status]} inline={inline} className={className} />;
}

export const STATUS_OPTIONS = [
  { value: 'current', label: 'Current' }, { value: 'expiring', label: 'Expiring (≤ 90 days)' }, { value: 'action_required', label: 'Action required' },
  { value: 'pending', label: 'Pending approval', zeus: true }, { value: 'rejected', label: 'Rejected', zeus: true },
  { value: 'superseded', label: 'Has superseded versions', zeus: true }, { value: 'archived', label: 'Archived', zeus: true },
  { value: 'approved_current', label: 'Approved and current' }, { value: 'latest_revisions', label: 'Latest revisions (90 days)' },
];

export const downloadDoc = (id, version) => download(`/documents/${id}/download`, version ? { version } : undefined);

/** Fetch a preview as a blob URL (keeps the bearer token; WF-415). */
export async function previewUrl(id, version) {
  const res = await api(`/documents/${id}/preview`, { raw: true, query: version ? { version } : undefined });
  return URL.createObjectURL(await res.blob());
}

export const daysLabel = d => d == null ? null : d < 0 ? `Expired ${-d} d ago` : `${d} days left`;

/** Sentence case that keeps acronyms ("Food Contact & Migration" → "Food contact & migration"). */
export const sentenceCase = s => String(s || '').split(' ').map((w, i) => (i > 0 && /^[A-Z][a-z]+$/.test(w) ? w.toLowerCase() : w)).join(' ');
/** Short category label for lists: drops the bracketed examples ("Certificates (FSC/PEFC/ISO…)" → "Certificates"). */
export const shortCategory = name => sentenceCase(String(name || '').replace(/\s*\((by [^)]*)\)/i, ' $1').replace(/\s*\([^)]*\)\s*$/, '').trim());
