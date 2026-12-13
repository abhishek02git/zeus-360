// Zeus 360 document rendering library (barrel).
//
// ─── API ──────────────────────────────────────────────────────────────────────────────────────────────────
//   import { renderDocument, outputFormat, RENDERERS } from '../docs/index.js';
//
//   renderDocument(type, data) → Promise<Buffer>
//     type  doc_types.id (world.js DOC_TYPES): spec, tds, artwork, drawing, perf-test, qc-record, coa, audit-report,
//           doc, migration, pfas-bpa, reach, ppwr-assess, recyclability, eudr-statement, epr-data, fsc-cert, pefc-cert,
//           iso-cert, brc-cert, weight-breakdown, carbon, sus-report, price-list, agreement, price-notice, policy, qbr,
//           minutes.
//     data  { meta, ...payload }. Rows are passed as they come from SQLite (snake_case columns).
//       meta = { title, ref, version, issueDate (YYYY-MM-DD), expiryDate?, product?: {sku, name}, site?: {code, name},
//                scope?, status? ('approved' | 'pending' | 'rejected' — artwork stamp / drawing status), fields?: [[label, value]…]
//                (overrides the six metadata cells), watermark? }
//       payload by type:
//         spec, tds, drawing, artwork        { product, site, history?: [{version, date, note}], approval?: {date} }
//         doc, ppwr-assess, recyclability     { product, site, components?: product_components rows, migration?: tests rows }
//         migration                           { product, site, tests?: tests rows (migration-overall / -specific) }
//         pfas-bpa, reach                     { product, site }
//         eudr-statement                      { product, site, ddsRef }
//         epr-data                            { product, market: {code, name, countries}, period: {label}, monthly: [{label, units}], components?, scheme? }
//         perf-test                           { products: [product rows], tests: [tests rows + test_name, sku] }
//         qc-record                           { product, site, period: {label}, batches: [batches rows] }
//         coa                                 { product, site, batch, checks?: batch_checks rows }
//         audit-report                        { site, audit, findings }
//         fsc-cert, pefc-cert, iso-cert, brc-cert  { site, cert: site_certifications row, products?, lastSurveillance? }
//         weight-breakdown (XLSX)             { product, components? }
//         carbon                              { period: {label}, byMaterial: [{group, tonnes, factor, tco2e}], byCategory?, monthly?, prior? }
//         sus-report                          { period, kpis, monthly?, byMaterial?, initiatives? }
//         price-list                          { format: 'pdf' | 'xlsx', validFrom, validTo, items: [{sku, name, category, case_qty, price_minor, prior_minor}] }
//         agreement                           { agreement: agreements row }
//         price-notice                        { notice: price_notices row, lines: [{sku, name, old_minor, new_minor, currency}] }
//         policy                              { policy: {purpose, scope, statements, responsibilities, review, owner} }
//         minutes                             { meeting: {title, date, attendees, agenda, discussion, decisions, actions, next} }
//         qbr                                 the Reports module's report detail object ({ title, periodLabel, sections: [{kind,
//                                             title, highlights, commentary, data, commercial}], actions }) or { report,
//                                             sections, actions } DB rows; meta optional; includeCommercial?: boolean.
//
//   outputFormat(type, data) → { mime, ext }   (XLSX for weight-breakdown and price-list with format 'xlsx'; PDF otherwise)
//
// Every PDF uses the shared Zeus template (template.js): A4 portrait, navy band with ZEUS/PACKAGING wordmark and the
// Zeus 360° mark, "Prepared for Circle K", gold rule, title and metadata block, footer with confidentiality line,
// ref/version and "Page n of m". Built-in Helvetica only; text passes through text.js `t()` for WinAnsi safety.
// Output is deterministic for identical input (PDF CreationDate = issue date), so identical files dedupe in storage.
import * as product from './renderers/product.js';
import * as compliance from './renderers/compliance.js';
import * as testing from './renderers/testing.js';
import { certificate } from './renderers/certificates.js';
import * as sustainability from './renderers/sustainability.js';
import * as commercial from './renderers/commercial.js';
import * as programme from './renderers/programme.js';

export const RENDERERS = {
  spec: product.spec, tds: product.tds, artwork: product.artwork, drawing: product.drawing,
  'perf-test': testing.perfTest, 'qc-record': testing.qcRecord, coa: testing.coa, 'audit-report': testing.auditReport,
  doc: compliance.doc, migration: compliance.migration, 'pfas-bpa': compliance.pfasBpa, reach: compliance.reach,
  'ppwr-assess': compliance.ppwrAssess, recyclability: compliance.recyclability, 'eudr-statement': compliance.eudrStatement, 'epr-data': compliance.eprData,
  'fsc-cert': certificate, 'pefc-cert': certificate, 'iso-cert': certificate, 'brc-cert': certificate,
  'weight-breakdown': sustainability.weightBreakdown, carbon: sustainability.carbon, 'sus-report': sustainability.susReport,
  'price-list': commercial.priceList, agreement: commercial.agreement, 'price-notice': commercial.priceNotice,
  policy: programme.policy, qbr: programme.qbr, minutes: programme.minutes,
};

export const MIME = { pdf: 'application/pdf', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };

export function outputFormat(type, data = {}) {
  const ext = type === 'weight-breakdown' || (type === 'price-list' && data.format === 'xlsx') ? 'xlsx' : 'pdf';
  return { ext, mime: MIME[ext] };
}

export async function renderDocument(type, data = {}) {
  const fn = RENDERERS[type];
  if (!fn) throw new Error(`No renderer for document type "${type}"`);
  return fn({ meta: {}, ...data });
}

export { defaultBatchChecks } from './renderers/testing.js';
export { compositionOf, recyclabilityGrade } from './renderers/compliance.js';
export { regulationsFor } from './renderers/common.js';
export { t as safeText, fmtDate } from './text.js';
