// Shared definitions for the platform module: enquiry categories (ENQ-011), notification type groups (NTF-003),
// working-day arithmetic for enquiry service levels (5.5), small user helpers.
import { get, all } from '../../db.js';
import { ROLE_LABELS } from '../../auth/permissions.js';

export const isZeus = u => u?.org === 'zeus';

// ENQ-011 categories. `assignee` = the role that answers by default (WF-501); `commercial` = commercial roles only.
export const ENQUIRY_CATEGORIES = [
  { id: 'product_spec', label: 'Product & specification', assignee: 'zeus_qa' },
  { id: 'order_delivery', label: 'Order & delivery', assignee: 'zeus_am' },
  { id: 'quality_testing', label: 'Quality & testing', assignee: 'zeus_qa' },
  { id: 'compliance_regulatory', label: 'Compliance & regulatory', assignee: 'zeus_qa' },
  { id: 'sustainability', label: 'Sustainability', assignee: 'zeus_qa' },
  { id: 'pricing_commercial', label: 'Pricing & commercial', assignee: 'zeus_am', commercial: true },
  { id: 'artwork', label: 'Artwork', assignee: 'zeus_am' },
  { id: 'samples', label: 'Samples', assignee: 'zeus_am' },
  { id: 'document_request', label: 'Document request', assignee: 'zeus_qa' },
  { id: 'portal_support', label: 'Portal support', assignee: 'zeus_admin' },
];
const CAT = Object.fromEntries(ENQUIRY_CATEGORIES.map(c => [c.id, c]));
export const categoryLabel = id => CAT[id]?.label || String(id || '').replace(/_/g, ' ').replace(/^\w/, c => c.toUpperCase());
export const categoryDef = id => CAT[id];

export const ENQUIRY_STATUS = {
  open: 'Open', awaiting_zeus: 'Awaiting Zeus', awaiting_customer: 'Awaiting Circle K', resolved: 'Resolved', closed: 'Closed',
};
export const OPEN_STATES = ['open', 'awaiting_zeus', 'awaiting_customer'];

// NTF-003 type groups (also the rows of the PRF-004 preference matrix).
export const NOTIFY_GROUPS = [
  { id: 'documents', label: 'Documents', hint: 'Expiring, pending approval, approved or rejected, new versions' },
  { id: 'regulatory', label: 'Regulatory', hint: 'New updates, review reminders, EPR deadlines' },
  { id: 'supply', label: 'Supply chain', hint: 'Low stock, order status, delayed shipments, reorder requests' },
  { id: 'samples', label: 'Samples', hint: 'Status changes and feedback requests' },
  { id: 'complaints', label: 'Complaints & CAPA', hint: 'Raised, acknowledged, CAPA to review, overdue actions, closed' },
  { id: 'enquiries', label: 'Enquiries', hint: 'New enquiries, replies, assignments, resolved' },
  { id: 'commercial', label: 'Commercial', hint: 'Price notices, acknowledgements, agreements ending', commercial: true },
  { id: 'npd', label: 'Innovation & NPD', hint: 'Ideas, gate decisions, stage changes, comments' },
  { id: 'reports', label: 'Reports & QBR', hint: 'Published, acknowledged, actions assigned' },
  { id: 'account', label: 'Account & security', hint: 'Invitation accepted, password or role changed', locked: true },
];

/** PRF-004 defaults: immediate for groups where the role is asked to act, digest for the rest. */
export function defaultNotifyPrefs(user) {
  const act = {
    ck_category: ['commercial', 'npd', 'complaints', 'reports', 'enquiries', 'regulatory'],
    ck_ops: ['supply', 'complaints', 'enquiries', 'samples'],
    ck_compliance: ['regulatory', 'documents', 'complaints', 'enquiries'],
    ck_viewer: ['reports'],
    zeus_am: ['supply', 'samples', 'commercial', 'enquiries', 'complaints', 'npd'],
    zeus_qa: ['documents', 'complaints', 'regulatory', 'enquiries', 'npd'],
    zeus_admin: ['enquiries', 'documents'],
  }[user.role] || [];
  return Object.fromEntries(NOTIFY_GROUPS.map(g => [g.id, g.locked || act.includes(g.id) ? 'immediate' : 'digest']));
}

export function notifyPrefsFor(user) {
  let saved = {};
  try { saved = JSON.parse(user.notify_prefs || '{}'); } catch { /* ignore */ }
  const d = defaultNotifyPrefs(user);
  for (const g of NOTIFY_GROUPS) if (['immediate', 'digest', 'off'].includes(saved[g.id]) && !g.locked) d[g.id] = saved[g.id];
  return d;
}

export const fullName = u => u ? `${u.first_name} ${u.last_name}` : null;

export function userBrief(id) {
  if (!id) return null;
  const u = get('SELECT id, first_name, last_name, role, org, job_title, email FROM users WHERE id = ?', id);
  return u ? { id: u.id, name: fullName(u), firstName: u.first_name, lastName: u.last_name, role: u.role, roleLabel: ROLE_LABELS[u.role], org: u.org, jobTitle: u.job_title, email: u.email } : null;
}

/** Zeus users who can be assigned an enquiry. */
export const zeusAssignees = () => all(`SELECT id, first_name, last_name, role, job_title FROM users WHERE org = 'zeus' AND status = 'active' ORDER BY role, last_name`)
  .map(u => ({ id: u.id, name: fullName(u), role: u.role, roleLabel: ROLE_LABELS[u.role], jobTitle: u.job_title }));

// ───────── working time (Mon–Fri, 09:00–17:00 UTC for phase 1) ─────────
const isWorkday = d => d.getUTCDay() !== 0 && d.getUTCDay() !== 6;

/** Add n working days to an ISO time (same time of day; weekends skipped). */
export function addWorkingDays(iso, n) {
  const d = new Date(iso);
  let left = n;
  while (left > 0) { d.setUTCDate(d.getUTCDate() + 1); if (isWorkday(d)) left--; }
  return d.toISOString().replace(/\.\d{3}Z$/, 'Z');
}

/** Add n working hours within 09:00–17:00 on working days. */
export function addWorkingHours(iso, n) {
  const d = new Date(iso);
  let mins = n * 60;
  while (mins > 0) {
    if (!isWorkday(d) || d.getUTCHours() >= 17) { d.setUTCDate(d.getUTCDate() + 1); d.setUTCHours(9, 0, 0, 0); continue; }
    if (d.getUTCHours() < 9) d.setUTCHours(9, 0, 0, 0);
    const end = new Date(d); end.setUTCHours(17, 0, 0, 0);
    const avail = (end - d) / 60000;
    const step = Math.min(avail, mins);
    d.setTime(d.getTime() + step * 60000); mins -= step;
  }
  return d.toISOString().replace(/\.\d{3}Z$/, 'Z');
}

/** Service-level due dates for a new enquiry (5.5 defaults; overridable in settings). */
export function enquiryDue(createdAt, priority, setting) {
  const urgent = priority === 'urgent';
  const firstHours = Number(setting(urgent ? 'sla.enquiry.first_response_hours_urgent' : 'sla.enquiry.first_response_days', urgent ? 4 : 1));
  const resolveDays = Number(setting(urgent ? 'sla.enquiry.resolution_days_urgent' : 'sla.enquiry.resolution_days', urgent ? 2 : 5));
  return {
    due_first_response: urgent ? addWorkingHours(createdAt, firstHours) : addWorkingDays(createdAt, firstHours),
    due_resolution: addWorkingDays(createdAt, resolveDays),
  };
}

export function setting(key, fallback = null) {
  const r = get('SELECT value FROM settings WHERE key = ?', key);
  return r ? r.value : fallback;
}
