// The mock world: drivers from which all operational data is generated (docs/BUILD-AND-DATA-PLAN.md §5).
// Fictional companies and people. Zeus and Circle K are named because this is Zeus's proposal to Circle K.

export const AS_AT = '2026-12-15';
export const HISTORY_FROM = '2025-01-01';   // prior year needed for y/y deltas

// ───────── Markets: stores served, demand index, wholesaler(s), DC ─────────
export const MARKETS = [
  { code: 'IE', name: 'Ireland', countries: ['IE'], sites: 410, timezone: 'Europe/Dublin', dc: 'WH-DUB', demandIndex: 1.10, sort: 1 },
  { code: 'NO', name: 'Norway', countries: ['NO'], sites: 480, timezone: 'Europe/Oslo', dc: 'WH-NORD', demandIndex: 1.05, sort: 2 },
  { code: 'SE', name: 'Sweden', countries: ['SE'], sites: 540, timezone: 'Europe/Stockholm', dc: 'WH-NORD', demandIndex: 1.08, sort: 3 },
  { code: 'DK', name: 'Denmark', countries: ['DK'], sites: 310, timezone: 'Europe/Copenhagen', dc: 'WH-NORD', demandIndex: 0.95, sort: 4 },
  { code: 'PL', name: 'Poland', countries: ['PL'], sites: 380, timezone: 'Europe/Warsaw', dc: 'WH-NORD', demandIndex: 1.12, sort: 5 },
  { code: 'BALT', name: 'Baltics', countries: ['EE', 'LV', 'LT'], sites: 220, timezone: 'Europe/Vilnius', dc: 'WH-NORD', demandIndex: 0.85, sort: 6 },
  { code: 'OTHER', name: 'Other', countries: ['FI'], sites: 110, timezone: 'Europe/Helsinki', dc: 'WH-DUB', demandIndex: 1.95, sort: 7 },
];

export const WHOLESALERS = [
  { key: 'W-IE', name: 'Emerald Foodservice Distribution Ltd', markets: ['IE'], share: { IE: 1 }, city: 'Naas, Co. Kildare', contact: 'Orders desk' },
  { key: 'W-NO', name: 'Fjordline Grossist AS', markets: ['NO'], share: { NO: 1 }, city: 'Lillestrøm', contact: 'Innkjøp' },
  { key: 'W-SE', name: 'Nordvik Engros AB', markets: ['SE'], share: { SE: 1 }, city: 'Jönköping', contact: 'Inköp' },
  { key: 'W-DK', name: 'Øresund Food Supply ApS', markets: ['DK'], share: { DK: 1 }, city: 'Brøndby', contact: 'Indkøb' },
  { key: 'W-PL1', name: 'Wisła Hurt Sp. z o.o.', markets: ['PL'], share: { PL: 0.6 }, city: 'Łódź', contact: 'Dział zakupów' },
  { key: 'W-PL2', name: 'Karpaty Logistyka Sp. z o.o.', markets: ['PL'], share: { PL: 0.4 }, city: 'Kraków', contact: 'Dział zakupów' },
  { key: 'W-BALT', name: 'Baltic Retail Supply UAB', markets: ['BALT'], share: { BALT: 1 }, city: 'Kaunas', contact: 'Pirkimai' },
  { key: 'W-OTH', name: 'Northstar Forecourt Services Oy', markets: ['OTHER'], share: { OTHER: 1 }, city: 'Vantaa', contact: 'Hankinta' },
];

// ───────── Sites ─────────
export const SITES = [
  { code: 'MFG-A', name: 'Site A — Paper Cup Mill', display: 'Site A · Paper cups (PL)', kind: 'manufacturing', city: 'Bydgoszcz', country: 'PL',
    description: 'Partner mill converting FSC-certified cupstock into single- and double-wall hot cups and sleeves. Six high-speed cup lines, in-line vision inspection.',
    capacity: '1.1 bn cups / year', families: ['coffee-cups-lids'], approved: 2019 },
  { code: 'MFG-B', name: 'Site B — Thermoform & Injection', display: 'Site B · Lids & plastics (PT)', kind: 'manufacturing', city: 'Leiria', country: 'PT',
    description: 'Thermoforming and injection moulding of PS and rPET lids, PET cold cups and salad-bowl lids. Food-grade rPET with EFSA-approved recycling process.',
    capacity: '650 m units / year', families: ['coffee-cups-lids', 'cold-cups-lids', 'salad-cold-food'], approved: 2020 },
  { code: 'MFG-C', name: 'Site C — Bags, Papers & Fibre', display: 'Site C · Bags & papers (LT)', kind: 'manufacturing', city: 'Klaipėda', country: 'LT',
    description: 'Paper bag, pocket and wrap converting; greaseproof and baking papers; consolidation of moulded-fibre (bagasse) bowls and FSC birch cutlery from approved sub-suppliers.',
    capacity: '420 m units / year', families: ['bags-sacks', 'hot-food', 'food-prep', 'salad-cold-food', 'cutlery-service'], approved: 2018 },
  { code: 'WH-DUB', name: 'Zeus Distribution Centre — Dublin', display: 'Zeus DC Dublin (IE)', kind: 'warehouse', city: 'Dublin', country: 'IE',
    description: 'Zeus-operated distribution centre serving Ireland and the Finnish franchise sites. 14,000 pallet positions.', capacity: '14,000 pallet positions', families: [], approved: 2015 },
  { code: 'WH-NORD', name: 'Zeus Nordic DC — Helsingborg', display: 'Zeus Nordic DC (SE)', kind: 'warehouse', city: 'Helsingborg', country: 'SE',
    description: 'Zeus Nordic distribution centre serving Norway, Sweden, Denmark, Poland and the Baltics. 22,000 pallet positions.', capacity: '22,000 pallet positions', families: [], approved: 2017 },
];

export const SITE_CERTS = [
  // site, scheme, grade, number, body, issued, expires
  ['MFG-A', 'BRCGS Packaging Materials', 'AA', 'BRC-PL-48213', 'Certification body (accredited)', '2026-08-18', '2027-08-18'],
  ['MFG-A', 'FSC Chain of Custody', null, 'FSC-C1-0418', 'FSC-accredited certification body', '2022-01-30', '2027-01-29'],
  ['MFG-A', 'PEFC Chain of Custody', null, 'PEFC-PL-2291', 'PEFC-accredited certification body', '2024-05-02', '2029-05-01'],
  ['MFG-A', 'ISO 9001:2015', null, 'Q-77120', 'Certification body (accredited)', '2025-03-11', '2028-03-10'],
  ['MFG-A', 'ISO 14001:2015', null, 'E-77121', 'Certification body (accredited)', '2025-03-11', '2028-03-10'],
  ['MFG-B', 'BRCGS Packaging Materials', 'A', 'BRC-PT-31877', 'Certification body (accredited)', '2026-04-22', '2027-04-22'],
  ['MFG-B', 'ISO 9001:2015', null, 'Q-55091', 'Certification body (accredited)', '2024-09-03', '2027-09-02'],
  ['MFG-B', 'ISO 14001:2015', null, 'E-55092', 'Certification body (accredited)', '2024-09-03', '2027-09-02'],
  ['MFG-C', 'BRCGS Packaging Materials', 'AA', 'BRC-LT-20554', 'Certification body (accredited)', '2026-06-09', '2027-06-09'],
  ['MFG-C', 'FSC Chain of Custody', null, 'FSC-C1-0772', 'FSC-accredited certification body', '2023-11-14', '2028-11-13'],
  ['MFG-C', 'PEFC Chain of Custody', null, 'PEFC-LT-0931', 'PEFC-accredited certification body', '2023-11-14', '2028-11-13'],
  ['MFG-C', 'ISO 9001:2015', null, 'Q-40330', 'Certification body (accredited)', '2025-07-21', '2028-07-20'],
  ['WH-DUB', 'ISO 9001:2015', null, 'Q-10218', 'Certification body (accredited)', '2024-02-12', '2027-02-11'],
  ['WH-NORD', 'ISO 9001:2015', null, 'Q-10560', 'Certification body (accredited)', '2025-10-06', '2028-10-05'],
  ['WH-NORD', 'ISO 14001:2015', null, 'E-10561', 'Certification body (accredited)', '2025-10-06', '2028-10-05'],
];

// ───────── Zones (spec 3.3.4) with hotspot positions on the store plan ─────────
export const ZONES = [
  { id: 'coffee', name: 'Coffee Station', color: '#D92D20', tint: '#FBE4E4', icon: 'Coffee', hx: 18, hy: 38, sort: 1 },
  { id: 'cold', name: 'Cold Drinks / K-freeze', color: '#1070C8', tint: '#DCEBFA', icon: 'Snowflake', hx: 44, hy: 30, sort: 2 },
  { id: 'food-prep', name: 'Food Preparation', color: '#E8590C', tint: '#FDEBDD', icon: 'ChefHat', hx: 72, hy: 30, sort: 3 },
  { id: 'bakery', name: 'Bakery & Sandwiches', color: '#E09F00', tint: '#FBF2D4', icon: 'Sandwich', hx: 12, hy: 74, sort: 4 },
  { id: 'salads', name: 'Salads', color: '#2B9A3E', tint: '#E2F3E4', icon: 'Salad', hx: 33, hy: 74, sort: 5 },
  { id: 'hot-food', name: 'Hot Food Counter', color: '#6B46C1', tint: '#ECE6FA', icon: 'ConciergeBell', hx: 54, hy: 72, sort: 6 },
  { id: 'takeaway', name: 'Takeaway & Checkout', color: '#0058B8', tint: '#DCE9F8', icon: 'ShoppingBag', hx: 74, hy: 74, sort: 7 },
  { id: 'food-service', name: 'Food Service', color: '#0E9AD6', tint: '#DDF1FA', icon: 'Utensils', hx: 90, hy: 60, sort: 8 },
];

export const CATEGORIES = [
  ['cups', 'Cups', 'round', 'cup'], ['lids', 'Lids', 'round', 'lid'], ['bowls', 'Bowls', 'round', 'bowl'], ['bags', 'Bags', 'bag', 'bag'],
  ['papers', 'Papers & Wraps', 'flat', 'sheet'], ['pockets-trays', 'Pockets, Trays & Boxes', 'box', 'tray'],
  ['cutlery', 'Cutlery & Stirrers', 'stick', 'fork'], ['straws', 'Straws', 'stick', 'straw'], ['accessories', 'Accessories', 'other', 'box'],
];

export const FAMILIES = [
  ['coffee-cups-lids', 'Coffee Cups & Lids', 'CupSoda', 1], ['hot-food', 'Hot Food Packaging', 'Sandwich', 2],
  ['salad-cold-food', 'Salad & Cold Food', 'Salad', 3], ['bags-sacks', 'Bags & Sacks', 'ShoppingBag', 4],
  ['gloves-ppe', 'Gloves & PPE', 'Hand', 5], ['food-prep', 'Food Prep (Film, Foil, Parchment)', 'ScrollText', 6],
  ['cold-cups-lids', 'Cold Cups & Lids', 'Snowflake', 0], ['cutlery-service', 'Cutlery, Straws & Stirrers', 'Utensils', 0],
];

// ───────── Users (fictional; spec 6.3.1) ─────────
export const USERS = [
  { first: 'Clara', last: 'Kelly', email: 'clara.kelly@circlek.example', org: 'circle_k', role: 'ck_category', all: true, admin: true, title: 'Category Manager — Packaging & Consumables', tz: 'Europe/Dublin' },
  { first: 'Olav', last: 'Berg', email: 'olav.berg@circlek.example', org: 'circle_k', role: 'ck_ops', markets: ['NO'], title: 'Supply Operations Lead, Norway', tz: 'Europe/Oslo' },
  { first: 'Aoife', last: 'Byrne', email: 'aoife.byrne@circlek.example', org: 'circle_k', role: 'ck_ops', markets: ['IE'], title: 'Store Operations Manager, Ireland', tz: 'Europe/Dublin' },
  { first: 'Sanna', last: 'Lind', email: 'sanna.lind@circlek.example', org: 'circle_k', role: 'ck_compliance', all: true, title: 'Sustainability & Compliance Manager', tz: 'Europe/Stockholm' },
  { first: 'Erik', last: 'Dahl', email: 'erik.dahl@circlek.example', org: 'circle_k', role: 'ck_viewer', all: true, title: 'Director, Fuel & Convenience Retail Europe', tz: 'Europe/Oslo' },
  { first: 'Conor', last: 'Walsh', email: 'conor.walsh@zeus.example', org: 'zeus', role: 'zeus_am', all: true, title: 'Key Account Manager — Circle K', tz: 'Europe/Dublin' },
  { first: 'Marta', last: 'Nowak', email: 'marta.nowak@zeus.example', org: 'zeus', role: 'zeus_qa', all: true, title: 'QA & Regulatory Manager', tz: 'Europe/Warsaw' },
  { first: 'Zeus', last: 'Admin', email: 'admin@zeus.example', org: 'zeus', role: 'zeus_admin', all: true, admin: true, title: 'Digital Team Administrator', tz: 'Europe/Dublin' },
];

// ───────── Products: drivers per SKU ─────────
// w = unit weight g; mat = material label; mg = material group; rc = recycled %; fib = fibre cert; cq = case qty;
// case = [L,W,H mm]; ppl = cases per pallet; pc = price per case EUR; d = units per store per week; s = seasonality profile;
// site = making site; dims = {d,h,w,l}; extra fields as named. Sources: D = deck, P = provisional (plan §5.3).
export const PRODUCTS = [
  // Coffee Station
  { sku: 'CK-LID-08', name: '08 OZ LID', tile: '08 OZ Lid', zone: 'coffee', cat: 'lids', fam: 'coffee-cups-lids', app: 'Coffee', catLabel: 'Hot Beverage Lid',
    mat: 'PS (Polystyrene)', matLong: 'Polystyrene, black, sip-through lid', mg: 'plastic', w: 2.6, wtol: '±0.2 g', dims: { d: 80, h: 20 }, dtol: '±2%', fits: '08 oz cup', fitsSku: 'CK-CUP-08', use: 'Hot beverages',
    rc: 0, recyclable: 1, stream: 'Plastics (where collected)', fib: 'none', cq: 1000, case: [410, 330, 300], ppl: 72, pc: 19.5, d: 210, s: 'hot', site: 'MFG-B', colour: 'Black', lead: 21, moq: 20,
    incomplete: ['food_contact_doc', 'ppwr', 'epr', 'pfas_bpa', 'factory_qc', 'independent_tests'], status: 'review_required', notes: 'Transition to rPET 50% under evaluation (NPD-2026-004).' },
  { sku: 'CK-LID-1220', name: '12-20 OZ LID', tile: '12 – 20 OZ Lid', zone: 'coffee', cat: 'lids', fam: 'coffee-cups-lids', app: 'Coffee', catLabel: 'Hot Beverage Lid',
    mat: 'PS (Polystyrene)', matLong: 'Polystyrene, black, sip-through lid', mg: 'plastic', w: 3.1, wtol: '±0.2 g', dims: { d: 90, h: 21 }, dtol: '±2%', fits: '12, 16 and 20 oz cups', fitsSku: 'CK-CUP-12', use: 'Hot beverages',
    rc: 0, recyclable: 1, stream: 'Plastics (where collected)', fib: 'none', cq: 1000, case: [460, 380, 300], ppl: 60, pc: 22.0, d: 560, s: 'hot', site: 'MFG-B', colour: 'Black', lead: 21, moq: 20 },
  { sku: 'CK-CUP-04SW', name: '4oz SW Cup', tile: '4oz SW', zone: 'coffee', cat: 'cups', fam: 'coffee-cups-lids', app: 'Coffee (espresso, tasting)', catLabel: 'Hot Beverage Cup', sizeLabel: '4oz (118 ml)', ml: 118,
    mat: 'Paper (SW)', matLong: 'FSC cupboard, single wall, aqueous barrier', mg: 'paper_board', w: 4.2, wtol: '±0.3 g', dims: { d: 62, h: 60 }, dtol: '±1 mm', wall: 'single', gsm: 230,
    rc: 0, recyclable: 1, stream: 'Paper cup collection / paper', fib: 'FSC', cq: 2000, case: [400, 270, 330], ppl: 80, pc: 46.0, d: 35, s: 'hot', site: 'MFG-A', colour: 'Circle K red print', lead: 28, moq: 10 },
  { sku: 'CK-CUP-08', name: 'Circle K Hot Cup 8oz', tile: '8oz DW Cup', zone: 'coffee', cat: 'cups', fam: 'coffee-cups-lids', app: 'Coffee', catLabel: 'Hot Beverage Cup', sizeLabel: '8oz (237 ml)', ml: 237,
    mat: 'Paper (DW)', matLong: 'FSC cupboard, double wall, aqueous barrier (no PE)', mg: 'paper_board', w: 8.5, wtol: '±0.5 g', dims: { d: 80, h: 92 }, dtol: '±1 mm', wall: 'double', gsm: 280,
    rc: 0, recyclable: 1, stream: 'Paper cup collection / paper', fib: 'FSC', cq: 1000, case: [490, 330, 420], ppl: 48, pc: 62.0, d: 210, s: 'hot', site: 'MFG-A', colour: 'Circle K red print', lead: 28, moq: 10, featured: 1 },
  { sku: 'CK-CUP-12', name: 'Circle K Hot Cup 12oz', tile: '12oz DW Cup', zone: 'coffee', cat: 'cups', fam: 'coffee-cups-lids', app: 'Coffee', catLabel: 'Hot Beverage Cup', sizeLabel: '12oz (355 ml)', ml: 355,
    mat: 'Paper (DW)', matLong: 'FSC cupboard, double wall, aqueous barrier (no PE)', mg: 'paper_board', w: 11.0, wtol: '±0.5 g', dims: { d: 90, h: 112 }, dtol: '±1 mm', wall: 'double', gsm: 280,
    rc: 0, recyclable: 1, stream: 'Paper cup collection / paper', fib: 'FSC', cq: 1000, case: [560, 380, 400], ppl: 40, pc: 74.0, d: 330, s: 'hot', site: 'MFG-A', colour: 'Circle K red print', lead: 28, moq: 10, featured: 2 },
  { sku: 'CK-CUP-16', name: 'Circle K Hot Cup 16oz', tile: '16oz DW Cup', zone: 'coffee', cat: 'cups', fam: 'coffee-cups-lids', app: 'Coffee', catLabel: 'Hot Beverage Cup', sizeLabel: '16oz (473 ml)', ml: 473,
    mat: 'Paper (DW)', matLong: 'FSC cupboard, double wall, aqueous barrier (no PE)', mg: 'paper_board', w: 13.0, wtol: '±0.6 g', dims: { d: 90, h: 136 }, dtol: '±1 mm', wall: 'double', gsm: 280,
    rc: 0, recyclable: 1, stream: 'Paper cup collection / paper', fib: 'FSC', cq: 1000, case: [560, 380, 470], ppl: 36, pc: 86.0, d: 160, s: 'hot', site: 'MFG-A', colour: 'Circle K red print', lead: 28, moq: 10 },
  { sku: 'CK-CUP-20', name: 'Circle K Hot Cup 20oz', tile: '20oz DW Cup', zone: 'coffee', cat: 'cups', fam: 'coffee-cups-lids', app: 'Coffee', catLabel: 'Hot Beverage Cup', sizeLabel: '20oz (591 ml)', ml: 591,
    mat: 'Paper (DW)', matLong: 'FSC cupboard, double wall, aqueous barrier (no PE)', mg: 'paper_board', w: 15.5, wtol: '±0.7 g', dims: { d: 90, h: 158 }, dtol: '±1 mm', wall: 'double', gsm: 300,
    rc: 0, recyclable: 1, stream: 'Paper cup collection / paper', fib: 'FSC', cq: 600, case: [560, 380, 420], ppl: 36, pc: 61.0, d: 70, s: 'hot', site: 'MFG-A', colour: 'Circle K red print', lead: 28, moq: 10 },
  // Cold Drinks / K-freeze
  { sku: 'CK-LID-DOME-1220', name: 'DOME LID (12 - 20 OZ)', tile: 'Dome Lid (12 – 20oz)', zone: 'cold', cat: 'lids', fam: 'cold-cups-lids', app: 'Ice Coffee / K-freeze', catLabel: 'Cold Beverage Lid',
    mat: 'PET (≥50% recycled)', matLong: 'rPET 50% / PET, clear dome with straw hole', mg: 'plastic', w: 4.2, wtol: '±0.3 g', dims: { d: 95, h: 38 }, dtol: '±2%', fits: '12 and 20 oz beverage cups', fitsSku: 'CK-CCUP-12', use: 'Frozen and iced drinks',
    rc: 50, recyclable: 1, stream: 'PET', fib: 'none', cq: 1000, case: [480, 400, 340], ppl: 48, pc: 31.0, d: 260, s: 'cold', site: 'MFG-B', colour: 'Clear', lead: 21, moq: 20 },
  { sku: 'CK-CCUP-12', name: '12oz Beverage Cup', tile: '12oz Beverage Cup', zone: 'cold', cat: 'cups', fam: 'cold-cups-lids', app: 'K-freeze, iced coffee', catLabel: 'Cold Beverage Cup', sizeLabel: '12oz (355 ml)', ml: 355,
    mat: 'rPET (30%)', matLong: 'PET with 30% food-grade rPET, clear, Circle K print', mg: 'plastic', w: 9.0, wtol: '±0.4 g', dims: { d: 95, h: 108 }, dtol: '±1 mm',
    rc: 30, recyclable: 1, stream: 'PET', fib: 'none', cq: 1000, case: [500, 400, 450], ppl: 40, pc: 48.0, d: 140, s: 'cold', site: 'MFG-B', colour: 'Clear, red print', lead: 21, moq: 20 },
  { sku: 'CK-CCUP-20', name: '20oz Beverage Cup', tile: '20oz Beverage Cup', zone: 'cold', cat: 'cups', fam: 'cold-cups-lids', app: 'K-freeze, iced coffee', catLabel: 'Cold Beverage Cup', sizeLabel: '20oz (591 ml)', ml: 591,
    mat: 'rPET (30%)', matLong: 'PET with 30% food-grade rPET, clear, Circle K print', mg: 'plastic', w: 12.5, wtol: '±0.5 g', dims: { d: 95, h: 150 }, dtol: '±1 mm',
    rc: 30, recyclable: 1, stream: 'PET', fib: 'none', cq: 1000, case: [500, 400, 600], ppl: 32, pc: 62.0, d: 120, s: 'cold', site: 'MFG-B', colour: 'Clear, red print', lead: 21, moq: 20 },
  // Food Preparation
  { sku: 'CK-BKP-L', name: 'Baking Paper (Large)', tile: 'Baking Paper (Large)', zone: 'food-prep', cat: 'papers', fam: 'food-prep', app: 'Oven baking trays', catLabel: 'Baking Paper',
    mat: 'Siliconised parchment', matLong: 'Greaseproof parchment, silicone coated both sides, 41 g/m²', mg: 'paper_board', w: 9.6, dims: { w: 400, l: 600 }, gsm: 41,
    rc: 0, recyclable: 0, stream: 'General waste (food-soiled)', fib: 'FSC', cq: 500, case: [610, 410, 90], ppl: 120, pc: 24.5, d: 28, s: 'flat', site: 'MFG-C', lead: 28, moq: 10 },
  { sku: 'CK-BKP-M', name: 'Baking Paper (Medium)', tile: 'Baking Paper (Medium)', zone: 'food-prep', cat: 'papers', fam: 'food-prep', app: 'Oven baking trays', catLabel: 'Baking Paper',
    mat: 'Siliconised parchment', matLong: 'Greaseproof parchment, silicone coated both sides, 41 g/m²', mg: 'paper_board', w: 7.4, dims: { w: 400, l: 460 }, gsm: 41,
    rc: 0, recyclable: 0, stream: 'General waste (food-soiled)', fib: 'FSC', cq: 500, case: [470, 410, 90], ppl: 140, pc: 19.8, d: 22, s: 'flat', site: 'MFG-C', lead: 28, moq: 10 },
  { sku: 'CK-BKP-S', name: 'Baking Paper (Small)', tile: 'Baking Paper (Small)', zone: 'food-prep', cat: 'papers', fam: 'food-prep', app: 'Oven baking trays', catLabel: 'Baking Paper',
    mat: 'Siliconised parchment', matLong: 'Greaseproof parchment, silicone coated both sides, 41 g/m²', mg: 'paper_board', w: 4.9, dims: { w: 300, l: 400 }, gsm: 41,
    rc: 0, recyclable: 0, stream: 'General waste (food-soiled)', fib: 'FSC', cq: 500, case: [410, 310, 80], ppl: 180, pc: 14.2, d: 18, s: 'flat', site: 'MFG-C', lead: 28, moq: 10 },
  { sku: 'CK-CNP-HD', name: 'Coin Paper (Hot Dogs)', tile: 'Coin Paper (Hot Dogs)', zone: 'food-prep', cat: 'papers', fam: 'food-prep', app: 'Hot-dog serving', catLabel: 'Greaseproof Paper',
    mat: 'Greaseproof paper', matLong: 'Greaseproof paper, PFAS-free, 35 g/m²', mg: 'paper_board', w: 1.1, dims: { w: 140, l: 220 }, gsm: 35,
    rc: 0, recyclable: 1, stream: 'Paper (if clean)', fib: 'FSC', cq: 5000, case: [300, 230, 210], ppl: 160, pc: 21.0, d: 150, s: 'flat', site: 'MFG-C', lead: 28, moq: 10 },
  { sku: 'CK-FNL-OIL', name: 'Oil Funnel', tile: 'Oil Funnel', zone: 'food-prep', cat: 'accessories', fam: 'food-prep', app: 'Fryer oil handling', catLabel: 'Kitchen Accessory',
    mat: 'PP (Polypropylene)', matLong: 'Polypropylene, heat resistant to 120 °C', mg: 'plastic', w: 38.0, dims: { d: 160, h: 170 },
    rc: 0, recyclable: 1, stream: 'Plastics', fib: 'none', cq: 50, case: [340, 340, 420], ppl: 60, pc: 41.0, d: 0.12, s: 'flat', site: 'MFG-B', lead: 35, moq: 2 },
  { sku: 'CK-PCL-01', name: 'Paper Pastry Cloth', tile: 'Paper Pastry Cloth', zone: 'food-prep', cat: 'papers', fam: 'food-prep', app: 'Pastry display trays', catLabel: 'Tray Liner',
    mat: 'Airlaid paper', matLong: 'Airlaid absorbent paper, white', mg: 'paper_board', w: 3.2, dims: { w: 300, l: 400 },
    rc: 0, recyclable: 0, stream: 'General waste (food-soiled)', fib: 'FSC', cq: 1000, case: [410, 310, 160], ppl: 120, pc: 27.5, d: 20, s: 'flat', site: 'MFG-C', lead: 28, moq: 10 },
  // Salads
  { sku: 'CK-BWL-BAG', name: 'Bagasse Salad Bowl', tile: 'Bagasse Salad Bowl', zone: 'salads', cat: 'bowls', fam: 'salad-cold-food', app: 'Salads and cold bowls', catLabel: 'Food Bowl', sizeLabel: '750 ml', ml: 750,
    mat: 'Bagasse', matLong: 'Moulded sugarcane fibre (bagasse), PFAS-free, home-compostable', mg: 'compostable', w: 17.0, wtol: '±1.0 g', dims: { d: 175, h: 55 }, dtol: '±2 mm',
    rc: 0, recyclable: 0, stream: 'Food / organic waste (compostable)', fib: 'none', cq: 300, case: [360, 360, 400], ppl: 54, pc: 42.0, d: 55, s: 'cold', site: 'MFG-C', lead: 35, moq: 10 },
  { sku: 'CK-LID-BWL', name: 'PET Lid (Salad Bowl)', tile: 'PET Lid (Salad Bowl)', zone: 'salads', cat: 'lids', fam: 'salad-cold-food', app: 'Salads and cold bowls', catLabel: 'Food Lid',
    mat: 'rPET (50%)', matLong: 'rPET 50% / PET, clear, anti-fog', mg: 'plastic', w: 8.5, wtol: '±0.4 g', dims: { d: 178, h: 30 }, dtol: '±2%', fits: 'Bagasse salad bowl', fitsSku: 'CK-BWL-BAG',
    rc: 50, recyclable: 1, stream: 'PET', fib: 'none', cq: 300, case: [370, 370, 300], ppl: 64, pc: 21.0, d: 55, s: 'cold', site: 'MFG-B', lead: 21, moq: 10 },
  // Bakery & Sandwiches
  { sku: 'CK-BAG-BGT', name: 'Baguette Bag', tile: 'Baguette Bag', zone: 'bakery', cat: 'bags', fam: 'bags-sacks', app: 'Baguettes and subs', catLabel: 'Food Bag',
    mat: 'Kraft paper with window', matLong: 'Brown kraft 40 g/m², cellulose window', mg: 'paper_board', w: 5.8, dims: { w: 90, l: 550, gusset: 40 }, gsm: 40,
    rc: 0, recyclable: 1, stream: 'Paper', fib: 'FSC', cq: 1000, case: [560, 300, 180], ppl: 90, pc: 33.0, d: 60, s: 'flat', site: 'MFG-C', lead: 28, moq: 10 },
  { sku: 'CK-BAG-PST-L', name: 'Pastry Bag (Large)', tile: 'Pastry Bag (Large)', zone: 'bakery', cat: 'bags', fam: 'bags-sacks', app: 'Pastries, donuts', catLabel: 'Food Bag',
    mat: 'Greaseproof paper', matLong: 'White greaseproof paper 35 g/m², Circle K print', mg: 'paper_board', w: 4.0, dims: { w: 200, l: 250, gusset: 60 }, gsm: 35,
    rc: 0, recyclable: 1, stream: 'Paper (if clean)', fib: 'FSC', cq: 1000, case: [400, 270, 200], ppl: 120, pc: 24.0, d: 120, s: 'flat', site: 'MFG-C', lead: 28, moq: 10 },
  { sku: 'CK-BAG-PST-S', name: 'Pastry Bag (Small)', tile: 'Pastry Bag (Small)', zone: 'bakery', cat: 'bags', fam: 'bags-sacks', app: 'Pastries, cinnamon buns', catLabel: 'Food Bag',
    mat: 'Greaseproof paper', matLong: 'White greaseproof paper 35 g/m², Circle K print', mg: 'paper_board', w: 2.6, dims: { w: 150, l: 200, gusset: 50 }, gsm: 35,
    rc: 0, recyclable: 1, stream: 'Paper (if clean)', fib: 'FSC', cq: 1000, case: [330, 220, 180], ppl: 160, pc: 18.0, d: 140, s: 'flat', site: 'MFG-C', lead: 28, moq: 10 },
  { sku: 'CK-CPW-01', name: 'Cupcake Wrapper', tile: 'Cupcake Wrapper', zone: 'bakery', cat: 'accessories', fam: 'food-prep', app: 'Muffins and cupcakes', catLabel: 'Baking Case',
    mat: 'Greaseproof paper', matLong: 'Brown greaseproof baking case, 50 mm base', mg: 'paper_board', w: 0.9, dims: { d: 50, h: 40 }, gsm: 60,
    rc: 0, recyclable: 0, stream: 'General waste (food-soiled)', fib: 'FSC', cq: 5000, case: [300, 200, 200], ppl: 200, pc: 19.0, d: 40, s: 'flat', site: 'MFG-C', lead: 28, moq: 10 },
  // Hot Food Counter
  { sku: 'CK-PKT-BRG', name: 'Burger Pocket (Double Folded)', tile: 'Burger Pocket (Double Folded)', zone: 'hot-food', cat: 'pockets-trays', fam: 'hot-food', app: 'Burgers', catLabel: 'Food Pocket',
    mat: 'Greaseproof paper', matLong: 'Greaseproof paper 40 g/m², PFAS-free, Circle K print', mg: 'paper_board', w: 3.1, dims: { w: 160, l: 170 }, gsm: 40,
    rc: 0, recyclable: 1, stream: 'Paper (if clean)', fib: 'FSC', cq: 2000, case: [360, 220, 260], ppl: 120, pc: 31.0, d: 95, s: 'flat', site: 'MFG-C', lead: 28, moq: 10 },
  { sku: 'CK-TRY-FOOD', name: 'Food Tray', tile: 'Food Tray', zone: 'hot-food', cat: 'pockets-trays', fam: 'hot-food', app: 'Fries, nuggets, wedges', catLabel: 'Food Tray',
    mat: 'Kraft board', matLong: 'Unbleached kraft board 300 g/m², water-based grease barrier', mg: 'paper_board', w: 14.0, dims: { w: 120, l: 180, h: 45 }, gsm: 300,
    rc: 0, recyclable: 1, stream: 'Paper (if clean)', fib: 'FSC', cq: 500, case: [380, 260, 300], ppl: 72, pc: 29.0, d: 70, s: 'hot', site: 'MFG-C', lead: 28, moq: 10 },
  { sku: 'CK-PKT-HD', name: 'Hot Dog Pocket', tile: 'Hot Dog Pocket', zone: 'hot-food', cat: 'pockets-trays', fam: 'hot-food', app: 'Hot dogs', catLabel: 'Food Pocket',
    mat: 'Greaseproof paper', matLong: 'Greaseproof paper 40 g/m², PFAS-free, Circle K print', mg: 'paper_board', w: 2.4, dims: { w: 90, l: 230 }, gsm: 40,
    rc: 0, recyclable: 1, stream: 'Paper (if clean)', fib: 'FSC', cq: 2000, case: [370, 250, 200], ppl: 140, pc: 26.0, d: 380, s: 'hot', site: 'MFG-C', lead: 28, moq: 10 },
  { sku: 'CK-PKT-FHD-1', name: 'Single French Hot Dog Pocket', tile: 'Single French Hot Dog Pocket', zone: 'hot-food', cat: 'pockets-trays', fam: 'hot-food', app: 'French hot dogs', catLabel: 'Food Pocket',
    mat: 'Greaseproof paper', matLong: 'Greaseproof paper 40 g/m², PFAS-free, Circle K print', mg: 'paper_board', w: 2.0, dims: { w: 70, l: 210 }, gsm: 40,
    rc: 0, recyclable: 1, stream: 'Paper (if clean)', fib: 'FSC', cq: 2000, case: [330, 230, 180], ppl: 160, pc: 23.0, d: 120, s: 'hot', site: 'MFG-C', lead: 28, moq: 10 },
  { sku: 'CK-PKT-FHD-2', name: 'Double French Hot Dog', tile: 'Double French Hot Dog', zone: 'hot-food', cat: 'pockets-trays', fam: 'hot-food', app: 'Double French hot dogs', catLabel: 'Food Pocket',
    mat: 'Greaseproof paper', matLong: 'Greaseproof paper 40 g/m², PFAS-free, Circle K print', mg: 'paper_board', w: 3.4, dims: { w: 120, l: 210 }, gsm: 40,
    rc: 0, recyclable: 1, stream: 'Paper (if clean)', fib: 'FSC', cq: 2000, case: [330, 260, 220], ppl: 140, pc: 29.0, d: 60, s: 'hot', site: 'MFG-C', lead: 28, moq: 10 },
  // Takeaway & Checkout
  { sku: 'CK-BAG-OWN', name: 'Food Bag (for Own Use)', tile: 'Food Bag (for Own Use)', zone: 'takeaway', cat: 'bags', fam: 'bags-sacks', app: 'Food-to-go, own-brand', catLabel: 'Carrier Bag',
    mat: 'Kraft paper', matLong: 'Brown kraft 70 g/m², twisted handles, Circle K print', mg: 'paper_board', w: 42.0, dims: { w: 260, l: 350, gusset: 120 }, gsm: 70,
    rc: 50, recyclable: 1, stream: 'Paper', fib: 'FSC', cq: 250, case: [460, 360, 280], ppl: 64, pc: 36.0, d: 24, s: 'flat', site: 'MFG-C', lead: 28, moq: 10 },
  { sku: 'CK-BOX-LID', name: 'Food Box (with Lid)', tile: 'Food Box (with Lid)', zone: 'takeaway', cat: 'pockets-trays', fam: 'hot-food', app: 'Hot meals, pasta, noodles', catLabel: 'Food Box',
    mat: 'Kraft board', matLong: 'Kraft board 350 g/m², hinged lid, water-based barrier', mg: 'paper_board', w: 26.0, dims: { w: 150, l: 200, h: 60 }, gsm: 350,
    rc: 0, recyclable: 1, stream: 'Paper (if clean)', fib: 'FSC', cq: 250, case: [420, 320, 330], ppl: 54, pc: 38.0, d: 35, s: 'hot', site: 'MFG-C', lead: 28, moq: 10 },
  { sku: 'CK-BAG-BB', name: 'Food to Go Block Bottom Bag', tile: 'Food to Go Block Bottom Bag', zone: 'takeaway', cat: 'bags', fam: 'bags-sacks', app: 'Food-to-go meals', catLabel: 'Food Bag',
    mat: 'Kraft paper', matLong: 'White kraft 50 g/m², block bottom, Circle K print', mg: 'paper_board', w: 12.5, dims: { w: 180, l: 290, gusset: 110 }, gsm: 50,
    rc: 0, recyclable: 1, stream: 'Paper', fib: 'FSC', cq: 500, case: [420, 300, 240], ppl: 80, pc: 30.0, d: 90, s: 'flat', site: 'MFG-C', lead: 28, moq: 10 },
  { sku: 'CK-BAG-HF-L', name: 'Hot Food Bag (Large)', tile: 'Hot Food Bag (Large)', zone: 'takeaway', cat: 'bags', fam: 'bags-sacks', app: 'Hot food to go', catLabel: 'Food Bag',
    mat: 'Foil-lined paper', matLong: 'Paper laminated to aluminium foil, heat retaining', mg: 'other', w: 7.2, dims: { w: 180, l: 280, gusset: 60 },
    rc: 0, recyclable: 0, stream: 'General waste', fib: 'FSC', cq: 500, case: [400, 260, 220], ppl: 100, pc: 44.0, d: 60, s: 'hot', site: 'MFG-C', lead: 28, moq: 10 },
  { sku: 'CK-BAG-HF-S', name: 'Hot Food Bag (Small)', tile: 'Hot Food Bag (Small)', zone: 'takeaway', cat: 'bags', fam: 'bags-sacks', app: 'Hot food to go', catLabel: 'Food Bag',
    mat: 'Foil-lined paper', matLong: 'Paper laminated to aluminium foil, heat retaining', mg: 'other', w: 4.6, dims: { w: 140, l: 220, gusset: 50 },
    rc: 0, recyclable: 0, stream: 'General waste', fib: 'FSC', cq: 500, case: [330, 230, 200], ppl: 130, pc: 33.0, d: 80, s: 'hot', site: 'MFG-C', lead: 28, moq: 10 },
  // Food Service
  { sku: 'CK-STR-PAP', name: 'Paper Beverage Straw (Single Wrapped)', tile: 'Paper Beverage Straw (Single Wrapped)', zone: 'food-service', cat: 'straws', fam: 'cutlery-service', app: 'Cold drinks, K-freeze', catLabel: 'Straw',
    mat: 'Paper', matLong: '3-ply paper straw, 8 mm × 230 mm, paper wrapped', mg: 'paper_board', w: 1.6, dims: { d: 8, l: 230 },
    rc: 0, recyclable: 1, stream: 'Paper', fib: 'FSC', cq: 5000, case: [480, 260, 220], ppl: 100, pc: 52.0, d: 210, s: 'cold', site: 'MFG-C', lead: 35, moq: 10 },
  { sku: 'CK-BAG-CAR', name: 'Paper Carrier Bag (Flat Handles)', tile: 'Paper Carrier Bag (Flat Handles)', zone: 'food-service', cat: 'bags', fam: 'bags-sacks', app: 'Checkout carrier', catLabel: 'Carrier Bag',
    mat: 'Kraft paper', matLong: 'Brown kraft 80 g/m², flat handles, 50% recycled fibre, Circle K print', mg: 'paper_board', w: 58.0, dims: { w: 320, l: 420, gusset: 170 }, gsm: 80,
    rc: 50, recyclable: 1, stream: 'Paper', fib: 'FSC', cq: 250, case: [500, 330, 340], ppl: 48, pc: 46.0, d: 22, s: 'flat', site: 'MFG-C', lead: 28, moq: 10 },
  { sku: 'CK-BAG-XS', name: 'Single Paper Bag (XS)', tile: 'Single Paper Bag (XS)', zone: 'food-service', cat: 'bags', fam: 'bags-sacks', app: 'Snacks, confectionery', catLabel: 'Food Bag',
    mat: 'Kraft paper', matLong: 'White kraft 40 g/m²', mg: 'paper_board', w: 1.9, dims: { w: 100, l: 160, gusset: 40 }, gsm: 40,
    rc: 0, recyclable: 1, stream: 'Paper', fib: 'FSC', cq: 2000, case: [340, 220, 230], ppl: 140, pc: 22.0, d: 110, s: 'flat', site: 'MFG-C', lead: 28, moq: 10 },
  { sku: 'CK-CUT-FRK', name: 'Wooden Fork (Single Wrapped)', tile: 'Wooden Fork (Single Wrapped)', zone: 'food-service', cat: 'cutlery', fam: 'cutlery-service', app: 'Hot food, salads', catLabel: 'Cutlery',
    mat: 'Birch wood (FSC)', matLong: 'FSC birch, 160 mm, paper wrapped', mg: 'wood', w: 3.0, dims: { l: 160 },
    rc: 0, recyclable: 0, stream: 'Food / organic waste', fib: 'FSC', cq: 2000, case: [420, 300, 210], ppl: 100, pc: 39.0, d: 90, s: 'flat', site: 'MFG-C', lead: 42, moq: 10 },
  { sku: 'CK-CUT-KNF', name: 'Wooden Knife (Single Wrapped)', tile: 'Wooden Knife (Single Wrapped)', zone: 'food-service', cat: 'cutlery', fam: 'cutlery-service', app: 'Hot food', catLabel: 'Cutlery',
    mat: 'Birch wood (FSC)', matLong: 'FSC birch, 165 mm, paper wrapped', mg: 'wood', w: 3.2, dims: { l: 165 },
    rc: 0, recyclable: 0, stream: 'Food / organic waste', fib: 'FSC', cq: 2000, case: [420, 300, 210], ppl: 100, pc: 39.0, d: 45, s: 'flat', site: 'MFG-C', lead: 42, moq: 10 },
  { sku: 'CK-CUT-SPN', name: 'Wooden Spoon (Single Wrapped)', tile: 'Wooden Spoon (Single Wrapped)', zone: 'food-service', cat: 'cutlery', fam: 'cutlery-service', app: 'Yoghurt, soups, desserts', catLabel: 'Cutlery',
    mat: 'Birch wood (FSC)', matLong: 'FSC birch, 160 mm, paper wrapped', mg: 'wood', w: 3.0, dims: { l: 160 },
    rc: 0, recyclable: 0, stream: 'Food / organic waste', fib: 'FSC', cq: 2000, case: [420, 300, 210], ppl: 100, pc: 39.0, d: 70, s: 'flat', site: 'MFG-C', lead: 42, moq: 10 },
  { sku: 'CK-STI-UW', name: 'Wooden Stirrer (Unwrapped)', tile: 'Wooden Stirrer (Unwrapped)', zone: 'food-service', cat: 'cutlery', fam: 'cutlery-service', app: 'Hot drinks', catLabel: 'Stirrer',
    mat: 'Birch wood (FSC)', matLong: 'FSC birch, 140 mm, unwrapped, boxed', mg: 'wood', w: 0.9, dims: { l: 140 },
    rc: 0, recyclable: 0, stream: 'Food / organic waste', fib: 'FSC', cq: 10000, case: [400, 300, 200], ppl: 100, pc: 46.0, d: 700, s: 'hot', site: 'MFG-C', lead: 42, moq: 10 },
  { sku: 'CK-STI-SW', name: 'Wooden Stirrer (Single Wrapped)', tile: 'Wooden Stirrer (Single Wrapped)', zone: 'food-service', cat: 'cutlery', fam: 'cutlery-service', app: 'Hot drinks (hygiene wrapped)', catLabel: 'Stirrer',
    mat: 'Birch wood (FSC)', matLong: 'FSC birch, 140 mm, individually paper wrapped', mg: 'wood', w: 1.3, dims: { l: 140 },
    rc: 0, recyclable: 0, stream: 'Food / organic waste', fib: 'FSC', cq: 5000, case: [400, 300, 220], ppl: 100, pc: 52.0, d: 160, s: 'hot', site: 'MFG-C', lead: 42, moq: 10 },
  { sku: 'CK-WRP-3341', name: 'Wrap Paper (33 x 41 cm)', tile: 'Wrap Paper (33 x 41 cm)', zone: 'food-service', cat: 'papers', fam: 'food-prep', app: 'Sandwiches, wraps, burgers', catLabel: 'Wrap Paper',
    mat: 'Greaseproof paper', matLong: 'Greaseproof paper 40 g/m², PFAS-free, Circle K pattern print', mg: 'paper_board', w: 5.4, dims: { w: 330, l: 410 }, gsm: 40,
    rc: 0, recyclable: 1, stream: 'Paper (if clean)', fib: 'FSC', cq: 1000, case: [420, 340, 110], ppl: 140, pc: 27.0, d: 140, s: 'flat', site: 'MFG-C', lead: 28, moq: 10 },
  // Reference range (deck SKUs outside the zone tiles; orderable, no zone)
  { sku: 'CK-LID-12', name: 'Lid – Black (12oz)', tile: 'Lid – Black (12oz)', zone: null, cat: 'lids', fam: 'coffee-cups-lids', app: 'Coffee', catLabel: 'Hot Beverage Lid', range: 'reference',
    mat: 'rPET', matLong: 'rPET 50% / PET, black, sip-through (pilot replacement for PS lid)', mg: 'plastic', w: 2.6, wtol: '±0.2 g', dims: { d: 90, h: 20 }, dtol: '±2%', fits: '12 oz cup', fitsSku: 'CK-CUP-12',
    rc: 50, recyclable: 1, stream: 'PET', fib: 'none', cq: 1000, case: [440, 370, 280], ppl: 72, pc: 23.5, d: 40, s: 'hot', site: 'MFG-B', colour: 'Black', lead: 21, moq: 20, featured: 3 },
  { sku: 'CK-SLV-12', name: 'Cup Sleeve', tile: 'Cup Sleeve', zone: null, cat: 'accessories', fam: 'coffee-cups-lids', app: 'Coffee', catLabel: 'Cup Sleeve', range: 'reference', sizeLabel: '12oz',
    mat: 'Paper', matLong: 'Corrugated kraft sleeve, Circle K print', mg: 'paper_board', w: 6.0, dims: { w: 270, h: 70 },
    rc: 80, recyclable: 1, stream: 'Paper', fib: 'FSC', cq: 1000, case: [430, 300, 250], ppl: 150, pc: 34.0, d: 25, s: 'hot', site: 'MFG-A', lead: 28, moq: 10, featured: 4 },
  { sku: 'CK-BAG-170', name: 'Retail Bag 170×170', tile: 'Retail Bag 170×170', zone: null, cat: 'bags', fam: 'bags-sacks', app: 'Small retail items', catLabel: 'Retail Bag', range: 'reference',
    mat: 'Paper (FSC)', matLong: 'Recycled kraft 50 g/m², 100% recycled fibre', mg: 'paper_board', w: 6.8, dims: { w: 170, l: 170, gusset: 60 }, gsm: 50,
    rc: 100, recyclable: 1, stream: 'Paper', fib: 'FSC', cq: 1000, case: [360, 200, 220], ppl: 120, pc: 26.0, d: 30, s: 'flat', site: 'MFG-C', lead: 28, moq: 10 },
];

// Products whose evidence is deliberately incomplete → "Review required" exactly where the data says so (plan OQ-05).
export const INCOMPLETE = {
  'CK-LID-1220': ['factory_qc'],
  'CK-FNL-OIL': ['food_contact_doc', 'independent_tests'],
  'CK-CPW-01': ['pfas_bpa'],
  'CK-BAG-HF-L': ['ppwr'],
  'CK-BAG-HF-S': ['ppwr'],
};

// Units per store per week in PRODUCTS are relative; multiplied by DEMAND_SCALE so the year lands on the anchors
// (about EUR 12.6M spend, about 1,765 t packaging; plan section 4).
export const DEMAND_SCALE = 0.44;
// Case prices in PRODUCTS are list prices before the Circle K price agreement uplift for branded print.
export const PRICE_SCALE = 1.14;

// Seasonality index by month (1..12), mean ≈ 1. hot = coffee/hot food; cold = iced drinks/salads; flat.
export const SEASON = {
  hot:  [1.12, 1.08, 1.04, 0.98, 0.92, 0.88, 0.86, 0.88, 0.96, 1.04, 1.08, 1.16],
  cold: [0.55, 0.58, 0.72, 0.90, 1.18, 1.45, 1.62, 1.58, 1.15, 0.85, 0.66, 0.60],
  flat: [0.94, 0.92, 0.97, 1.00, 1.03, 1.06, 1.08, 1.07, 1.00, 0.99, 0.96, 0.98],
};
// Year-on-year: 2025 → 2026 volume -1.5% (store traffic) and price -2.0% (savings), plus lightweighting (see PRIOR_WEIGHT).
export const YOY = { volume: 0.985, price: 0.980 };
// 2025 unit weights where lightweighting was delivered in 2026 (initiatives tie back to these).
export const PRIOR_WEIGHT = { 'CK-CUP-08': 10.0, 'CK-CUP-12': 12.5, 'CK-CUP-16': 14.5, 'CK-CUP-20': 17.0, 'CK-CUP-04SW': 4.6,
  'CK-TRY-FOOD': 16.0, 'CK-BOX-LID': 29.5, 'CK-BAG-CAR': 64.0, 'CK-BAG-OWN': 46.0 };
// 2025 recycled share for plastics (rPET adoption in 2026).
export const PRIOR_RECYCLED = { 'CK-LID-DOME-1220': 0, 'CK-CCUP-12': 0, 'CK-CCUP-20': 0, 'CK-LID-BWL': 25, 'CK-LID-12': 0 };

// Emission factors kgCO2e per kg material, cradle-to-gate + freight (plan §6.6).
export const EF = { paper_board: 1.05, plastic_virgin_ps: 3.4, plastic_virgin_pet: 2.7, plastic_rpet: 1.3, plastic_pp: 2.0, compostable: 0.9, wood: 0.55, other: 4.2, freight: 0.08 };

export const DOC_CATEGORIES = [
  ['specifications', 'Product Specifications', 'FileText', 'Specification', 0, 1],
  ['technical-artwork', 'Technical Data & Artwork', 'Image', 'Specification', 0, 2],
  ['quality-testing', 'Quality & Testing Reports', 'FlaskConical', 'Testing', 0, 3],
  ['food-contact', 'Food Contact & Migration', 'Utensils', 'Compliance', 0, 4],
  ['regulatory', 'Regulatory Compliance', 'ShieldCheck', 'Compliance', 0, 5],
  ['ppwr', 'PPWR Documentation', 'Leaf', 'Compliance', 0, 6],
  ['eudr', 'EUDR & Sourcing', 'Trees', 'Compliance', 0, 7],
  ['epr', 'EPR (by Country)', 'Recycle', 'Compliance', 0, 8],
  ['certificates', 'Certificates (FSC/PEFC/ISO/BRC)', 'Award', 'Certificates', 0, 9],
  ['sustainability', 'Sustainability & Carbon Data', 'Sprout', null, 0, 10],
  ['commercial', 'Commercial (Prices & Agreements)', 'Coins', null, 1, 11],
  ['other', 'Other (Audits, Policies, QBRs)', 'Folder', null, 0, 12],
];
// id, name, category, expires, validity months, product level, approver, short label
export const DOC_TYPES = [
  ['spec', 'Product Specification', 'specifications', 0, null, 1, 'zeus_qa', 'Specification'],
  ['tds', 'Technical Data Sheet', 'specifications', 0, null, 1, 'zeus_qa', 'Specification'],
  ['artwork', 'Artwork (Approved)', 'technical-artwork', 0, null, 1, 'zeus_am', 'Artwork'],
  ['drawing', 'Technical Drawing', 'technical-artwork', 0, null, 1, 'zeus_qa', 'Artwork'],
  ['perf-test', 'Performance Test Report', 'quality-testing', 0, null, 1, 'zeus_qa', 'Testing'],
  ['qc-record', 'Factory QC Record', 'quality-testing', 0, null, 1, 'zeus_qa', 'Testing'],
  ['coa', 'Certificate of Analysis', 'quality-testing', 0, null, 1, 'zeus_qa', 'Testing'],
  ['audit-report', 'Factory Audit Report', 'quality-testing', 1, 12, 0, 'zeus_qa', 'Audit'],
  ['doc', 'Declaration of Compliance (DoC)', 'food-contact', 1, 24, 1, 'zeus_qa', 'Food Contact'],
  ['migration', 'Migration Test Report', 'food-contact', 1, 24, 1, 'zeus_qa', 'Testing'],
  ['pfas-bpa', 'PFAS / BPA Statement', 'regulatory', 1, 24, 1, 'zeus_qa', 'Regulatory'],
  ['reach', 'REACH / SVHC Statement', 'regulatory', 1, 24, 1, 'zeus_qa', 'Regulatory'],
  ['ppwr-assess', 'PPWR Compliance Assessment', 'ppwr', 0, null, 1, 'zeus_qa', 'Regulatory'],
  ['recyclability', 'Recyclability Assessment', 'ppwr', 0, null, 1, 'zeus_qa', 'Regulatory'],
  ['eudr-statement', 'EUDR Due-Diligence Statement', 'eudr', 0, null, 1, 'zeus_qa', 'Regulatory'],
  ['epr-data', 'EPR Material Data', 'epr', 0, null, 1, 'zeus_qa', 'EPR'],
  ['fsc-cert', 'FSC Certificate', 'certificates', 1, 60, 0, 'zeus_qa', 'Certification'],
  ['pefc-cert', 'PEFC Certificate', 'certificates', 1, 60, 0, 'zeus_qa', 'Certification'],
  ['iso-cert', 'ISO Certificate', 'certificates', 1, 36, 0, 'zeus_qa', 'Certification'],
  ['brc-cert', 'BRCGS Certificate', 'certificates', 1, 12, 0, 'zeus_qa', 'Certification'],
  ['weight-breakdown', 'Packaging Weight & Material Breakdown', 'sustainability', 0, null, 1, 'zeus_qa', 'Sustainability'],
  ['carbon', 'Carbon Footprint Report', 'sustainability', 0, null, 0, 'zeus_qa', 'Sustainability'],
  ['sus-report', 'Sustainability Report', 'sustainability', 0, null, 0, 'zeus_am', 'Sustainability'],
  ['price-list', 'Price List', 'commercial', 0, null, 0, 'zeus_am', 'Commercial'],
  ['agreement', 'Agreement', 'commercial', 0, null, 0, 'zeus_am', 'Commercial'],
  ['price-notice', 'Price Notice', 'commercial', 0, null, 0, 'zeus_am', 'Commercial'],
  ['policy', 'Policy', 'other', 0, null, 0, 'zeus_am', 'Policy'],
  ['qbr', 'QBR Pack', 'other', 0, null, 0, 'zeus_am', 'QBR'],
  ['minutes', 'Meeting Minutes', 'other', 0, null, 0, 'zeus_am', 'Other'],
];

// id, name, method, unit, numeric, performance, sort
export const TEST_TYPES = [
  ['heat-retention', 'Heat retention', 'Zeus TM-01: fill 92 °C, lid on, ambient 20 °C, read at 20 min', '°C', 1, 1, 1],
  ['external-temp', 'External temperature', 'Zeus TM-02: outer wall at 5 min after 92 °C fill', '°C', 1, 1, 2],
  ['lid-retention', 'Lid retention force', 'Zeus TM-03: vertical pull-off, 50 mm/min', 'N', 1, 1, 3],
  ['leakage', 'Leakage (static & dynamic)', 'Zeus TM-04: 30 min static + 45° tilt and shake', 'pass/fail', 0, 1, 4],
  ['compression', 'Cup strength (compression)', 'Zeus TM-05: top-load compression, 10 mm/min', 'N', 1, 1, 5],
  ['migration-overall', 'Overall migration', 'EU 10/2011 OM2/OM5, simulants A, B, D2', 'mg/dm²', 1, 0, 6],
  ['migration-specific', 'Specific migration', 'EU 10/2011 Annex V (as applicable)', 'mg/kg', 1, 0, 7],
  ['grease-resistance', 'Grease resistance', 'TAPPI T559 kit test', 'kit', 1, 1, 8],
  ['cobb', 'Water absorption (Cobb60)', 'ISO 535', 'g/m²', 1, 1, 9],
  ['seam-strength', 'Seam / handle strength', 'Zeus TM-09: 10 kg static load, 30 min', 'N', 1, 1, 10],
  ['sensory', 'Odour and taint', 'EN 1230-1/-2', 'score', 1, 0, 11],
  ['splinter', 'Surface and splinter check', 'Zeus TM-12: visual + 100 × wipe test', 'pass/fail', 0, 1, 12],
];
// category → required tests
export const TEST_REQUIREMENTS = {
  cups: ['heat-retention', 'external-temp', 'lid-retention', 'leakage', 'compression', 'sensory'],
  lids: ['lid-retention', 'leakage', 'migration-overall', 'sensory'],
  bowls: ['leakage', 'compression', 'grease-resistance', 'sensory'],
  bags: ['seam-strength', 'grease-resistance', 'sensory'],
  papers: ['grease-resistance', 'cobb', 'sensory'],
  'pockets-trays': ['grease-resistance', 'cobb', 'sensory'],
  cutlery: ['splinter', 'sensory'],
  straws: ['cobb', 'sensory'],
  accessories: ['sensory'],
};

// KPI definitions (Appendix B). All computed in phase 1 (plan §2).
export const KPIS = [
  ['availability', 'Stock Availability', '%', 'supply_chain', 'up', 98.0, '>=', 0.5, 'avg', 'Share of order lines delivered in full from stock (line fill rate).'],
  ['otif', 'Delivery Performance (OTIF)', '%', 'supply_chain', 'up', 98.5, '>=', 0.5, 'ratio', 'Orders delivered on or before the promised date and in full ÷ delivered orders.'],
  ['quality', 'Quality Acceptance', '%', 'quality', 'up', 99.5, '>=', 0.2, 'ratio', 'Cases delivered without a quality complaint ÷ cases delivered.'],
  ['compliance', 'Compliance Coverage', '%', 'compliance', 'up', 100, '>=', 2, 'last', 'Required compliance documents in place and current ÷ required documents.'],
  ['spend', 'Annual Spend', 'EUR', 'commercial', 'down', null, null, null, 'sum', 'Value of delivered order lines at agreed prices.'],
  ['co2e', 'Packaging CO2e', 'tCO2e', 'sustainability', 'down', null, null, null, 'sum', 'Units delivered × unit weight × material emission factor.'],
  ['weight', 'Packaging Weight', 't', 'sustainability', 'down', null, null, null, 'sum', 'Units delivered × unit weight.'],
  ['units', 'Units Delivered', 'units', 'supply_chain', 'up', null, null, null, 'sum', 'Units delivered to wholesalers.'],
  ['recycled', 'Recycled Content (plastics)', '%', 'sustainability', 'up', null, null, null, 'ratio', 'Recycled plastic tonnage ÷ plastic tonnage.'],
  ['recyclability', 'Packaging Recyclability', '%', 'sustainability', 'up', 90, '>=', 3, 'ratio', 'Tonnage of recyclable items ÷ total tonnage.'],
  ['certified_fibre', 'Certified Fibre', '%', 'sustainability', 'up', 100, '>=', 1, 'ratio', 'FSC/PEFC fibre tonnage ÷ fibre tonnage.'],
];
