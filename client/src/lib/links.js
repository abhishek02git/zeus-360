// Canonical record URLs (UI-FLOW 3.6.4). Use these instead of hand-written paths.
const e = v => encodeURIComponent(String(v ?? ''));
const qs = o => { const p = new URLSearchParams(); for (const [k, v] of Object.entries(o || {})) if (v !== undefined && v !== null && v !== '') p.set(k, v); const s = p.toString(); return s ? `?${s}` : ''; };

export const linkTo = {
  order: ref => `/supply-chain/orders/${e(ref)}`,
  shipment: ref => `/supply-chain/shipments/${e(ref)}`,
  product: (sku, tab) => `/catalogue/products/${e(sku)}${qs({ tab })}`,
  batch: b => `/manufacturing/batches/${e(b)}`,
  site: id => `/manufacturing/sites/${e(id)}`,
  audit: id => `/manufacturing/audits${qs({ id })}`,
  test: id => `/testing/results${qs({ id })}`,
  regulation: code => `/compliance/regulations/${e(code)}`,
  update: id => `/compliance/updates${qs({ id })}`,
  record: cell => `/compliance/matrix${qs({ cell })}`,
  initiative: id => `/sustainability/initiatives${qs({ id })}`,
  document: id => `/documents/${e(id)}`,
  price: sku => `/commercial/prices${qs({ sku })}`,
  agreement: id => `/commercial/agreements${qs({ id })}`,
  saving: id => `/commercial/savings${qs({ id })}`,
  notice: ref => `/commercial/notices${qs({ ref })}`,
  npd: ref => `/innovation/${e(ref)}`,
  sample: id => `/catalogue/samples${qs({ id })}`,
  complaint: ref => `/complaints/${e(ref)}`,
  report: id => `/reports/${e(id)}`,
  enquiry: ref => `/enquiries/${e(ref)}`,
  user: id => `/admin/users/${e(id)}`,
};

/** Filtered list URLs for "All n" links. */
export const listOf = {
  orders: q => `/supply-chain/orders${qs(q)}`,
  shipments: q => `/supply-chain/shipments${qs(q)}`,
  batches: q => `/manufacturing/batches${qs(q)}`,
  audits: q => `/manufacturing/audits${qs(q)}`,
  complaints: q => `/complaints${qs(q)}`,
  tests: q => `/testing/results${qs(q)}`,
  documents: q => `/documents/browse${qs(q)}`,
  notices: q => `/commercial/notices${qs(q)}`,
  stock: q => `/supply-chain/stock${qs(q)}`,
  matrix: q => `/compliance/matrix${qs(q)}`,
  updates: q => `/compliance/updates${qs(q)}`,
  enquiries: q => `/enquiries${qs(q)}`,
};
export { qs };
