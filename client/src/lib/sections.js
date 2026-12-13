// Sections of the portal (UI-FLOW-AND-NAVIGATION.md 2.1 and 2.2): one canonical name per section, its landing and its sub-pages.
// Consumed by the sidebar, SectionNav, PageHeader (breadcrumbs) and document titles.

/** Global filters carried between the pages of a section (rule 3.3.2). */
export const GLOBAL_KEYS = ['market', 'category', 'wholesaler', 'range', 'from', 'to'];

/**
 * key: permission section key (section.<key>); label: canonical name (sidebar, H1); crumb: first breadcrumb label;
 * landing: section root; pages: SectionNav items in order ({ key, label, path, crumb?, perm? }).
 */
export const SECTIONS = [
  { key: 'home', label: 'Home', crumb: 'Home', landing: '/', exact: true },
  { key: 'executive', label: 'Executive', crumb: 'Executive', landing: '/executive' },
  { key: 'supply_chain', label: 'Supply chain', crumb: 'Supply chain', landing: '/supply-chain', pages: [
    { key: 'overview', label: 'Overview', path: '/supply-chain' },
    { key: 'orders', label: 'Orders', path: '/supply-chain/orders' },
    { key: 'shipments', label: 'Shipments', path: '/supply-chain/shipments' },
    { key: 'stock', label: 'Stock', path: '/supply-chain/stock' },
    { key: 'forecast', label: 'Forecast', path: '/supply-chain/forecast' },
  ] },
  { key: 'catalogue', label: 'Catalogue', crumb: 'Catalogue', landing: '/catalogue', pages: [
    { key: 'zones', label: 'By store zone', path: '/catalogue' },
    { key: 'products', label: 'All products', crumb: 'Products', path: '/catalogue/products' },
    { key: 'favourites', label: 'Favourites', path: '/catalogue/favourites' },
    { key: 'samples', label: 'Sample requests', path: '/catalogue/samples' },
  ] },
  { key: 'manufacturing', label: 'Manufacturing and QC', crumb: 'Manufacturing', landing: '/manufacturing', pages: [
    { key: 'overview', label: 'Overview', path: '/manufacturing' },
    { key: 'audits', label: 'Audits', path: '/manufacturing/audits' },
    { key: 'batches', label: 'Batches', path: '/manufacturing/batches' },
    { key: 'traceability', label: 'Traceability', path: '/manufacturing/traceability' },
  ] },
  { key: 'testing', label: 'Testing', crumb: 'Testing', landing: '/testing', pages: [
    { key: 'overview', label: 'Overview', path: '/testing' },
    { key: 'matrix', label: 'Test matrix', path: '/testing/matrix' },
    { key: 'results', label: 'Results', path: '/testing/results' },
  ] },
  { key: 'compliance', label: 'Regulatory', crumb: 'Regulatory', landing: '/compliance', pages: [
    { key: 'overview', label: 'Overview', path: '/compliance' },
    { key: 'matrix', label: 'Compliance matrix', path: '/compliance/matrix' },
    { key: 'epr', label: 'EPR by country', path: '/compliance/epr' },
    { key: 'updates', label: 'Updates', path: '/compliance/updates' },
  ] },
  { key: 'sustainability', label: 'Sustainability', crumb: 'Sustainability', landing: '/sustainability', pages: [
    { key: 'overview', label: 'Overview', path: '/sustainability' },
    { key: 'products', label: 'Product profile', path: '/sustainability/products' },
    { key: 'initiatives', label: 'Initiatives', path: '/sustainability/initiatives' },
  ] },
  { key: 'documents', label: 'Documents', crumb: 'Documents', landing: '/documents', pages: [
    { key: 'overview', label: 'Overview', path: '/documents' },
    { key: 'browse', label: 'Browse', path: '/documents/browse' },
    { key: 'alerts', label: 'Alerts', path: '/documents/alerts' },
    { key: 'access', label: 'Access', path: '/documents/access', perm: 'documents.manage_access' },
  ] },
  { key: 'commercial', label: 'Pricing', crumb: 'Pricing', landing: '/commercial', pages: [
    { key: 'overview', label: 'Overview', path: '/commercial' },
    { key: 'prices', label: 'Price list', path: '/commercial/prices' },
    { key: 'agreements', label: 'Agreements', path: '/commercial/agreements' },
    { key: 'savings', label: 'Savings', path: '/commercial/savings' },
    { key: 'notices', label: 'Price notices', path: '/commercial/notices' },
  ] },
  { key: 'innovation', label: 'Innovation', crumb: 'Innovation', landing: '/innovation' },
  { key: 'reports', label: 'Reports', crumb: 'Reports', landing: '/reports' },
  { key: 'complaints', label: 'Complaints', crumb: 'Complaints', landing: '/complaints' },
  { key: 'enquiries', label: 'Enquiries', crumb: 'Enquiries', landing: '/enquiries' },
  { key: 'admin', label: 'Administration', crumb: 'Administration', landing: '/admin', pages: [
    { key: 'users', label: 'Users', path: '/admin/users', perm: 'users.manage' },
    { key: 'audit', label: 'Audit log', path: '/admin/audit-log', perm: 'audit.view' },
    { key: 'assistant', label: 'Assistant log', path: '/admin/assistant-log', perm: 'assistant.review' },
    { key: 'settings', label: 'Settings', path: '/admin/settings', perm: 'settings.edit' },
    { key: 'reference', label: 'Reference data', path: '/admin/reference', perm: 'settings.edit' },
  ] },
];

export const SECTION = Object.fromEntries(SECTIONS.map(s => [s.key, s]));

const under = (pathname, root) => pathname === root || pathname.startsWith(`${root}/`);

/** The section a pathname belongs to (rule 3.1.1), or null for utility pages. */
export function sectionFor(pathname) {
  if (pathname === '/') return SECTION.home;
  return SECTIONS.find(s => !s.exact && under(pathname, s.landing)) || null;
}

/** The SectionNav item whose path is exactly this pathname, or null. */
export function subPageFor(pathname) {
  const s = sectionFor(pathname);
  return s?.pages?.find(p => p.path === pathname) || null;
}

/** First admin page the user may open (sidebar and account menu, rule 3.1.4). */
export function adminPath(can) {
  return SECTION.admin.pages.find(p => can(p.perm))?.path || null;
}

/** Landing of a section; for Administration the first permitted page. */
export function landingOf(section, can) {
  return section.key === 'admin' ? adminPath(can) || '/admin/users' : section.landing;
}

/** Every path that is a list or landing: its search is remembered (rule 3.5.2). */
export const LIST_PATHS = new Set(SECTIONS.flatMap(s => [s.landing, ...(s.pages || []).map(p => p.path)]));
