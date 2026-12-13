// Market scope (AUTH-002) and commercial-field filtering (AUTH-004), applied in services for every query.
import { all } from '../db.js';
import { can } from '../auth/permissions.js';
import { forbidden } from './http.js';

/** Markets the user may see: array of codes. */
export function userMarkets(user) {
  if (user.all_markets) return all('SELECT code FROM markets WHERE active = 1 ORDER BY sort').map(r => r.code);
  return all('SELECT market_code AS code FROM user_markets WHERE user_id = ?', user.id).map(r => r.code);
}

/**
 * Effective market filter: the requested market (if in scope) or the whole scope.
 * Returns { markets: string[], single: string|null, all: boolean }.
 * A requested market outside scope yields no rows (never an error that reveals existence).
 */
export function marketFilter(req) {
  const scope = req.scope || (req.scope = userMarkets(req.user));
  const wanted = req.query.market && req.query.market !== 'ALL' ? String(req.query.market) : null;
  if (wanted) return { markets: scope.includes(wanted) ? [wanted] : [], single: wanted, all: false };
  const total = all('SELECT code FROM markets WHERE active = 1').length;
  return { markets: scope, single: scope.length === 1 ? scope[0] : null, all: scope.length === total };
}

/** SQL fragment "col IN (?,?,…)" with params, for the effective market filter. */
export function marketSql(req, col) {
  const { markets } = marketFilter(req);
  if (!markets.length) return { sql: '1 = 0', params: [] };
  return { sql: `${col} IN (${markets.map(() => '?').join(',')})`, params: markets };
}

/** Throws 404-style if a record's market is outside scope (existence not revealed). */
export function assertMarket(req, code) {
  const scope = req.scope || (req.scope = userMarkets(req.user));
  if (code && !scope.includes(code)) { const e = forbidden('Not found.'); e.status = 404; e.code = 'not_found'; throw e; }
}

export const seesCommercial = req => can(req.user, 'commercial.view');

/** Remove commercial keys from an object (omit, not mask). */
export function stripCommercial(req, obj, keys) {
  if (seesCommercial(req) || !obj) return obj;
  const o = { ...obj }; for (const k of keys) delete o[k]; return o;
}
