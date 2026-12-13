// Delivered volumes and packaging footprint (plan §6.6, Appendix B). Every sustainability figure is COMPUTED here
// from delivered order lines × product attributes (unit weight, material, recycled %, fibre claim, recyclability).
// Nothing is typed in. Also used by EPR (weight placed on market) and Commercial (spend).
import { all } from '../../db.js';
import { marketSql } from '../../lib/scope.js';
import { EF, PRIOR_WEIGHT, PRIOR_RECYCLED } from '../../../seed/world.js';

/** Orders count as "delivered" (volume placed on the market) in these states (spec 5.2). */
export const DELIVERED = ['delivered', 'closed'];

/** Lightweighting and rPET adoption took effect from this month; earlier deliveries use the prior attributes. */
export const ATTR_SWITCH = '2026-01';

export const GROUP_LABELS = {
  paper_board: 'Paper & Board', plastic: 'Plastic (PP/PET/rPET)', compostable: 'Compostable (D2E)', wood: 'Wood', other: 'Other (Foil, etc.)',
};
/** Forest-fibre materials for the certified-fibre KPI (paper & board, and FSC birch wood). Bagasse is agricultural fibre. */
export const FIBRE_GROUPS = ['paper_board', 'wood'];
export const GROUP_ORDER = ['paper_board', 'plastic', 'compostable', 'wood', 'other'];

/** Emission factor kgCO2e/kg for a product's material (same rule as the seed, plan §6.6), excluding freight. */
export function efFor(p, recycledPct = p.recycled_pct) {
  if (p.material_group === 'paper_board') return EF.paper_board;
  if (p.material_group === 'compostable') return EF.compostable;
  if (p.material_group === 'wood') return EF.wood;
  if (p.material_group === 'other') return EF.other;
  const mat = p.material || '';
  if (/PP/.test(mat) && !/PET/.test(mat)) return EF.plastic_pp;
  if (/PS/.test(mat)) return EF.plastic_virgin_ps;
  const r = (recycledPct || 0) / 100;
  return r * EF.plastic_rpet + (1 - r) * EF.plastic_virgin_pet;
}

/** Product attributes in force for a delivery month (prior-year weights / recycled share before ATTR_SWITCH). */
export function attrsAt(p, ym) {
  const prior = ym < ATTR_SWITCH;
  const weight = prior && PRIOR_WEIGHT[p.sku] != null ? PRIOR_WEIGHT[p.sku] : p.weight_g || 0;
  const recycled = prior && p.material_group === 'plastic' && PRIOR_RECYCLED[p.sku] != null ? PRIOR_RECYCLED[p.sku] : p.recycled_pct || 0;
  // Current specification: the product's stored carbon factor (kg per 1,000 units), as services/kpi.js does, so figures agree portal-wide.
  if (!prior && p.co2e_kg_per_1000 != null && weight > 0) return { weightG: weight, recycledPct: recycled, ef: p.co2e_kg_per_1000 / weight };
  return { weightG: weight, recycledPct: recycled, ef: efFor(p, recycled) + EF.freight };
}

/** Products keyed by id, with the attributes the footprint needs. */
export function productMap() {
  const rows = all(`SELECT id, sku, name, tile_label, zone_id, category_id, material, material_group, weight_g, recycled_pct, recyclable,
      recycling_stream, fibre_cert, ppwr_status, co2e_kg_per_1000, case_qty, price_minor, currency, size, status, range_status, art, featured, featured_sort
    FROM products`);
  return new Map(rows.map(r => [r.id, r]));
}

/**
 * Delivered order lines aggregated per product × market × month, for a day range, under the user's market scope.
 * opts: { category, zone, wholesaler, productId }
 * → [{ productId, market, month, cases, units, valueMinor }]
 */
export function deliveredLines(req, dayFrom, dayTo, opts = {}) {
  const ms = marketSql(req, 'o.market_code');
  const where = [`o.status IN (${DELIVERED.map(() => '?').join(',')})`, 'o.delivered_date >= ?', 'o.delivered_date <= ?', ms.sql];
  const params = [...DELIVERED, dayFrom, dayTo, ...ms.params];
  if (opts.category) { where.push('p.category_id = ?'); params.push(opts.category); }
  if (opts.zone) { where.push('p.zone_id = ?'); params.push(opts.zone); }
  if (opts.wholesaler) { where.push('o.wholesaler_id = ?'); params.push(Number(opts.wholesaler)); }
  if (opts.productId) { where.push('p.id = ?'); params.push(opts.productId); }
  return all(`SELECT ol.product_id AS productId, o.market_code AS market, substr(o.delivered_date, 1, 7) AS month,
      SUM(COALESCE(ol.cases_delivered, 0)) AS cases,
      SUM(COALESCE(ol.cases_delivered, 0) * p.case_qty) AS units,
      SUM(COALESCE(ol.cases_delivered, 0) * COALESCE(ol.price_minor, p.price_minor)) AS valueMinor
    FROM order_lines ol JOIN orders o ON o.id = ol.order_id JOIN products p ON p.id = ol.product_id
    WHERE ${where.join(' AND ')}
    GROUP BY ol.product_id, o.market_code, month`, ...params);
}

/** Empty footprint accumulator. All masses in kg. */
export const emptyFp = () => ({ units: 0, cases: 0, valueMinor: 0, weightKg: 0, co2eKg: 0, plasticKg: 0, recycledPlasticKg: 0, recycledKg: 0,
  recyclableKg: 0, paperKg: 0, certifiedPaperKg: 0, byGroup: Object.fromEntries(GROUP_ORDER.map(g => [g, 0])) });

/** Add one aggregated line to an accumulator. */
export function addLine(fp, p, line) {
  const a = attrsAt(p, line.month);
  const kg = (line.units * a.weightG) / 1000;
  fp.units += line.units; fp.cases += line.cases; fp.valueMinor += line.valueMinor || 0;
  fp.weightKg += kg; fp.co2eKg += kg * a.ef;
  fp.recycledKg += kg * (a.recycledPct / 100);
  if (p.material_group === 'plastic') { fp.plasticKg += kg; fp.recycledPlasticKg += kg * (a.recycledPct / 100); }
  if (p.recyclable === 1) fp.recyclableKg += kg;
  if (FIBRE_GROUPS.includes(p.material_group)) { fp.paperKg += kg; if (p.fibre_cert === 'FSC' || p.fibre_cert === 'PEFC') fp.certifiedPaperKg += kg; }
  fp.byGroup[p.material_group || 'other'] = (fp.byGroup[p.material_group || 'other'] || 0) + kg;
  return fp;
}

/** Footprint of a set of aggregated lines. products = productMap(). */
export function footprint(lines, products) {
  const fp = emptyFp();
  for (const l of lines) { const p = products.get(l.productId); if (p) addLine(fp, p, l); }
  return fp;
}

/** Ratios of a footprint, in percent (null when the base is zero). */
export function ratios(fp) {
  const r = (a, b) => (b > 0 ? (a / b) * 100 : null);
  return {
    recycledPlasticPct: r(fp.recycledPlasticKg, fp.plasticKg),
    recycledPct: r(fp.recycledKg, fp.weightKg),
    recyclablePct: r(fp.recyclableKg, fp.weightKg),
    certifiedFibrePct: r(fp.certifiedPaperKg, fp.paperKg),
  };
}

/** Per-month footprint map { 'YYYY-MM': fp }. */
export function byMonth(lines, products) {
  const out = {};
  for (const l of lines) { const p = products.get(l.productId); if (!p) continue; addLine(out[l.month] ||= emptyFp(), p, l); }
  return out;
}

/** Per-product footprint map { productId: fp }. */
export function byProduct(lines, products) {
  const out = {};
  for (const l of lines) { const p = products.get(l.productId); if (!p) continue; addLine(out[l.productId] ||= emptyFp(), p, l); }
  return out;
}
