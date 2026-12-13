// Product list, zones overview and product detail (spec 4.5.1–4.5.2, 6.5.4).
import { all, get } from '../../db.js';
import { money, today, addDays, addMonths, json, sortClause, camel } from '../../lib/http.js';
import { seesCommercial } from '../../lib/scope.js';
import { notFound } from '../../lib/http.js';
import {
  productWhere, PRODUCT_SELECT, PRODUCT_SORTS, favouriteSet, summary, productChecks, productDocuments, productBySku,
  productVisible, provisional, scopeOf, effectiveMarkets, MATERIAL_GROUPS, docVisibility,
} from './common.js';

// ───────── list ─────────
export function listProducts(req, query = req.query) {
  const where = productWhere(req, query);
  const order = sortClause({ sort: String(query.sort || '').includes(':') ? query.sort : `${query.sort || 'name'}:asc` }, PRODUCT_SORTS, PRODUCT_SORTS.name);
  const rows = all(`${PRODUCT_SELECT} WHERE ${where.sql} ORDER BY ${order}`, ...where.params);
  const favs = favouriteSet(req.user.id);
  const allWhere = productWhere(req, {});
  const totalAll = get(`SELECT COUNT(*) AS n FROM products p WHERE ${allWhere.sql}`, ...allWhere.params).n;
  const favWhere = productWhere(req, { favourites: '1' });
  const favourites = get(`SELECT COUNT(*) AS n FROM products p WHERE ${favWhere.sql}`, ...favWhere.params).n;
  return { rows, items: rows.map(p => summary(p, favs)), total: rows.length, totalAll, favourites };
}

// ───────── zones overview (CAT-001..015) ─────────
export function zonesOverview(req) {
  const where = productWhere(req, req.query, { zonesOnly: true });
  const rows = all(`${PRODUCT_SELECT} WHERE ${where.sql} ORDER BY p.id`, ...where.params);
  const favs = favouriteSet(req.user.id);
  const zones = all('SELECT * FROM zones ORDER BY sort').map(z => {
    const products = rows.filter(p => p.zone_id === z.id).map(p => summary(p, favs));
    return { id: z.id, name: z.name, color: z.color, tint: z.tint, icon: z.icon, sort: z.sort,
      hotspot: { x: z.hotspot_x, y: z.hotspot_y }, chip: { x: z.chip_x, y: z.chip_y }, count: products.length, products };
  });
  // Material options (CAT-012): distinct groups in the visible range, plus "To confirm" if any product has none.
  const allWhere = productWhere(req, {});
  const groups = all(`SELECT DISTINCT p.material_group AS g FROM products p WHERE ${allWhere.sql}`, ...allWhere.params).map(r => r.g);
  const materials = Object.entries(MATERIAL_GROUPS).filter(([k]) => groups.includes(k)).map(([id, name]) => ({ id, name }));
  if (groups.includes(null)) materials.push({ id: 'to_confirm', name: 'To confirm' });
  const reference = get(`SELECT COUNT(*) AS n FROM products p WHERE ${allWhere.sql} AND p.zone_id IS NULL`, ...allWhere.params).n;
  return { total: rows.length, zones, materials, referenceProducts: reference };
}

// ───────── detail ─────────
export function loadVisibleProduct(req, sku) {
  const p = productBySku(String(sku || '').toUpperCase()) || productBySku(sku);
  if (!p || !productVisible(req, p)) throw notFound('No product with that SKU in your markets.');
  return p;
}

export function productDetail(req, sku) {
  const p = loadVisibleProduct(req, sku);
  const commercial = seesCommercial(req);
  const favs = favouriteSet(req.user.id);
  const site = p.site_id ? get('SELECT id, code, display_name AS name, country, kind FROM sites WHERE id = ?', p.site_id) : null;
  const fitsProduct = p.fits_product_id ? get('SELECT sku, name FROM products WHERE id = ?', p.fits_product_id) : null;
  const scope = scopeOf(req);
  const markets = all(`SELECT m.code, m.name FROM product_markets pm JOIN markets m ON m.code = pm.market_code
      WHERE pm.product_id = ? AND m.code IN (${scope.map(() => '?').join(',')}) ORDER BY m.sort`, p.id, ...scope);
  const images = all('SELECT id, alt, sort FROM product_images WHERE product_id = ? ORDER BY sort', p.id);
  const components = all('SELECT component, material, material_group, weight_g, recycled_pct FROM product_components WHERE product_id = ? ORDER BY id', p.id).map(camel);
  const totalW = components.reduce((s, c) => s + (c.weightG || 0), 0);
  for (const c of components) c.pct = totalW ? (c.weightG / totalW) * 100 : null;

  const out = {
    ...summary(p, favs),
    familyName: p.family_name, shapeClass: p.shape_class,
    provisionalFields: provisional(p),
    header: { gtin: p.gtin, caseQty: p.case_qty, ...(commercial ? { agreedPrice: money(p.price_minor, p.currency || 'EUR'), currency: p.currency } : {}) },
    specs: {
      product: p.name, application: p.application, categoryLabel: p.category_label, material: p.material, materialLong: p.material_long,
      size: p.size, capacityMl: p.capacity_ml, weightG: p.weight_g, weightTol: p.weight_tol,
      diameterMm: p.diameter_mm, widthMm: p.width_mm, lengthMm: p.length_mm, heightMm: p.height_mm, gussetMm: p.gusset_mm, dimTol: p.dim_tol,
      colour: p.colour, print: p.print, gsm: p.gsm, wall: p.wall, fits: p.fits, fitsSku: fitsProduct?.sku || null, fitsName: fitsProduct?.name || null,
      use: p.use_note, recyclable: p.recyclable, notes: p.notes, description: p.description,
    },
    logistics: {
      unitsPerSleeve: p.units_per_sleeve, sleevesPerCase: p.units_per_sleeve && p.case_qty ? Math.round(p.case_qty / p.units_per_sleeve) : null,
      caseQty: p.case_qty, caseLMm: p.case_l_mm, caseWMm: p.case_w_mm, caseHMm: p.case_h_mm, caseWeightKg: p.case_weight_kg, cbm: p.cbm, palletCbm: p.cbm,
      caseCbm: p.case_l_mm && p.case_w_mm && p.case_h_mm ? +((p.case_l_mm * p.case_w_mm * p.case_h_mm) / 1e9).toFixed(4) : null,
      casesPerLayer: p.cases_per_layer, layersPerPallet: p.layers_per_pallet, palletCases: p.pallet_cases, palletType: p.pallet_type,
      palletHeightMm: p.layers_per_pallet && p.case_h_mm && p.layers_per_pallet * p.case_h_mm + 144 <= 2600 ? Math.round(p.layers_per_pallet * p.case_h_mm + 144) : null,
      gtin: p.gtin, caseGtin: p.case_gtin, origin: p.origin, site, hsCode: p.hs_code, leadTimeDays: p.lead_time_days, moqCases: p.moq_cases, storage: p.storage,
    },
    sustainability: {
      components, recycledPct: p.recycled_pct, recyclable: p.recyclable, recyclingStream: p.recycling_stream, fibreCert: p.fibre_cert,
      ppwrStatus: p.ppwr_status, co2eKgPer1000: p.co2e_kg_per_1000, materialGroup: p.material_group, materialGroupName: MATERIAL_GROUPS[p.material_group] || null,
      fibreCertificate: fibreCertificate(req, p),
    },
    markets, images,
    checks: productChecks(req, p),
    regulations: productRegulations(req, p),
    epr: productEpr(req, p),
    batches: productBatches(req, p, 10),
    tests: productTests(req, p),
    documents: productDocuments(req, p.id),
    complaints: productComplaints(req, p),
    stock: productStock(req, p),
  };
  if (commercial) {
    out.pricing = {
      agreedPrice: money(p.price_minor, p.currency || 'EUR'), currency: p.currency,
      per1000: p.price_minor != null && p.case_qty ? money((p.price_minor * 1000) / p.case_qty, p.currency || 'EUR') : null,
      validFrom: p.price_valid_from, validTo: p.price_valid_to, basis: p.price_basis, agreement: currentAgreement(),
      history: priceHistory(req, p), volume: volumeSpend(req, p),
    };
  }
  return out;
}

function currentAgreement() {
  const a = get(`SELECT id, title, start_date, end_date, status FROM agreements WHERE status IN ('active','agreed','effective') ORDER BY start_date DESC LIMIT 1`);
  return a ? camel(a) : null;
}

function fibreCertificate(req, p) {
  if (!p.fibre_cert || p.fibre_cert === 'none' || !p.site_id) return null;
  const c = get(`SELECT scheme, cert_number, expires, document_id FROM site_certifications WHERE site_id = ? AND scheme LIKE ? ORDER BY expires DESC LIMIT 1`, p.site_id, `${p.fibre_cert}%`);
  if (!c) return null;
  return { scheme: c.scheme, certNumber: c.cert_number, expires: c.expires, documentId: visibleDocId(req, c.document_id) };
}

function visibleDocId(req, id) {
  if (!id) return null;
  const v = docVisibility(req);
  return get(`SELECT d.id FROM documents d WHERE d.id = ? AND ${v.sql}`, id, ...v.params)?.id ?? null;
}

export function productRegulations(req, p) {
  return all(`SELECT r.code, r.short_name, r.name, pr.status, pr.basis, pr.document_id, pr.reviewed_at, pr.next_review,
        u.first_name || ' ' || u.last_name AS reviewed_by
      FROM product_regulations pr JOIN regulations r ON r.id = pr.regulation_id LEFT JOIN users u ON u.id = pr.reviewed_by
      WHERE pr.product_id = ? ORDER BY r.sort`, p.id)
    .map(r => ({ code: r.code, shortName: r.short_name, name: r.name, status: r.status, basis: r.basis, documentId: visibleDocId(req, r.document_id),
      reviewedAt: r.reviewed_at, reviewedBy: r.reviewed_by, nextReview: r.next_review }));
}

const EPR_MATCH = { paper_board: /paper|board|fibre/i, plastic: /plastic/i, compostable: /compost|bio|fibre/i, wood: /wood/i, other: /composite|other|alu|metal/i };
export function productEpr(req, p) {
  const scope = scopeOf(req);
  if (!scope.length) return [];
  const schemes = all(`SELECT s.*, m.name AS market_name FROM epr_schemes s JOIN markets m ON m.code = s.market_code
      WHERE s.market_code IN (${scope.map(() => '?').join(',')}) ORDER BY m.sort, s.country`, ...scope);
  return schemes.map(s => {
    const rates = all('SELECT material_category, fee_rate_minor, currency, period FROM epr_data WHERE scheme_id = ? ORDER BY period DESC', s.id);
    const re = EPR_MATCH[p.material_group];
    const rate = re ? rates.find(r => re.test(r.material_category)) : null;
    return {
      market: s.market_code, marketName: s.market_name, country: s.country, scheme: s.scheme,
      packagingCategory: rate?.material_category || MATERIAL_GROUPS[p.material_group] || null, material: p.material,
      weightG: p.weight_g, feeBand: rate?.fee_rate_minor != null ? { ...money(rate.fee_rate_minor, rate.currency || 'EUR'), per: 'kg', period: rate.period } : null,
    };
  });
}

export function productBatches(req, p, limit = 10) {
  const scope = scopeOf(req);
  const v = docVisibility(req);
  const rows = all(`SELECT b.*, s.display_name AS site_name, s.code AS site_code FROM batches b LEFT JOIN sites s ON s.id = b.site_id
      WHERE b.product_id = ? ORDER BY b.produced DESC, b.id DESC LIMIT ?`, p.id, limit);
  return rows.map(b => {
    const ship = all(`SELECT DISTINCT sh.market_code, m.name FROM shipment_items si JOIN shipments sh ON sh.id = si.shipment_id
        LEFT JOIN markets m ON m.code = sh.market_code WHERE si.batch_id = ? AND sh.market_code IS NOT NULL ORDER BY m.sort`, b.id)
      .filter(r => scope.includes(r.market_code));
    const shipments = get('SELECT COUNT(DISTINCT si.shipment_id) AS n, COALESCE(SUM(si.cases),0) AS cases FROM shipment_items si WHERE si.batch_id = ?', b.id);
    const coa = b.coa_document_id ? get(`SELECT d.id FROM documents d WHERE d.id = ? AND ${v.sql}`, b.coa_document_id, ...v.params)?.id ?? null : null;
    return {
      id: b.id, batch: b.batch, siteId: b.site_id, siteName: b.site_name, siteCode: b.site_code, line: b.line, produced: b.produced,
      qtyCases: b.qty_cases, inspected: b.inspected, defects: b.defects, defectsPpm: b.defects_ppm, result: b.result, resultReason: b.result_reason,
      materialLot: b.material_lot, coaDocumentId: coa, markets: ship.map(r => ({ code: r.market_code, name: r.name })),
      shipments: shipments.n, shippedCases: shipments.cases,
    };
  });
}

export function productTests(req, p, { history = true } = {}) {
  const zeus = req.user.org === 'zeus';
  const v = docVisibility(req);
  const rows = all(`SELECT t.*, tt.name AS test_name, tt.method AS type_method, tt.unit AS type_unit FROM tests t JOIN test_types tt ON tt.id = t.test_type_id
      WHERE t.product_id = ? ${zeus ? '' : 'AND t.visible_to_customer = 1'} ORDER BY tt.sort, t.test_date DESC, t.id DESC`, p.id);
  const seen = new Set();
  const out = rows.map(t => {
    const latest = !seen.has(t.test_type_id); seen.add(t.test_type_id);
    const doc = t.document_id ? get(`SELECT d.id FROM documents d WHERE d.id = ? AND ${v.sql}`, t.document_id, ...v.params)?.id ?? null : null;
    const unit = t.unit || t.type_unit || '';
    return {
      id: t.id, testTypeId: t.test_type_id, test: t.test_name, method: t.method || t.type_method, value: t.value, unit,
      result: t.result_text || (t.value != null ? `${t.value}${unit ? ` ${unit}` : ''}` : null), conditions: t.conditions,
      specification: t.spec_text || (t.spec_op && t.spec_limit != null ? `${t.spec_op} ${t.spec_limit}${unit ? ` ${unit}` : ''}` : null),
      outcome: t.outcome, date: t.test_date, nextDue: t.next_due, lab: t.lab, independent: !!t.independent, accreditation: t.accreditation,
      documentId: doc, latest,
    };
  });
  return history ? out : out.filter(t => t.latest);
}

export function productComplaints(req, p) {
  const zeus = req.user.org === 'zeus';
  const markets = effectiveMarkets(req, req.query.market);
  if (!markets.length) return { last12m: 0, perMillion: null, open: [] };
  const mk = `c.market_code IN (${markets.map(() => '?').join(',')})`;
  const from = addDays(today(), -365);
  const vis = zeus ? '' : 'AND c.internal = 0';
  const n = get(`SELECT COUNT(*) AS n FROM complaints c WHERE c.product_id = ? AND ${mk} AND c.status <> 'draft' AND COALESCE(c.raised_at, c.created_at) >= ? ${vis}`, p.id, ...markets, from).n;
  const units = get(`SELECT COALESCE(SUM(COALESCE(ol.cases_delivered, ol.cases)), 0) AS cases FROM order_lines ol JOIN orders o ON o.id = ol.order_id
      WHERE ol.product_id = ? AND o.market_code IN (${markets.map(() => '?').join(',')}) AND o.status IN ('delivered','closed') AND o.delivered_date >= ?`, p.id, ...markets, from).cases * (p.case_qty || 0);
  const open = all(`SELECT c.ref, c.ctype, c.severity, c.status, c.market_code, COALESCE(c.raised_at, c.created_at) AS raised_at FROM complaints c
      WHERE c.product_id = ? AND ${mk} AND c.status NOT IN ('draft','closed','not_justified','withdrawn') ${vis} ORDER BY raised_at DESC`, p.id, ...markets).map(camel);
  return { last12m: n, units, perMillion: units ? (n / units) * 1e6 : null, open };
}

export function productStock(req, p) {
  const markets = effectiveMarkets(req, req.query.market);
  if (!markets.length) return [];
  const rows = all(`SELECT st.*, m.name AS market_name, m.sort AS msort,
        CASE st.location_type WHEN 'warehouse' THEN (SELECT display_name FROM sites WHERE id = st.location_id) ELSE (SELECT name FROM wholesalers WHERE id = st.location_id) END AS location
      FROM stock st JOIN markets m ON m.code = st.market_code WHERE st.product_id = ? AND st.market_code IN (${markets.map(() => '?').join(',')})
      ORDER BY m.sort, st.location_type DESC, location`, p.id, ...markets);
  const low = Number(get("SELECT value FROM settings WHERE key = 'stock.low_days'")?.value || 10);
  const watch = Number(get("SELECT value FROM settings WHERE key = 'stock.watch_days'")?.value || 21);
  return rows.map(s => {
    const days = s.weekly_usage ? Math.floor(s.cases / (s.weekly_usage / 7)) : null;
    return { market: s.market_code, marketName: s.market_name, locationType: s.location_type, location: s.location, cases: s.cases, weeklyUsage: s.weekly_usage,
      daysCover: days, status: days == null ? 'no_usage' : days < low ? 'low' : days < watch ? 'watch' : 'healthy', updatedAt: s.updated_at };
  });
}

export function priceHistory(req, p) {
  const scope = scopeOf(req);
  return all(`SELECT ph.effective, ph.price_minor, ph.currency, ph.change_pct, ph.reason, ph.market_code, pn.ref AS notice_ref FROM price_history ph
      LEFT JOIN price_notices pn ON pn.id = ph.notice_id
      WHERE ph.product_id = ? AND (ph.market_code IS NULL OR ph.market_code IN (${scope.map(() => '?').join(',') || "''"})) ORDER BY ph.effective, ph.id`, p.id, ...scope)
    .map(r => ({ effective: r.effective, price: money(r.price_minor, r.currency), changePct: r.change_pct, reason: r.reason, market: r.market_code, noticeRef: r.notice_ref }));
}

/** CAT-040: last 12 months delivered cases, units, spend and share of total spend in scope. */
export function volumeSpend(req, p) {
  const markets = effectiveMarkets(req, req.query.market);
  if (!markets.length) return null;
  const from = addMonths(today().slice(0, 7), -11) + '-01';
  const mk = `o.market_code IN (${markets.map(() => '?').join(',')})`;
  const base = `FROM order_lines ol JOIN orders o ON o.id = ol.order_id WHERE ${mk} AND o.status IN ('delivered','closed') AND o.delivered_date >= ?`;
  const mine = get(`SELECT COALESCE(SUM(COALESCE(ol.cases_delivered, ol.cases)),0) AS cases, COALESCE(SUM(COALESCE(ol.cases_delivered, ol.cases) * ol.price_minor),0) AS spend ${base} AND ol.product_id = ?`, ...markets, from, p.id);
  const total = get(`SELECT COALESCE(SUM(COALESCE(ol.cases_delivered, ol.cases) * ol.price_minor),0) AS spend ${base}`, ...markets, from);
  return { from, cases: mine.cases, units: mine.cases * (p.case_qty || 0), spend: money(mine.spend), sharePct: total.spend ? (mine.spend / total.spend) * 100 : null };
}

