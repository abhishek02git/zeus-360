// Site certificates (FSC, PEFC, ISO, BRCGS) — a Zeus-issued certificate copy laid out like the original:
// framed certificate panel with scheme, holder, scope, number and validity, then the product coverage list.
import { createPdf, C, PAGE, CONTENT_W } from '../template.js';
import { t, fmtDate } from '../text.js';
import { SIGNATORY } from './common.js';

const SCOPE = {
  FSC: s => `Chain of Custody for the purchase of FSC-certified paperboard and paper, conversion into ${s.code === 'MFG-A' ? 'single- and double-wall paper cups and cup sleeves' : 'paper bags, pockets, wraps and baking papers, and trading of FSC birch cutlery'}, and sale of FSC Mix and FSC Recycled products using the transfer system.`,
  PEFC: s => `PEFC Chain of Custody using the percentage method for the manufacture of ${s.code === 'MFG-A' ? 'paper cups and sleeves' : 'paper bags, papers and wooden cutlery'} from PEFC-certified material.`,
  BRC: s => `Manufacture of ${s.code === 'MFG-A' ? 'printed paper cups and cup sleeves for hot and cold beverages' : s.code === 'MFG-B' ? 'thermoformed and injection-moulded PS, PET and rPET lids and cups' : 'paper bags, greaseproof papers, food pockets and trays; storage of moulded-fibre bowls and wooden cutlery'} for food-contact use. Hygiene category: high hygiene.`,
  ISO9001: s => `${s.kind === 'warehouse' ? 'Storage and distribution of food-contact packaging to wholesalers serving Circle K stores' : 'Design and manufacture of food-contact packaging'} (${s.name}).`,
  ISO14001: s => `Environmental management of ${s.kind === 'warehouse' ? 'warehousing and distribution operations' : 'packaging manufacturing operations'} at ${s.name}.`,
};

function scopeFor(cert, site) {
  const s = cert.scheme || '';
  if (/FSC/.test(s)) return SCOPE.FSC(site);
  if (/PEFC/.test(s)) return SCOPE.PEFC(site);
  if (/BRC/.test(s)) return SCOPE.BRC(site);
  if (/14001/.test(s)) return SCOPE.ISO14001(site);
  return SCOPE.ISO9001(site);
}

/** data: { meta, site, cert: site_certifications row, products: [{sku,name}], lastSurveillance } */
export async function certificate({ meta, site, cert, products = [], lastSurveillance }) {
  const P = createPdf({ typeLabel: 'Certificate copy', ...meta, fields: [
    ['Certificate no.', cert.cert_number], ['Document version', meta.version], ['Copy issued', fmtDate(meta.issueDate)],
    ['Valid until', fmtDate(cert.expires)], ['Holder', site.name], ['Grade', cert.grade || '–'],
  ] });
  const { doc } = P;
  const x = PAGE.ml + 10, w = CONTENT_W - 20, y = doc.y + 4, h = 330;
  // Frame
  doc.save().lineWidth(2.2).strokeColor(C.navy).rect(x, y, w, h).stroke().lineWidth(0.6).strokeColor(C.gold).rect(x + 6, y + 6, w - 12, h - 12).stroke().restore();
  const cx = x + w / 2;
  // Seal
  doc.save().circle(x + w - 58, y + 58, 30).lineWidth(1.5).strokeColor(C.gold).stroke().circle(x + w - 58, y + 58, 25).lineWidth(0.6).stroke().restore();
  const short = /FSC/.test(cert.scheme) ? 'FSC' : /PEFC/.test(cert.scheme) ? 'PEFC' : /BRC/.test(cert.scheme) ? 'BRCGS' : /14001/.test(cert.scheme) ? 'ISO 14001' : 'ISO 9001';
  doc.font('Helvetica-Bold').fontSize(short.length > 5 ? 7.5 : 10).fillColor(C.navy).text(short, x + w - 88, y + 53, { width: 60, align: 'center', lineBreak: false });
  doc.font('Helvetica').fontSize(8).fillColor(C.muted).text('CERTIFICATE', x, y + 30, { width: w, align: 'center', characterSpacing: 4 });
  doc.font('Helvetica-Bold').fontSize(19).fillColor(C.navyDark).text(t(cert.scheme), x + 60, y + 46, { width: w - 120, align: 'center' });
  doc.font('Helvetica').fontSize(9).fillColor(C.ink).text('This is to certify that', x, doc.y + 12, { width: w, align: 'center' });
  doc.font('Helvetica-Bold').fontSize(14).fillColor(C.blue).text(t(site.name), x + 30, doc.y + 6, { width: w - 60, align: 'center' });
  doc.font('Helvetica').fontSize(9).fillColor(C.ink).text(t(`${site.city || ''}, ${({ PL: 'Poland', PT: 'Portugal', LT: 'Lithuania', IE: 'Ireland', SE: 'Sweden' })[site.country] || site.country || ''}`), x, doc.y + 2, { width: w, align: 'center' });
  doc.text(t(`operating as a supplier to Zeus Packaging, has been assessed and found to conform to the requirements of ${cert.scheme}${cert.grade ? `, achieving grade ${cert.grade}` : ''}, for the following scope:`), x + 40, doc.y + 12, { width: w - 80, align: 'center', lineGap: 1.5 });
  doc.font('Helvetica-Oblique').fontSize(8.8).fillColor(C.ink).text(t(scopeFor(cert, site)), x + 50, doc.y + 8, { width: w - 100, align: 'center', lineGap: 1.5 });
  // Validity row
  const vy = y + h - 74, cw = (w - 40) / 4;
  [['Certificate number', cert.cert_number], ['Original issue', fmtDate(cert.issued)], ['Last surveillance', fmtDate(lastSurveillance || meta.issueDate)], ['Valid until', fmtDate(cert.expires)]].forEach(([k, v], i) => {
    const xx = x + 20 + i * cw;
    doc.font('Helvetica').fontSize(6.4).fillColor(C.muted).text(t(k.toUpperCase()), xx, vy, { width: cw - 6, align: 'center', characterSpacing: 0.6, lineBreak: false });
    doc.font('Helvetica-Bold').fontSize(10).fillColor(C.navyDark).text(t(v), xx, vy + 11, { width: cw - 6, align: 'center', lineBreak: false });
  });
  doc.font('Helvetica').fontSize(7).fillColor(C.muted).text(t(`Issued by: ${cert.body && !/\b(SGS|Intertek|Bureau Veritas|TÜV|DNV|LRQA|NSF)\b/.test(cert.body) ? cert.body : 'Accredited certification body'}. Validity can be confirmed in the scheme's public certificate database.`), x + 20, y + h - 32, { width: w - 40, align: 'center' });
  doc.y = y + h + 12; doc.x = PAGE.ml;
  if (products.length) {
    P.section('Circle K products covered', `${products.length} product(s) made at ${site.name} under this certificate`);
    P.table([{ label: 'SKU', key: 'sku', width: 1.3, bold: true }, { label: 'Product', key: 'name', width: 3 }, { label: 'Claim on product', get: p => (/FSC/.test(cert.scheme) ? (p.recycled_pct >= 70 ? 'FSC Recycled' : 'FSC Mix') : /PEFC/.test(cert.scheme) ? 'PEFC certified' : 'Covered by site certification'), width: 1.8 }], products, { fontSize: 7.2 });
  }
  const days = Math.round((new Date(cert.expires) - new Date(meta.issueDate)) / 864e5);
  if (days <= 90 && days >= 0) P.note(`This certificate expires in ${days} days. The recertification audit is scheduled; Zeus will upload the renewed certificate as a new version when issued.`, 'warn', 'Renewal in progress');
  P.signatures([{ role: 'Certified true copy for Circle K', ...SIGNATORY, date: meta.issueDate }]);
  return P.end();
}
