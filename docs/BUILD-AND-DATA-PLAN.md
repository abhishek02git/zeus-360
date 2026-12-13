# Zeus 360 — Build and Data Plan (Architect + Data Manager defaults)

Companion to `ZEUS-360-SPEC.md`. Where this plan and the spec differ, **this plan wins** for phase 1. Every
decision here is a default taken so the build can proceed; each can be reversed later without schema change.

Date: 2026-12-12. Owner: Zeus Digital (Architect / Data Manager role).

---

## 1. Principles

1. **Logic over the picture.** The deck is a concept drawing. Where its numbers disagree with each other, the
   mock data follows business logic and the disagreement is recorded in §4 (Reconciliation).
2. **One mock world, computed outward.** The seed defines a small set of *drivers* (sites, wholesalers, products,
   prices, unit weights, demand per store, seasonality). Everything else — orders, deliveries, stock, spend,
   usage, tonnage, CO₂e, OTIF, document register — is **generated from the drivers** and every KPI is **computed
   from operational rows**. No KPI is typed in. A KPI that the user can click through must add up to its rows.
3. **Deterministic.** Fixed random seed; same command, same data. As-at date `2026-12-15` (spec DATA-011).
4. **Fictional but plausible.** Users, wholesalers and factories are fictional (`.example` e-mails, invented
   company names). Zeus and Circle K are named because this is Zeus's own proposal to Circle K. No real
   third-party company names, certificate numbers or people.
5. **Documents are real files.** Every document in the register has a generated PDF (or XLSX) whose content is
   derived from the same data (spec sheet shows the product's real dimensions, DoC lists its materials, test
   report shows its test results, certificate shows its site). No shared placeholder file.

## 2. Architecture defaults

| Area | Decision |
|---|---|
| Repo | `server/` (Express, Node 24, `node:sqlite`) and `client/` (React 18 + Vite + Tailwind 3 + Recharts + lucide-react + TanStack Query). Root `npm run dev` runs both. |
| Schema | The spec §6.1 DDL, adopted in full as `server/migrations/001_init.sql` (the `-- +audit` / `-- +ext` markers expanded to columns). Draft `db.js` keeps its helpers only. |
| Layers | routes → services → repositories (spec INT-001). One router file per domain in `server/src/routes/`. |
| Auth | Email + password, bcrypt, JWT access token (15 min) in memory + refresh token in httpOnly cookie (`sessions` table). Roles and market scope enforced server-side on every query. |
| KPIs | **`computed` mode by default** (reverses spec DATA-022): every KPI is computed from operational rows by `services/kpi.js`. `metrics_monthly` is filled **by the seed from those same rows** (a materialised view), so the Cube seam (INT-003) still holds. |
| Files | Uploads to `server/uploads/<yyyy>/<sha256>`; seed documents to the same store. Download streams with auth check + `document_downloads` row. |
| Documents | Generated with `pdfkit` (Zeus-branded template: navy header bar, Zeus 360 mark, gold rule, footer with doc ref/version/page). XLSX via `exceljs`. |
| Search | SQLite FTS5 `search_index`, rebuilt by seed and updated by services. |
| E-mail | `email_outbox` table only in phase 1 (no SMTP); visible in Admin. |
| Theme | Spec §3.3 tokens exactly (navy `#061A40`…, Zeus blue `#003B7C`, Zeus green `#159A31`, Zeus gold `#F7B508`, Inter). |
| Logos | Text/vector placeholders: "ZEUS / PACKAGING" wordmark, a red "CIRCLE K" lozenge, "Zeus 360°" with gold arc. Swap files in `client/src/assets/brand/` later. |

## 3. Open-question defaults (spec §8.4)

| OQ | Default taken |
|---|---|
| 01 | **41** core products (the tiles). Counts always computed. |
| 02 | 14 nav items + role-gated **Administration** = 15. |
| 03 | CK-LID-12, CK-SLV-12, CK-BAG-170 kept as `reference` range products (orderable, no zone). CK-LID-12 = rPET 50%. |
| 04 | Pizza boxes, refuse sacks, gloves & PPE are **out of range**; the "Pizza Boxes" and "Refuse Sacks" initiatives stay as Zeus-wide initiatives; the Gloves & PPE quick-access tile shows "No products in the Circle K range". |
| 05 | Product checks are **computed from documents**: a check is `current` when an approved, unexpired document of the right type is linked; `expiring` ≤ 90 days; otherwise `review_required`. Seed gives most products full evidence → most checks green; **CK-LID-08 and 5 other products deliberately incomplete** so "Review required" appears exactly where the data says so. Home "Compliance coverage" = computed share of required documents in place (≈ 97–99%, not a fixed 100%). |
| 06 | 3 fictional partner factories + 2 Zeus warehouses (§5.2). Circle K **can** see site names, country and certifications; Zeus-internal fields (capacity, address) hidden. |
| 07 | FSC CoC certificate for the paper-cup site expires **2027-01-29** (45 days after as-at) → the Home alert is true. Spec's 01 Sep 2029 dropped. |
| 08 | Tonnage, CO₂e and % changes are **computed** from units × unit weight × emission factor (§6). |
| 09 | Zeus Trace = **batch-level** traceability (batch → site, material lot, shipments, markets). Case-level is a later phase. |
| 10 | Regulation references used as stated in spec §4.8, with a "Zeus QA to verify" flag on milestones. |
| 11 | EPR obligated party = Circle K in each market; schemes named generically ("National EPR scheme – IE"). |
| 12 | **Prices are seeded** (illustrative, EUR, per 1,000 units / per case). Spend = Σ delivered order lines × agreed price. |
| 13 | Placeholders as §2. |
| 14 | App-launcher icon removed. |
| 15 | Wholesalers place orders on Zeus; Circle K users can raise **reorder requests** which Zeus confirms. 8 fictional wholesalers (§5.3). |
| 16 | "All documents" = computed count; no fixed 1,842. |
| 17 | Provisional SKUs kept with `sku_provisional = 1`; every "To confirm" field filled with plausible values **except** GTIN (left "To confirm"). |
| 18–20, 24 | Local/dev hosting only in phase 1; legal texts are placeholders marked "Draft". |
| 21 | KPI targets from deck are treated as **agreed service levels** (availability ≥ 98.0%, OTIF ≥ 98.5%, quality ≥ 99.5%). Calendar quarters. |
| 22 | Baltics = one market (EE, LV, LT). "Other" = Finland-based franchise sites served from Ireland (fictional). |
| 23 | Header pillar words are links to the section groups. |
| 25 | Max 5 SKUs × 2 cases per sample request; free; dispatched within 5 working days. |
| 26 | Complaints: ack 1 working day, investigation 10, close 30. Enquiries: first reply 1 working day. |
| 27 | Series computed (§6). |
| 28 | Circle K users may upload to `other` and `technical-artwork` only (artwork approvals, store photos); all uploads need Zeus approval. |

## 4. Reconciliation — deck figure vs. logical value

| Deck figure | Problem | Phase 1 value |
|---|---|---|
| Annual spend €12.6M (−3.2%) | Anchor — kept. | Computed ≈ €12.6M from orders × prices; prior year ≈ €13.0M. |
| Packaging 1,765 t | Consistent with spend: ~330M units × ~5.4 g average. | Computed ≈ 1,750–1,800 t. |
| Usage chart 0.6–1.75 M | 10× too small for €12.6M. | **Units, millions per month ≈ 20–35 M** (≈ 330 M units a year) (same seasonal shape: summer peak, Feb trough). |
| Stock 139,710 cases | ≈ 37 weeks of cover — implausible. | Stock held for **8–12 weeks cover** (sea-freight replenishment). Total ≈ 40–48k cases; market **proportions kept** from the deck (SE > PL > IE > NO > OTHER > DK > BALT). |
| CO₂e −620 t (−7.5%) | Implies ≈ 8,300 t total, 3× too high for 1,765 t. | Computed with factors (§6.4): total ≈ 2,300–2,500 tCO₂e; reduction ≈ 7–8% ≈ 180–200 t. |
| −132 t material (−7.5%) | Fine. | Computed from lightweighting (cups −1.5 g, pizza-free range). ≈ −130 to −145 t. |
| Recycled content +18% | Ambiguous. | Defined as **recycled share of plastic tonnage up 18 points y/y** (rPET lids). |
| Docs 1,842 / categories 1,742 | Don't add up. | Computed from requirements (§6.6) ≈ 1,100–1,300 documents, each with a real file. |
| FSC expiry 45 days vs 2029 | Contradiction. | 2027-01-29 (see OQ-07). |
| "100% compliant" vs "Review required" | Contradiction. | Computed (see OQ-05). |

## 5. The mock world (drivers)

### 5.1 Markets (sites = Circle K forecourt/convenience stores served)

| Code | Market | Stores | Wholesaler(s) | Served from | Share of demand |
|---|---|---|---|---|---|
| IE | Ireland | 410 | Emerald Foodservice Distribution | WH-DUB | 17% |
| NO | Norway | 480 | Fjordline Grossist AS | WH-NORD | 19% |
| SE | Sweden | 540 | Nordvik Engros AB | WH-NORD | 22% |
| DK | Denmark | 310 | Øresund Food Supply ApS | WH-NORD | 11% |
| PL | Poland | 380 | Wisła Hurt Sp. z o.o.; Karpaty Logistyka Sp. z o.o. (60/40) | WH-NORD | 16% |
| BALT | Baltics | 220 | Baltic Retail Supply UAB | WH-NORD | 7% |
| OTHER | Other (FI franchise) | 110 | Northstar Forecourt Services Oy | WH-DUB | 8%* |

\* Other is over-indexed per store (high-throughput motorway sites). Total 2,450 stores, 8 wholesalers.

### 5.2 Sites

| Code | Name | Kind | Country | Makes / serves | Certs |
|---|---|---|---|---|---|
| MFG-A | Site A — Paper Cup Mill | manufacturing | Poland | hot & cold paper cups, sleeves | BRCGS Packaging AA, FSC CoC (exp 2027-01-29), PEFC CoC, ISO 9001, ISO 14001 |
| MFG-B | Site B — Thermoform & Injection | manufacturing | Portugal | lids (PS, rPET), salad lids, cold cups | BRCGS Packaging A, ISO 9001, ISO 14001 |
| MFG-C | Site C — Bags, Papers & Fibre | manufacturing | Lithuania | bags, papers, pockets, wraps, trays, bagasse, wooden cutlery (sourced) | BRCGS Packaging AA, FSC CoC, PEFC CoC, ISO 9001 |
| WH-DUB | Zeus Distribution Centre — Dublin | warehouse | Ireland | IE, OTHER | ISO 9001 |
| WH-NORD | Zeus Nordic DC — Helsingborg | warehouse | Sweden | NO, SE, DK, PL, BALT | ISO 9001, ISO 14001 |

Lead times: factory → DC sea/road 14–28 days; DC → wholesaler road 1–4 days. In transit on as-at date: **12 shipments**.

### 5.3 Products — drivers per SKU
For each of the 44 products the seed sets: unit weight (g), material + material group, recycled %, fibre cert,
case qty, case dims → CBM, cases/pallet, price per case (EUR), **units per store per week** (base demand), and
seasonality profile (`hot` = winter-heavy, `cold` = summer-heavy, `flat`). Example anchors (deck where given):

| SKU | Weight g | Case qty | Price/case € | Units/store/week | Profile |
|---|---|---|---|---|---|
| CK-CUP-08 | 8.5 | 1,000 | 62.00 | 210 | hot |
| CK-CUP-12 | 11.0 | 1,000 | 74.00 | 330 | hot |
| CK-CUP-16 | 13.0 | 1,000 | 86.00 | 160 | hot |
| CK-LID-08 | 2.6 | 1,000 | 19.50 | 210 | hot |
| CK-LID-1220 | 3.1 | 1,000 | 22.00 | 560 | hot |
| CK-CCUP-12 | 9.0 (PET) | 1,000 | 48.00 | 140 | cold |
| CK-LID-DOME-1220 | 4.2 (rPET 50%) | 1,000 | 31.00 | 260 | cold |
| CK-STI-UW | 0.9 (birch) | 10,000 | 46.00 | 700 | flat |

Demand(store, week) = base × seasonality(month) × market index × noise(±6%). Weekly demand per market →
wholesaler orders (weekly, lines rounded up to whole cases) → shipments DC → wholesaler → stock movements.
Factory production (batches) is planned to keep DC stock at 8–12 weeks cover.

## 6. Generated data (all from §5)

1. **Orders**: one replenishment order per wholesaler per week, Jan 2025 → as-at (prior year needed for deltas).
   ≈ 8 × 102 ≈ 820 orders, 15–35 lines each. Status by date; last 3 weeks open. OTIF computed per order
   (target ~99.2% on-time-in-full: ~1 in 120 late or short, with a reason).
2. **Shipments**: factory → DC (sea/road, weekly per site) and DC → wholesaler (one per order). 12 in transit
   at as-at; one delayed 3 days.
3. **Stock**: DC and wholesaler stock rolled forward week by week; Ireland CK-CUP-12 deliberately at 6 days cover
   (Home alert) because a Site A shipment is the delayed one — the story links.
4. **Batches** from production plan (~250 in the last 12 months), with QC results (mean ~118 ppm), 1 on hold,
   1 rejected; shipments carry batch ids → Zeus Trace works end to end.
5. **Tests** per test requirements × products × interval; CK-CUP-12 + CK-LID-1220 independent test on 2026-10-20
   with the deck values (70.8 °C @20 min, 56.4 °C @5 min, 46 N, pass, pass); one failed + retest scheduled.
6. **Emission factors** (kgCO₂e/kg, cradle-to-gate + 0.08 freight): paper/board 1.05, FSC board same, PS 3.4,
   PET 2.7, rPET 1.3, bagasse 0.9, wood 0.55. Tonnage & CO₂e per month = Σ units × weight × factor.
7. **Complaints**: ~23 in 12 months linked to real batches/orders/markets, root causes consistent with batch
   QC (e.g. the on-hold batch caused a lid-fit complaint). 4 open across states.
8. **Documents**: requirements matrix (spec §6.2.5 × category) → per product: spec sheet, TDS, artwork (multiple
   versions), DoC (food-contact), migration report (plastics), PFAS/BPA, PPWR assessment, recyclability, EUDR
   (fibre/wood), EPR material data × 7 markets, CoA per batch (sampled), performance test reports; per site:
   certificates and audit reports; programme: agreements, price list, QBRs, policies. Every one rendered as a
   Zeus-branded PDF from the data. ~1,100–1,300 docs.
9. **Enquiries, sample requests, NPD (10 projects), regulations (5), reg updates, EPR schemes, initiatives,
   savings, agreements, price notices, reports (Q1–Q3 2026 QBR published, Q4 draft), alerts, notifications** —
   all referencing real rows.

## 7. Build sequence

| Step | Work | Owner |
|---|---|---|
| A | Foundation: migrations, db, auth, API conventions, client shell + design system + component kit, routing for all pages | Architect (main session) |
| B | Domain modules (API + pages) in parallel: (1) Catalogue & samples; (2) Home, Executive, Supply Chain; (3) Manufacturing, Testing, Complaints/CAPA; (4) Regulatory, Sustainability, Commercial; (5) Documents, Reports/QBR, NPD; (6) Enquiries, Notifications, Search, Profile, Admin | Parallel agents, one per module, against the foundation |
| C | **Populate**: mock-world generator (§5–6) + document renderer → `npm run seed` | Data Manager |
| D | Integration test: every KPI recomputed vs. rows; click-through checks; role/market scoping | Architect |

Acceptance for C: `npm run seed` completes deterministically; KPI tiles equal the sum of their drill-down rows;
every document downloads a readable, correct PDF; no orphan foreign keys (`PRAGMA foreign_key_check` clean).
