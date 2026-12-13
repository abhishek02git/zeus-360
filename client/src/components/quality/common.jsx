// Quality pillar shared UI: section tabs, status/severity badges, certificate chips, KPI rows from the API.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Factory, ShieldCheck, Boxes, Gauge, ClipboardCheck, AlertTriangle, FlaskConical, Percent, Award, PackageCheck, CalendarClock,
  RotateCcw, MessageSquareWarning, TrendingDown, Timer, Hourglass, ListChecks, Check, X, Clock, CircleDashed, FileText,
} from 'lucide-react';
import { SectionNav, StatusBadge, KpiTile, KpiRow, cx } from '@/components/ui';
import { statusStyle } from '@/lib/statusStyles.js';
import { api } from '@/lib/api.js';
import { date } from '@/lib/format.js';
import { linkTo } from '@/lib/links.js';

// ───────── section tab strips ─────────
// Section navigation (rule 3.3): items come from lib/sections.js; the current page is taken from the URL.
export function MfgTabs() { return <SectionNav section="manufacturing" />; }
export function TestTabs() { return <SectionNav section="testing" />; }

// ───────── badges (tones come from statusStyle keys; labels follow spec 5.3) ─────────
const COMPLAINT = {
  draft: ['draft', 'Draft'], new: ['new', 'New'], acknowledged: ['in_progress', 'Acknowledged'], investigating: ['under_investigation', 'Under investigation'],
  capa_proposed: ['capa_proposed', 'CAPA proposed'], implementing: ['implementation', 'Implementation'], verifying: ['verification', 'Verification'],
  closed: ['completed', 'Closed'], not_justified: ['closed', 'Not justified'], withdrawn: ['cancelled', 'Withdrawn'],
};
export const COMPLAINT_LABEL = Object.fromEntries(Object.entries(COMPLAINT).map(([k, v]) => [k, v[1]]));
export function ComplaintStatus({ status, severity, className }) {
  const [key, label] = COMPLAINT[status] || [status, null];
  const tone = status === 'new' ? (severity === 'critical' ? 'danger' : 'pending') : statusStyle(key).tone;
  return <StatusBadge status={key} tone={tone} label={label || statusStyle(status).label} className={className} />;
}
const SEV = { critical: ['critical', 'Critical'], major: ['major', 'Major'], minor: ['draft', 'Minor'] };
export function SeverityBadge({ severity, className }) {
  const [key, label] = SEV[severity] || [severity, severity];
  const tone = severity === 'major' ? 'warning' : undefined;
  return <StatusBadge status={key} tone={tone} label={label} dot className={className} />;
}
const RESULT = { released: ['released', 'Released'], on_hold: ['on_hold', 'On hold'], rejected: ['rejected', 'Rejected'],
  pass: ['pass', 'Pass'], pass_with_actions: ['pass_with_actions', 'Pass with actions'], fail: ['fail', 'Fail'], scheduled: ['scheduled', 'Scheduled'],
  info: ['info', 'Information only'], completed: ['completed', 'Completed'], overdue: ['overdue', 'Overdue'], open: ['open', 'Open'], closed: ['closed', 'Closed'],
  approved: ['approved', 'Approved'], conditional: ['conditional', 'Conditional'], suspended: ['suspended', 'Suspended'],
  current: ['current', 'Current'], expiring: ['expiring', 'Expiring'], expired: ['expired', 'Expired'], due: ['expiring', 'Due'], never: ['not_applicable', 'Not tested'],
  in_progress: ['in_progress', 'In progress'], done: ['done', 'Done'], verified: ['verified', 'Verified'], na: ['na', 'Not applicable'],
};
export function ResultBadge({ status, dot, className, label }) {
  if (!status) return <span className="text-ink-500">–</span>;
  const [key, l] = RESULT[status] || [status, null];
  return <StatusBadge status={key} label={label || l || undefined} dot={dot} className={className} />;
}
export const SEVERITY_ORDER = ['critical', 'major', 'minor'];

/** Certificate chip with a status dot from expiry (MFG-002). */
export function CertChip({ cert, linked = true }) {
  const tone = statusStyle(cert.status).tone;
  const dot = { success: 'bg-success-solid', warning: 'bg-warning-solid', danger: 'bg-danger-solid' }[tone] || 'bg-neutral-solid';
  const title = `${cert.scheme}${cert.certNumber ? ` · ${cert.certNumber}` : ''}${cert.expires ? ` · expires ${date(cert.expires)}` : ''}`;
  const inner = <><span className={cx('h-2 w-2 shrink-0 rounded-pill', dot)} aria-hidden />{cert.label}{cert.status !== 'current' && <span className="sr-only"> ({cert.status})</span>}</>;
  const cls = 'inline-flex h-6 items-center gap-1.5 rounded-pill border border-line bg-surface px-2.5 text-caption text-ink-900';
  return cert.documentId && linked ? <Link to={linkTo.document(cert.documentId)} className={cx(cls, 'hover:border-blue-600 hover:text-blue-600')} title={title}>{inner}</Link> : <span className={cls} title={title}>{inner}</span>;
}

// ───────── KPI rows from the API's Kpi objects ─────────
const ICONS = {
  approved_sites: [Factory, 'blue'], quality: [ShieldCheck, 'green'], batches_inspected: [Boxes, 'navy'], defect_ppm: [Gauge, 'gold'],
  audits_passed: [ClipboardCheck, 'purple'], open_nc: [AlertTriangle, 'orange'],
  tests_completed: [FlaskConical, 'blue'], pass_rate: [Percent, 'green'], independent: [Award, 'purple'], covered: [PackageCheck, 'teal'], due: [CalendarClock, 'gold'], retests: [RotateCcw, 'red'],
  open: [MessageSquareWarning, 'blue'], raised: [TrendingDown, 'navy'], cpmu: [Gauge, 'teal'], first_response: [Timer, 'green'], time_to_close: [Hourglass, 'purple'], capa_open: [ListChecks, 'gold'],
};
const KPI_LABEL = { open_nc: 'Open findings' };
export function ApiKpiRow({ kpis, links = {}, loading, tint = {} }) {
  if (loading) return <KpiRow>{Array.from({ length: 6 }).map((_, i) => <KpiTile key={i} loading label="…" />)}</KpiRow>;
  return (
    <KpiRow>
      {(kpis || []).map(k => {
        const [icon, color] = ICONS[k.metric] || [FileText, 'blue'];
        return <KpiTile key={k.metric} icon={icon} color={color} kpi={k} label={KPI_LABEL[k.metric]} to={links[k.metric]} tinted={tint[k.metric]} />;
      })}
    </KpiRow>
  );
}

// ───────── matrix cell icon (TST-010) ─────────
export const CELL = {
  pass: { icon: Check, cls: 'bg-success-bg text-success-fg', label: 'Pass' },
  fail: { icon: X, cls: 'bg-danger-bg text-danger-fg', label: 'Fail' },
  due: { icon: Clock, cls: 'bg-warning-bg text-warning-fg', label: 'Due within 90 days' },
  overdue: { icon: Clock, cls: 'bg-danger-bg text-danger-fg', label: 'Overdue' },
  never: { icon: CircleDashed, cls: 'text-ink-400', label: 'Required, never tested' },
};
export function CellIcon({ state, size = 16 }) {
  const c = CELL[state]; if (!c) return null;
  const I = c.icon;
  return <span className={cx('inline-flex h-6 w-6 items-center justify-center rounded-pill', c.cls)}><I size={size} strokeWidth={2.25} aria-hidden /></span>;
}

// ───────── authenticated image (attachments need the bearer token) ─────────
export function AuthImage({ path, alt, className }) {
  const [src, setSrc] = useState(null);
  useEffect(() => {
    let url; let live = true;
    api(path, { raw: true }).then(r => r.blob()).then(b => { if (live) { url = URL.createObjectURL(b); setSrc(url); } }).catch(() => {});
    return () => { live = false; if (url) URL.revokeObjectURL(url); };
  }, [path]);
  return src ? <img src={src} alt={alt} className={className} /> : <span className={cx('block animate-pulse bg-canvas-alt', className)} aria-hidden />;
}

export const FLAG = { PL: 'Poland', PT: 'Portugal', LT: 'Lithuania', IE: 'Ireland', SE: 'Sweden', NO: 'Norway', DK: 'Denmark', FI: 'Finland', EE: 'Estonia', LV: 'Latvia' };
export function Country({ code }) {
  if (!code) return null;
  return <span className="inline-flex items-center gap-1.5 text-small text-ink-700"><span className="inline-flex h-4 items-center rounded-sm bg-canvas-alt px-1 text-[10px] font-semibold text-ink-700">{code}</span>{FLAG[code] || code}</span>;
}

// ───────── monthly chart helpers ─────────
const THIS_MONTH = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; })();
/** Label the current (partial) month "Dec (to date)". Rows carry `month` as YYYY-MM[-DD]. */
export const markToDate = rows => (rows || []).map(r => String(r.month || '').slice(0, 7) === THIS_MONTH ? { ...r, label: `${r.label} (to date)` } : r);
/** Y domain [0, 4 × round step] so the default five ticks land on round numbers. */
export function roundDomain(rows, key) {
  const max = Math.max(0, ...(rows || []).map(r => +r[key] || 0));
  if (!max) return [0, 4];
  const raw = max / 4; const p = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map(m => m * p).find(s => s >= raw);
  return [0, step * 4];
}
/** Small unit caption shown above a chart's y axis. */
export const AxisUnit = ({ children }) => <p className="-mt-1 mb-1 text-caption text-ink-500">{children}</p>;
