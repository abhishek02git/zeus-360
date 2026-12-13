// One mapping from entity status → tone + label (DS-082). No screen picks its own colour.
// tone ∈ success | warning | danger | info | neutral | pending
const MAP = {
  // generic
  current: ['success', 'Current'], approved: ['success', 'Approved'], compliant: ['success', 'Compliant'], passed: ['success', 'Passed'],
  pass: ['success', 'Pass'], released: ['success', 'Released'], delivered: ['success', 'Delivered'], closed: ['neutral', 'Closed'],
  done: ['success', 'Done'], verified: ['success', 'Verified'], active: ['success', 'Active'], certified: ['success', 'Certified'],
  available: ['success', 'Available'], resolved: ['success', 'Resolved'], published: ['success', 'Published'], acknowledged: ['success', 'Acknowledged'],
  on_track: ['success', 'On track'], effective: ['success', 'Effective'], launched: ['success', 'Launched'], agreed: ['success', 'Agreed'],
  completed: ['success', 'Completed'], pass_with_actions: ['warning', 'Pass with actions'], realised: ['success', 'Realised'],
  expiring: ['warning', 'Expiring'], review_required: ['warning', 'Review required'], on_hold: ['warning', 'On hold'], at_risk: ['warning', 'At risk'],
  conditional: ['warning', 'Conditional'], delayed: ['warning', 'Delayed'], watch: ['warning', 'Watch'], in_progress: ['info', 'In progress'],
  changes_requested: ['warning', 'Changes requested'], amended: ['warning', 'Amended'], minor: ['warning', 'Minor'], medium: ['warning', 'Medium'],
  expired: ['danger', 'Expired'], action_required: ['danger', 'Action required'], failed: ['danger', 'Failed'], fail: ['danger', 'Fail'],
  rejected: ['danger', 'Rejected'], overdue: ['danger', 'Overdue'], critical: ['danger', 'Critical'], major: ['danger', 'Major'], high: ['danger', 'High'],
  cancelled: ['neutral', 'Cancelled'], suspended: ['danger', 'Suspended'], declined: ['neutral', 'Declined'], breached: ['danger', 'SLA breached'],
  new: ['info', 'New'], open: ['info', 'Open'], submitted: ['pending', 'Submitted'], requested: ['pending', 'Requested'], pending: ['pending', 'Pending approval'],
  awaiting: ['pending', 'Awaiting'], scheduled: ['info', 'Scheduled'], in_transit: ['info', 'In transit'], booked: ['info', 'Booked'],
  confirmed: ['info', 'Confirmed'], in_production: ['info', 'In production'], dispatched: ['info', 'Dispatched'], at_port: ['info', 'At port'],
  issued: ['pending', 'Issued'], queried: ['warning', 'Queried'], info: ['info', 'Info'], low: ['info', 'Low'], upcoming: ['info', 'Upcoming'],
  draft: ['neutral', 'Draft'], archived: ['neutral', 'Archived'], superseded: ['neutral', 'Superseded'], not_applicable: ['neutral', 'Not applicable'],
  na: ['neutral', 'N/A'], inactive: ['neutral', 'Inactive'], deactivated: ['neutral', 'Deactivated'], invited: ['pending', 'Invited'], locked: ['danger', 'Locked'],
  // complaints
  investigating: ['info', 'Investigating'], implementing: ['info', 'Implementing'], verifying: ['info', 'Verifying'],
  not_justified: ['neutral', 'Not justified'], withdrawn: ['neutral', 'Withdrawn'],
  under_investigation: ['info', 'Under investigation'], capa_proposed: ['pending', 'CAPA proposed'], implementation: ['info', 'Implementation'],
  verification: ['info', 'Verification'], closure_proposed: ['pending', 'Closure proposed'], reopened: ['warning', 'Reopened'],
  // npd
  idea: ['neutral', 'Idea'], feasibility: ['info', 'Feasibility'], development: ['info', 'Development'], trial: ['info', 'Trial'],
  approval: ['pending', 'Approval'], launch: ['info', 'Launch'],
  // samples
  dispatched_sample: ['info', 'Dispatched'], feedback_given: ['success', 'Feedback given'], preparing: ['info', 'Preparing'],
  // enquiries
  awaiting_zeus: ['pending', 'Awaiting Zeus'], awaiting_circle_k: ['info', 'Awaiting Circle K'], awaiting_customer: ['info', 'Awaiting Circle K'], answered: ['success', 'Answered'],
  // initiatives
  planned: ['neutral', 'Planned'], registered: ['success', 'Registered & reporting'],
  feedback_received: ['success', 'Feedback received'],
};

export function statusStyle(status) {
  if (!status) return { tone: 'neutral', label: '—' };
  const key = String(status).toLowerCase().replace(/[\s-]+/g, '_');
  const m = MAP[key];
  return m ? { tone: m[0], label: m[1] } : { tone: 'neutral', label: String(status).replace(/_/g, ' ').replace(/^\w/, c => c.toUpperCase()) };
}

export const TONE = {
  success: { fg: 'text-success-fg', bg: 'bg-success-bg', solid: 'bg-success-solid', border: 'border-success-solid' },
  warning: { fg: 'text-warning-fg', bg: 'bg-warning-bg', solid: 'bg-warning-solid', border: 'border-warning-solid' },
  danger: { fg: 'text-danger-fg', bg: 'bg-danger-bg', solid: 'bg-danger-solid', border: 'border-danger-solid' },
  info: { fg: 'text-info-fg', bg: 'bg-info-bg', solid: 'bg-info-solid', border: 'border-info-solid' },
  neutral: { fg: 'text-neutral-fg', bg: 'bg-neutral-bg', solid: 'bg-neutral-solid', border: 'border-neutral-solid' },
  pending: { fg: 'text-pending-fg', bg: 'bg-pending-bg', solid: 'bg-pending-solid', border: 'border-pending-solid' },
};
