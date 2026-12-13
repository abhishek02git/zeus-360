// Platform module (enquiries, search, notifications, profile, help, administration): shared private components.
import { Link } from 'react-router-dom';
import { StatusBadge, SectionNav, cx, ProductArt, FileTypeIcon } from '@/components/ui';
import { useAuth } from '@/lib/auth.jsx';
import { linkTo } from '@/lib/links.js';

// Enquiry states (spec 5.5). Badge tones follow the spec table: Open / Awaiting Zeus = pending, Awaiting Circle K = info.
const ENQ = {
  open: ['pending', 'Open'], awaiting_zeus: ['pending', 'Awaiting Zeus'], awaiting_customer: ['info', 'Awaiting Circle K'],
  resolved: ['success', 'Resolved'], closed: ['neutral', 'Closed'],
};
/** One neutral status style for enquiries: plain text. Only Urgent (UrgentFlag) carries colour. */
export function EnquiryStatus({ status, className }) {
  const [, label] = ENQ[status] || [];
  return <span className={cx('whitespace-nowrap text-caption text-ink-700', className)}>{label || status}</span>;
}

export const CategoryChip = ({ children, className }) => <span className={cx('text-caption text-ink-500', className)}>{children}</span>;

export function UrgentFlag() {
  return <span className="text-caption font-medium text-danger-fg">Urgent</span>;
}

/** Highlight query tokens in text (4.16: matched text in gold-100). */
export function Highlight({ text, q }) {
  const s = String(text ?? '');
  const toks = (String(q || '').toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).filter(t => t.length >= 2);
  if (!toks.length || !s) return s;
  const re = new RegExp(`(${toks.map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'giu');
  return s.split(re).map((part, i) => i % 2 ? <mark key={i} className="bg-transparent font-semibold text-ink-900">{part}</mark> : part);
}

export const SEARCH_TYPES = [
  { type: 'product', label: 'Products' },
  { type: 'document', label: 'Documents' },
  { type: 'order', label: 'Orders' },
  { type: 'regulation', label: 'Regulations' },
  { type: 'complaint', label: 'Complaints' },
  { type: 'enquiry', label: 'Enquiries' },
  { type: 'report', label: 'Reports' },
];

/** One search result row (NAV-043). */
export function ResultRow({ type, item, q, compact }) {
  return (
    <Link to={item.link} className={cx('-mx-2 flex items-center gap-3 rounded-md px-2 hover:bg-canvas focus-visible:bg-canvas', compact ? 'py-1.5' : 'py-2')}>
      {type === 'product' ? <ProductArt product={item} size={compact ? 28 : 32} />
        : type === 'document' ? <span className="flex w-8 shrink-0 justify-center"><FileTypeIcon mime={item.mime} size={18} /></span> : null}
      <div className="min-w-0 flex-1">
        <p className="truncate text-body text-ink-900"><Highlight text={item.title} q={q} /></p>
        <p className="truncate text-small text-ink-500"><Highlight text={item.subtitle} q={q} /></p>
      </div>
      {item.status && (type === 'enquiry' ? <EnquiryStatus status={item.status} /> : <StatusBadge status={item.status} />)}
    </Link>
  );
}

/** Administration sub-navigation (Users · Audit Log · Settings · Reference Data), filtered by permission. */
export function AdminTabs() {
  return <SectionNav section="admin" />;
}

/** Label per notification type group (NTF-003). */
export const GROUP_LABEL = {
  documents: 'Documents', regulatory: 'Regulatory', supply: 'Supply', samples: 'Samples', complaints: 'Complaints',
  enquiries: 'Enquiries', commercial: 'Commercial', npd: 'Innovation', reports: 'Reports', account: 'Account',
};

export const ORG_LABEL = { zeus: 'Zeus', circle_k: 'Circle K' };

/** Link to the record an audit row refers to, when there is a screen for it. */
export function entityLink(entity, id) {
  if (!id) return null;
  const e = encodeURIComponent(id);
  return {
    user: linkTo.user(e), enquiry: linkTo.enquiry(e), order: linkTo.order(e), complaint: linkTo.complaint(e),
    document: linkTo.document(e), product: linkTo.product(e), report: linkTo.report(e), regulation: linkTo.regulation(e),
    npd: linkTo.npd(e), npd_project: linkTo.npd(e), batch: linkTo.batch(e), shipment: linkTo.shipment(e),
  }[entity] || null;
}
