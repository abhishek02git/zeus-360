// Commercial documents: price list (PDF or XLSX), agreement summary, price notice.
import { createPdf, C } from '../template.js';
import { t, fmtDate, num, money } from '../text.js';
import { AM_SIGNATORY, CK_SIGNATORY } from './common.js';
import { workbook, brandSheet, tableBlock } from '../xlsx.js';

/** data: { meta, format: 'pdf'|'xlsx', validFrom, validTo, items: [{sku,name,category,case_qty,price_minor,prior_minor,currency,price_basis}] } */
export async function priceList({ meta, format = 'pdf', validFrom, validTo, items = [] }) {
  const rows = items.map(i => ({ ...i, per1000: i.case_qty ? (i.price_minor / i.case_qty) * 1000 : null, change: i.prior_minor ? ((i.price_minor - i.prior_minor) / i.prior_minor) * 100 : null }));
  if (format === 'xlsx') {
    const wb = workbook(meta);
    const ws = brandSheet(wb, 'Price list', meta, [['Valid from', fmtDate(validFrom)], ['Valid to', fmtDate(validTo)], ['Currency', 'EUR'], ['Basis', 'Per case, DDP Zeus distribution centre']]);
    tableBlock(ws, [
      { header: 'SKU', key: 'sku', width: 18 }, { header: 'Product', key: 'name', width: 40 }, { header: 'Category', key: 'category', width: 20 },
      { header: 'Units per case', key: 'case_qty', width: 14, numFmt: '#,##0' }, { header: 'Price per case (EUR)', key: 'pc', width: 18, numFmt: '#,##0.00' },
      { header: 'Price per 1,000 (EUR)', key: 'pk', width: 18, numFmt: '#,##0.00' }, { header: 'Previous price per case (EUR)', key: 'pp', width: 22, numFmt: '#,##0.00' }, { header: 'Change (%)', key: 'ch', width: 12, numFmt: '0.0' },
    ], rows.map(r => ({ sku: r.sku, name: r.name, category: r.category, case_qty: r.case_qty, pc: r.price_minor / 100, pk: r.per1000 != null ? r.per1000 / 100 : null, pp: r.prior_minor != null ? r.prior_minor / 100 : null, ch: r.change })));
    return wb.xlsx.writeBuffer().then(b => Buffer.from(b));
  }
  const P = createPdf({ typeLabel: 'Price List', ...meta, scope: `All Circle K SKUs (${items.length})` });
  P.para(`Agreed prices for the Circle K packaging programme, valid ${fmtDate(validFrom)} to ${fmtDate(validTo)}. Prices are per case, in EUR, delivered duty paid to the Zeus distribution centre serving each market, excluding VAT. Price changes follow the notice periods in the Packaging Supply Agreement.`, { size: 8.6 });
  P.table([
    { label: 'SKU', key: 'sku', width: 1.5, bold: true }, { label: 'Product', key: 'name', width: 3 }, { label: 'Units / case', get: r => num(r.case_qty), width: 1, align: 'right' },
    { label: 'Price / case', get: r => money(r.price_minor), width: 1.1, align: 'right', bold: true }, { label: 'Per 1,000', get: r => money(r.per1000), width: 1.1, align: 'right' },
    { label: 'Change', get: r => (r.change == null ? '–' : `${r.change > 0 ? '+' : ''}${num(r.change, 1)}%`), width: 0.9, align: 'right', color: r => (r.change > 0 ? C.danger : r.change < 0 ? C.green : C.ink) },
  ], rows, { fontSize: 7.2 });
  P.note('Prices are illustrative for the Zeus 360 demonstration and confidential to Circle K and Zeus Packaging.', 'info');
  P.signatures([{ role: 'Issued by', ...AM_SIGNATORY, date: meta.issueDate }]);
  return P.end();
}

function termsBlock(P, terms) {
  if (!terms) return;
  let v = terms;
  try { v = JSON.parse(terms); } catch { /* plain text */ }
  if (typeof v === 'string') { v.split(/\n+/).forEach(par => P.para(par)); return; }
  if (Array.isArray(v)) { P.bullets(v.map(x => (typeof x === 'string' ? x : Object.values(x).join(' — ')))); return; }
  if (v && typeof v === 'object') P.kv(Object.entries(v).map(([k, x]) => [k.replace(/_/g, ' ').replace(/^\w/, c => c.toUpperCase()), typeof x === 'object' ? JSON.stringify(x) : String(x)]), { cols: 1, labelWidth: 160 });
}

const CLAUSES = {
  supply: ['Zeus supplies the Circle K packaging range to the wholesalers nominated by Circle K in each market, from stock held at Zeus distribution centres.', 'Zeus holds 8–12 weeks of cover for core products and replenishes from approved partner sites.', 'Prices are fixed for the calendar year; changes require a written price notice with at least 60 days notice, except for raw-material indexation agreed in writing.', 'Either party may terminate for convenience with the notice period stated above.'],
  quality: ['Zeus maintains BRCGS Packaging (grade A or above) or equivalent certification at every manufacturing site.', 'Every product has a current specification, Declaration of Compliance and test evidence in the Zeus 360 Document Centre.', 'Non-conforming batches are held and not shipped; Circle K is informed within one working day of any food-safety issue.', 'Complaints are acknowledged within 1 working day, investigated within 10 and closed within 30.'],
  sla: ['Service levels: stock availability >= 98.0%, OTIF >= 98.5%, quality acceptance >= 99.5%, measured monthly per market.', 'Performance is reviewed at the Quarterly Business Review using Zeus 360 data.', 'Two consecutive months below a service level trigger a joint improvement plan.'],
  sustainability: ['Zeus reports packaging tonnage, CO2e, recycled content and EPR data per market each quarter.', 'Both parties work towards PPWR compliance dates and the targets in the joint sustainability roadmap.'],
};

/** data: { meta, agreement: agreements row } */
export async function agreement({ meta, agreement: a }) {
  const P = createPdf({ typeLabel: 'Agreement', ...meta, scope: a.scope || 'Circle K Europe — all markets' });
  P.section('Parties');
  P.kv([['Supplier', 'Zeus Packaging'], ['Customer', 'Circle K (European convenience retail)'], ['Agreement', a.title], ['Type', (a.kind || 'supply').replace(/_/g, ' ')]], { cols: 2 });
  P.section('Key terms');
  P.kv([['Start date', fmtDate(a.start_date)], ['End date', fmtDate(a.end_date, 'Open-ended')], ['Notice period', a.notice_days ? `${a.notice_days} days` : '–'], ['Status', (a.status || '').replace(/_/g, ' ')],
    ['Annual value (indicative)', a.value_minor ? money(a.value_minor, a.currency || 'EUR', 0) : '–'], ['Scope', a.scope || 'All Circle K markets in Zeus 360']]);
  const kind = /quality/i.test(`${a.kind} ${a.title}`) ? 'quality' : /service|sla/i.test(`${a.kind} ${a.title}`) ? 'sla' : /sustain/i.test(`${a.kind} ${a.title}`) ? 'sustainability' : 'supply';
  P.section('Principal clauses');
  P.bullets(CLAUSES[kind]);
  if (a.terms) { P.section('Specific terms'); termsBlock(P, a.terms); }
  if (a.notes) { P.section('Notes'); P.para(a.notes); }
  P.note('Summary of the executed agreement for reference in Zeus 360. The signed agreement held by both parties prevails.', 'info');
  P.signatures([{ role: 'For Zeus Packaging', ...AM_SIGNATORY, date: a.start_date || meta.issueDate }, { role: 'For Circle K', ...CK_SIGNATORY, date: a.start_date || meta.issueDate }]);
  return P.end();
}

/** data: { meta, notice: price_notices row, lines: [{sku,name,old_minor,new_minor,currency}] } */
export async function priceNotice({ meta, notice: n, lines = [] }) {
  const P = createPdf({ typeLabel: 'Price Notice', ...meta, scope: `${lines.length} SKU(s)` });
  P.kv([['Notice', n.ref], ['Effective', fmtDate(n.effective)], ['Revision', String(n.revision || 1)], ['Issued', fmtDate((n.issued_at || meta.issueDate || '').slice(0, 10))]]);
  P.section('Reason for change');
  P.para(n.reason || 'Raw-material index movement under the Packaging Supply Agreement.');
  if (n.short_notice) P.note(n.short_notice_note || 'Issued at shorter notice than the agreement requires, by agreement with Circle K.', 'warn', 'Short notice');
  P.section('Price changes');
  P.table([{ label: 'SKU', key: 'sku', width: 1.5, bold: true }, { label: 'Product', key: 'name', width: 3 }, { label: 'Current / case', get: l => money(l.old_minor, l.currency), width: 1.2, align: 'right' },
    { label: 'New / case', get: l => money(l.new_minor, l.currency), width: 1.2, align: 'right', bold: true },
    { label: 'Change', get: l => (l.old_minor ? `${l.new_minor >= l.old_minor ? '+' : ''}${num(((l.new_minor - l.old_minor) / l.old_minor) * 100, 1)}%` : '–'), width: 0.9, align: 'right', color: l => (l.new_minor > l.old_minor ? C.danger : C.green) }], lines);
  P.para('Orders placed before the effective date and delivered within 14 days of it are invoiced at the current price. Please acknowledge this notice in Zeus 360 (Commercial → Price notices).', { size: 8 });
  P.signatures([{ role: 'Issued by', ...AM_SIGNATORY, date: meta.issueDate }, { role: 'Acknowledged for Circle K', ...CK_SIGNATORY, date: n.acknowledged_at ? n.acknowledged_at.slice(0, 10) : null, pending: !n.acknowledged_at, pendingText: 'Awaiting acknowledgement' }]);
  return P.end();
}
