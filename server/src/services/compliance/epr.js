// EPR by country (REG-030..033): schemes per market and data placed on the market per period.
import { all, get, run, nowIso } from '../../db.js';
import { today, daysBetween, notFound, badRequest, money } from '../../lib/http.js';
import { marketSql, seesCommercial } from '../../lib/scope.js';
import { audit, event } from '../../lib/activity.js';
import { deliveredLines, productMap, attrsAt, GROUP_LABELS, GROUP_ORDER } from '../sustainability/footprint.js';

const shapeScheme = s => ({
  id: s.id, market: s.market_code, marketName: s.market_name, country: s.country, scheme: s.scheme, registration: s.registration,
  obligatedParty: s.obligated_party, status: s.status, periodType: s.period_type, lastReport: s.last_report, lastReportDate: s.last_report_date,
  nextDue: s.next_due, daysRemaining: s.next_due ? daysBetween(today(), s.next_due) : null, feeBasis: s.fee_basis, verified: !!s.verified,
});

export function schemes(req) {
  const ms = marketSql(req, 's.market_code');
  return all(`SELECT s.*, m.name AS market_name, m.sort FROM epr_schemes s JOIN markets m ON m.code = s.market_code WHERE ${ms.sql}
    ORDER BY m.sort, s.country, s.id`, ...ms.params).map(shapeScheme);
}

const SCHEME_FIELDS = { scheme: 'scheme', registration: 'registration', obligatedParty: 'obligated_party', status: 'status', periodType: 'period_type',
  lastReport: 'last_report', lastReportDate: 'last_report_date', nextDue: 'next_due', feeBasis: 'fee_basis', verified: 'verified' };

export function patchScheme(req, id, body) {
  const s = get('SELECT * FROM epr_schemes WHERE id = ?', Number(id));
  if (!s) throw notFound();
  const row = {};
  for (const [k, c] of Object.entries(SCHEME_FIELDS)) if (k in body) row[c] = k === 'verified' ? (body[k] ? 1 : 0) : (body[k] === '' ? null : body[k]);
  if (row.status && !['registered', 'registered_reporting', 'registration_pending', 'not_required'].includes(row.status))
    throw badRequest('Some fields are not valid.', { status: 'Unknown status.' });
  const keys = Object.keys(row);
  if (keys.length) run(`UPDATE epr_schemes SET ${keys.map(k => `${k} = ?`).join(', ')} WHERE id = ?`, ...keys.map(k => row[k]), s.id);
  event('epr_scheme', s.id, { kind: 'edit', userId: req.user.id });
  audit(req, 'update', 'epr_scheme', s.id, `${s.country} ${s.scheme || ''}`, s, row);
  return shapeScheme(get('SELECT s.*, m.name AS market_name FROM epr_schemes s JOIN markets m ON m.code = s.market_code WHERE s.id = ?', s.id));
}

/** 'YYYY' | 'YYYY-Qn' | 'YYYY-MM' → day bounds. */
export function periodBounds(period) {
  let m;
  if ((m = /^(\d{4})$/.exec(period))) return { from: `${m[1]}-01-01`, to: `${m[1]}-12-31` };
  if ((m = /^(\d{4})-Q([1-4])$/.exec(period))) {
    const q = +m[2]; const sm = (q - 1) * 3 + 1; const em = sm + 2;
    const last = new Date(Date.UTC(+m[1], em, 0)).toISOString().slice(0, 10);
    return { from: `${m[1]}-${String(sm).padStart(2, '0')}-01`, to: last };
  }
  if ((m = /^(\d{4})-(\d{2})$/.exec(period))) return { from: `${period}-01`, to: new Date(Date.UTC(+m[1], +m[2], 0)).toISOString().slice(0, 10) };
  return null;
}

/** Reporting periods offered: stored periods, else recent quarters and years up to the last complete quarter. */
function periods() {
  const stored = all('SELECT DISTINCT period FROM epr_data ORDER BY period DESC').map(r => r.period);
  if (stored.length) return stored;
  const t = today(); const y = +t.slice(0, 4); const q = Math.floor((+t.slice(5, 7) - 1) / 3) + 1;
  const out = [];
  let yy = y, qq = q - 1;
  for (let i = 0; i < 6; i++) { if (qq < 1) { qq = 4; yy--; } out.push(`${yy}-Q${qq}`); qq--; }
  out.push(`${y}`, `${y - 1}`);
  return out;
}

export function eprData(req, q) {
  const list = periods();
  const period = q.period && periodBounds(q.period) ? q.period : list[0];
  const commercial = seesCommercial(req);
  const ms = marketSql(req, 's.market_code');
  const markets = all(`SELECT code, name, sort FROM markets WHERE active = 1 ORDER BY sort`);
  const stored = all(`SELECT d.*, s.market_code, s.country, s.scheme FROM epr_data d JOIN epr_schemes s ON s.id = d.scheme_id
    WHERE d.period = ? AND ${ms.sql} ORDER BY s.market_code, s.country, d.material_category`, period, ...ms.params);

  let rows;
  let source;
  if (stored.length) {
    source = 'stored';
    rows = stored.map(d => ({ market: d.market_code, country: d.country, scheme: d.scheme, materialCategory: d.material_category,
      units: d.units, weightKg: d.weight_kg, feeRate: money(d.fee_rate_minor, d.currency || 'EUR'), fee: money(d.fee_minor, d.currency || 'EUR') }));
  } else {
    source = 'computed';
    const b = periodBounds(period);
    const pm = productMap();
    const acc = {};
    for (const l of deliveredLines(req, b.from, b.to)) {
      const p = pm.get(l.productId); if (!p) continue;
      const g = p.material_group || 'other';
      const k = `${l.market}|${g}`;
      const a = acc[k] ||= { market: l.market, country: null, scheme: null, group: g, materialCategory: GROUP_LABELS[g], units: 0, weightKg: 0, feeRate: null, fee: null };
      a.units += l.units; a.weightKg += (l.units * attrsAt(p, l.month).weightG) / 1000;
    }
    const schemeOf = Object.fromEntries(all('SELECT market_code, scheme, country FROM epr_schemes ORDER BY id').map(s => [s.market_code, s]));
    rows = Object.values(acc).sort((a, b) => (markets.find(m => m.code === a.market)?.sort - markets.find(m => m.code === b.market)?.sort) || GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group))
      .map(({ group, ...r }) => ({ ...r, scheme: schemeOf[r.market]?.scheme || null, weightKg: Math.round(r.weightKg * 10) / 10 }));
  }
  if (!commercial) rows = rows.map(({ feeRate, fee, ...r }) => r);

  const byMarket = [];
  for (const m of markets) {
    const rs = rows.filter(r => r.market === m.code);
    if (!rs.length) continue;
    const t = { units: rs.reduce((a, r) => a + (r.units || 0), 0), weightKg: Math.round(rs.reduce((a, r) => a + (r.weightKg || 0), 0) * 10) / 10 };
    if (commercial) { const f = rs.reduce((a, r) => a + (r.fee?.amount || 0), 0); t.fee = rs.some(r => r.fee) ? { amount: Math.round(f * 100) / 100, currency: 'EUR' } : null; }
    byMarket.push({ market: m.code, marketName: m.name, rows: rs, totals: t });
  }
  const totals = { units: byMarket.reduce((a, m) => a + m.totals.units, 0), weightKg: Math.round(byMarket.reduce((a, m) => a + m.totals.weightKg, 0) * 10) / 10 };
  if (commercial) { const f = byMarket.reduce((a, m) => a + (m.totals.fee?.amount || 0), 0); totals.fee = byMarket.some(m => m.totals.fee) ? { amount: Math.round(f * 100) / 100, currency: 'EUR' } : null; }
  return { period, periods: list, source, method: 'Calculated from delivered volumes and product weights held by Zeus.', rows, byMarket, totals, asAt: nowIso() };
}

export function eprExportRows(d, commercial) {
  const marketName = Object.fromEntries(d.byMarket.map(m => [m.market, m.marketName]));
  const columns = [{ key: 'marketName', label: 'Market' }, { key: 'country', label: 'Country' }, { key: 'scheme', label: 'Scheme' },
    { key: 'materialCategory', label: 'Material category' }, { key: 'units', label: 'Units placed on market' }, { key: 'weightKg', label: 'Weight (kg)' }];
  if (commercial) columns.push({ key: 'feeRate', label: 'Fee rate (EUR per tonne)' }, { key: 'fee', label: 'Estimated fee (EUR)' });
  return { columns, rows: d.rows.map(r => ({ ...r, marketName: marketName[r.market] || r.market })) };
}
