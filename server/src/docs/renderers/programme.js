// Programme documents: QBR pack (from reports/report_sections), policy, meeting minutes.
import { createPdf, C } from '../template.js';
import { t, fmtDate, num } from '../text.js';
import { SIGNATORY, AM_SIGNATORY } from './common.js';

const human = k => String(k).replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^\w/, c => c.toUpperCase()).replace(/\bpct\b/i, '%').replace(/Tco2e/i, 'tCO2e').replace(/Co2e/i, 'CO2e');
const parse = (v, d) => { if (v == null) return d; if (typeof v !== 'string') return v; try { return JSON.parse(v); } catch { return d; } };
function fmtVal(v, key = '') {
  if (v == null || v === '') return '–';
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  if (typeof v === 'number') {
    const k = key.toLowerCase();
    const isPct = /pct|percent|rate|otif|availability|acceptance|coverage|recycl|fibre|share/.test(k) && Math.abs(v) <= 100 && !/ppm|count|units/.test(k);
    const dp = Number.isInteger(v) ? 0 : Math.abs(v) >= 1000 ? 0 : 1;
    return `${num(v, dp)}${isPct ? '%' : ''}`;
  }
  if (/^\d{4}-\d{2}-\d{2}/.test(String(v))) return fmtDate(String(v).slice(0, 10));
  if (/^\d{4}-\d{2}$/.test(String(v))) return fmtDate(String(v));
  if (Array.isArray(v)) return v.map(x => (typeof x === 'object' ? JSON.stringify(x) : x)).join(', ');
  if (typeof v === 'object') return '…';
  return String(v);
}

function tableFromArray(P, title, arr, max = 12) {
  const rows = arr.filter(r => r && typeof r === 'object' && !Array.isArray(r)).slice(0, max);
  if (!rows.length) return;
  const keys = Object.keys(rows[0]).filter(k => !/^id$|Id$|^__|^canUpdate$|^commercial$/.test(k) && rows.some(r => r[k] != null && typeof r[k] !== 'object')).slice(0, 6);
  if (!keys.length) return;
  P.para(human(title), { bold: true, size: 8.4, color: C.navyDark, after: 2 });
  P.table(keys.map((k, i) => ({ label: human(k), get: r => fmtVal(r[k], k), width: i === 0 ? 2 : 1.2, align: typeof rows[0][k] === 'number' ? 'right' : 'left' })), rows, { fontSize: 7 });
  if (arr.length > max) P.para(`${arr.length - max} more row(s) in Zeus 360.`, { size: 7, color: C.muted });
}

function sectionData(P, kind, data) {
  if (!data || typeof data !== 'object') return;
  if (kind === 'exec_summary' && Array.isArray(data.scorecard)) {
    P.table([{ label: 'Measure', key: 'name', width: 2.6, bold: true }, { label: 'This period', get: k => `${fmtVal(k.value, k.unit === '%' ? 'pct' : '')}${k.unit === 't' ? ' t' : ''}`, width: 1.2, align: 'right' },
      { label: 'Previous', get: k => fmtVal(k.prev, k.unit === '%' ? 'pct' : ''), width: 1.1, align: 'right' }, { label: 'Target', get: k => (k.target == null ? '–' : `${k.op || ''} ${fmtVal(k.target, k.unit === '%' ? 'pct' : '')}`), width: 1, align: 'right' },
      { label: 'Status', get: k => ({ green: 'On target', amber: 'Watch', red: 'Below target' }[k.rag] || '–'), width: 1.1, bold: true, color: k => ({ green: C.green, amber: C.warn, red: C.danger }[k.rag] || C.muted) }],
    data.scorecard.filter(k => !k.commercial));
    return;
  }
  const kp = data.kpis && typeof data.kpis === 'object' ? Object.entries(data.kpis).filter(([, v]) => typeof v === 'number') : [];
  for (let i = 0; i < kp.length; i += 4) P.kpis(kp.slice(i, i + 4).map(([k, v]) => ({ label: human(k), value: fmtVal(v, k) })), { cols: 4 });
  for (const [k, v] of Object.entries(data)) {
    if (k === 'kpis' || !Array.isArray(v) || !v.length) continue;
    tableFromArray(P, k, v);
  }
}

/**
 * QBR pack. Accepts the Reports module's detail object ({ title, periodLabel, periodFrom, periodTo, marketsLabel, status,
 * publishedAt, sections: [{ kind, title, included, commercial, highlights, commentary, data }], actions }) or the raw
 * shape ({ report: reports row, sections: report_sections rows, actions: report_actions rows }). Optional meta.
 * Commercial sections are left out unless data.includeCommercial is true.
 */
export async function qbr(data) {
  const r = data.report || data;
  const title = r.title;
  const periodLabel = r.periodLabel || r.period_label || '';
  const published = (r.publishedAt || r.published_at || r.updatedAt || r.updated_at || '').slice(0, 10) || null;
  const meta = { title, ref: `RPT-${String(r.id || 0).padStart(4, '0')}`, version: 'v1.0', issueDate: published, scope: `Circle K — ${r.marketsLabel || 'All markets'}`, ...(data.meta || {}) };
  if (!meta.fields) meta.fields = [['Report', meta.ref], ['Period', periodLabel], ['Published', fmtDate(published, 'Draft')], ['Markets', r.marketsLabel || 'All markets'], ['Prepared by', 'Zeus Packaging — Circle K account team'], ['Status', String(r.statusLabel || r.status || '').replace(/_/g, ' ')]];
  const P = createPdf({ typeLabel: 'Quarterly Business Review', ...meta, watermark: (r.status === 'draft' || r.status === 'in_review') ? 'DRAFT' : meta.watermark });
  const sections = (data.sections || []).map(s => ({ ...s, highlights: parse(s.highlights, []) || [], data: s.data ?? parse(s.data_json, null) }))
    .filter(s => s.included !== false && s.included !== 0 && s.kind !== 'cover' && (data.includeCommercial || !s.commercial));
  P.section('Contents');
  P.bullets(sections.map((s, i) => `${i + 1}. ${s.title}`), { size: 8.2 });
  sections.forEach((s, i) => {
    if (i > 0 && P.y > P.bottom() - 260) P.doc.addPage();
    P.section(`${i + 1}. ${s.title}`);
    if (s.highlights.length) P.note(s.highlights.map(h => `• ${h}`).join('\n'), 'info', 'Highlights');
    if (s.commentary) P.para(s.commentary, { size: 8.6 });
    if (s.kind === 'appendix' && !s.data) P.para('KPI definitions as in Zeus 360 (Appendix B of the portal specification).', { size: 8, color: C.muted });
    sectionData(P, s.kind, s.data);
  });
  const actions = data.actions || [];
  if (actions.length) {
    P.section('Agreed actions');
    P.table([{ label: 'Action', key: 'action', width: 4 }, { label: 'Owner', get: a => a.owner || a.owner_text || '–', width: 1.5 }, { label: 'Due', get: a => fmtDate(a.due), width: 1.1 }, { label: 'Status', get: a => human(a.displayStatus || a.status || ''), width: 1, color: a => ((a.displayStatus || a.status) === 'overdue' ? C.danger : (a.displayStatus || a.status) === 'done' ? C.green : C.ink) }], actions, { fontSize: 7.4 });
  }
  if (!data.includeCommercial && (data.sections || []).some(s => s.commercial)) P.para('The Commercial section is available to users with commercial access in Zeus 360 → Reports.', { size: 7.4, color: C.muted, italic: true });
  return P.end();
}

/** data: { meta, policy: { purpose, scope, statements: [..], responsibilities: [[role, text]], review } } */
export async function policy({ meta, policy: p }) {
  const P = createPdf({ typeLabel: 'Policy', ...meta, scope: p.scope || 'Zeus Packaging — all sites supplying Circle K' });
  P.section('Purpose'); P.para(p.purpose);
  P.section('Scope'); P.para(p.scope || 'All Zeus Packaging operations and partner sites supplying the Circle K programme.');
  P.section('Policy statements'); P.bullets(p.statements || []);
  if (p.responsibilities?.length) { P.section('Responsibilities'); P.kv(p.responsibilities, { cols: 1, labelWidth: 150 }); }
  P.section('Review'); P.para(p.review || 'This policy is reviewed annually by the Zeus management team and whenever legislation or the business changes materially.');
  P.signatures([{ role: 'Policy owner', ...(p.owner === 'am' ? AM_SIGNATORY : SIGNATORY), date: meta.issueDate }]);
  return P.end();
}

/** data: { meta, meeting: { title, date, location, attendees: [..], apologies: [..], agenda: [..], discussion: [{topic, notes}], decisions: [..], actions: [{action, owner, due}] } } */
export async function minutes({ meta, meeting: m }) {
  const P = createPdf({ typeLabel: 'Meeting Minutes', ...meta, fields: [['Document ref', meta.ref], ['Version', meta.version], ['Meeting date', fmtDate(m.date)], ['Meeting', m.title], ['Location', m.location || 'Microsoft Teams'], ['Minutes by', m.by || 'Conor Walsh, Zeus Packaging']] });
  P.section('Attendees');
  P.kv([['Present', (m.attendees || []).join('; ')], ['Apologies', (m.apologies || []).join('; ') || 'None']], { cols: 1, labelWidth: 80 });
  if (m.agenda?.length) { P.section('Agenda'); P.bullets(m.agenda.map((a, i) => `${i + 1}. ${a}`)); }
  if (m.discussion?.length) { P.section('Discussion'); for (const d of m.discussion) { P.para(d.topic, { bold: true, size: 8.6, after: 1 }); P.para(d.notes, { size: 8.4 }); } }
  if (m.decisions?.length) { P.section('Decisions'); P.bullets(m.decisions, { color: C.green }); }
  if (m.actions?.length) { P.section('Actions'); P.table([{ label: '#', get: a => String(m.actions.indexOf(a) + 1), width: 0.4 }, { label: 'Action', key: 'action', width: 4.4 }, { label: 'Owner', key: 'owner', width: 1.6 }, { label: 'Due', get: a => fmtDate(a.due), width: 1.1 }], m.actions); }
  P.para(`Next meeting: ${fmtDate(m.next, 'to be confirmed')}.`, { size: 8, color: C.muted });
  return P.end();
}
