// Shared content for renderers: signatories (fictional seeded users) and regulation references by product.

export const SIGNATORY = { name: 'Marta Nowak', title: 'QA & Regulatory Manager', org: 'Zeus Packaging' };
export const AM_SIGNATORY = { name: 'Conor Walsh', title: 'Key Account Manager — Circle K', org: 'Zeus Packaging' };
export const CK_SIGNATORY = { name: 'Clara Kelly', title: 'Category Manager — Packaging & Consumables', org: 'Circle K' };
export const CK_COMPLIANCE = { name: 'Sanna Lind', title: 'Sustainability & Compliance Manager', org: 'Circle K' };

export const ZEUS_ADDRESS = 'Zeus Packaging, Dublin, Ireland';

const isPlastic = p => p.material_group === 'plastic';
const isFibre = p => ['paper_board', 'wood', 'compostable'].includes(p.material_group) || (p.fibre_cert && p.fibre_cert !== 'none');

/** Regulations that apply to a product (codes as used in the Regulatory module; Zeus QA to verify, plan OQ-10). */
export function regulationsFor(p) {
  const r = [
    { code: 'EU 1935/2004', title: 'Materials and articles intended to come into contact with food (framework)' },
    { code: 'EU 2023/2006', title: 'Good manufacturing practice (GMP) for food-contact materials' },
  ];
  if (isPlastic(p)) r.push({ code: 'EU 10/2011', title: 'Plastic materials and articles intended to come into contact with food' });
  if (isPlastic(p) && (p.recycled_pct || 0) > 0) r.push({ code: 'EU 2022/1616', title: 'Recycled plastic materials and articles intended to come into contact with food' });
  r.push({ code: 'EU 2025/40 (PPWR)', title: 'Packaging and Packaging Waste Regulation' });
  if (isPlastic(p) || /straw|stirrer|cutlery|cup|lid/i.test(`${p.category_id} ${p.name}`)) r.push({ code: 'EU 2019/904 (SUPD)', title: 'Reduction of the impact of certain plastic products on the environment' });
  if (isFibre(p)) r.push({ code: 'EU 2023/1115 (EUDR)', title: 'Deforestation-free products (wood and wood-derived products)' });
  r.push({ code: 'EC 1907/2006 (REACH)', title: 'Registration, Evaluation, Authorisation and Restriction of Chemicals' });
  return r;
}
export { isPlastic, isFibre };
/** Printed with Circle K branding (the print field, colour or description says so). */
export const isPrinted = p => /circle k[^,;]*print/i.test(`${p.colour || ''} ${p.material_long || ''}`) || (/print/i.test(p.print || '') && !/unprinted/i.test(p.print || ''));
export const printText = p => (isPrinted(p) ? 'Circle K brand print, water-based flexo inks (outside only)' : 'Unprinted');
