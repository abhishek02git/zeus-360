// Permission table (spec 1.7, AUTH-007): permission -> roles. Served to the client at login.
// 'org_admin' in a list means "any role, if the user carries the org_admin flag".
export const ROLES = ['ck_category', 'ck_ops', 'ck_compliance', 'ck_viewer', 'zeus_am', 'zeus_qa', 'zeus_admin'];
export const ROLE_LABELS = {
  ck_category: 'Category Manager', ck_ops: 'Market Operations', ck_compliance: 'Sustainability & Compliance',
  ck_viewer: 'Executive (read-only)', zeus_am: 'Zeus Account Manager', zeus_qa: 'Zeus QA & Compliance', zeus_admin: 'Zeus Administrator',
};

const CK_ALL = ['ck_category', 'ck_ops', 'ck_compliance', 'ck_viewer'];
const ZEUS_ALL = ['zeus_am', 'zeus_qa', 'zeus_admin'];
const EVERY = [...CK_ALL, ...ZEUS_ALL];

export const PERMISSIONS = {
  'commercial.view': ['ck_category', 'ck_viewer', 'zeus_am', 'zeus_admin'],
  'assistant.review': ['zeus_am', 'zeus_qa', 'zeus_admin'],
  'products.edit.commercial': ['zeus_am', 'zeus_admin'],
  'products.edit.technical': ['zeus_qa', 'zeus_admin'],
  'products.export': EVERY,
  'favourites.manage': EVERY,
  'samples.request': ['ck_category', 'ck_ops', 'ck_compliance', 'zeus_am', 'zeus_admin'],
  'samples.process': ['zeus_am', 'zeus_admin'],
  'orders.request': ['ck_category', 'ck_ops', 'zeus_am', 'zeus_admin'],
  'orders.process': ['zeus_am', 'zeus_admin'],
  'shipments.edit': ['zeus_am', 'zeus_admin'],
  'stock.edit': ['zeus_am', 'zeus_admin'],
  'quality.edit': ['zeus_qa', 'zeus_admin'],
  'regulations.edit': ['zeus_qa', 'zeus_admin'],
  'regulations.acknowledge': ['ck_category', 'ck_compliance'],
  'sustainability.edit': ['zeus_am', 'zeus_qa', 'zeus_admin'],
  'prices.publish': ['zeus_am', 'zeus_admin'],
  'prices.acknowledge': ['ck_category'],
  'npd.submit': ['ck_category', 'ck_ops', 'ck_compliance', 'zeus_am', 'zeus_qa', 'zeus_admin'],
  'npd.manage': ['zeus_am', 'zeus_qa', 'zeus_admin'],
  'npd.decide': ['ck_category'],
  'complaints.raise': ['ck_category', 'ck_ops', 'ck_compliance', 'zeus_am', 'zeus_qa', 'zeus_admin'],
  'complaints.investigate': ['zeus_am', 'zeus_qa', 'zeus_admin'],
  'complaints.accept_capa': ['ck_category', 'ck_ops', 'ck_compliance'],
  'complaints.close': ['zeus_qa', 'zeus_admin'],
  'reports.build': ['zeus_am', 'zeus_qa', 'zeus_admin'],
  'reports.publish': ['zeus_am', 'zeus_admin'],
  'reports.acknowledge': ['ck_category', 'ck_compliance', 'ck_viewer', 'zeus_am', 'zeus_qa', 'zeus_admin'],
  'documents.upload': ['ck_category', 'ck_compliance', 'zeus_am', 'zeus_qa', 'zeus_admin'],
  'documents.approve': ['zeus_am', 'zeus_qa', 'zeus_admin'],
  'documents.archive': ['zeus_am', 'zeus_qa', 'zeus_admin'],
  'documents.manage_access': ['zeus_admin'],
  'documents.alerts': EVERY,
  'enquiries.create': EVERY,
  'enquiries.manage': ZEUS_ALL,
  'users.manage': ['zeus_admin', 'org_admin'],
  'audit.view': ['zeus_admin'],
  'settings.edit': ['zeus_admin'],
};

// Section access (spec 1.6). V = view. Values are roles that may open the section.
export const SECTIONS = {
  home: EVERY,
  executive: ['ck_category', 'ck_compliance', 'ck_viewer', 'zeus_am', 'zeus_qa', 'zeus_admin'],
  supply_chain: EVERY,
  catalogue: EVERY,
  manufacturing: EVERY,
  testing: EVERY,
  compliance: EVERY,
  sustainability: EVERY,
  commercial: ['ck_category', 'ck_viewer', 'zeus_am', 'zeus_admin'],
  innovation: EVERY,
  complaints: EVERY,
  reports: EVERY,
  documents: EVERY,
  enquiries: EVERY,
  admin: ['zeus_admin', 'org_admin'],
};

export function can(user, permission) {
  if (!user) return false;
  const roles = PERMISSIONS[permission] || SECTIONS[permission.replace(/^section\./, '')];
  if (!roles) throw new Error(`Unknown permission ${permission}`);
  return roles.includes(user.role) || (roles.includes('org_admin') && !!user.org_admin);
}

export function permissionsFor(user) {
  const list = Object.keys(PERMISSIONS).filter(p => can(user, p));
  for (const s of Object.keys(SECTIONS)) if (can(user, `section.${s}`)) list.push(`section.${s}`);
  return list;
}

export const isZeus = user => user?.org === 'zeus';
