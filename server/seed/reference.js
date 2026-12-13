// Reference data: markets, wholesalers, sites, zones, categories, families, users, products, doc/test types, KPIs, settings.
import { insert, run, get, nowIso } from '../src/db.js';
import { hashPassword } from '../src/auth/auth.js';
import * as W from './world.js';

export function seedReference(ctx) {
  const at = `${W.AS_AT}T06:00:00Z`;
  const ts = { created_at: at, updated_at: at };

  const settings = {
    'portal.as_at': W.AS_AT, 'portal.customer_name': 'Circle K', 'portal.title': 'Circle K Packaging Management Portal',
    'kpi.low_cover_days': '7', 'commercial.savings_target': '500000',
    'sustainability.goal_text': 'Reduce packaging material by 10% by 2028 against the 2025 baseline', 'sustainability.goal_target_pct': '10',
    'sustainability.goal_year': '2028', 'sustainability.goal_baseline_year': '2025', 'kpi.expiry_warning_days': '90', 'portal.environment': 'DEMO', 'portal.version': '1.0.0',
  };
  for (const [k, v] of Object.entries(settings)) insert('settings', { key: k, value: v, updated_at: at });

  for (const m of W.MARKETS) insert('markets', { code: m.code, name: m.name, countries: JSON.stringify(m.countries), sites: m.sites, currency: 'EUR', timezone: m.timezone, sort: m.sort, active: 1 });

  ctx.wholesalers = {};
  W.WHOLESALERS.forEach((w, i) => {
    const id = insert('wholesalers', { name: w.name, address: w.city, contact: w.contact, active: 1, external_id: `C${String(20410 + i * 7)}` });
    ctx.wholesalers[w.key] = { id, ...w };
    for (const m of w.markets) insert('wholesaler_markets', { wholesaler_id: id, market_code: m });
  });

  ctx.sites = {};
  for (const s of W.SITES) {
    const id = insert('sites', { code: s.code, name: s.name, display_name: s.display, kind: s.kind, city: s.city, country: s.country,
      description: s.description, capacity: s.capacity, families: JSON.stringify(s.families), status: 'approved', approved_year: s.approved, ...ts, external_id: s.code });
    ctx.sites[s.code] = { id, ...s };
  }

  for (const z of W.ZONES) insert('zones', { id: z.id, name: z.name, color: z.color, tint: z.tint, icon: z.icon, hotspot_x: z.hx, hotspot_y: z.hy, chip_x: z.hx, chip_y: z.hy, sort: z.sort });
  W.CATEGORIES.forEach(([id, name, shape, sil], i) => insert('product_categories', { id, name, shape_class: shape, silhouette: sil, sort: i + 1 }));
  W.FAMILIES.forEach(([id, name, icon, qa], i) => insert('families', { id, name, icon, quick_access: qa, sort: qa || 10 + i }));

  // Users
  const pw = process.env.SEED_PASSWORD || (process.env.NODE_ENV === 'production' ? null : 'Zeus360-Demo!');
  if (!pw) throw new Error('SEED_PASSWORD is required');
  ctx.password = pw;
  const hash = hashPassword(pw);
  ctx.users = {};
  for (const u of W.USERS) {
    const id = insert('users', { email: u.email, first_name: u.first, last_name: u.last, job_title: u.title, org: u.org, role: u.role,
      org_admin: u.admin ? 1 : 0, all_markets: u.all ? 1 : 0, status: 'active', password_hash: hash, password_changed_at: at,
      timezone: u.tz, prefs: '{}', notify_prefs: '{}', terms_accepted_at: at, ...ts });
    for (const m of u.markets || []) insert('user_markets', { user_id: id, market_code: m });
    ctx.users[u.role + (u.markets ? ':' + u.markets[0] : '')] = id;
    ctx.users[u.email] = id;
  }
  ctx.userIds = { clara: ctx.users['clara.kelly@circlek.example'], olav: ctx.users['olav.berg@circlek.example'], aoife: ctx.users['aoife.byrne@circlek.example'],
    sanna: ctx.users['sanna.lind@circlek.example'], erik: ctx.users['erik.dahl@circlek.example'], conor: ctx.users['conor.walsh@zeus.example'],
    marta: ctx.users['marta.nowak@zeus.example'], admin: ctx.users['admin@zeus.example'] };

  // Products
  ctx.products = {};
  for (const p of W.PRODUCTS) {
    const [L, Wd, H] = p.case;
    const cbmCase = (L * Wd * H) / 1e9;
    const casesPerLayer = Math.max(1, Math.floor((1200 * 800) / (L * Wd)));
    const layers = Math.max(1, Math.round(p.ppl / casesPerLayer));
    const price = Math.round(p.pc * W.PRICE_SCALE * 100);
    const isPlastic = p.mg === 'plastic';
    const co2PerUnitKg = (p.w / 1000) * (efFor(p) + W.EF.freight);
    const id = insert('products', {
      sku: p.sku, name: p.name, tile_label: p.tile, description: `${p.name} for the Circle K ${p.zone ? W.ZONES.find(z => z.id === p.zone).name : 'range'}. ${p.matLong}.`,
      zone_id: p.zone, category_id: p.cat, family_id: p.fam, application: p.app, category_label: p.catLabel,
      material: p.mat, material_long: p.matLong, material_group: p.mg, size: p.sizeLabel || null, capacity_ml: p.ml || null,
      fits: p.fits || null, use_note: p.use || null,
      weight_g: p.w, weight_tol: p.wtol || '±5%', diameter_mm: p.dims.d ?? null, width_mm: p.dims.w ?? null, length_mm: p.dims.l ?? null,
      height_mm: p.dims.h ?? null, gusset_mm: p.dims.gusset ?? null, dim_tol: p.dtol || '±2 mm',
      colour: p.colour || (p.mg === 'paper_board' ? 'Natural / printed' : null), print: /print/i.test(p.matLong) ? 'Circle K brand print, water-based inks' : 'Unprinted',
      gsm: p.gsm || null, wall: p.wall || null, units_per_sleeve: p.cat === 'cups' || p.cat === 'lids' ? 50 : null, case_qty: p.cq,
      case_l_mm: L, case_w_mm: Wd, case_h_mm: H, case_weight_kg: Math.round((p.cq * p.w / 1000 + 0.35) * 10) / 10,
      cbm: Math.round(cbmCase * p.ppl * 100) / 100, cases_per_layer: casesPerLayer, layers_per_pallet: layers, pallet_cases: p.ppl, pallet_type: 'EUR (1200 × 800)',
      gtin: null, case_gtin: null, origin: W.SITES.find(s => s.code === p.site).country, site_id: ctx.sites[p.site].id,
      hs_code: hsFor(p), lead_time_days: p.lead, moq_cases: p.moq, storage: 'Dry, ambient (5–30 °C), away from direct sunlight and odours',
      price_minor: price, currency: 'EUR', price_valid_from: '2026-01-01', price_valid_to: '2026-12-31', price_basis: `per case of ${p.cq.toLocaleString('en-GB')}, DDP Zeus DC`,
      recycled_pct: p.rc, recyclable: p.recyclable, recycling_stream: p.stream, fibre_cert: p.fib,
      ppwr_status: p.recyclable ? 'Compliant' : (p.mg === 'compostable' ? 'Compliant (compostable exemption)' : 'Review required'),
      co2e_kg_per_1000: Math.round(co2PerUnitKg * 1000 * 100) / 100, notes: p.notes || null,
      status: 'approved', range_status: p.range || 'core', featured: p.featured ? 1 : 0, featured_sort: p.featured || null,
      art: p.cat, provisional_fields: JSON.stringify(['gtin', 'case_gtin']), sku_provisional: ['CK-LID-08', 'CK-LID-1220', 'CK-CUP-08', 'CK-CUP-12', 'CK-LID-DOME-1220', 'CK-LID-12', 'CK-SLV-12', 'CK-BAG-170'].includes(p.sku) ? 0 : 1,
      ...ts, external_id: `ZP-${p.sku.slice(3)}`,
    });
    ctx.products[p.sku] = { id, ...p, priceMinor: price, isPlastic, co2PerUnitKg };
    for (const m of W.MARKETS) insert('product_markets', { product_id: id, market_code: m.code });
  }
  for (const p of W.PRODUCTS) if (p.fitsSku) run('UPDATE products SET fits_product_id = ? WHERE sku = ?', ctx.products[p.fitsSku].id, p.sku);

  // Documents & tests reference
  for (const [id, name, icon, group, commercial, sort] of W.DOC_CATEGORIES) insert('doc_categories', { id, name, icon, status_group: group, commercial, sort });
  W.DOC_TYPES.forEach(([id, name, cat, expires, validity, productLevel, approver], i) =>
    insert('doc_types', { id, name, category_id: cat, expires, validity_months: validity, product_level: productLevel, approver, priority: i + 1 }));
  for (const [id, name, method, unit, numeric, perf, sort] of W.TEST_TYPES) insert('test_types', { id, name, method, unit, numeric, performance: perf, sort });
  for (const [cat, tests] of Object.entries(W.TEST_REQUIREMENTS)) for (const t of tests)
    insert('test_requirements', { category_id: cat, test_type_id: t, interval_months: t.startsWith('migration') ? 36 : 12 });
  for (const [metric, name, unit, pillar, good, target, op, amber, agg, def] of W.KPIS)
    insert('kpi_definitions', { metric, name, unit, pillar, good_direction: good, target, target_op: op, amber_margin: amber, aggregation: agg, mode: 'computed', definition: def, commercial: metric === 'spend' ? 1 : 0 });

  // Document requirements by product category (drives compliance coverage and product checks)
  const req = (cats, type, cond = null) => cats.forEach(c => insert('document_requirements', { category_id: c, type_id: type, applies_if: cond }));
  const allCats = W.CATEGORIES.map(c => c[0]);
  req(allCats, 'spec'); req(allCats, 'doc', 'food_contact'); req(allCats, 'pfas-bpa', 'food_contact'); req(allCats, 'ppwr-assess');
  req(allCats, 'epr-data'); req(allCats, 'perf-test'); req(allCats, 'qc-record'); req(allCats, 'migration', 'plastic'); req(allCats, 'eudr-statement', 'fibre');

  return ctx;
}

function efFor(p) {
  if (p.mg === 'paper_board') return W.EF.paper_board;
  if (p.mg === 'compostable') return W.EF.compostable;
  if (p.mg === 'wood') return W.EF.wood;
  if (p.mg === 'other') return W.EF.other;
  if (/PP/.test(p.mat) && !/PET/.test(p.mat)) return W.EF.plastic_pp;
  if (/PS/.test(p.mat)) return W.EF.plastic_virgin_ps;
  const r = (p.rc || 0) / 100;
  return r * W.EF.plastic_rpet + (1 - r) * W.EF.plastic_virgin_pet;
}
export { efFor };

function hsFor(p) {
  if (p.mg === 'plastic') return '3923 90 00';
  if (p.mg === 'wood') return '4419 90 00';
  if (p.mg === 'compostable') return '4823 70 90';
  if (p.cat === 'bags') return '4819 30 00';
  if (p.cat === 'cups') return '4823 69 10';
  return '4823 90 85';
}
