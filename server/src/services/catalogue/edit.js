// Product editing by Zeus roles (CAT-052, 6.5.4 PATCH /products/:sku) and product history.
import { all, update, tx, nowIso } from '../../db.js';
import { badRequest, forbidden, toMinor, json } from '../../lib/http.js';
import { can } from '../../auth/permissions.js';
import { audit, event } from '../../lib/activity.js';

// API field (camelCase) → [column, permission group, kind]
const FIELDS = {
  name: ['name', 'technical', 'text'], description: ['description', 'technical', 'text'], application: ['application', 'technical', 'text'],
  categoryLabel: ['category_label', 'technical', 'text'], material: ['material', 'technical', 'text'], materialLong: ['material_long', 'technical', 'text'],
  size: ['size', 'technical', 'text'], capacityMl: ['capacity_ml', 'technical', 'int'], fits: ['fits', 'technical', 'text'], use: ['use_note', 'technical', 'text'],
  weightG: ['weight_g', 'technical', 'num'], weightTol: ['weight_tol', 'technical', 'text'], diameterMm: ['diameter_mm', 'technical', 'num'],
  widthMm: ['width_mm', 'technical', 'num'], lengthMm: ['length_mm', 'technical', 'num'], heightMm: ['height_mm', 'technical', 'num'],
  gussetMm: ['gusset_mm', 'technical', 'num'], dimTol: ['dim_tol', 'technical', 'text'], colour: ['colour', 'technical', 'text'], print: ['print', 'technical', 'text'],
  gsm: ['gsm', 'technical', 'int'], wall: ['wall', 'technical', 'text'], notes: ['notes', 'technical', 'text'],
  recycledPct: ['recycled_pct', 'technical', 'int'], recyclable: ['recyclable', 'technical', 'bool'], recyclingStream: ['recycling_stream', 'technical', 'text'],
  ppwrStatus: ['ppwr_status', 'technical', 'text'], co2eKgPer1000: ['co2e_kg_per_1000', 'technical', 'num'],
  status: ['status', 'technical', 'status'],
  gtin: ['gtin', 'commercial', 'text'], caseGtin: ['case_gtin', 'commercial', 'text'], caseQty: ['case_qty', 'commercial', 'int'],
  unitsPerSleeve: ['units_per_sleeve', 'commercial', 'int'], caseLMm: ['case_l_mm', 'commercial', 'num'], caseWMm: ['case_w_mm', 'commercial', 'num'],
  caseHMm: ['case_h_mm', 'commercial', 'num'], caseWeightKg: ['case_weight_kg', 'commercial', 'num'], cbm: ['cbm', 'commercial', 'num'],
  casesPerLayer: ['cases_per_layer', 'commercial', 'int'], layersPerPallet: ['layers_per_pallet', 'commercial', 'int'], palletCases: ['pallet_cases', 'commercial', 'int'],
  palletType: ['pallet_type', 'commercial', 'text'], hsCode: ['hs_code', 'commercial', 'text'], leadTimeDays: ['lead_time_days', 'commercial', 'int'],
  moqCases: ['moq_cases', 'commercial', 'int'], storage: ['storage', 'commercial', 'text'],
  agreedPrice: ['price_minor', 'commercial', 'money'], priceBasis: ['price_basis', 'commercial', 'text'],
  priceValidFrom: ['price_valid_from', 'commercial', 'date'], priceValidTo: ['price_valid_to', 'commercial', 'date'],
};
export const EDITABLE = Object.fromEntries(Object.entries(FIELDS).map(([k, [, g, kind]]) => [k, { group: g, kind }]));
const STATUSES = ['approved', 'review_required', 'in_development', 'discontinued'];

function coerce(kind, v, key, errors) {
  if (v === null || v === '') return null;
  switch (kind) {
    case 'int': { const n = Number(v); if (!Number.isInteger(n) || n < 0) errors[key] = 'Enter a whole number'; return n; }
    case 'num': { const n = Number(v); if (!Number.isFinite(n) || n < 0) errors[key] = 'Enter a number'; return n; }
    case 'bool': return v === true || v === 1 || v === '1' || v === 'true' ? 1 : 0;
    case 'money': { const n = toMinor(v); if (!Number.isFinite(n) || n < 0) errors[key] = 'Enter an amount'; return n; }
    case 'date': if (!/^\d{4}-\d{2}-\d{2}$/.test(String(v))) errors[key] = 'Use a valid date'; return String(v);
    case 'status': if (!STATUSES.includes(v)) errors[key] = 'Unknown status'; return v;
    default: return String(v).slice(0, 2000);
  }
}

export function patchProduct(req, p) {
  const body = req.body || {};
  const denied = []; const errors = {}; const changes = {};
  const prov = new Set(json(p.provisional_fields, []));
  for (const [k, v] of Object.entries(body)) {
    if (k === 'confirm') continue;
    const f = FIELDS[k];
    if (!f) { errors[k] = 'This field cannot be edited'; continue; }
    if (!can(req.user, `products.edit.${f[1]}`)) { denied.push(k); continue; }
    const val = coerce(f[2], v, k, errors);
    if (val !== p[f[0]]) changes[f[0]] = val;
    prov.delete(f[0]);
  }
  for (const k of Array.isArray(body.confirm) ? body.confirm : []) {
    const f = FIELDS[k]; if (!f) continue;
    if (!can(req.user, `products.edit.${f[1]}`)) { denied.push(k); continue; }
    prov.delete(f[0]);
  }
  if (denied.length) throw Object.assign(forbidden(`You may not edit: ${denied.join(', ')}.`), { fields: Object.fromEntries(denied.map(d => [d, 'Not permitted'])) });
  if (Object.keys(errors).length) throw badRequest('Some fields are not valid.', errors);
  const newProv = JSON.stringify([...prov]);
  if (newProv !== p.provisional_fields) changes.provisional_fields = newProv;
  if (!Object.keys(changes).length) return;
  const before = Object.fromEntries(Object.keys(changes).map(c => [c, p[c]]));
  tx(() => {
    update('products', p.id, { ...changes, updated_at: nowIso() });
    const summary = Object.keys(changes).filter(c => c !== 'provisional_fields').map(c => c.replace(/_/g, ' ')).join(', ') || 'confirmed provisional values';
    event('product', p.id, { kind: 'edit', comment: `Edited: ${summary}`, userId: req.user.id, from: changes.status ? p.status : null, to: changes.status || null });
    audit(req, 'update', 'product', p.id, `Product ${p.sku} edited (${summary})`, before, changes);
  });
}

export function productHistory(p) {
  return all(`SELECT a.created_at AS at, a.summary, a.before_json, a.after_json, a.user_email, u.first_name || ' ' || u.last_name AS user
      FROM audit_log a LEFT JOIN users u ON u.id = a.user_id WHERE a.entity = 'product' AND a.entity_id = ? ORDER BY a.created_at DESC, a.id DESC`, String(p.id))
    .map(r => ({ at: r.at, user: r.user || r.user_email, summary: r.summary, before: json(r.before_json, null), after: json(r.after_json, null) }));
}

