# Zeus 360° — Circle K Packaging Management Portal

## Product, Design and Technical Specification

| | |
|---|---|
| Document | `docs/ZEUS-360-SPEC.md` |
| Version | 1.0 (build baseline for phase 1) |
| Date | 12 December 2026 |
| Owner | Zeus Packaging — Digital Team |
| Customer | Circle K (markets: Ireland, Norway, Sweden, Denmark, Poland, Baltics, Other) |
| Source material | `Zeus 360.pdf` (5-slide concept deck), `server/src/db.js` (draft schema) |
| Status | Definitive. Anything not decided here is listed in section 8.4 (Open Questions) with the default the build must use until answered. |

### How to read this document

- Requirements carry an ID (`CAT-012`). The prefix names the area; the table below lists the prefixes. Developers reference IDs in commits and pull requests; testers reference them in test cases.
- "Deck" means the concept deck. "D" marks a value taken from the deck; "P" marks a provisional seed value invented for phase 1 because the deck does not give one. Provisional values are never presented to users as confirmed (rule CAT-031).
- "Must" is mandatory for phase 1. "Should" is expected unless it blocks delivery. "Later" is out of phase 1 and listed in section 8.2.
- Where the deck contradicts itself, the contradiction is recorded in section 8.4 and the build follows the stated default. Nothing is silently resolved.

| Prefix | Area | Prefix | Area |
|---|---|---|---|
| GEN | General / global | REG | Regulatory & Compliance |
| AUTH | Authentication | SUS | Sustainability & PPWR |
| NAV | Navigation, header, search, filters | COM | Pricing & Commercial |
| DS | Design system | NPD | Innovation & NPD |
| HOME | Home dashboard | CAP | Complaints & CAPA |
| EXE | Executive Dashboard | RPT | Reports & QBR |
| SUP | Supply Chain & Orders | DOC | Document Centre |
| CAT | Product Catalogue | ENQ | Enquiries / Ask Zeus |
| MFG | Manufacturing & QC | NTF | Notifications |
| TST | Testing & Performance | PRF | Profile |
| ADM | Administration | WF | Workflows |
| DATA | Data model and seed | API | API |
| NFR | Non-functional | INT | Integration seam |

### Contents

1. Purpose, goals, users and permissions
2. Information architecture, routing and global elements
3. Design system
4. Screen specifications
5. Workflows
6. Data model, seed data, integration seam and API
7. Non-functional requirements
8. Delivery: phase plan, acceptance criteria, open questions

Appendix A — Deck fidelity notes. Appendix B — KPI dictionary. Appendix C — Glossary.

---

# 1. Purpose, goals, users and permissions

## 1.1 Purpose

Zeus 360° is a self-service web portal that Zeus Packaging provides to Circle K. It gives Circle K one place to see, check and act on everything about the packaging programme Zeus supplies: the product range, stock and deliveries, factory quality, test evidence, regulatory compliance, sustainability data, pricing, innovation projects, complaints, reports and documents.

It replaces e-mail threads, spreadsheets and document requests. It is a Zeus product, co-branded for Circle K.

## 1.2 Goals and measures

| ID | Goal | Measure (12 months after go-live) |
|---|---|---|
| GEN-001 | Circle K can find any approved document for any product without asking Zeus | 90% of document requests are served by the portal (enquiries of category "document request" fall below 10 a month) |
| GEN-002 | One shared view of supply performance | Availability, OTIF and quality figures in QBRs are taken from the portal with no separate spreadsheet |
| GEN-003 | Compliance evidence is current and provable | No expired required document older than 30 days; every expiry alerted at 90, 60, 30 and 7 days |
| GEN-004 | Complaints and enquiries are tracked to closure | 100% of complaints have an owner, a status and a response time on record |
| GEN-005 | Sustainability reporting is self-service | PPWR, EPR and CO2e data packs downloadable per market and per period |
| GEN-006 | The portal can later be fed from Zeus systems without redesign | Phase 2 replaces seed data with SAP Business One and Cube data behind the integration seam (section 6.4) with no change to screens or API contracts |

## 1.3 Scope

In scope for phase 1: all 14 navigation sections shown in the deck, plus Administration as the 15th navigation item (role-gated), plus login, product detail, notifications, profile, global search and help. Real accounts and roles, a database, document upload and download, and the workflows in section 5. Data is seed data taken from the deck, extended with provisional values where the deck is silent.

Out of scope for phase 1: live integration with SAP Business One or Cube, AI answers in Ask Zeus, single sign-on, wholesaler logins, native mobile apps, order write-back to the ERP, languages other than English. These are in section 8.2.

> Note on the section count. The brief speaks of 15 navigation sections. The deck's left navigation shows 14 items. This specification treats Administration as the 15th. See OQ-02.

## 1.4 Personas

| Persona | Organisation | What they need from the portal | Role code |
|---|---|---|---|
| **Category / Procurement Manager** — owns the packaging category and the Zeus contract | Circle K | Range, prices, spend, savings, supply performance, QBR packs, NPD decisions. Raises sample requests, reorder requests, complaints and enquiries. Approves NPD gates and CAPA plans. | `ck_category` |
| **Market / Store Operations** — runs supply for one market or region | Circle K | Stock and days of cover, orders and shipments for their market, product specifications, complaints. No pricing. | `ck_ops` |
| **Sustainability & Compliance Manager** — answers to regulators and internal ESG reporting | Circle K | Compliance status per regulation and product, documents, EPR data per country, PPWR readiness, CO2e and material data. Acknowledges regulatory updates. | `ck_compliance` |
| **Executive (read-only)** — director-level sponsor | Circle K | Executive Dashboard and reports. Reads, exports, does not transact. | `ck_viewer` |
| **Account Manager** — owns the Circle K relationship | Zeus | Everything Circle K sees, plus: confirm orders and samples, publish prices and notices, run NPD, build and publish QBRs, answer enquiries. | `zeus_am` |
| **QA & Compliance** — quality, technical and regulatory specialist | Zeus | Maintain specifications, tests, audits, batches, regulations and documents. Approve documents. Investigate complaints and own CAPA. | `zeus_qa` |
| **Administrator** — Zeus Digital Team | Zeus | Users, roles, reference data, settings, audit log, seed and import jobs. Full access. | `zeus_admin` |

## 1.5 Role rules

| ID | Rule |
|---|---|
| AUTH-001 | Every user has exactly one role from the seven in 1.4 and belongs to exactly one organisation: `circle_k` or `zeus`. A `ck_*` role requires organisation `circle_k`; a `zeus_*` role requires `zeus`. |
| AUTH-002 | Every user has a market scope: either all markets or a list of market codes (`IE`, `NO`, `SE`, `DK`, `PL`, `BALT`, `OTHER`). The API applies the scope to every query that has a market dimension. A user never receives rows for a market outside their scope, whatever filter they send. |
| AUTH-003 | A user may carry the flag `org_admin`. An organisation admin can invite, edit, deactivate and re-scope users of their own organisation, and cannot grant a role of the other organisation or the role `zeus_admin`. `zeus_admin` users manage all users. |
| AUTH-004 | Commercial data (prices, spend, savings in euro, agreements, price notices, documents with visibility `commercial`) is visible only to `ck_category`, `ck_viewer`, `zeus_am` and `zeus_admin`. For other roles the API omits those fields (it does not return them masked) and the client hides the widgets. |
| AUTH-005 | Documents with visibility `zeus_internal` are visible only to Zeus roles. |
| AUTH-006 | Permissions are enforced on the server. The client hides what the user cannot do, but hiding is not the control. |
| AUTH-007 | The permission table lives in one server module (`server/src/auth/permissions.js`) as `permission → roles[]`, and is served to the client at login so that both sides use the same table. |

## 1.6 Permissions matrix — sections

Legend: **V** view, **C** create, **E** edit / manage, **A** approve / decide, **X** export, **–** no access. "(m)" means limited to the user's market scope. Zeus roles always have all markets unless scoped by an administrator.

| Section | ck_category | ck_ops | ck_compliance | ck_viewer | zeus_am | zeus_qa | zeus_admin |
|---|---|---|---|---|---|---|---|
| Home | V | V (m, no spend tile) | V (no spend tile) | V | V | V (no spend tile) | V |
| Executive Dashboard | V X | – | V X (no commercial widgets) | V X | V X | V (no commercial widgets) | V X |
| Supply Chain & Orders | V C X | V C X (m) | V | V X | V C E A X | V | V C E A X |
| Product Catalogue | V X | V X | V X | V X | V E X | V E X | V E X |
| Manufacturing & QC | V X | V | V X | V | V X | V C E X | V C E X |
| Testing & Performance | V X | V | V X | V | V X | V C E X | V C E X |
| Regulatory & Compliance | V A X | V | V A X | V | V E X | V C E X | V C E X |
| Sustainability & PPWR | V X | V | V X | V X | V E X | V C E X | V C E X |
| Pricing & Commercial | V A X | – | – | V X | V C E X | – | V C E X |
| Innovation & NPD | V C A | V C | V C | V | V C E A | V E | V C E A |
| Complaints & CAPA | V C A X | V C (m) | V C X | V | V C E X | V C E A X | V C E A X |
| Reports & QBR | V A X | V (m, non-commercial) | V X (non-commercial) | V X | V C E A X | V E | V C E A X |
| Document Centre | V C X | V | V C X | V X | V C E A X | V C E A X | V C E A X |
| Enquiries / Ask Zeus | V C | V C (m) | V C | V C | V C E | V C E | V C E |
| Administration | org_admin only | org_admin only | org_admin only | – | org_admin only | org_admin only | V C E |

## 1.7 Permissions matrix — actions

Each row is a permission key used by the API (`requirePermission('orders.request')`). Y = allowed.

| Permission key | Action | ck_category | ck_ops | ck_compliance | ck_viewer | zeus_am | zeus_qa | zeus_admin |
|---|---|---|---|---|---|---|---|---|
| `commercial.view` | See prices, spend, agreements | Y | | | Y | Y | | Y |
| `products.edit.commercial` | Edit price, case quantity, logistics fields | | | | | Y | | Y |
| `products.edit.technical` | Edit specification, material, compliance checks, status | | | | | | Y | Y |
| `products.export` | Export catalogue | Y | Y | Y | Y | Y | Y | Y |
| `favourites.manage` | Add / remove own favourites | Y | Y | Y | Y | Y | Y | Y |
| `samples.request` | Request a sample | Y | Y | Y | | Y | | Y |
| `samples.process` | Approve, dispatch, decline a sample request | | | | | Y | | Y |
| `orders.request` | Raise a reorder request | Y | Y | | | Y | | Y |
| `orders.process` | Confirm, amend, hold, cancel, mark dispatched / delivered | | | | | Y | | Y |
| `shipments.edit` | Create and update shipments | | | | | Y | | Y |
| `stock.edit` | Edit stock and usage figures (phase 1 manual entry / CSV import) | | | | | Y | | Y |
| `quality.edit` | Sites, audits, batches, tests | | | | | | Y | Y |
| `regulations.edit` | Regulations, product–regulation status, EPR rows, updates | | | | | | Y | Y |
| `regulations.acknowledge` | Mark a regulatory update as reviewed for Circle K | Y | | Y | | | | |
| `sustainability.edit` | Metrics, credentials, initiatives | | | | | Y | Y | Y |
| `prices.publish` | Publish price list changes and price notices | | | | | Y | | Y |
| `prices.acknowledge` | Acknowledge or query a price notice | Y | | | | | | |
| `npd.submit` | Submit an idea | Y | Y | Y | | Y | Y | Y |
| `npd.manage` | Edit projects, move stages, complete gate checklists | | | | | Y | Y (technical items) | Y |
| `npd.decide` | Record Circle K gate decision (approve / reject / hold) | Y | | | | | | |
| `complaints.raise` | Raise a complaint | Y | Y | Y | | Y | Y | Y |
| `complaints.investigate` | Acknowledge, investigate, propose CAPA, update actions | | | | | Y (commercial types) | Y | Y |
| `complaints.accept_capa` | Accept or reject the CAPA plan; confirm closure | Y | Y (own complaints) | Y (own complaints) | | | | |
| `complaints.close` | Verify and close | | | | | | Y | Y |
| `reports.build` | Create, edit, submit a report or QBR | | | | | Y | Y (own sections) | Y |
| `reports.publish` | Approve and publish to Circle K | | | | | Y | | Y |
| `reports.acknowledge` | Acknowledge a QBR; add comments and actions | Y | | Y | Y | Y | Y | Y |
| `documents.upload` | Upload a document or a new version | Y | | Y | | Y | Y | Y |
| `documents.approve` | Approve or reject a pending document | | | | | Y (commercial, artwork) | Y (all other types) | Y |
| `documents.archive` | Archive a document | | | | | Y | Y | Y |
| `documents.manage_access` | Change document visibility and access grants | | | | | | | Y (and any `org_admin` for own organisation's uploads) |
| `documents.alerts` | Subscribe to and manage own document alerts | Y | Y | Y | Y | Y | Y | Y |
| `enquiries.create` | Open an enquiry and reply | Y | Y | Y | Y | Y | Y | Y |
| `enquiries.manage` | Assign, change status, close any enquiry | | | | | Y | Y | Y |
| `users.manage` | Invite, edit, deactivate users | org_admin | org_admin | org_admin | | org_admin | org_admin | Y |
| `audit.view` | Read the audit log | | | | | | | Y |
| `settings.edit` | Thresholds, targets, reference data, announcements | | | | | | | Y |

---

# 2. Information architecture, routing and global elements

## 2.1 Site map

```
Login ─ Forgot password ─ Reset password ─ Accept invitation
│
App shell (header + left navigation + content)
├─ Home
├─ Executive Dashboard
├─ Supply Chain & Orders ─ Overview │ Orders (list, detail, new request) │ Shipments (list, detail) │ Stock │ Forecast
├─ Product Catalogue ─ Explore by Store Zone │ Products (list + detail, 7 tabs) │ Favourites │ Sample Requests
├─ Manufacturing & QC ─ Overview │ Sites (detail) │ Audits │ Batches (detail = Zeus Trace)
├─ Testing & Performance ─ Overview │ Test Matrix │ Results (detail)
├─ Regulatory & Compliance ─ Overview │ Regulation detail │ Compliance Matrix │ EPR by Country │ Updates
├─ Sustainability & PPWR ─ Overview │ Product Profile │ Initiatives
├─ Pricing & Commercial ─ Overview │ Price List │ Agreements │ Savings │ Price Notices
├─ Innovation & NPD ─ Pipeline (board, list, timeline) │ Project detail │ Submit idea
├─ Complaints & CAPA ─ Overview + list │ New complaint │ Complaint detail
├─ Reports & QBR ─ Library │ Report viewer │ Report builder
├─ Document Centre ─ Overview │ Category / family lists │ Document detail │ Alerts │ Manage Access
├─ Enquiries / Ask Zeus ─ Threads │ New enquiry │ Thread
├─ Administration ─ Users │ Audit Log │ Settings │ Reference Data
└─ Utility ─ Search results │ Notifications │ Profile │ Help │ 403 │ 404
```

## 2.2 Routing table

Client routes use React Router. All routes except the four authentication routes require a session; an unauthenticated visit redirects to `/login?next=<path>`. A route the user's role may not open renders the 403 page (it does not redirect).

| ID | Route | Page | Section (left nav highlight) | Pillar (header sub-nav highlight) | Access |
|---|---|---|---|---|---|
| NAV-R01 | `/login` | Login | – | – | Public |
| NAV-R02 | `/forgot-password` | Request password reset | – | – | Public |
| NAV-R03 | `/reset-password/:token` | Set new password | – | – | Public (valid token) |
| NAV-R04 | `/accept-invite/:token` | Accept invitation, set password | – | – | Public (valid token) |
| NAV-R05 | `/` | Home | Home | none | All |
| NAV-R06 | `/executive` | Executive Dashboard | Executive Dashboard | none | See 1.6 |
| NAV-R07 | `/supply-chain` | Supply chain overview | Supply Chain & Orders | Supply Chain | See 1.6 |
| NAV-R08 | `/supply-chain/orders` | Orders list | 〃 | Supply Chain | |
| NAV-R09 | `/supply-chain/orders/new` | New reorder request (query: `from=<orderRef>`, `sku=`, `market=`) | 〃 | Supply Chain | `orders.request` |
| NAV-R10 | `/supply-chain/orders/:ref` | Order detail | 〃 | Supply Chain | |
| NAV-R11 | `/supply-chain/shipments` | Shipments list | 〃 | Supply Chain | |
| NAV-R12 | `/supply-chain/shipments/:ref` | Shipment detail | 〃 | Supply Chain | |
| NAV-R13 | `/supply-chain/stock` | Stock by product and market | 〃 | Supply Chain | |
| NAV-R14 | `/supply-chain/forecast` | Usage and forecast | 〃 | Supply Chain | |
| NAV-R15 | `/catalogue` | Explore by Store Zone | Product Catalogue | Supply Chain | All |
| NAV-R16 | `/catalogue/products` | Product list with detail pane (first product selected) | 〃 | Supply Chain | All |
| NAV-R17 | `/catalogue/products/:sku` | Product list with `:sku` selected. Query `tab=specifications\|logistics\|pricing\|quality\|compliance\|trace\|documents` | 〃 | Supply Chain | All (`pricing` tab needs `commercial.view`) |
| NAV-R18 | `/catalogue/favourites` | Product list filtered to own favourites | 〃 | Supply Chain | All |
| NAV-R19 | `/catalogue/samples` | Sample requests list and detail drawer (`?id=`) | 〃 | Supply Chain | All (own requests; Zeus sees all) |
| NAV-R20 | `/manufacturing` | Manufacturing & QC overview | Manufacturing & QC | Quality | |
| NAV-R21 | `/manufacturing/sites/:id` | Site detail | 〃 | Quality | |
| NAV-R22 | `/manufacturing/audits` | Audit register | 〃 | Quality | |
| NAV-R23 | `/manufacturing/batches` | Batch QC records | 〃 | Quality | |
| NAV-R24 | `/manufacturing/batches/:batch` | Batch detail (Zeus Trace) | 〃 | Quality | |
| NAV-R25 | `/testing` | Testing overview | Testing & Performance | Quality | |
| NAV-R26 | `/testing/matrix` | Test matrix | 〃 | Quality | |
| NAV-R27 | `/testing/results` | Test results list; `?id=` opens result drawer | 〃 | Quality | |
| NAV-R28 | `/compliance` | Compliance overview | Regulatory & Compliance | Compliance | |
| NAV-R29 | `/compliance/regulations/:code` | Regulation detail (`ppwr`, `eudr`, `epr`, `food-contact`, `pfas-bpa`) | 〃 | Compliance | |
| NAV-R30 | `/compliance/matrix` | Product × regulation matrix | 〃 | Compliance | |
| NAV-R31 | `/compliance/epr` | EPR by country | 〃 | Compliance | |
| NAV-R32 | `/compliance/updates` | Regulatory updates; `?id=` opens update drawer | 〃 | Compliance | |
| NAV-R33 | `/sustainability` | Sustainability & Circularity | Sustainability & PPWR | Sustainability | |
| NAV-R34 | `/sustainability/products` | Product sustainability profile (full list) | 〃 | Sustainability | |
| NAV-R35 | `/sustainability/initiatives` | Packaging reduction initiatives; `?id=` opens drawer | 〃 | Sustainability | |
| NAV-R36 | `/commercial` | Pricing & Commercial overview | Pricing & Commercial | Commercial | `commercial.view` |
| NAV-R37 | `/commercial/prices` | Price list; `?sku=` opens history drawer | 〃 | Commercial | 〃 |
| NAV-R38 | `/commercial/agreements` | Agreements; `?id=` opens drawer | 〃 | Commercial | 〃 |
| NAV-R39 | `/commercial/savings` | Savings tracker | 〃 | Commercial | 〃 |
| NAV-R40 | `/commercial/notices` | Price notices; `?id=` opens drawer | 〃 | Commercial | 〃 |
| NAV-R41 | `/innovation` | NPD pipeline. Query `view=board\|list\|timeline` | Innovation & NPD | Commercial | |
| NAV-R42 | `/innovation/new` | Submit idea | 〃 | Commercial | `npd.submit` |
| NAV-R43 | `/innovation/:ref` | Project detail | 〃 | Commercial | |
| NAV-R44 | `/complaints` | Complaints overview and list | Complaints & CAPA | Quality | |
| NAV-R45 | `/complaints/new` | New complaint (query: `sku=`, `order=`, `batch=`) | 〃 | Quality | `complaints.raise` |
| NAV-R46 | `/complaints/:ref` | Complaint detail | 〃 | Quality | |
| NAV-R47 | `/reports` | Reports library | Reports & QBR | Commercial | |
| NAV-R48 | `/reports/builder` | New report (wizard); `/reports/builder/:id` edits a draft | 〃 | Commercial | `reports.build` |
| NAV-R49 | `/reports/:id` | Report viewer | 〃 | Commercial | |
| NAV-R50 | `/documents` | Document Centre overview | Document Centre | Compliance | |
| NAV-R51 | `/documents/browse` | Document list. Query `category=`, `family=`, `sku=`, `status=`, `type=`, `q=` | 〃 | Compliance | |
| NAV-R52 | `/documents/:id` | Document detail | 〃 | Compliance | By visibility |
| NAV-R53 | `/documents/alerts` | Document alerts | 〃 | Compliance | |
| NAV-R54 | `/documents/access` | Manage access | 〃 | Compliance | `documents.manage_access` |
| NAV-R55 | `/enquiries` | Enquiry threads; `/enquiries/:ref` opens a thread | Enquiries / Ask Zeus | none | |
| NAV-R56 | `/enquiries/new` | New enquiry (query: `sku=`, `order=`, `doc=`, `regulation=`, `category=`) | 〃 | none | |
| NAV-R57 | `/search` | Search results. Query `q=`, `type=` | none | none | All |
| NAV-R58 | `/notifications` | Notifications | none | none | All |
| NAV-R59 | `/profile` | Profile and preferences | none | none | All |
| NAV-R60 | `/help` | Help and contacts | none | none | All |
| NAV-R61 | `/admin/users` | Users; `/admin/users/:id` user detail | Administration | none | `users.manage` |
| NAV-R62 | `/admin/audit-log` | Audit log | 〃 | none | `audit.view` |
| NAV-R63 | `/admin/settings` | Settings | 〃 | none | `settings.edit` |
| NAV-R64 | `/admin/reference` | Reference data (markets, wholesalers, zones, sites) | 〃 | none | `settings.edit` |
| NAV-R65 | `*` | 404 Not found | none | none | All |

Routing rules:

| ID | Rule |
|---|---|
| NAV-001 | Every filter, tab, sort, page number and open drawer is reflected in the URL query string, so that any view can be bookmarked, shared and restored with the browser Back button. |
| NAV-002 | The document title is `<Page name> · Zeus 360°` (for example `Product Catalogue · Zeus 360°`). |
| NAV-003 | Breadcrumbs appear under the page title on every page deeper than a section root, for example `Supply Chain & Orders / Orders / ORD-2026-0142`. Each crumb except the last is a link. |
| NAV-004 | Section roots keep their own scroll position per session; detail pages open scrolled to top. |

## 2.3 App shell

The shell has three fixed regions. Dimensions are for the 1440 px reference layout; responsive behaviour is in 3.9.

```
┌──────────────────────────────────────────────────────────────────────────────────────────┐
│ HEADER 64 px, full width, navy gradient                                                  │
│ [Zeus logo] | [Circle K logo] | [Zeus 360° mark]  Title + pillar links   [Search] 🔔 ? CK │
├───────────────┬──────────────────────────────────────────────────────────────────────────┤
│ LEFT NAV      │ CONTENT (scrolls)                                                        │
│ 224 px        │ canvas background, 24 px padding, 12-column grid, 16 px gutters          │
│ navy          │                                                                          │
│ 15 items      │                                                                          │
└───────────────┴──────────────────────────────────────────────────────────────────────────┘
```

### 2.3.1 Header

| ID | Element | Specification |
|---|---|---|
| NAV-010 | Container | Height 64 px, fixed to the top, `z-index` above content. Background: linear gradient left to right `navy-900` → `navy-800` → `navy-700`. White text. |
| NAV-011 | Zeus Packaging logo | Far left, 24 px from the edge, logo height 36 px, white (reversed) version. Links to `/`. Real file supplied by Zeus (3.8). |
| NAV-012 | Divider | 1 px × 36 px vertical line, white at 30% opacity, 20 px margin each side. Appears between the three brand marks. |
| NAV-013 | Circle K logo | Full-colour logo on its own background, height 40 px. Not a link. Real file supplied by Circle K; used only with Circle K's written approval. |
| NAV-014 | Zeus 360° mark | Wordmark "Zeus 360°" in white italic with a gold orbit arc. Real file supplied by Zeus. Until supplied, render the text "Zeus 360°" in Inter 700 italic 22 px white with a 2 px `gold-500` arc drawn in SVG around the right half of "360°". |
| NAV-015 | Title | "Circle K Packaging Management Portal", 18 px / 24 px, weight 600, white. The customer name comes from the setting `portal.customer_name`. |
| NAV-016 | Pillar links | Under the title, 13 px, white at 85% opacity, separated by a vertical bar at 40% opacity: **Supply Chain** → `/supply-chain`, **Quality** → `/manufacturing`, **Compliance** → `/compliance`, **Sustainability** → `/sustainability`, **Commercial** → `/commercial`. The pillar of the current route (2.2) is white 100%, weight 600, with a 2 px `gold-500` underline. A pillar whose target the user may not open is not rendered (for example Commercial for `ck_ops`). |
| NAV-017 | Global search | Right-aligned, 320 px wide, 40 px high, white field, radius 8 px, search icon left. Behaviour in 2.4. |
| NAV-018 | Notifications bell | 40 × 40 px icon button. A red badge shows the unread count: 1–9 as the number, more than 9 as "9+", none when zero. Opens the notification panel (4.17). |
| NAV-019 | Help | 40 × 40 px icon button (`CircleHelp`). Opens `/help`. |
| NAV-020 | Avatar | 36 px circle, white fill, navy initials (the first letters of first and last name, for example "CK" in the deck is a placeholder). Opens a menu: user name and role (not clickable), Profile, Notifications, Administration (if permitted), Sign out. |
| NAV-021 | App launcher | The deck shows a nine-dot icon left of the Zeus logo on four slides. Phase 1 does not render it (OQ-14). The space is not reserved. |

### 2.3.2 Left navigation

| ID | Rule |
|---|---|
| NAV-030 | Width 224 px expanded, 64 px collapsed (icons only, label as tooltip). Background vertical gradient `navy-900` → `navy-950`. Fixed; scrolls independently if the viewport is shorter than the list. |
| NAV-031 | Items, in this order, with their lucide-react icon: Home (`House`), Executive Dashboard (`ChartColumn`), Supply Chain & Orders (`Truck`), Product Catalogue (`Package`), Manufacturing & QC (`Factory`), Testing & Performance (`FlaskConical`), Regulatory & Compliance (`ShieldCheck`), Sustainability & PPWR (`Leaf`), Pricing & Commercial (`Coins`), Innovation & NPD (`Lightbulb`), Complaints & CAPA (`MessageSquareWarning`), Reports & QBR (`FileChartColumn`), Document Centre (`Folder`), Enquiries / Ask Zeus (`Headset`). Then a 1 px divider (white 15%) and Administration (`UserCog`). |
| NAV-032 | Item: height 40 px, 8 px horizontal margin, radius 8 px, icon 20 px at 16 px from the left, label 14 px weight 500, text `navy-text` (#C9D6EA). Hover: background white 8%, text white. |
| NAV-033 | Active item: background `blue-500`, text white, weight 600. The active item is the section of the current route (2.2), so it stays active on sub-pages. |
| NAV-034 | An item the user may not open is not rendered. Administration is rendered only with `users.manage`, `audit.view` or `settings.edit`. |
| NAV-035 | A count badge (pill, `gold-500` background, `ink-900` text, 11 px) appears at the right of an item when the user has open work in it: Complaints & CAPA (complaints awaiting the user's action), Enquiries / Ask Zeus (threads with unread replies), Document Centre (documents pending the user's approval, Zeus approvers only), Innovation & NPD (gates awaiting the user's decision). |
| NAV-036 | A collapse control (`PanelLeftClose` / `PanelLeftOpen`, 32 px) sits at the bottom of the navigation. The collapsed state is stored per user in local storage. |
| NAV-037 | Below the collapse control, in 11 px white at 50%: the build version and the environment name when it is not production (for example "v1.0.3 · TEST"). |

## 2.4 Global search

| ID | Rule |
|---|---|
| NAV-040 | Placeholder text depends on the section: Home and default "Search products, documents, orders, or regulations…"; Catalogue "Search products, specifications or SKU…"; Sustainability and Reports "Search products, documents, or reports…"; Document Centre "Search documents, certificates or product (e.g. CK-CUP-12)…". The search always covers all types; the placeholder only changes which group is listed first. |
| NAV-041 | Keyboard shortcut `/` or `Ctrl+K` focuses the field. `Esc` clears and closes the suggestion panel. |
| NAV-042 | Typing two or more characters calls `GET /api/v1/search?q=…&limit=5` after a 250 ms pause and opens a suggestion panel under the field (width 480 px, right-aligned), grouped: Products, Documents, Orders, Regulations, Complaints, Enquiries, Reports. Each group shows at most 5 rows and a "View all (n)" link to `/search?q=…&type=…`. Groups with no results are not shown. |
| NAV-043 | Row content. Product: thumbnail, name, SKU, zone. Document: file-type icon, name, SKU, document type, status badge. Order: reference, market, status badge, requested date. Regulation: code, name, status badge. Complaint: reference, product, status. Enquiry: reference, subject, status. Report: title, period. |
| NAV-044 | Matching: case-insensitive, on word prefixes, across — product: SKU, name, description, material, application, GTIN; document: name, SKU, type, category; order: reference, PO number, wholesaler; regulation: code, name, legal reference, summary; complaint: reference, description, batch; enquiry: reference, subject; report: title. An exact SKU or reference match ranks first. |
| NAV-045 | Results respect permissions and market scope. A user never sees a result they could not open. |
| NAV-046 | `Enter` opens `/search?q=…`. Arrow keys move through suggestions; `Enter` on a suggestion opens it. |
| NAV-047 | No results: the panel shows "No results for '<q>'. Check the spelling or ask Zeus." with a link to `/enquiries/new?subject=<q>`. |
| NAV-048 | Implementation: SQLite FTS5 virtual table `search_index` if the runtime's SQLite has FTS5 (`PRAGMA compile_options`); otherwise `LIKE` queries over the same fields. The API contract is the same in both cases. |

## 2.5 Persistent filters

Four filters are global: they keep their value as the user moves between pages.

| ID | Filter | Control | Values | Default |
|---|---|---|---|---|
| NAV-050 | Market / Country | Single-select dropdown | "All Markets", then the markets in the user's scope: Ireland, Norway, Sweden, Denmark, Poland, Baltics, Other | All Markets (or the single market, if the user has only one — then the control is shown read-only) |
| NAV-051 | Product Category | Single-select dropdown | "All Packaging", then the product categories (6.2.3) | All Packaging |
| NAV-052 | Wholesaler | Single-select dropdown | "All Wholesalers", then wholesalers serving the selected market | All Wholesalers |
| NAV-053 | Date Range | Dropdown with calendar icon | Last 30 days, Last 90 days, Last 6 months, Last 12 months, Year to date, Previous year, Custom (two month pickers) | Last 12 Months |

| ID | Rule |
|---|---|
| NAV-054 | The current values live in the URL query (`market`, `category`, `wholesaler`, `range`, or `from` and `to` for custom). The default value is omitted from the URL. |
| NAV-055 | When a page that uses a global filter is opened without that parameter, the client restores the user's last value from local storage key `z360.filters.<userId>` and writes it to the URL with `replace` (no extra history entry). |
| NAV-056 | Changing Market resets Wholesaler to "All Wholesalers" if the chosen wholesaler does not serve the new market. |
| NAV-057 | A filter that has no meaning on a page is not shown there, and its stored value is kept untouched. The table below says which page shows which filter. |
| NAV-058 | When any global filter is not at its default, a "Reset filters" text button (`RotateCcw` icon) appears at the right end of the filter bar and returns all filters on that page to default. |
| NAV-059 | When a filter is active, every widget on the page shows filtered data. A widget that cannot be filtered by an active filter shows a small grey note under its title: "Not filtered by <filter>". |

| Page | Market | Category | Wholesaler | Date range | Page-specific filters |
|---|---|---|---|---|---|
| Home | Y | Y | Y | Y | – |
| Executive Dashboard | Y | Y | Y | Y | – |
| Supply Chain & Orders | Y | Y | Y | Y | Status, mode |
| Product Catalogue — zones | Y | Y | – | – | Store zone, material |
| Product Catalogue — products | Y | Y | – | – | Material, approval status, keyword |
| Manufacturing & QC | Y | Y | – | Y | Site, result |
| Testing & Performance | – | Y | – | Y | Test type, lab type, result |
| Regulatory & Compliance | Y | Y | – | – | Regulation, status |
| Sustainability & PPWR | Y | Y | – | Y | – |
| Pricing & Commercial | Y | Y | Y | Y | – |
| Innovation & NPD | – | Y | – | – | Stage, owner, benefit type |
| Complaints & CAPA | Y | Y | – | Y | Status, severity, type |
| Reports & QBR | Y | – | – | Y | Report type |
| Document Centre | Y | – | – | – | Category, family, product, type, status |
| Enquiries | – | – | – | – | Status, category, mine / all |

## 2.6 Page header pattern

Every page inside the shell starts with the same header block (deck slides 2 to 5):

| ID | Rule |
|---|---|
| NAV-060 | Left: a 48 px section icon in `blue-600` line style, the page title (24 px / 32 px, weight 700, `ink-900`) and a one-line description (14 px, `ink-700`). Home uses a greeting title without an icon. |
| NAV-061 | Right: the filter bar (labels above controls, 12 px weight 600 `ink-900`; controls 36 px high) and then page actions. Primary action is the right-most button and is filled `blue-600`; other actions are outline buttons. |
| NAV-062 | Sections with sub-pages show a tab strip under the header block (style DS-060). The first tab is the overview. |
| NAV-063 | A page footer note (info icon, 13 px, `ink-700`, on a `blue-50` band, radius 8 px) is shown when the page contains provisional seed data: "Phase 1 data: seed values from the Circle K Product & Specs workbook and the concept deck. Fields marked 'To confirm' are awaiting confirmation." The note is removed per section by the setting `seed_notice.<section>=off` once real data is loaded. |

---

# 3. Design system

## 3.1 Principles

| ID | Principle |
|---|---|
| DS-001 | **Zeus first, Circle K co-brand.** The chrome (header, navigation, buttons, links, charts) uses the Zeus palette. Circle K red appears only in the Circle K logo and in product artwork. It is never used for buttons, status or charts. |
| DS-002 | **Dense but calm.** The deck fits a full dashboard on one 1440 × 810 screen. Cards are white on a pale canvas with thin borders and soft shadows; colour is reserved for status and for the one primary action per page. |
| DS-003 | **Status is never colour alone.** Every status has an icon or a text label as well as a colour. |
| DS-004 | **One component per job.** A KPI is always a KPI tile; a status is always a status badge. Screens are built only from the components in 3.7. A new component needs a change to this document. |
| DS-005 | **Numbers are tabular.** All figures use tabular numerals and are right-aligned in tables. |

## 3.2 Brand assets found on this machine

The search covered `C:\git\sapb1\order-desk`, `C:\git\salespilot`, `C:\git\salespilot_demo`, `C:\git\product-sheet` and a file-name search of `C:\git` for logo, brand and theme files.

| Location | Finding | Used here |
|---|---|---|
| `C:\git\product-sheet\app\src\styles\tokens.css` ("PackagingOS" tokens, a Zeus Digital Team design system) | Three-colour mark: blue `#003B7C`, green `#159A31`, yellow `#F7B508`. Primary accent `#F7B508` with active `#E5A700`. Text-safe gold `#8A5A00`. Fonts: Inter (interface), Source Serif 4 (display). Spacing scale 4–64 px, radii 4–24 px. Status colours. | **Yes.** `#003B7C` is adopted as `navy-600`, `#F7B508` as `gold-500`, `#E5A700` as `gold-600`, `#8A5A00` as `gold-700`, `#159A31` as `brand-green`. Inter is adopted as the interface font. Source Serif 4 is not used (the deck has no serif). The PackagingOS canvas (warm cream) and dark teal surface are not used because the deck is navy on cool white. |
| `C:\git\product-sheet\app\public\icon.svg` | A generic ring icon in `#F7B508` on dark teal. Not a Zeus logo. | No |
| `C:\git\sapb1\order-desk` | Uses the SAP UI5 Horizon theme variables; no Zeus colours, fonts or logo. | No |
| `C:\git\salespilot`, `C:\git\salespilot_demo` | No brand assets (an APK only; no style sources). | No |
| Whole of `C:\git` | **No Zeus Packaging logo file, no Circle K logo file and no Zeus 360° mark were found.** | Logos must be supplied (3.8) |

The remaining colours were sampled from the deck images (native 1672 × 941 px): header `#082868`, sidebar `#082050`, active navigation item `#2070B8`, active tab `#1070C8`, primary button `#0058B8`, chart green `#007830`, chart blue `#3586F2`, Circle K logo red `#D01828`, zone header tints.

## 3.3 Colour tokens

Token names are the Tailwind names. Use `bg-navy-900`, `text-ink-700`, `border-line` and so on. No hex value may appear in component code.

### 3.3.1 Brand

| Token | Hex | Use |
|---|---|---|
| `navy-950` | `#061A40` | Bottom of the left navigation gradient; login page background |
| `navy-900` | `#082050` | Left navigation; left end of header gradient |
| `navy-800` | `#082868` | Header |
| `navy-700` | `#0C2F71` | Right end of header gradient; "prior year" chart line |
| `navy-600` | `#003B7C` | Zeus mark blue. Dark buttons on photographs; headings on tinted bands |
| `navy-text` | `#C9D6EA` | Inactive navigation labels on navy |
| `blue-700` | `#004C9E` | Primary button hover and pressed; visited emphasis |
| `blue-600` | `#0058B8` | **Primary action**: filled buttons, links, section icons, focus ring |
| `blue-500` | `#1070C8` | Active navigation item, active tab, selected state |
| `blue-100` | `#DCEBFA` | Selected card / row background, info tint |
| `blue-50` | `#EFF6FD` | Hover row, footer note band, table header |
| `gold-500` | `#F7B508` | **Zeus accent**: orbit arc on the 360° mark, active pillar underline, navigation count badges, favourite star (filled), highlight bar on the login page |
| `gold-600` | `#E5A700` | Gold hover |
| `gold-700` | `#8A5A00` | Gold as text on white (rare) |
| `gold-100` | `#FDF0C8` | Highlight tint |
| `brand-green` | `#159A31` | Zeus mark green. Decorative only (sustainability hero panel, illustrations). Not for text on white (3.7:1) |
| `ck-red` | `#D01828` | Circle K co-brand only: logo and product artwork. Sampled from the deck; the official value comes with Circle K's brand files (OQ-13) |

### 3.3.2 Neutrals

| Token | Hex | Use |
|---|---|---|
| `ink-900` | `#0B1730` | Titles, KPI values, table cell text |
| `ink-700` | `#33415C` | Body text, labels |
| `ink-500` | `#5B6880` | Secondary text, captions, axis labels |
| `ink-400` | `#8591A6` | Input borders, disabled text, placeholder icons (not for body text) |
| `line` | `#DDE4EE` | Card and table borders, dividers |
| `line-soft` | `#EBF0F6` | Row separators, chart grid lines |
| `surface` | `#FFFFFF` | Cards, inputs, menus |
| `canvas` | `#F4F7FB` | Page background |
| `canvas-alt` | `#EEF1F5` | Inactive tabs, neutral badge background, skeleton base |

### 3.3.3 Status

Each status has a foreground (text and icon), a tint (badge background) and a solid (chart fill, dot).

| Status | Meaning | `-fg` | `-bg` | `-solid` | Icon (lucide) |
|---|---|---|---|---|---|
| `success` | Compliant, current, delivered, passed, on target | `#0B7A33` | `#E3F5E8` | `#0B7A33` | `CircleCheck` |
| `warning` | Expiring, review required, watch, in progress at risk | `#8A5300` | `#FDF0D5` | `#F2A20C` | `TriangleAlert` |
| `danger` | Expired, action required, failed, overdue, critical | `#B91C1C` | `#FDE7E7` | `#D92D20` | `OctagonAlert` |
| `info` | New, in progress, in transit, informational | `#0A4FA3` | `#E3EEFB` | `#1070C8` | `Info` |
| `neutral` | Draft, not applicable, closed, archived | `#33415C` | `#EEF1F5` | `#8591A6` | `Circle` |
| `pending` | Awaiting approval, awaiting the other party | `#5B3FB0` | `#EEE9FB` | `#7A4BD0` | `Clock` |

Tailwind names: `text-success-fg`, `bg-success-bg`, `bg-success-solid`, and likewise for the other five.

### 3.3.4 Store-zone colours

Used for zone headers, zone chips, zone icons and the zone dot in tables. The tint is the header band; the solid is the round icon background (white icon on solid).

| Zone id | Zone | Solid | Tint | Icon (lucide) |
|---|---|---|---|---|
| `coffee` | Coffee Station | `#D92D20` | `#FBE4E4` | `Coffee` |
| `cold` | Cold Drinks / K-freeze | `#1070C8` | `#DCEBFA` | `Snowflake` |
| `food-prep` | Food Preparation | `#E8590C` | `#FDEBDD` | `ChefHat` |
| `bakery` | Bakery & Sandwiches | `#E09F00` | `#FBF2D4` | `Sandwich` |
| `salads` | Salads | `#2B9A3E` | `#E2F3E4` | `Salad` |
| `hot-food` | Hot Food Counter | `#6B46C1` | `#ECE6FA` | `ConciergeBell` |
| `takeaway` | Takeaway & Checkout | `#0058B8` | `#DCE9F8` | `ShoppingBag` |
| `food-service` | Food Service | `#0E9AD6` | `#DDF1FA` | `Utensils` |

Zone labels on the tint are always `ink-900` (contrast at least 13:1). White icons on the solids pass 3:1 for graphics except `bakery` (2.3:1): the bakery icon is drawn in `ink-900` instead of white.

### 3.3.5 Chart palette

| Token | Hex | Use |
|---|---|---|
| `chart-1` | `#2F80ED` | First series; "Actual" |
| `chart-1-light` | `#93C1F7` | "Forecast" (paired with chart-1; also given a diagonal hatch pattern) |
| `chart-2` | `#007830` | Sustainability bars; second series |
| `chart-2-light` | `#6FBF4A` | CO2e line on the sustainability trend |
| `chart-3` | `#7A4BD0` | Third series |
| `chart-4` | `#F2A20C` | Fourth series |
| `chart-5` | `#0E8F8F` | Fifth series |
| `chart-6` | `#0C2F71` | Sixth series; "Prior year" dashed line |
| `chart-grid` | `#EBF0F6` | Grid lines |
| `chart-axis` | `#5B6880` | Axis text |

Material-mix donut (deck slide 4): Paper & Board `chart-2`, Plastic `chart-1`, Compostable `chart-3`, Other `chart-4`.

### 3.3.6 Contrast check (WCAG 2.2 AA)

Ratios were calculated with the WCAG relative-luminance formula. AA needs 4.5:1 for text under 18.66 px bold / 24 px regular, 3:1 for large text and for non-text graphics and control borders.

| Foreground | Background | Ratio | Result |
|---|---|---|---|
| White `#FFFFFF` | `navy-900` `#082050` | 15.8 | Pass |
| White | `navy-800` `#082868` | 13.9 | Pass |
| `navy-text` `#C9D6EA` | `navy-900` | 10.7 | Pass |
| White | `blue-500` `#1070C8` (active nav, active tab) | 5.0 | Pass |
| White | `blue-600` `#0058B8` (primary button) | 6.8 | Pass |
| White | `blue-700` `#004C9E` | 8.3 | Pass |
| `gold-500` `#F7B508` | `navy-900` | 8.7 | Pass |
| `gold-500` | `navy-800` | 7.6 | Pass |
| `ink-900` `#0B1730` | `gold-500` (count badge) | 9.8 | Pass |
| `ink-900` | White | 17.8 | Pass |
| `ink-700` `#33415C` | White | 10.2 | Pass |
| `ink-500` `#5B6880` | White | 5.6 | Pass |
| `ink-500` | `canvas` `#F4F7FB` | 5.2 | Pass |
| `ink-400` `#8591A6` | White | 3.2 | Pass for borders and icons only; **not used for text** |
| `blue-600` (link) | White / `canvas` / `blue-50` / `blue-100` | 6.8 / 6.3 / 6.2 / 5.6 | Pass |
| `success-fg` `#0B7A33` | White / `success-bg` | 5.5 / 4.8 | Pass |
| `warning-fg` `#8A5300` | White / `warning-bg` | 6.3 / 5.6 | Pass |
| `danger-fg` `#B91C1C` | White / `danger-bg` | 6.5 / 5.5 | Pass |
| `info-fg` `#0A4FA3` | `info-bg` | 6.7 | Pass |
| `neutral-fg` `#33415C` | `neutral-bg` | 9.0 | Pass |
| `pending-fg` `#5B3FB0` | `pending-bg` | 6.4 | Pass |
| `gold-700` `#8A5A00` | White | 5.9 | Pass |
| White | `ck-red` `#D01828` | 5.5 | Pass (logo only) |
| `gold-500` | White | 1.8 | **Fail** — gold is never text or a meaningful icon on white; on white it is used only as a fill with an `ink-900` label or an `ink-400` outline |
| `brand-green` `#159A31` | White | 3.7 | Large text and graphics only |
| `chart-1` `#2F80ED` | White | 3.9 | Pass for graphics (3:1) |
| `chart-1-light`, `chart-2-light` | White | 1.9 / 2.3 | Below 3:1 — these series always carry a second cue (hatch pattern, 2 px `chart-1` / `chart-2` outline, or line markers) and direct labels |
| `line` `#DDE4EE` | White | 1.3 | Decorative separators only; input and button borders use `ink-400` (3.2) |

### 3.3.7 Tailwind configuration (normative token block)

```js
// client/tailwind.config.js — theme.extend
colors: {
  navy:  { 950:'#061A40', 900:'#082050', 800:'#082868', 700:'#0C2F71', 600:'#003B7C', text:'#C9D6EA' },
  blue:  { 700:'#004C9E', 600:'#0058B8', 500:'#1070C8', 100:'#DCEBFA', 50:'#EFF6FD' },
  gold:  { 700:'#8A5A00', 600:'#E5A700', 500:'#F7B508', 100:'#FDF0C8' },
  brand: { green:'#159A31' },
  ck:    { red:'#D01828' },
  ink:   { 900:'#0B1730', 700:'#33415C', 500:'#5B6880', 400:'#8591A6' },
  line:  { DEFAULT:'#DDE4EE', soft:'#EBF0F6' },
  surface:'#FFFFFF',
  canvas:{ DEFAULT:'#F4F7FB', alt:'#EEF1F5' },
  success:{ fg:'#0B7A33', bg:'#E3F5E8', solid:'#0B7A33' },
  warning:{ fg:'#8A5300', bg:'#FDF0D5', solid:'#F2A20C' },
  danger: { fg:'#B91C1C', bg:'#FDE7E7', solid:'#D92D20' },
  info:   { fg:'#0A4FA3', bg:'#E3EEFB', solid:'#1070C8' },
  neutral:{ fg:'#33415C', bg:'#EEF1F5', solid:'#8591A6' },
  pending:{ fg:'#5B3FB0', bg:'#EEE9FB', solid:'#7A4BD0' },
  zone: {
    coffee:{ DEFAULT:'#D92D20', tint:'#FBE4E4' },  cold:{ DEFAULT:'#1070C8', tint:'#DCEBFA' },
    prep:{ DEFAULT:'#E8590C', tint:'#FDEBDD' },    bakery:{ DEFAULT:'#E09F00', tint:'#FBF2D4' },
    salads:{ DEFAULT:'#2B9A3E', tint:'#E2F3E4' },  hot:{ DEFAULT:'#6B46C1', tint:'#ECE6FA' },
    takeaway:{ DEFAULT:'#0058B8', tint:'#DCE9F8' }, service:{ DEFAULT:'#0E9AD6', tint:'#DDF1FA' },
  },
  chart: { 1:'#2F80ED', '1l':'#93C1F7', 2:'#007830', '2l':'#6FBF4A', 3:'#7A4BD0', 4:'#F2A20C', 5:'#0E8F8F', 6:'#0C2F71', grid:'#EBF0F6', axis:'#5B6880' },
},
fontFamily: { sans: ['Inter','system-ui','-apple-system','"Segoe UI"','sans-serif'] },
borderRadius: { sm:'4px', DEFAULT:'6px', md:'8px', lg:'12px', xl:'16px', pill:'9999px' },
boxShadow: {
  card:'0 1px 2px rgba(11,23,48,0.06), 0 1px 3px rgba(11,23,48,0.04)',
  raised:'0 4px 12px rgba(11,23,48,0.10)',
  overlay:'0 12px 32px rgba(11,23,48,0.18)',
  focus:'0 0 0 2px #FFFFFF, 0 0 0 4px #0058B8',
},
screens: { md:'768px', lg:'1024px', xl:'1280px', '2xl':'1440px', '3xl':'1920px' },
```

The default Tailwind colour palette is disabled (`theme.colors` is replaced, not extended, apart from `transparent`, `current`, `white` and `black`) so that off-palette colours cannot be used by accident.

## 3.4 Typography

Font: **Inter**, self-hosted through `@fontsource-variable/inter` (no request to Google Fonts; GDPR and offline builds). Fallback stack as above. `font-feature-settings: "tnum" 1, "cv11" 1` on figures.

| Token (class) | Size / line height | Weight | Use |
|---|---|---|---|
| `text-display` | 28 px / 36 px | 700 | Login headline; report cover title |
| `text-page-title` | 24 px / 32 px | 700 | Page title |
| `text-kpi` | 28 px / 32 px | 700, tabular | KPI tile value |
| `text-kpi-sm` | 20 px / 28 px | 700, tabular | Compact KPI, donut centre value |
| `text-section` | 16 px / 24 px | 600 | Card title, section header |
| `text-subtitle` | 14 px / 20 px | 600 | Table header, form label, tab label |
| `text-body` | 14 px / 20 px | 400 | Default text, table cells |
| `text-small` | 13 px / 18 px | 400 | Descriptions, secondary cell text, helper text |
| `text-caption` | 12 px / 16 px | 400 or 500 | KPI sub-label, chart axis, badge, timestamps |
| `text-overline` | 11 px / 16 px | 600, uppercase, letter-spacing 0.06 em | Group labels in menus and drawers |

Rules: minimum text size 12 px (11 px only for overline labels and navigation badges). Titles use sentence case except product names, which keep the workbook's capitalisation ("08 OZ LID"). Numbers: thousands separator comma, decimal point (English locale); percentages one decimal place ("98.7%"); deltas with sign and unit ("+0.8pp", "-3.2%"); money as "€12.6M" above one million, otherwise "€1,234.50"; dates "15 Oct 2026"; date-times "15 Oct 2026, 14:05" in the user's time zone.

## 3.5 Spacing, radii, shadows, borders

| Token | Value | Use |
|---|---|---|
| Spacing scale | 4, 8, 12, 16, 20, 24, 32, 40, 48, 64 px (Tailwind 1, 2, 3, 4, 5, 6, 8, 10, 12, 16) | Only these steps |
| Content padding | 24 px | Around the content region |
| Grid gutter | 16 px | Between cards, both directions |
| Card padding | 16 px (20 px for cards wider than 8 columns) | |
| Radius | 4 px badges inside tables; 6 px inputs and buttons; 8 px navigation items, tabs, small tiles; 12 px cards; 16 px modals; pill for status badges and chips | |
| Border | 1 px `line` on cards, tables and tiles; 1 px `ink-400` on inputs and outline buttons | |
| Shadow | `shadow-card` on cards; `shadow-raised` on hover of clickable cards and on menus; `shadow-overlay` on modals, drawers and toasts | |
| Focus | `shadow-focus` (2 px white gap + 2 px `blue-600` ring) on every focusable element; on navy surfaces the ring is `gold-500` | |
| Motion | 150 ms ease-out for hover and focus; 200 ms for drawers and modals; no motion when `prefers-reduced-motion: reduce` | |

## 3.6 Iconography

- Library: `lucide-react`, stroke width 1.75, sizes 16 px (inline, table), 20 px (navigation, buttons), 24 px (card headers), 32–48 px (page header, shortcut tiles, KPI tiles).
- KPI and shortcut icons sit in a 48 px circle filled with the 12% tint of their colour (deck slide 1).
- Icon-only buttons always have an `aria-label` and a tooltip.
- Icon map (in addition to navigation 2.3.2, status 3.3.3 and zones 3.3.4):

| Concept | Icon | Concept | Icon |
|---|---|---|---|
| Stock availability | `PackageCheck` | Download | `Download` |
| Delivery / OTIF | `Truck` | Upload | `CloudUpload` |
| Quality acceptance | `Award` | Export | `Download` |
| Compliance coverage | `ShieldCheck` | Favourite | `Star` |
| Spend / price | `Coins` | Request sample | `PackageOpen` |
| CO2e | `Cloud` | Manage access | `Users` |
| Recycled content | `Recycle` | Alerts | `Bell` |
| Certified fibre | `Trees` | Filter reset | `RotateCcw` |
| Recyclability | `RefreshCw` | Calendar | `Calendar` |
| Target / readiness | `Target` | Search | `Search` |
| Manufacturing | `Factory` | Open detail | `ChevronRight` |
| In transit | `Ship` | External link | `ExternalLink` |
| Warehouse | `Warehouse` | Edit | `Pencil` |
| Wholesaler | `Truck` | Delete / archive | `Archive` |
| Circle K sites | `Store` | More actions | `Ellipsis` |
| Trace / barcode | `Barcode` | Comment | `MessageSquare` |
| Test | `FlaskConical` | Attachment | `Paperclip` |
| Audit | `ClipboardCheck` | History | `History` |
| Document: PDF, sheet, image, other | `FileText`, `FileSpreadsheet`, `FileImage`, `File` | Weight | `Scale` |
| Temperature | `Thermometer` | Fits | `CupSoda` |

## 3.7 Component library

All components live in `client/src/components/ui/`. Each has the states: default, hover, focus, active/pressed, disabled, and (where data-driven) loading, empty, error.

### 3.7.1 Buttons

| ID | Variant | Specification |
|---|---|---|
| DS-010 | Primary | Height 40 px (36 px in filter bars and tables), padding 0 16 px, radius 6 px, `bg-blue-600`, white text 14 px weight 600, optional 20 px leading icon. Hover `blue-700`. Disabled: `canvas-alt` background, `ink-400` text, no pointer. One per page header. |
| DS-011 | Secondary (outline) | Same size. White background, 1 px `blue-600` border, `blue-600` text and icon. Hover `blue-50`. (Deck: "Request Sample", "Upload Document".) |
| DS-012 | Tertiary (text) | No border, `blue-600` text weight 600, optional trailing `ChevronRight` 16 px. (Deck: "View full catalogue ›".) |
| DS-013 | Danger | As primary with `danger-solid` background; used only inside confirmation dialogs. |
| DS-014 | Icon button | 36 × 36 px (40 px in header), radius 6 px, icon 20 px `ink-700`; hover `canvas-alt`. |
| DS-015 | Loading | A button that started a request shows a 16 px spinner in place of its icon, keeps its width and is disabled until the request ends. |

### 3.7.2 KPI tile

Deck slides 1, 4 and 5.

| ID | Rule |
|---|---|
| DS-020 | Layout: white card, radius 12 px, padding 16 px, min-height 88 px. Left: 48 px icon circle. Right, stacked: label (`text-caption`, weight 600, `ink-900`), value (`text-kpi`), sub-label (`text-caption`, `ink-500`). |
| DS-021 | Delta: to the right of the value, 12 px weight 600, with a triangle (`▲` up, `▼` down). Colour comes from whether the movement is good, not from its direction: each metric declares `good_direction` (`up`, `down`). Good = `success-fg`, bad = `danger-fg`, zero or no comparison = `ink-500` with "–". Example: Annual Spend "▼ -3.2%" is green because down is good. |
| DS-022 | Target line: sub-label "Target ≥ 98.0%". If the value misses the target, the value takes `danger-fg` and a `TriangleAlert` 16 px appears after it with tooltip "Below target". |
| DS-023 | Optional sparkline (Executive Dashboard): 12 points, 64 × 24 px, `chart-1` line 1.5 px, right-aligned under the delta. Hidden from assistive technology; the tile's accessible name includes the trend in words ("up 0.8 points on prior year"). |
| DS-024 | Clickable tiles (those with a target page) show `shadow-raised` on hover and are links (`<a>`), not buttons. |
| DS-025 | Tinted variant (Document Centre "Action Required"): background is the status tint and the icon uses the status colour. |
| DS-026 | States: loading — skeleton blocks for icon, value and label; error — "–" as value and a `TriangleAlert` with tooltip "Could not load"; no data for the filter — value "–", sub-label "No data for this selection". |
| DS-027 | Tiles in a row share the width equally: 6 per row at ≥ 1280 px, 3 per row at 768–1279 px, 2 per row below 768 px. |

### 3.7.3 Card and section header

| ID | Rule |
|---|---|
| DS-030 | Card: `bg-surface`, 1 px `line` border, radius 12 px, `shadow-card`, padding 16 px. Cards never nest more than one level (a card may contain tiles, not cards). |
| DS-031 | Section header (top of a card): title `text-section` left; optional count in brackets in `danger-fg` when it counts open actions ("Alerts & Actions (3)"); optional tertiary link right ("View all", "View full catalogue ›"). 12 px gap below. |
| DS-032 | Section header may carry controls on the right (selector, segmented toggle). They are 32 px high. |
| DS-033 | Shortcut tile (Home row 2): white card 96 px high, centred 32 px icon in its own colour over a two-line label, weight 600, 14 px. Hover: `shadow-raised` and `blue-600` label. |
| DS-034 | Check list row (deck "Product Performance", "Regulatory Compliance"): 20 px `CircleCheck` in `success-solid` (or the status icon), text 14 px, optional right-aligned qualifier in `ink-500`. Row height 28 px. |

### 3.7.4 Filter bar and form controls

| ID | Rule |
|---|---|
| DS-040 | Filter bar: a row of labelled controls, 16 px apart, label above control (`text-caption` weight 600). Wraps to a second row when space is short; never scrolls horizontally. |
| DS-041 | Select: 36 px high (40 px in forms), white, 1 px `ink-400`, radius 6 px, 14 px text, `ChevronDown` right. The menu is a listbox with type-ahead; maximum height 320 px; selected option has a `Check` and `blue-50` background. |
| DS-042 | Text input and search input: same box; search has a leading `Search` icon and a clear (`X`) button when not empty. |
| DS-043 | Date range: select-style trigger with `Calendar` icon; "Custom" opens two month pickers in a popover with Apply and Cancel. |
| DS-044 | Checkbox, radio, switch: 20 px, `blue-600` when on. Label to the right, 14 px. |
| DS-045 | Text area: min 96 px, grows to 240 px, counter bottom right when a maximum length applies. |
| DS-046 | File drop zone: dashed 1 px `ink-400` border, radius 12 px, `CloudUpload` icon, "Drag files here or browse", accepted types and size limit in `text-caption`. Shows a row per file with name, size, progress bar, remove button and any error. |
| DS-047 | Form layout: labels above fields; required fields marked with "(required)" in the label, not with an asterisk alone; helper text below in `text-small` `ink-500`; error text below in `danger-fg` with `OctagonAlert`, and the field border becomes `danger-solid`. Errors are announced (`aria-describedby`, `role="alert"`). Validation runs on blur and on submit; the first invalid field is focused on submit. |
| DS-048 | Segmented toggle (view switch: board / list / timeline): 32 px high, `canvas-alt` track, selected segment white with `shadow-card`. |
| DS-049 | Chip (active filter, tag): pill, 24 px high, `blue-100` background, `ink-900` text 12 px, optional remove `X`. |

### 3.7.5 Tabs

| ID | Rule |
|---|---|
| DS-060 | Page tabs (deck slide 3): a row of pill-rectangles 40 px high, radius 8 px, 4 px apart. Active: `bg-blue-500`, white text weight 600. Inactive: `canvas-alt`, `ink-900` text; hover `blue-100`. Implemented as `role="tablist"` with arrow-key navigation; the active tab is in the URL. |
| DS-061 | When tabs do not fit, they scroll horizontally with fade edges; they never wrap. |

### 3.7.6 Data table

| ID | Rule |
|---|---|
| DS-070 | Header row: 36 px, `text-subtitle` 12 px weight 600 `ink-900`, `blue-50` background (plain white inside small dashboard cards), bottom border `line`. Body rows 40 px (32 px "compact" inside dashboard cards), 14 px, separator `line-soft`. Hover row `blue-50`. |
| DS-071 | Alignment: text left, numbers and money right, status and icons centre. SKU cells weight 600. |
| DS-072 | Sorting: sortable headers show `ChevronsUpDown` on hover, `ChevronUp` / `ChevronDown` when sorted. One sort column at a time. Sort is server-side for paged tables. |
| DS-073 | Paging: full-page tables show a footer with "1–25 of 412", page size (25, 50, 100) and previous / next. Dashboard tables show a fixed number of rows and a "View all" link, no paging. |
| DS-074 | Row actions: a trailing column with one icon button (download) or an `Ellipsis` menu. A row that opens a detail page is clickable as a whole and has a visible link on its first cell for keyboard users. |
| DS-075 | Thumbnail column: 28 px product image, radius 4 px. |
| DS-076 | Column chooser and CSV export (`Download` icon, "Export") sit above the table on the right for full-page tables. Export applies the current filters and sort and all pages. |
| DS-077 | Loading: 5 skeleton rows. Empty: an empty state (DS-110) inside the table body. Error: an error state (DS-112) with Retry. |
| DS-078 | Below 1024 px a table keeps its first column fixed and scrolls horizontally inside its card. Below 768 px the tables listed in 3.9 switch to stacked cards. |
| DS-079 | Tables use real `<table>` markup with `<th scope>`; sorted column has `aria-sort`. |

### 3.7.7 Status badge

| ID | Rule |
|---|---|
| DS-080 | Pill, 24 px high, padding 0 10 px, 12 px weight 600, status `-fg` text on status `-bg`, with a leading 14 px status icon or an 8 px dot. (Deck: "Review required" with orange dot; "Delivered" with green check.) |
| DS-081 | Inline variant for tables (deck slide 5 "Current"): icon 16 px + plain text in `ink-900`, no pill. |
| DS-082 | One status vocabulary per entity, defined in section 5. The mapping from status to colour is in one client module (`statusStyles.ts`); no screen picks its own colour. |
| DS-083 | "New" marker (deck slide 5): pill 20 px, `danger-solid` background, white 11 px weight 600. Used only for items published in the last 14 days that the user has not opened. |

### 3.7.8 Document card and document row

| ID | Rule |
|---|---|
| DS-090 | Document tile (deck slide 3 "Key Documents & Information"): white card 72 px high, radius 12 px; left 32 px icon in the type's colour; title 14 px weight 600; status badge below; `ChevronRight` right. The whole tile is a link. |
| DS-091 | Download row (deck slides 1 and 4): 36 px row; 20 px type icon; name 14 px; trailing `Download` icon button. Clicking the name opens the document detail; clicking the icon downloads the current version. |
| DS-092 | File-type icon: PDF `FileText` in `danger-solid`; spreadsheet `FileSpreadsheet` in `success-solid`; image `FileImage` in `pending-solid`; other `File` in `ink-500`. A two- or three-letter label ("PDF", "XLS") is included as visually hidden text. |

### 3.7.9 Charts

Built with Recharts. One wrapper component per chart type so that styles are set once.

| ID | Rule |
|---|---|
| DS-100 | Common: font Inter 12 px `chart-axis`; horizontal grid lines only, `chart-grid`, 1 px; no chart border; axis lines hidden, ticks hidden; legend above the plot, left-aligned after the title, 12 px, with 12 × 8 px swatches; animation 300 ms, off with reduced motion. |
| DS-101 | Tooltip: white, 1 px `line`, radius 8 px, `shadow-raised`; title is the category (month) in weight 600; one row per series with swatch, name and right-aligned value with unit. Tooltips also open on keyboard focus of a data point. |
| DS-102 | Bar: radius 2 px on top corners; bar gap 2 px, category gap 24%; maximum bar width 32 px. Grouped bars for actual against forecast. |
| DS-103 | Line: 2 px, round joins, 4 px point markers shown at every point when there are 12 or fewer points; dashed (`6 4`) for comparison series such as prior year. |
| DS-104 | Donut: outer radius 100%, inner radius 62%, 2 px white gap between segments; centre shows value (`text-kpi-sm`), unit and label; legend to the right as a table: swatch, name, right-aligned percentage. |
| DS-105 | Progress ring (deck "Sustainability Progress"): 120 px, 12 px stroke, track `line-soft`, value `chart-2`; centre value and label. |
| DS-106 | Stacked status bar (deck "Document Status by Category"): 20 px high, radius 4 px, segments `success-solid`, `warning-solid`, `danger-solid`; the percentage of the first segment in white weight 600 inside the bar; legend right. |
| DS-107 | Dual axis is allowed only where the deck uses it (sustainability trend). Each axis is titled with its unit and coloured like its series. |
| DS-108 | Every chart has: a title, a text summary for screen readers (`aria-label` on the figure, for example "Packaging weight fell from 1,880 to 1,610 tonnes between January and December"), and a "View as table" toggle (`Table` icon, top right) that replaces the plot with the same data as a table. |
| DS-109 | Chart states: loading — grey skeleton block of the chart's height; empty — "No data for this selection" centred with the `ChartNoAxesColumn` icon; error — error state with Retry. |

### 3.7.10 Empty, loading and error states

| ID | State | Specification |
|---|---|---|
| DS-110 | Empty (no data yet) | Centred in the container: 40 px icon in `ink-400`, title 16 px weight 600 ("No complaints yet"), one sentence 14 px `ink-500` ("Complaints you raise will appear here."), and the primary action if the user may take it ("Raise a complaint"). |
| DS-111 | Empty (filters) | Title "No results for these filters", sentence naming the active filters, and a "Reset filters" button. |
| DS-112 | Error | 40 px `TriangleAlert` in `danger-solid`, title "This could not be loaded", the request reference (`X-Request-Id`) in `text-caption`, a "Retry" button. Never shows a stack trace or raw server text. |
| DS-113 | Loading | Skeletons that match the final layout (pulse animation 1.2 s; static when reduced motion). A spinner is used only inside buttons and for whole-page first load. Content that loads in under 200 ms shows no skeleton. |
| DS-114 | No permission (inside a page) | The widget is not rendered. A whole page the user may not open renders the 403 page: lock icon, "You do not have access to this page", the user's role, and "Ask your administrator" with the organisation admin's name. |
| DS-115 | "To confirm" | A field with no value renders the text "To confirm" in `ink-500` (deck slide 3), never an empty cell, a dash or "null". A dash "–" is used only where a value is not applicable (for example expiry date of a document that does not expire). |
| DS-116 | Offline / server unreachable | A full-width banner under the header, `warning-bg`: "Connection lost. Trying again…" It disappears when a request succeeds. Forms keep their content. |

### 3.7.11 Modals, drawers, toasts, menus

| ID | Component | Specification |
|---|---|---|
| DS-120 | Modal | Centred, widths 480 px (confirm), 640 px (form), 880 px (wide form). Radius 16 px, `shadow-overlay`, scrim `navy-950` at 50%. Header: title 18 px weight 600 and close icon. Footer: actions right-aligned, primary right-most, Cancel as tertiary. Focus is trapped; `Esc` and scrim click close it unless the form has unsaved changes, in which case a confirm appears. Focus returns to the trigger on close. |
| DS-121 | Drawer | Slides from the right, widths 480 px or 640 px, full height under the header. Used for quick detail (price history, update detail, sample request) so the list stays in view. Open state is in the URL (`?id=`). Same focus rules as modals. |
| DS-122 | Confirmation | Any destructive or irreversible action (cancel order, archive document, deactivate user, close complaint) needs a confirm modal that names the object ("Archive 'Declaration of Compliance (DoC)' v2.1?") and, where a reason is recorded, a required reason field. |
| DS-123 | Toast | Bottom right, 360 px, radius 8 px, `shadow-overlay`, left border 4 px in the status colour, icon, message, optional action link ("View"), close button. Success toasts close after 5 s; error toasts stay until closed. Maximum 3 stacked. `role="status"` (success, info) or `role="alert"` (error). |
| DS-124 | Menu / popover | White, 1 px `line`, radius 8 px, `shadow-raised`, items 36 px, icons 16 px. Arrow-key navigation, `Esc` closes. |
| DS-125 | Tooltip | `ink-900` background, white 12 px, radius 4 px, 300 ms delay, appears on hover and focus. Never the only way to read essential information. |
| DS-126 | Timeline | Vertical list of events: 12 px dot in status colour joined by a 2 px `line` rule; title weight 600, actor and time in `text-caption`, optional body. Used for order, shipment, complaint, document and NPD history. |
| DS-127 | Stepper (stage tracker) | Horizontal row of numbered circles 28 px joined by 2 px lines. Done: `success-solid` with a check. Current: `blue-600` with the number, label weight 600. To do: white with `ink-400` border. Below 768 px it becomes vertical. |
| DS-128 | Thread message | Bubble-less layout: 32 px avatar, name, organisation badge ("Zeus" in `blue-100`, "Circle K" in `neutral-bg`), time, body, attachments as download rows. System events ("Status changed to Resolved") are centred `text-caption` lines. |
| DS-129 | Pipeline graphic (deck "Supply Chain Overview") | Five 56 px icon circles in `blue-100` joined by arrows, each with a 16 px status dot bottom right, label weight 600 and count in brackets below. Each node is a link. |

## 3.8 Logos and imagery

| ID | Rule |
|---|---|
| DS-140 | **No trademark artwork is created by the build team.** The following files are supplied by their owners and placed in `client/public/brand/`: `zeus-packaging-white.svg` (reversed, for navy), `zeus-packaging-colour.svg` (for white, used on login, reports and e-mails), `zeus-360-white.svg`, `zeus-360-colour.svg`, `circle-k.svg`, and `favicon` files in the Zeus 360° mark. |
| DS-141 | Until the files arrive the build uses text placeholders: "Zeus Packaging" (Inter 700, white), "CIRCLE K" in a neutral outlined box (no red, no device), and the text mark in NAV-014. The placeholders must be replaced before any Circle K user sees the portal (go-live checklist item). |
| DS-142 | Clear space around each logo: at least half the logo's height. Logos are never recoloured, stretched, rotated or placed on photographs. The Circle K logo keeps its own background. |
| DS-143 | Placement: header (2.3.1); login page (Zeus Packaging colour logo and Zeus 360° mark on the left panel, "Circle K" logo small under the form with the line "Packaging Management Portal for Circle K"); report covers and PDF exports (Zeus logo top left, Circle K logo top right, Zeus 360° mark in the footer); e-mails (Zeus 360° mark in the header only). |
| DS-144 | Product images: supplied by Zeus as square PNG or WebP on a transparent or white background, at least 600 × 600 px, named `<sku>.webp`. Images that show Circle K branding on the product need Circle K's approval. Missing image: a line-drawn silhouette for the product's category in `ink-400` on `canvas-alt` (one silhouette per category in 6.2.3, drawn by the build team as generic shapes with no branding). |
| DS-145 | Store-zone illustration (deck slide 2): a commissioned illustration or photograph supplied by Zeus Marketing (`store-zones.webp`, 1200 × 960 px). Until supplied, the build uses a schematic floor plan drawn in SVG with eight labelled areas in the zone colours. Hotspot positions are data (`zones.hotspot_x`, `zones.hotspot_y`, as percentages), so the image can change without code. |
| DS-146 | Europe map (deck slide 1): a simplified SVG of Europe with one path per country, held in the repository (`client/src/assets/europe.svg`, public-domain Natural Earth outlines). No map tiles and no third-party map service. |
| DS-147 | The sustainability goal panel (deck slide 4) uses a forest photograph supplied or licensed by Zeus; fallback is a `navy-600` to `brand-green` gradient. |

## 3.9 Layout grid and breakpoints

The portal is designed desktop-first at 1440 px. Tablet is fully supported. Mobile is usable for reading and for the short forms listed below.

| Breakpoint | Width | Navigation | Header | Content grid |
|---|---|---|---|---|
| Wide | ≥ 1920 px | Expanded 224 px | Full | 12 columns, content max-width 1680 px, centred |
| **Desktop (reference)** | 1440–1919 px | Expanded 224 px | Full | 12 columns, 16 px gutters, 24 px padding |
| Small desktop | 1280–1439 px | Expanded 224 px | Title 16 px; search 240 px | 12 columns |
| Tablet landscape | 1024–1279 px | Collapsed 64 px (user can expand as an overlay) | Pillar links hidden; search 240 px | 12 columns; widgets of 3 or 4 columns become 6 |
| Tablet portrait | 768–1023 px | Hidden; opened by a `Menu` button at the left of the header as a 280 px overlay drawer | Circle K logo and Zeus 360° mark stay; title hidden; search collapses to an icon that expands over the header | 6 columns; widgets become 6 or 3 |
| Mobile | < 768 px | As tablet portrait | Zeus logo, Zeus 360° mark, search icon, bell, avatar. Circle K logo moves into the navigation drawer header | 1 column; 16 px padding |

| ID | Rule |
|---|---|
| DS-150 | Each screen specification gives widget widths in columns of 12 for desktop. Unless a screen says otherwise: at tablet landscape 3- and 4-column widgets become 6; at tablet portrait every widget is 6 (full) except KPI tiles (3 per row); at mobile everything is full width in the order listed. |
| DS-151 | Mobile behaviour of tables: Orders, Shipments, Complaints, Enquiries, Documents, Notifications and Sample Requests switch to stacked cards (title line, two detail lines, status badge). All other tables scroll horizontally with the first column fixed. |
| DS-152 | Mobile-complete tasks (must be fully usable at 360 px width): sign in, read Home, search, open a product and its documents, download a document, raise a complaint with photographs from the camera, open and reply to an enquiry, read notifications, check an order's status. |
| DS-153 | Not optimised for mobile in phase 1 (usable by horizontal scrolling, with a banner "Best viewed on a larger screen"): Executive Dashboard, compliance matrix, test matrix, report builder, NPD board, Administration. |
| DS-154 | Touch targets are at least 44 × 44 px at tablet and mobile widths (controls grow from 36 px to 44 px). |
| DS-155 | The filter bar at tablet portrait and mobile collapses into a "Filters (n)" button that opens a bottom sheet with the same controls and Apply / Reset. |
| DS-156 | Print: every page prints without the header and navigation, on A4 landscape, cards unbroken across pages, charts at full width, link URLs not expanded. Report viewer and catalogue export have dedicated print layouts (4.13.2, CAT-062). |

## 3.10 Accessibility

Target: WCAG 2.2 level AA.

| ID | Requirement |
|---|---|
| DS-160 | Colour contrast as checked in 3.3.6. New colour pairs must be checked before use. |
| DS-161 | Everything works with the keyboard alone. Focus order follows reading order. Focus is always visible (`shadow-focus`), is not hidden behind the sticky header (scroll-padding-top 80 px), and focus targets are at least 24 × 24 px. |
| DS-162 | A "Skip to content" link is the first focusable element. Landmarks: `header`, `nav` (labelled "Main"), `main`, and `aside` for drawers. One `h1` per page (the page title); card titles are `h2`; sub-titles `h3`. |
| DS-163 | Images of products have `alt` text equal to the product name. Decorative icons are `aria-hidden`. Logos have `alt` "Zeus Packaging", "Circle K", "Zeus 360". |
| DS-164 | Status changes and toasts are announced through live regions. Loading regions set `aria-busy`. |
| DS-165 | Forms: every field has a programmatic label; errors are identified in text; required fields are stated in text; inputs use `autocomplete` values on login and profile. Authentication does not rely on a cognitive test: password managers and paste are allowed. |
| DS-166 | Charts have a text alternative and a data-table view (DS-108). Maps have the same data in the adjacent table. |
| DS-167 | Drag-and-drop is never the only way to act. Moving an NPD card between stages is also a "Move to…" menu action; reordering uses buttons. |
| DS-168 | Text can be zoomed to 200% and reflowed to 320 px width without loss of content (tables may scroll). No text is in images except logos and product art. |
| DS-169 | Session timeout warns two minutes before expiry with a modal that lets the user stay signed in. |
| DS-170 | The language of the page is set (`lang="en-GB"`). Automated checks (`axe-core` in the test suite) run on every page and must report no serious or critical issues; a manual keyboard and screen-reader pass (NVDA with Chrome) is part of acceptance for each section. |

---

# 4. Screen specifications

Conventions for this section:

- **Grid** gives the widget's width in columns of 12 at desktop and its row. "R2 · 4" means row 2, 4 columns wide. Rows are separated by the 16 px gutter.
- **Sample values** are the phase 1 seed values. "(D)" = from the deck. "(P)" = provisional, invented for the seed.
- Every widget follows the loading, empty and error states of 3.7.10 unless a different text is given.
- Every list page has: paging, sorting, CSV export (if the role has X), and URL-held state (NAV-001).
- "Global filters" refers to 2.5.

## 4.1 Login and account access

Route `/login`. Public.

**Layout.** Two panels, full viewport height. Left panel (7 of 12 columns): `navy-900` to `navy-950` gradient, Zeus Packaging logo (white) top left, centred Zeus 360° mark at 64 px height, headline "Circle K Packaging Management Portal" (`text-display`, white), sub-line "Supply chain, quality, compliance, sustainability and commercial data in one place." (16 px, `navy-text`), a 4 px × 64 px `gold-500` bar above the headline. Right panel (5 of 12 columns): white, form centred, maximum width 360 px. Below 1024 px the left panel becomes a 160 px band above the form.

| ID | Element | Specification |
|---|---|---|
| AUTH-010 | Title | "Sign in" (`text-page-title`), sub-line "Use your Zeus 360° account." |
| AUTH-011 | E-mail | Text input, `type=email`, `autocomplete=username`, required, trimmed, lower-cased on submit. |
| AUTH-012 | Password | Password input with show / hide toggle (`Eye`, `EyeOff`), `autocomplete=current-password`, required. |
| AUTH-013 | Sign in button | Primary, full width. On submit calls `POST /api/v1/auth/login`. |
| AUTH-014 | Forgot password link | Tertiary, under the button → `/forgot-password`. |
| AUTH-015 | Footer | Circle K logo (24 px high) with "Provided by Zeus Packaging for Circle K", then links "Privacy notice" and "Terms of use" (static pages served from `/legal/privacy` and `/legal/terms`; text supplied by Zeus Legal, OQ-20), and "Need access? Contact your Zeus account manager" with a `mailto:` from setting `portal.support_email`. |
| AUTH-016 | Error: wrong credentials | Inline alert above the form: "The e-mail address or password is not correct." The same message is used for unknown e-mail, wrong password and deactivated account. Password field is cleared and focused. |
| AUTH-017 | Error: locked | After 5 failed attempts in 15 minutes the account is locked for 15 minutes: "Too many attempts. Try again in 15 minutes or reset your password." |
| AUTH-018 | Success | The client stores the access token in memory, loads `GET /api/v1/auth/me` (user, role, permissions, market scope, preferences) and navigates to `next` if present and same-origin, otherwise `/`. If `must_change_password` is set, it navigates to `/profile?tab=security&force=1` and blocks other routes until the password is changed. |
| AUTH-019 | Forgot password | `/forgot-password`: e-mail field and "Send reset link". Always answers "If an account exists for that address, a reset link has been sent." The link is valid for 60 minutes and for one use. |
| AUTH-020 | Reset password | `/reset-password/:token`: new password and confirm. Policy: at least 12 characters, not one of the 10,000 most common passwords, not containing the e-mail local part. A strength hint is shown as text. Invalid or expired token: "This link has expired. Request a new one." with a link. Success signs the user out of all sessions and returns to `/login` with a success toast. |
| AUTH-021 | Accept invitation | `/accept-invite/:token`: shows the invited name, e-mail (read-only), organisation and role; fields for password and confirm; checkbox "I accept the terms of use and privacy notice" (required). Valid for 7 days. Success signs the user in. |
| AUTH-022 | Sessions | Access token (JWT, 15 minutes) kept in memory only. Refresh token (opaque, 7 days, rotating) in an `HttpOnly; Secure; SameSite=Strict` cookie scoped to `/api/v1/auth`. The client refreshes silently on 401 once per request. Idle timeout: 60 minutes without a request ends the session (warning modal at 58 minutes, DS-169). Sign out revokes the refresh token. |
| AUTH-023 | Registration | No self-registration. Accounts are created only by invitation (4.19.1). |

## 4.2 Home dashboard

Route `/`. Deck slide 1. Purpose: one screen that answers "is the packaging programme healthy, and what needs my attention?".

**Header block.** Title "Welcome to the Circle K – Zeus 360° Dashboard"; description "A complete view of your packaging programme across all markets". When a market filter is active the description reads "…across <market name>". Right: the four global filters. No page actions.

| ID | Widget | Grid | Content and sample values | Interactions |
|---|---|---|---|---|
| HOME-001 | KPI row (6 tiles, DS-020) | R1 · 2 each | 1. **Stock Availability** 98.7% ▲ +0.8pp, "Target ≥ 98.0%" (D). 2. **Delivery Performance (OTIF)** 99.2% ▲ +0.5pp, "Target ≥ 98.5%" (D). 3. **Quality Acceptance** 99.8% ▲ +0.2pp, "Target ≥ 99.5%" (D). 4. **Compliance Coverage** 100%, "All required documents" (D). 5. **Annual Spend** €12.6M ▼ -3.2%, "vs. prior year" (D) — needs `commercial.view`. 6. **Packaging CO2e** -7.5% (D), sub-label "vs. prior year" (added; the deck tile has none). | Tiles link to: `/supply-chain/stock`, `/supply-chain/orders`, `/manufacturing`, `/compliance`, `/commercial`, `/sustainability`. Without `commercial.view` the row has 5 tiles of equal width. |
| HOME-002 | Shortcut tiles (8, DS-033) | R2 · 1.5 each (8 equal tiles across 12 columns) | Product Catalogue; Supply Chain & Tracking; Manufacturing QC & Audits; Testing & Performance; Regulatory & Compliance; Sustainability & PPWR; Pricing & Savings; Innovation & NPD (D). Icons from 2.3.2, each in its pillar colour: `blue-600` (catalogue, supply chain, manufacturing, testing, regulatory), `success-solid` (sustainability), `warning-solid` (pricing, innovation). | Links to the section roots. Tiles for sections the user may not open are not rendered; the rest share the width. |
| HOME-003 | Supply Chain Overview (pipeline, DS-129) | R3 · 4 | Five nodes: **Manufacturing** (3 sites) → **In Transit** (12 shipments) → **Zeus Warehouses** (2 locations) → **Wholesalers** (8 partners) → **Circle K Sites** (2,450 sites) (D). Status dot per node: green when the stage has no open alert; amber for a warning-level alert; red for a danger-level alert. All green in the seed. | Nodes link to `/manufacturing`, `/supply-chain/shipments?status=in_transit`, `/supply-chain/stock`, `/supply-chain/orders`, `/supply-chain/stock?view=market`. Tooltip on a non-green dot names the alert. |
| HOME-004 | Stock by Market | R3 · 5 | Left: Europe map (DS-146), markets shaded in five steps of blue (`blue-100` to `navy-600`) by stock cases; non-market countries `canvas-alt`. Right: table, columns Market (flag icon + name) and Stock (Cases): Ireland 24,560; Norway 18,320; Sweden 31,450; Denmark 12,980; Poland 28,410; Baltics 8,760; Other 15,230 (D). | Hovering a country or a row highlights both. Clicking either sets the Market filter to that market. "Other" has no map area. Flags are small SVGs bundled with the build; they are decorative and the market name is always present. |
| HOME-005 | Alerts & Actions (n) | R3 · 3 | Title with open count in `danger-fg`: "Alerts & Actions (3)". "View all" → `/notifications?tab=alerts`. Up to 3 rows, most severe first, then newest. Row: 32 px status icon on status tint, title weight 600, detail line `ink-500`, `ChevronRight`. Seed (D): (danger) "Projected low stock – 12oz Cups (IE)" / "6 days cover – Replenishment recommended" → `/supply-chain/stock?market=IE&sku=CK-CUP-12`; (warning) "Regulatory update – PPWR" / "New guidance published – Review impacts" → `/compliance/updates?id=1`; (info) "Certificate expiry" / "FSC Chain of Custody – Expires in 45 days" → the document. | Row click opens the alert's link. Empty: `CircleCheck` in `success-solid`, "No open alerts". Alerts are programme-level (table `alerts`, 6.1); the count badge on the header bell counts personal notifications, which is a different number (4.17). |
| HOME-006 | Product Performance – Hot Beverage Cups (Example) | R4 · 4 | Left: product image of the 12oz DW cup (120 px). Right: check list (DS-034) (D): "Heat retention: 70.8°C at 20 min"; "External temp: 56.4°C at 5 min"; "Lid retention force: 46 N"; "Leakage (static & dynamic): Pass"; "Cup strength (compression): Pass". Link "View full test report ›". Data: the latest result per test type for the featured product family (setting `home.featured_family`, default `coffee-cups-lids`). A failed test shows the danger icon. | Link → `/testing?family=coffee-cups-lids`. |
| HOME-007 | Sustainability Progress | R4 · 4 | Left: progress ring (DS-105) with centre "-7.5%" and label "Packaging CO2e". The ring fills to (achieved reduction ÷ target reduction); with the 10% goal the seed ring is 75% full. Right: four rows, icon + value weight 700 + label: "-132 tonnes Material reduction"; "+18% Recycled content"; "100% FSC/PEFC certified fibre"; "93% Recyclability (by weight)"; caption "vs. prior year" (D). | Card title links to `/sustainability`. |
| HOME-008 | Regulatory Compliance | R4 · 4 | Check list, status + reference right (D): "PPWR – Compliant" (EU 2025/40); "EUDR – Compliant" (where applicable); "EPR – Registered & reporting" (all markets); "Food-contact – Compliant" (EC 1935/2004); "PFAS / BPA – Compliant" (EU 2024/3190). Link "View compliance centre ›" → `/compliance`. Each row's icon follows the regulation's status (5.10). | Row click → `/compliance/regulations/<code>`. |
| HOME-009 | Product Catalogue – Quick View | R5 · 4 | Compact table, 4 rows: products flagged `featured`, ordered by `featured_sort`. Columns: (thumbnail), SKU, Description, Size, Material, Case Qty, Pallet, CBM, Price. Seed (D): CK-CUP-08, Circle K Hot Cup 8oz, 8oz (237 ml), Paper (DW), 1,000, 48, 1.12; CK-CUP-12, Circle K Hot Cup 12oz, 12oz (355 ml), Paper (DW), 1,000, 40, 1.16; CK-LID-12, Lid – Black (12oz), 12oz, PET, 1,000, 72, 0.89; CK-SLV-12, Cup Sleeve, 12oz, Paper, 1,000, 150, 0.62. Price: the deck shows "€xx.xx"; the build shows the agreed price, or "To confirm" when none is set (seed: none). The Price column is not rendered without `commercial.view`. Link "View full catalogue ›" → `/catalogue`. | Row click → `/catalogue/products/<sku>`. CK-LID-12 and CK-SLV-12 are not among the catalogue zone tiles (OQ-03). |
| HOME-010 | Usage & Forecast | R5 · 4 | Grouped bar + line chart, months of the date range on X, units on Y (0 to 2.0M, ticks every 0.5M, formatted "1.5M"). Series: **Actual Usage** bars `chart-1`; **Forecast** bars `chart-1-light` hatched; **Prior Year** dashed line `chart-6`. Seed values in 6.3.6 (read from the deck chart). Unit: individual packaging units. | Tooltip per month with the three values and "Actual vs forecast: +2.1%". "View as table" (DS-108). Title links to `/supply-chain/forecast`. |
| HOME-011 | Key Documents & Reports | R5 · 4 | Five download rows (DS-091) (D): "Product Specifications (PDF)"; "Test Reports – Cups & Lids"; "Declarations of Compliance (DoC)"; "PPWR / EPR Reporting Data"; "Sustainability Report (Q3)". Each row is a pinned document or document collection (table `pinned_items`, maintained by `zeus_am`). Link "View document centre ›" → `/documents`. | Name click: document detail, or `/documents/browse` with the collection's filter when the pin is a collection. Download icon: downloads the document; for a collection, a ZIP of the current versions (maximum 50 files or 200 MB; above that the icon is replaced by `ChevronRight`). |

| ID | Rule |
|---|---|
| HOME-020 | All widgets respond to the global filters where their data has the dimension. HOME-006, HOME-008 and HOME-011 are not filtered by wholesaler or date range and show the note in NAV-059 when those filters are active. |
| HOME-021 | The page loads with one request for the KPI row and one per card (`GET /api/v1/home/…`, 6.5), in parallel; each card shows its own skeleton and its own error. One failed card never blanks the page. |
| HOME-022 | An announcement banner can be shown above the KPI row (`info-bg`, dismissible per user): text and optional link from setting `portal.announcement`. Empty by default. |
| HOME-023 | Role variations: `ck_ops` with one market sees the market fixed and the map zoomed to that market's country; `zeus_*` users see an additional 12-column "My work" strip above row 1, with counts linking to filtered lists: documents pending my approval, enquiries awaiting Zeus, complaints awaiting Zeus action, sample requests to process, reorder requests to confirm. Counts of zero are shown as "0" in `ink-500`. |
| HOME-024 | Improvements over the deck: tiles and rows are links; the CO2e tile gains a sub-label; the price column obeys permissions; alerts are ordered by severity; the chart has a table view. The layout, order and wording of the deck are otherwise kept. |

## 4.3 Executive Dashboard

Route `/executive`. Not in the deck; designed here. Purpose: a board-level scorecard for the Circle K sponsor and the Zeus account lead — performance against target, trend, exceptions, and what is coming up. It is read-only.

**Header block.** Icon `ChartColumn`. Title "Executive Dashboard". Description "Programme performance against targets — <date range label>, <market label>". Global filters. Actions: "Board view" (secondary; toggles a presentation layout: navigation collapsed, filters hidden, larger type, suited to a meeting-room screen; `?view=board`), "Export PDF" (primary; opens the print layout, DS-156).

| ID | Widget | Grid | Content and sample values | Interactions |
|---|---|---|---|---|
| EXE-001 | Scorecard (8 KPI tiles with sparkline, DS-023) | R1–R2 · 3 each | 1. Stock Availability 98.7%, ▲ +0.8pp, target ≥ 98.0% (D). 2. OTIF 99.2%, ▲ +0.5pp, target ≥ 98.5% (D). 3. Quality Acceptance 99.8%, ▲ +0.2pp, target ≥ 99.5% (D). 4. Compliance Coverage 100%, target 100% (D). 5. Annual Spend €12.6M, ▼ -3.2% vs prior year (D). 6. Savings Delivered €412k year to date, target €500k (P). 7. Packaging CO2e -7.5% vs prior year, target -10% by 2028 (D). 8. Open Complaints 4, of which 0 overdue, ▼ -2 vs prior period (P). Each tile carries a RAG dot top right: green = on or better than target; amber = within 1 percentage point (or 10% relative for non-percentage metrics) of target; red = worse. | Tiles link to the owning section. Tiles 5 and 6 need `commercial.view`; without it the remaining six tiles are 4 columns each. |
| EXE-002 | Performance vs Target | R3 · 8 | Line chart, 12 months. Segmented toggle: Availability / OTIF / Quality. Series: actual (`chart-1`, solid), target (`ink-500`, dashed, constant), prior year (`chart-6`, dashed). Y axis 95%–100% with 1-point ticks; the axis starts at 95% and says so in the axis title ("%, axis from 95"). Seed monthly values in 6.3.6 (P), ending at the deck's headline values. | Tooltip; table view. |
| EXE-003 | Programme Health | R3 · 4 | Five rows, one per pillar: Supply Chain, Quality, Compliance, Sustainability, Commercial. Each: RAG status badge (On track / Watch / Action needed), one-line reason, `ChevronRight`. The status is the worst open alert level in that pillar (none or info → On track; warning → Watch; danger → Action needed). The reason is the title of that alert, or "No open issues". Seed: Supply Chain — Action needed — "Projected low stock – 12oz Cups (IE)"; Quality — On track; Compliance — Watch — "Regulatory update – PPWR"; Sustainability — On track; Commercial — On track. | Row → pillar's section. |
| EXE-004 | Market Scorecard | R4 · 7 | Table, one row per market in scope plus a Total row. Columns: Market; Sites; Stock (cases); Days of cover; Availability %; OTIF %; Open complaints; Spend (commercial only). Cells that miss target are `danger-fg` with an icon. Seed: sites and stock per market from 6.3.2 (stock (D), others (P)). | Sortable. Row click sets the Market filter. |
| EXE-005 | Spend & Savings | R4 · 5 | Bars: monthly spend (`chart-1`); dashed line: prior-year spend (`chart-6`); solid line on the right axis: cumulative savings (`chart-2`). Left axis € (0–1.5M), right axis € (0–500k). Seed (P), totals matching €12.6M and €412k. Needs `commercial.view`; otherwise the Market Scorecard takes 12 columns. | Tooltip; table view. Title → `/commercial`. |
| EXE-006 | Sustainability Target | R5 · 4 | Headline "Reduce packaging material by 10% by 2028" (D). Horizontal progress bar: achieved -7.5% of -10% (75%). Below, three small figures: "-132 tonnes material" (D), "+18% recycled content" (D), "93% recyclable by weight" (D). Caption "Baseline: prior year" (OQ-08). | → `/sustainability`. |
| EXE-007 | Risks & Actions | R5 · 4 | The five most severe open alerts (same source as HOME-005), each with owner (Zeus or Circle K) and age in days. Then one line: "CAPAs open: 3 · overdue: 0" (P) → `/complaints?capa=open`. | Row → alert link. |
| EXE-008 | Coming Up | R5 · 4 | Next 6 dated items in the coming 120 days, merged and sorted by date from: regulatory milestones, certificate and document expiries, agreement end dates (commercial only), NPD gates, the next QBR date (setting), audits due. Row: date ("12 Jan 2027"), type icon, title, days remaining badge (danger ≤ 14 days, warning ≤ 45, neutral otherwise). Seed: FSC Chain of Custody certificate expiry in 45 days (D); "EUDR – Implementation update" Q1 2027 (D); Q4 2026 QBR on 21 Jan 2027 (P); BRCGS audit, Site A, due 18 Aug 2027 is beyond 120 days and not shown. | Row → source record. Empty: "Nothing due in the next 120 days". |

| ID | Rule |
|---|---|
| EXE-010 | Board view: KPI values 36 px; the page auto-refreshes every 5 minutes; `Esc` leaves board view. |
| EXE-011 | The PDF export contains: cover line (title, filters, date and time of export, user), all widgets in order, and the KPI definitions from Appendix B as the last page. |
| EXE-012 | RAG thresholds and targets come from table `kpi_definitions` (6.1), editable in Administration → Settings. |

## 4.4 Supply Chain & Orders

Routes `/supply-chain/*`. Not in the deck beyond the Home widgets; designed here. Purpose: see stock and cover per market, follow orders and shipments from factory to wholesaler, and raise a reorder request.

Model (phase 1): an **order** is a replenishment order placed on Zeus for a market — by a wholesaler through Zeus customer service, or raised in the portal by Circle K as a **reorder request** which Zeus confirms. A **shipment** is a movement of goods (factory → Zeus warehouse, or Zeus warehouse → wholesaler). Orders and shipments are linked many-to-many. Wholesalers do not log in (OQ-15).

**Header block.** Icon `Truck`. Title "Supply Chain & Orders". Description "Stock, orders, shipments and forecast across the Circle K supply chain". Global filters. Action: "New reorder request" (primary, `orders.request`). Tabs: Overview · Orders · Shipments · Stock · Forecast.

### 4.4.1 Overview (`/supply-chain`)

| ID | Widget | Grid | Content and sample values | Interactions |
|---|---|---|---|---|
| SUP-001 | KPI row (6) | R1 · 2 each | Stock Availability 98.7% ▲ +0.8pp, target ≥ 98.0% (D); OTIF 99.2% ▲ +0.5pp, target ≥ 98.5% (D); Open Orders 18 (P), sub-label "5 awaiting confirmation"; Shipments In Transit 12 (D), sub-label "1 delayed" (P); Average Lead Time 9.5 days (P), sub-label "order to delivery, last 90 days"; Low-Stock Lines 1 (D-derived), sub-label "below 10 days cover". | Link to the matching tab with a filter. |
| SUP-002 | Supply Chain Overview (pipeline) | R2 · 12 | As HOME-003, wider: under each node a second line with the stage's live figure — Manufacturing "3 sites · 6 batches in production" (P); In Transit "12 shipments · 148,200 cases" (P); Zeus Warehouses "2 locations · 86,400 cases" (P); Wholesalers "8 partners · 53,310 cases" (P); Circle K Sites "2,450 sites" (D). Warehouse + wholesaler cases total 139,710, the sum of the deck's stock by market. | Nodes link as HOME-003. |
| SUP-003 | Stock by Market | R3 · 6 | As HOME-004 with two more table columns: Days of cover and Status badge (Healthy / Watch / Low, SUP-031). | As HOME-004. |
| SUP-004 | Low Stock & Cover | R3 · 6 | Table of product-market lines with the lowest cover, 6 rows, ascending by days of cover. Columns: SKU, Product, Market, Stock (cases), Weekly usage (cases), Days of cover, Status, action. Seed first row (D-derived): CK-CUP-12, 12oz DW Cup, Ireland, 1,030 cases, 1,200 cases/week, 6 days, Low. | Action "Reorder" (`orders.request`) → `/supply-chain/orders/new?sku=…&market=…`. "View all" → Stock tab. |
| SUP-005 | Shipments In Transit | R4 · 6 | List of up to 5 shipments by nearest ETA. Row: reference, route ("Site A → Dublin DC"), mode icon (`Ship` sea, `Truck` road), progress bar (percentage of planned transit time elapsed, capped at 100%), ETA date, status badge. A delayed shipment shows the new ETA and "Delayed 3 days" in `danger-fg`. | Row → shipment detail. "View all" → Shipments tab. |
| SUP-006 | Recent Orders | R4 · 6 | Table, 5 newest orders: Reference, Market, Wholesaler, Requested delivery, Status. | Row → order detail. "View all" → Orders tab. |
| SUP-007 | Usage & Forecast | R5 · 12 | As HOME-010 at full width with a product selector ("All products" or one SKU) in the card header. | → Forecast tab. |

### 4.4.2 Orders (`/supply-chain/orders`)

| ID | Element | Specification |
|---|---|---|
| SUP-010 | Filters | Global filters, plus Status (multi-select: Draft, Submitted, Confirmed, In production, Dispatched, Delivered, Closed, On hold, Cancelled, Rejected), Source (Portal request, Zeus customer service), keyword (reference, PO number, SKU). Quick chips above the table: "Open" (default), "Awaiting confirmation", "Delivered last 30 days", "All". |
| SUP-011 | Table columns | Reference (`ORD-2026-0142`); PO number; Market; Wholesaler; Order date; Requested delivery; Promised delivery; Status badge; Lines (count); Cases (total); Value (commercial only); OTIF (two small marks "OT" and "IF", each green check, red cross or grey dash before delivery). Default sort: order date descending. |
| SUP-012 | Row actions | Open; "Reorder" (copies lines into a new request); "Track" (opens linked shipment if exactly one, otherwise the order's shipments section). |
| SUP-013 | Empty | "No orders match these filters" / for a user with no orders at all: "No orders yet. Raise a reorder request to start." |

**Order detail (`/supply-chain/orders/:ref`).** Two columns: main (8) and side (4).

| ID | Region | Specification |
|---|---|---|
| SUP-014 | Header | Reference as title, status badge, PO number, market, wholesaler. Actions by status and permission: "Cancel request" (requester, while Submitted), "Reorder", "Raise complaint" (when Delivered or Closed → `/complaints/new?order=…`), "Ask Zeus" (→ `/enquiries/new?order=…`); for `orders.process`: "Confirm", "Amend", "Put on hold", "Reject", "Mark dispatched", "Mark delivered", "Close". |
| SUP-015 | Progress | Stepper (DS-127): Submitted → Confirmed → In production (shown only if any line is made to order) → Dispatched → Delivered. Dates under each completed step. On hold, Cancelled and Rejected replace the stepper with a status banner giving the reason. |
| SUP-016 | Lines (main) | Table: SKU, Product (thumbnail, name), Cases ordered, Cases confirmed, Cases delivered, Price per case and Line value (commercial only), Line status. Footer totals. A confirmed quantity that differs from the ordered quantity is shown in `warning-fg` with the reason as tooltip. |
| SUP-017 | Shipments (main) | Linked shipments as rows (reference, route, status, ETA) → shipment detail. Empty: "No shipment assigned yet". |
| SUP-018 | Documents (main) | Order confirmation, delivery note, proof of delivery: download rows. Upload by `orders.process`. |
| SUP-019 | Side: details | Order date, requested delivery date, promised date, delivered date, delivery address, requested by, Zeus contact, source, notes. |
| SUP-020 | Side: history | Timeline (DS-126) of status changes, amendments and comments, newest first. A comment box for both parties (plain text, 2,000 characters). |

**New reorder request (`/supply-chain/orders/new`).** Single-column form, maximum width 880 px.

| ID | Field | Specification |
|---|---|---|
| SUP-021 | Market | Required. Select of markets in scope. Pre-filled from the query or the global filter. |
| SUP-022 | Wholesaler | Required. Select of wholesalers serving the market; pre-selected if there is only one. |
| SUP-023 | Requested delivery date | Required. Date picker. Earliest selectable date = today + the longest lead time of the chosen lines (default 10 working days when no lead time is known). Earlier dates show "Earliest standard delivery is <date>. For urgent supply add a note; Zeus will confirm what is possible." and are allowed with the checkbox "This is urgent". |
| SUP-024 | PO number | Optional, 40 characters. |
| SUP-025 | Lines | Repeating rows: Product (search select by SKU or name; shows current stock and days of cover for the market under the field), Cases (integer ≥ 1). The form warns, without blocking, when cases are below the product's minimum order quantity or not a multiple of the pallet quantity: "A full pallet is 40 cases." At least one line. "Add line" button. With `from=<ref>` the lines are copied from that order. |
| SUP-026 | Delivery address | Text area, pre-filled from the wholesaler's address; editable. |
| SUP-027 | Notes | Optional, 2,000 characters. |
| SUP-028 | Summary | Right-hand card: total cases, pallets (rounded up), volume in m³, total value (commercial only, "To confirm" when any line has no price). |
| SUP-029 | Actions | "Save draft" (secondary), "Submit request" (primary), "Cancel" (tertiary). Submit shows a confirm modal with the summary. Success: toast "Reorder request ORD-… submitted" and navigation to the order detail. Workflow in 5.2. |

### 4.4.3 Shipments (`/supply-chain/shipments`)

| ID | Element | Specification |
|---|---|---|
| SUP-040 | Filters | Global filters (market = destination market), Status (Booked, Departed, In transit, At port, Customs, Arrived, Delivered, Delayed flag), Mode (Sea, Road, Air), Origin site. |
| SUP-041 | Table columns | Reference (`SHP-2026-0311`); Origin; Destination; Market; Mode; Status; Departed; ETA; Cases; Containers / pallets; Progress bar. Default sort: ETA ascending, delivered last. |
| SUP-042 | Detail (`/supply-chain/shipments/:ref`) | Header: reference, status badge, route, mode, carrier, container or vehicle reference. Main: milestone timeline (Booked, Departed origin, At port / border, Customs cleared, Arrived warehouse, Delivered) with planned and actual dates — a late milestone is `danger-fg`; contents table (SKU, product, batch, cases); linked orders. Side: ETA, original ETA, delay reason, documents (packing list, bill of lading, delivery note). Phase 1 has no live carrier tracking; milestones are entered by `shipments.edit` users or imported (6.4). |
| SUP-043 | Batch link | Each contents row links to the batch (`/manufacturing/batches/:batch`), which gives traceability from shipment to factory (Zeus Trace, 4.6.4). |

### 4.4.4 Stock (`/supply-chain/stock`)

| ID | Element | Specification |
|---|---|---|
| SUP-030 | Views | Segmented toggle: "By product" (default) and "By market" (`?view=market`). |
| SUP-031 | Cover rule | Days of cover = stock cases ÷ (weekly usage cases ÷ 7), rounded down. Status: **Low** below 10 days (danger); **Watch** 10 to 20 days (warning); **Healthy** 21 days and above (success); **No usage data** when weekly usage is zero or missing (neutral, days shown as "–"). The thresholds are settings `stock.low_days` = 10 and `stock.watch_days` = 21. |
| SUP-032 | By product table | Columns: SKU, Product, Zone; then one column per market in scope showing cases with a status dot; Total cases; Weekly usage; Days of cover (total); Status (worst across markets). Expanding a row shows per market and location: warehouse or wholesaler name, cases, weekly usage, days of cover, last updated. |
| SUP-033 | By market table | One row per market: Sites, Stock (cases), Weekly usage, Days of cover, Lines low, Lines on watch, Last updated. Expanding a row lists the product lines for that market. |
| SUP-034 | Filters | Global filters, Status (Low, Watch, Healthy), Zone, keyword. Quick chip "Low and watch only". |
| SUP-035 | Actions | Row action "Reorder" (`orders.request`). For `stock.edit`: "Import stock (CSV)" (template download, validation report, preview, commit) and inline edit of cases and weekly usage. Each change is written to the audit log. |
| SUP-036 | Freshness | The page shows "Stock as at <date-time>" (the latest `stock.updated_at`). If older than 48 hours it is shown in `warning-fg` with "Stock figures may be out of date". |
| SUP-037 | Low-stock alert | A nightly job (and every stock import) raises an alert of level danger for each product-market line that is Low, titled "Projected low stock – <product> (<market code>)" with detail "<n> days cover – Replenishment recommended", and notifies users with `orders.request` in that market. The alert resolves itself when the line returns to Watch or Healthy. |

### 4.4.5 Forecast (`/supply-chain/forecast`)

| ID | Element | Specification |
|---|---|---|
| SUP-050 | Chart | Usage & Forecast as HOME-010, full width, 320 px high. Selectors: Product (All or one SKU), Unit (Units or Cases). The chart shows 12 months back and, where forecast exists, up to 6 months ahead; future months have forecast bars only, separated by a vertical "Today" marker. |
| SUP-051 | KPI row (4) | Usage in period 13.9M units (the sum of the seed chart values in 6.3.6); vs prior year -4.2% (same source); Forecast accuracy 95.7% (100% − mean absolute percentage error over months with both values, same source); Peak month Aug (D-derived). |
| SUP-052 | Table | Month, Actual, Forecast, Variance (units and %), Prior year, vs prior year %. Variance beyond ±10% is highlighted `warning-fg`. Export. |
| SUP-053 | Source note | "Forecast supplied by Zeus demand planning. Updated monthly." Phase 1 values are seeded; `zeus_am` can import a CSV. |

## 4.5 Product Catalogue

Routes `/catalogue/*`. Deck slides 2 and 3. Purpose: show the approved Circle K packaging range by where it is used in a store, and give every fact and document about each product.

Sub-navigation (tab strip under the header block on all catalogue pages): **Explore by Store Zone** (`/catalogue`) · **All Products** (`/catalogue/products`) · **Favourites** (`/catalogue/favourites`) · **Sample Requests** (`/catalogue/samples`). The deck has no tab strip; it is added so that the two mocked screens are reachable from each other.

### 4.5.1 Explore by Store Zone (`/catalogue`) — deck slide 2

**Header block.** Icon `Package`. Title "Product Catalogue – Explore by Store Zone". Description "Complete range of Circle K packaging products, organised by store application and usage". Filters: Market / Country ("All Markets"), Store Zone (Use) ("All Store Zones"), Product Category ("All Categories"), Material ("All Materials"). Actions: "View Specifications" (secondary, `FileText`) → `/catalogue/products`; "Export Catalogue" (primary, `Download`) → export dialog (CAT-060).

| ID | Widget | Grid | Content | Interactions |
|---|---|---|---|---|
| CAT-001 | Store illustration with zone hotspots | R1 · 4 (left column, top) | The store image (DS-145), radius 12 px, with eight zone chips placed at the hotspot coordinates: a pill in the zone's solid colour with white icon and label (bakery: `ink-900` icon and label), joined to its hotspot by a 1.5 px white leader line ending in a 10 px white dot. Top row in the deck: Coffee Station, Cold Drinks / K-freeze, Food Preparation. Bottom row: Bakery & Sandwiches, Salads, Hot Food Counter, Takeaway Checkout, Food Service. | Hover or focus on a chip highlights the zone's panel (2 px outline in the zone solid) and dims the others to 60%. Click sets the Store Zone filter and scrolls to the panel. Chips are buttons in tab order. |
| CAT-002 | Product Range Overview | R2 · 4 (left column, below) | Title "Product Range Overview"; chip right "Total Products: n". Table: Store Zone (Use) (zone icon circle + name), No. of Products. Final row "Total" in weight 700 on `blue-50`. Deck values: Coffee Station 7, Cold Drinks / K-freeze 3, Food Preparation 6, Bakery & Sandwiches 4, Salads 2, Hot Food Counter 5, Takeaway & Checkout 4, Food Service 9, Total 40. **The build computes every count from the data.** With the seed (which follows the tiles) Takeaway & Checkout is 5 and the total is 41 (OQ-01). | Row click = set Store Zone filter. |
| CAT-003 | Zone panels (8) | Right column, 8 columns wide, panels flow in a nested 8-column grid | One panel per zone in deck order and width: row 1 Coffee Station (5 of 8) + Cold Drinks / K-freeze (3 of 8); row 2 Food Preparation (5) + Salads (3); row 3 Bakery & Sandwiches (4) + Hot Food Counter (4); row 4 Takeaway & Checkout (3) + Food Service (5). Panel: header band in the zone tint, 40 px, with zone icon circle, zone name (`text-section`) and "(n products)" in `text-small`; body white with product tiles in one row. | Header click → `/catalogue/products?zone=<id>`. |
| CAT-004 | Product tile | Inside panels | White tile, 1 px `line`, radius 8 px, min-width 88 px; product image 64 px; two-line centred label 12 px weight 600 (the deck's tile labels, 6.3.3). A filled `gold-500` star with `ink-400` outline top right if the product is a favourite. A small `warning-solid` dot top left if the product status is "Review required", with tooltip. | Click → `/catalogue/products/<sku>`. Hover: `shadow-raised`. If a panel's tiles do not fit in one row they wrap to a second row; they never shrink below 88 px. |
| CAT-005 | Footer note | Full width | Info band (NAV-063): "Product range from Circle K Product & Specs workbook • Store zones illustrative" (D). | – |

| ID | Rule |
|---|---|
| CAT-010 | Filters narrow the tiles shown. A zone with no matching product keeps its panel header and shows "No products match the filters" in the body; the overview table shows 0 for it. Counts in headers and in the overview always equal the tiles shown. |
| CAT-011 | Market filter: a product is shown if it is listed for that market (`product_markets`). In the seed all products are listed for all markets. |
| CAT-012 | Material filter options are the distinct `material_group` values (6.2.3). "To confirm" is an option when any product has no material. |
| CAT-013 | Products with `range_status = 'reference'` (the three deck SKUs that are not among the zone tiles, OQ-03) have no zone, are not shown on this page and are not counted in the overview. They are listed in All Products under the zone filter value "Unassigned". |
| CAT-014 | Below 1280 px the left column becomes a full-width row (illustration 6 columns, overview 6 columns) above the panels; below 768 px the illustration is replaced by a horizontally scrolling row of zone chips. |
| CAT-015 | Improvements over the deck: counts are computed; tiles show favourite and review markers; hotspots are keyboard-operable; the "(4 products)" / five tiles mismatch cannot occur. |

### 4.5.2 All Products and product detail (`/catalogue/products`, `/catalogue/products/:sku`) — deck slide 3

**Header block.** Icon `Package`. Title "Product Catalogue". Description "View, search and manage all approved Circle K packaging products". Actions (they act on the selected product): "Request Sample" (secondary, `PackageOpen`, `samples.request`), "Add to Favourites" / "Remove from Favourites" (secondary, `Star`), "Export Catalogue" (primary).

**Filter row** (full width, under the header block): keyword search "Search by SKU, description or keyword…" (320 px); Category ("All Categories"); Market / Country ("All Markets"); Material ("All Materials"); Approval Status ("All Products", Approved, Review required, In development, Discontinued); and, added to the deck, Store Zone ("All Store Zones"). "Reset Filters" (`RotateCcw`) at the right.

**Layout.** Master–detail: product list (3 columns) and detail pane (9 columns). Below 1024 px the list is the page and the detail opens as its own page with a "Back to products" link.

| ID | Region | Specification |
|---|---|---|
| CAT-020 | List header | "Products (x of y)" — x = matching the filters, y = all products visible to the user (D: "Products (3 of 3)"). "Sort by:" select — Product Name (default), SKU, Store Zone, Recently updated. |
| CAT-021 | List item | Card 88 px high: image 72 px; name (16 px weight 700, capitals as in the workbook); "SKU: CK-LID-08"; "Category: Coffee" (the application); "Material: PS" (short material; "–" is replaced by "To confirm"); `ChevronRight`. Selected: 2 px `blue-500` border and `blue-100` background. Deck rows: 08 OZ LID / CK-LID-08 / Coffee / PS; 12-20 OZ LID / CK-LID-1220 / Coffee / (none); DOME LID (12 - 20 OZ) / CK-LID-DOME-1220 / Ice Coffee / K-freeze / PET (≥50% recycled). |
| CAT-022 | List behaviour | Virtualised scrolling inside the column (no paging; the range is small). Arrow keys move the selection; selection updates the URL to `/catalogue/products/<sku>` keeping the query. Opening `/catalogue/products` selects the first item. Empty: DS-111. |
| CAT-023 | Detail header | Card across the pane. Left: image 120 px (click opens a lightbox with all images). Middle: name (`text-page-title`), "SKU:", "Category: Coffee (Hot Beverage Lid)" (application + category label), "Material: PS (Polystyrene)". Right block, labels weight 600: "Barcode (GTIN):", "Case Quantity:", "Agreed Price:", "Currency:" — "To confirm" where empty (all four in the deck). Agreed Price and Currency need `commercial.view`; otherwise the two rows are not rendered. Far right: "Product Status" card with status badge (D: "Review required", warning) and the favourite star toggle (36 px icon button). |
| CAT-024 | Tabs | Specifications · Logistics · Pricing · Quality & Testing · Compliance · Zeus Trace · Artwork & Documents (D). Style DS-060. The Pricing tab is not rendered without `commercial.view`. |
| CAT-025 | Key Documents & Information | Below the tab content on **every** tab (D shows it under Specifications). Eight document tiles (DS-090) in a 4 × 2 grid, in this order: Food-Contact DoC (`FileText`); PPWR Information (`Leaf`); EUDR Applicability (`Trees`); EPR Data (`Coins`); PFAS / BPA Statement (`FlaskConical`); Factory QC Records (`Factory`); Independent Tests (`ShieldCheck`); Zeus Trace, sub-label "Case-level traceability" (`Barcode`). Each shows the status of that check for the product (table `product_checks`): **Current** (success), **Expiring** (warning), **Review required** (warning; D for all eight on 08 OZ LID), **Action required** (danger), **Not applicable** (neutral; for example EUDR for a plastic lid). |
| CAT-026 | Document tile action | Click opens: the linked document's detail page when the check has exactly one current document; `/documents/browse?sku=<sku>&type=<type>` when it has several; for "Review required" with no document, a popover "This item is being reviewed by Zeus QA. Ask Zeus for an update." with a button to `/enquiries/new?sku=…&category=compliance`. Factory QC Records → Quality & Testing tab; Zeus Trace → Zeus Trace tab. |
| CAT-027 | Footer note | "Product specifications from supplied catalogue • Other fields to confirm" (D). |

**Tab: Specifications** (D). Three cards in a row: Product Specifications (4 of 9), Product Dimensions (mm) (3), Key Information (2).

| ID | Card | Specification |
|---|---|---|
| CAT-032 | Product Specifications | Two-column key–value table, label cells on `blue-50` weight 600. Rows (D for 08 OZ LID): Product "08 OZ LID"; Application "Coffee"; Material "PS"; Weight "2.6 g ±0.2 g"; Width (Diameter) "80 mm ±2%"; Height "20 mm ±2%". Further rows appear only when the product has the value: Length; Depth / gusset; Capacity (ml); Colour; Print; Board / paper weight (gsm); Wall type (single, double); Temperature range. Row labels adapt to the product's shape class (`round`: Width (Diameter), Height; `flat`: Width, Length; `box`: Length, Width, Height; `bag`: Width, Gusset, Height). |
| CAT-033 | Product Dimensions (mm) | The product image with dimension lines drawn in SVG over it: horizontal dimension "Ø 80 mm ±2%" above, vertical dimension "20 mm ±2%" at the right (D). The drawing template is chosen by shape class; arrows and labels are generated from the data. If the product has no dimensions: the image and "Dimensions to confirm". |
| CAT-034 | Key Information | Icon rows (D): "Fits: 08 oz cup" (`CupSoda`); "Use: Hot beverages" (`Thermometer`); "Recyclability: To confirm" (`Recycle`); "Weight (each): 2.6 g ±0.2 g" (`Scale`); "Additional notes: To confirm" (`Info`). "Fits" is shown only for products that pair with another; when the paired product exists in the catalogue the value is a link to it. |

**Tab: Logistics.**

| ID | Card | Specification |
|---|---|---|
| CAT-035 | Packing | Key–value: Units per sleeve; Sleeves per case; Case quantity (units); Case dimensions L × W × H (mm); Case gross weight (kg); Case volume (CBM); Cases per layer; Layers per pallet; Cases per pallet; Pallet type (EUR 1200 × 800, UK 1200 × 1000); Pallet height (mm); Barcode (GTIN, unit); Barcode (case, ITF-14). Seed: only CK-CUP-08, CK-CUP-12, CK-LID-12 and CK-SLV-12 have case quantity, cases per pallet and CBM (D, from the Home quick view); all else "To confirm". |
| CAT-036 | Supply | Key–value: Country of origin; Manufacturing site (link to site detail); HS / commodity code; Lead time (days); Minimum order quantity (cases); Shelf life / storage conditions; Available in markets (chips). |
| CAT-037 | Stock | Small table: Market, Stock (cases), Weekly usage, Days of cover, Status — the product's rows from Stock (SUP-031). Link "Reorder" (`orders.request`). |

**Tab: Pricing** (`commercial.view`).

| ID | Card | Specification |
|---|---|---|
| CAT-038 | Current price | Agreed price per case and per 1,000 units, currency, valid from and to, price basis (for example "Delivered to wholesaler DC"), linked agreement. "To confirm" when not set. |
| CAT-039 | Price history | Line chart of price per case over time (step line) and a table: Effective date, Price, Change %, Reason. Empty: "No price history yet". |
| CAT-040 | Volume and spend | Last 12 months: cases, units, spend; share of total spend. |

**Tab: Quality & Testing.**

| ID | Card | Specification |
|---|---|---|
| CAT-041 | Test results | Table: Test, Method / standard, Result, Specification, Pass / Fail, Date, Laboratory, Independent (Yes / No), Report (download). Latest result per test first; "Show history" expands older results. Link "Request a test" → `/enquiries/new?sku=…&category=quality`. |
| CAT-042 | Factory QC | Last 10 batches: Batch, Site, Produced, Cases, Inspected, Defects (ppm), Result, Certificate of analysis (download). Link "View all batches" → `/manufacturing/batches?sku=…`. |
| CAT-043 | Complaints | Count of complaints for the product in the last 12 months and complaints per million units; list of open ones. Link "Raise a complaint" → `/complaints/new?sku=…`. |

**Tab: Compliance.**

| ID | Card | Specification |
|---|---|---|
| CAT-044 | Regulation status | One row per regulation (PPWR, EUDR, EPR, Food contact, PFAS / BPA): status badge, basis (one sentence), evidence document link, last reviewed date and reviewer, next review date. |
| CAT-045 | Material and sustainability | Material composition (component, material, weight in g, percentage, recycled content %); recyclability (recyclable yes / no / to confirm, recycling stream, design-for-recycling grade if assessed); certified fibre (FSC, PEFC, none) with certificate link; PPWR status; carbon footprint per 1,000 units (kg CO2e) if available. |
| CAT-046 | EPR data | Table per market: packaging category under the national scheme, material, weight per unit, fee band if known. Download "EPR data (CSV)". |

**Tab: Zeus Trace.**

| ID | Card | Specification |
|---|---|---|
| CAT-047 | Trace lookup | Field "Enter a batch or lot code from the case label" with a "Trace" button. A match opens `/manufacturing/batches/:batch`. No match: "No batch found with that code. Check the label or ask Zeus." |
| CAT-048 | Recent batches | The product's last 10 batches with site, production date, quantity, QC result and where the batch went (markets). Row → batch detail. |
| CAT-049 | Scope note | "Zeus Trace links each batch to its factory, QC record, shipment and destination market. Case-level scanning is planned." Phase 1 traces to batch level; case-level serialisation is a later phase (8.2, OQ-09). |

**Tab: Artwork & Documents.**

| ID | Card | Specification |
|---|---|---|
| CAT-050 | Artwork | Current approved artwork as a preview card (thumbnail, version, approval date, approver) with download; previous versions listed below. Status badge: Approved, Pending approval, Superseded. |
| CAT-051 | Documents | Table of all documents linked to the SKU: Name, Type, Version, Issue date, Expiry date, Status, download. Filter by type. Link "Open in Document Centre" → `/documents/browse?sku=…`. "Upload document" (`documents.upload`) opens the upload dialog with the SKU pre-filled. |

| ID | Rule |
|---|---|
| CAT-030 | Every field of a product is either a value or "To confirm" (DS-115). |
| CAT-031 | **Provisional values.** A seed value marked P in 6.3.3 is stored with the field's name in `products.provisional_fields`. The client renders such a value followed by a small "to confirm" tag (`warning-bg`, 11 px) with tooltip "Provisional value awaiting confirmation from the Circle K Product & Specs workbook". When a Zeus editor saves the field, its name is removed from the list. Exports mark the same values with "(provisional)". |
| CAT-052 | Editing (Zeus roles): an "Edit" button in the detail header opens a form drawer with the fields of the current tab. `products.edit.technical` covers Specifications, Quality & Testing, Compliance and status; `products.edit.commercial` covers Logistics and Pricing. Every change is recorded with before and after values in the audit log and shown in a "History" link in the detail header. |
| CAT-053 | Product status values and meaning: **Approved** (success) — specification and required documents confirmed; **Review required** (warning) — listed, one or more checks open; **In development** (info) — not yet orderable, linked NPD project; **Discontinued** (neutral) — no longer supplied, kept for history. A product's status is set by `zeus_qa`; it becomes Review required automatically when any required check becomes Action required. |
| CAT-054 | Favourites: the star toggles at once (optimistic update) with toast "Added to favourites" / "Removed from favourites" (with Undo for 5 seconds). Favourites are per user. `/catalogue/favourites` is the same master–detail page filtered to favourites, with empty state "No favourites yet. Use the star on any product to keep it here." |
| CAT-055 | Deep links: `?tab=` selects the tab; an unknown SKU shows the 404 state inside the detail pane with the list still usable. |
| CAT-056 | Improvements over the deck: store-zone filter added; key documents visible on every tab; "–" never shown for a missing value; header actions state which product they act on (button tooltip "Request a sample of 08 OZ LID"). |

### 4.5.3 Request Sample (dialog) and Sample Requests (`/catalogue/samples`)

| ID | Element | Specification |
|---|---|---|
| CAT-070 | Dialog (640 px) | Title "Request a sample". Product shown read-only (image, name, SKU) with "Add another product" (up to 5 products per request). Fields: Quantity per product (units; select 10, 25, 50, 100, or "Other" with a number field, maximum 500); Market (required); Purpose (select: Store trial, Quality check, Internal presentation, Artwork check, Other); Deliver to — contact name, company, address lines, city, postcode, country, phone (required; pre-filled from the user's last request); Needed by (date, optional, at least 5 working days ahead); Notes (1,000 characters). Buttons: Cancel, "Submit request". |
| CAT-071 | Result | Toast "Sample request SMP-2026-0007 submitted" with "View". The Zeus account manager is notified. Workflow in 5.1. |
| CAT-072 | List page | Table: Reference, Product(s), Quantity, Market, Requested by, Requested on, Needed by, Status badge (Requested, Approved, Dispatched, Delivered, Feedback received, Closed, Declined, Cancelled). Circle K users see their own requests and, for `ck_category`, all Circle K requests; Zeus sees all. Filters: Status, Market, mine / all. |
| CAT-073 | Detail drawer | Summary, delivery address, timeline, tracking reference and carrier (when dispatched), messages, and — once Delivered — a feedback form for the requester: outcome (Approved for use, Not suitable, More testing needed), rating 1–5, comments, photographs. For `samples.process`: Approve, Decline (reason required), Mark dispatched (carrier, tracking reference, dispatch date), Mark delivered, Close. Requester: Cancel while Requested. |

### 4.5.4 Export Catalogue

| ID | Rule |
|---|---|
| CAT-060 | "Export Catalogue" opens a dialog (640 px): **Scope** — "Current filters (n products)" (default), "Selected product only" (on the detail page), "Favourites (n)", "Whole catalogue (n)". **Format** — Excel (.xlsx), CSV, PDF. **Content** (checkboxes; all ticked by default except pricing): Specifications; Logistics; Compliance and sustainability; Pricing (shown only with `commercial.view`); Images (PDF only). Button "Export". |
| CAT-061 | Excel: one workbook with sheets "Products" (one row per product; one column per field of the chosen content groups), "Compliance" (one row per product and regulation), "Notes" (export date, user, filters, the meaning of "To confirm" and "(provisional)"). Header row frozen, columns sized, numbers as numbers. CSV: the "Products" sheet only, UTF-8 with BOM, comma-separated. |
| CAT-062 | PDF: A4 landscape. Cover (logos per DS-143, title "Circle K Packaging Catalogue", date, filters). Then products grouped by store zone, zone header band in the zone tint; one product per row block with image, name, SKU, material, key specifications and status; page footer with page number and "Generated from Zeus 360° on <date>". Produced by the print layout of a dedicated route (`/catalogue/export/print?…`) rendered by the browser's print-to-PDF; the dialog explains "Choose 'Save as PDF' in the print window". |
| CAT-063 | Exports are generated on request, streamed, and logged in the audit log (user, scope, format, row count). File name `zeus360-catalogue-<yyyymmdd>.<ext>`. An export contains only what the user may see. |

## 4.6 Manufacturing & QC

Routes `/manufacturing/*`. Not in the deck beyond the Home pipeline node "Manufacturing (3 sites)" and the product tile "Factory QC Records"; designed here. Purpose: show where Circle K's packaging is made, how those sites are certified and audited, and the QC result of every batch.

**Header block.** Icon `Factory`. Title "Manufacturing & QC". Description "Approved manufacturing sites, audits and batch quality records for Circle K products". Filters: Market, Product Category, Date Range, Site. Action for `quality.edit`: "Add record" (menu: Audit, Batch, Site). Tabs: Overview · Audits · Batches.

### 4.6.1 Overview (`/manufacturing`)

| ID | Widget | Grid | Content and sample values | Interactions |
|---|---|---|---|---|
| MFG-001 | KPI row (6) | R1 · 2 each | Approved Sites 3 (D), sub-label "all certified"; Quality Acceptance 99.8% ▲ +0.2pp, target ≥ 99.5% (D); Batches Inspected 248 (P), sub-label "in period"; Average Defect Rate 118 ppm ▼ -14 ppm, target ≤ 250 ppm (P); Audits Passed 5 of 5 (P), sub-label "last 12 months"; Open Non-conformities 2 (P), sub-label "0 major". | Tiles link to filtered tabs. |
| MFG-002 | Manufacturing sites | R2 · 12 | One card per site (3 in the seed, 4 columns each). Card: site name and country flag; kind (Manufacturing); product families made; certification chips (for example "BRCGS Packaging – Grade AA", "ISO 9001", "ISO 14001", "FSC CoC") each with a status dot from the certificate's expiry; last audit (date, type, result); acceptance rate in period; `ChevronRight`. Seed names are placeholders: "Manufacturing Site A (paper cups)", "Manufacturing Site B (lids and plastics)", "Manufacturing Site C (bags and papers)" (P; real names, countries and certificates to confirm, OQ-06). | Card → site detail. |
| MFG-003 | Quality Acceptance trend | R3 · 7 | Line chart, 12 months: acceptance % (`chart-1`), target 99.5% (dashed), with defect rate in ppm as bars on the right axis (`chart-1-light`). | Tooltip; table view. |
| MFG-004 | Defects by type | R3 · 5 | Horizontal bar chart (Pareto) of defect findings in period by type: Print / registration; Dimensional; Seam / seal; Contamination / foreign matter; Count / packing; Damage; Other. Bars `chart-1`, value labels at bar ends, sorted descending. Seed (P): 31, 22, 14, 6, 9, 11, 4. | Bar click → Batches tab filtered by defect type. |
| MFG-005 | Audit schedule | R4 · 6 | Table of the next 5 audits due and the last 5 completed: Site, Audit type (BRCGS, ISO 9001, ISO 14001, FSC, Social / SMETA, Zeus supplier audit, Circle K audit), Auditor / body, Date or due date, Result (Pass, Pass with actions, Fail, Scheduled), Grade / score, Non-conformities (major / minor), Report (download). | Row → audit drawer. "View all" → Audits tab. |
| MFG-006 | Recent batches | R4 · 6 | Table of the 8 newest batches: Batch, SKU, Product, Site, Produced, Cases, Defects (ppm), Result badge (Released, On hold, Rejected). | Row → batch detail. "View all" → Batches tab. |

### 4.6.2 Site detail (`/manufacturing/sites/:id`)

| ID | Region | Specification |
|---|---|---|
| MFG-010 | Header | Site name, kind, address (city, country), status badge (Approved, Conditional, Suspended). |
| MFG-011 | Main | Cards: **About** (description, capacity, processes, year approved by Zeus); **Certifications** (table: scheme, certificate number, body, issued, expires, status, document); **Products made here** (table of SKUs with links); **Audits** (the site's audits); **Batches** (the site's last 20 batches); **Performance** (acceptance % and ppm trend for the site). |
| MFG-012 | Side | Key contacts (Zeus QA owner only; factory personal contacts are not shown to Circle K), social compliance summary (latest SMETA or equivalent: date, result), and a note of what the site supplies to which markets. |
| MFG-013 | Confidentiality | The setting `manufacturing.show_site_names` (default off) decides whether Circle K roles see site legal names and addresses, or only the placeholder label, country and certifications. Zeus roles always see full details (OQ-06). |

### 4.6.3 Audits (`/manufacturing/audits`)

| ID | Element | Specification |
|---|---|---|
| MFG-020 | Table | Columns as MFG-005 plus Next due and Status (Completed, Scheduled, Overdue). Filters: Site, Audit type, Result, Date range. |
| MFG-021 | Audit drawer | Summary; scope; findings list (reference, clause, grade major / minor / observation, description, corrective action, owner, due date, status Open / Closed, evidence); report document; link to any complaint or CAPA raised from it. `quality.edit` can add and close findings. |
| MFG-022 | Alerts | An audit whose `next_due` is within 60 days creates an info alert; an overdue audit creates a warning alert. An audit with result Fail or any open major finding creates a danger alert. |

### 4.6.4 Batches and Zeus Trace (`/manufacturing/batches`, `/manufacturing/batches/:batch`)

| ID | Element | Specification |
|---|---|---|
| MFG-030 | Table | Columns: Batch / lot code, SKU, Product, Site, Production date, Quantity (cases), Sample size inspected, Defects found, Defect rate (ppm), Result, Certificate of analysis (download). Filters: Site, SKU, Result, Date range, keyword on batch code. Default sort: production date descending. |
| MFG-031 | Batch detail header | Batch code, product (link), site (link), result badge, production date. Actions: "Download certificate of analysis", "Raise complaint" (→ `/complaints/new?batch=…`). |
| MFG-032 | Zeus Trace chain | A horizontal pipeline (DS-129) with dates under each node: **Raw material** (material, supplier lot, FSC / PEFC claim where relevant) → **Production** (site, line, date, shift) → **QC release** (date, inspector role, result) → **Shipment** (shipment references, departure, arrival) → **Warehouse** (location, receipt date) → **Market** (wholesalers and markets the batch was delivered to, with cases). A node with no data is drawn in outline with "Not recorded". |
| MFG-033 | QC record | Table of checks for the batch: check (for example weight, diameter, rim, print, seam leak test, count), specification, result, pass / fail; inspected quantity, defects, ppm, AQL level applied. |
| MFG-034 | Related | Shipments containing the batch; orders delivered from it; complaints that cite it; documents (CoA, QC sheet). |
| MFG-035 | Result rules | **Released** — passed QC; **On hold** — under investigation, creates a warning alert; **Rejected** — failed, not shipped, creates a danger alert visible to Zeus only unless any quantity was shipped, in which case it is visible to Circle K as well. |

## 4.7 Testing & Performance

Routes `/testing/*`. The deck shows one Home card ("Product Performance – Hot Beverage Cups") and the product tile "Independent Tests"; the section is designed here. Purpose: show what each product has been tested for, by whom, with what result, and when the next test is due.

**Header block.** Icon `FlaskConical`. Title "Testing & Performance". Description "Laboratory and in-use test results for Circle K packaging". Filters: Product Category, Date Range, Product family (select), Test type, Laboratory (All, Independent, In-house), Result (All, Pass, Fail, Due). Actions: "Request a test" (secondary → `/enquiries/new?category=quality&subject=Test request`), for `quality.edit` "Add test result" (primary). Tabs: Overview · Test Matrix · Results.

### 4.7.1 Overview (`/testing`)

| ID | Widget | Grid | Content and sample values | Interactions |
|---|---|---|---|---|
| TST-001 | KPI row (6) | R1 · 2 each | Tests Completed 186 (P), sub-label "last 12 months"; Pass Rate 99.5% (P), target ≥ 99.0%; Independent Tests 42 (P), sub-label "by accredited laboratories"; Products Covered 38 of 41 (P), sub-label "with current core tests"; Tests Due 6 (P), sub-label "within 90 days"; Retests Open 1 (P). | Link to Results or Matrix with filters. |
| TST-002 | Product Performance (featured family) | R2 · 5 | Family selector in the card header (default "Hot Beverage Cups"). Product image left; check list right with the latest result per performance test. Seed (D): Heat retention 70.8°C at 20 min; External temp 56.4°C at 5 min; Lid retention force 46 N; Leakage (static & dynamic) Pass; Cup strength (compression) Pass. Each row adds, in `ink-500`, the specification limit and test date — for example "Spec ≥ 65°C · 20 Oct 2026" (limits P). Link "View full test report ›" opens the linked report document ("Independent Performance Test – Cup & Lid", v1.0, 20 Oct 2026 (D)). | Row → result drawer. |
| TST-003 | Heat retention curve | R2 · 7 | Line chart: temperature (°C) on Y (40–100), minutes on X (0, 5, 10, 15, 20, 30). Series: beverage temperature in the selected cup with lid (`chart-1`); external wall temperature (`chart-4`); specification minimum (dashed). Seed (P except the two deck points): beverage 92.0, 85.1, 79.6, 74.9, 70.8 (D), 64.2; external 51.0, 56.4 (D), 55.0, 53.1, 51.2, 48.0. Shown only for families that have time-series tests; otherwise the card shows the family's latest five results as a table. | Tooltip; table view. |
| TST-004 | Test coverage by family | R3 · 6 | Stacked status bars (DS-106), one per family that has products (6.2.3): share of required tests that are current-pass (success), due within 90 days (warning), failed or overdue (danger). | Bar → Matrix filtered by family. |
| TST-005 | Tests due | R3 · 6 | Table: Product, Test, Last tested, Due date, Days remaining badge, Laboratory. Ascending by due date; 6 rows. | Row → result drawer of the last test. |
| TST-006 | Latest results | R4 · 12 | Table of the 10 newest results (columns as TST-020). "View all" → Results tab. | Row → drawer. |

### 4.7.2 Test Matrix (`/testing/matrix`)

| ID | Element | Specification |
|---|---|---|
| TST-010 | Grid | Rows: products (grouped by family, groups collapsible). Columns: test types that apply to at least one visible product. Cell: status icon — pass (success check), fail (danger cross), due within 90 days (warning clock), overdue (danger clock), required but never tested (neutral dashed circle), not applicable (empty). First column (SKU and name) and header row are sticky. |
| TST-011 | Cell interaction | Hover or focus shows a tooltip: test, result with unit, specification, date, laboratory, next due. Click opens the result drawer. Cells are reachable by arrow keys (`role="grid"`). |
| TST-012 | Legend and export | Legend above the grid. Export to Excel reproduces the grid with text values ("Pass 46 N", "Due 12 Feb 2027"). |
| TST-013 | Which tests apply | Table `test_requirements` holds, per product category, the required test types and the retest interval in months (6.2.4). |

### 4.7.3 Results (`/testing/results`)

| ID | Element | Specification |
|---|---|---|
| TST-020 | Table | Columns: Date, SKU, Product, Test, Method / standard, Result (value and unit, or Pass / Fail), Specification, Outcome badge (Pass, Fail, Information only), Laboratory, Independent (Yes / No), Report (download). Filters from the header. Default sort: date descending. |
| TST-021 | Result drawer (640 px) | All fields; conditions (temperature, fill volume, sample size); the report document; previous results of the same test for the product as a small trend chart; next due date; "Ask Zeus about this result". For `quality.edit`: Edit, Add retest. |
| TST-022 | Add test result (form modal, 880 px) | Product (required); Test type (required; list from `test_types`); Method / standard (pre-filled from the test type, editable); Result value and unit, or Pass / Fail for attribute tests; Specification (operator and limit, for example "≥ 40 N"); Outcome (calculated from value and specification when both are numeric, otherwise chosen); Test date (required, not in the future); Laboratory (required); Independent (yes / no); Accreditation reference (optional); Report file (upload, optional but required when Independent = yes); Notes. Saving creates the report as a document of category "Quality & Testing Reports" in Pending approval, linked to the product and the result. |
| TST-023 | Fail handling | Saving an outcome of Fail: creates a danger alert "Test failed – <product> – <test>", notifies `zeus_qa` and `zeus_am`, sets the product check "Independent Tests" to Action required, and offers "Raise CAPA" which opens a complaint of type "Internal quality finding" pre-filled with the result. Circle K sees a failed result only once it is published (checkbox "Visible to Circle K", default on for independent tests, off for in-house retests in progress). |

## 4.8 Regulatory & Compliance

Routes `/compliance/*`. The deck shows the Home card "Regulatory Compliance", the product compliance tiles and the Document Centre card "Regulatory Updates & Alerts"; the section is designed here. Purpose: show, per regulation, per product and per market, whether Circle K's packaging is compliant, on what evidence, and what is changing.

> Legal content. Regulation names, references, dates and scheme names in the seed are placeholders for layout. Zeus QA & Compliance must verify every one before go-live (OQ-10). The portal states evidence held by Zeus; it does not give legal advice. Every compliance page carries the footer "Information provided by Zeus Packaging for guidance. It is not legal advice."

**Header block.** Icon `ShieldCheck`. Title "Regulatory & Compliance". Description "Compliance status, evidence and regulatory change for Circle K packaging". Filters: Market, Product Category, Regulation, Status. Actions: "Download compliance pack" (primary; a ZIP of current evidence documents for the filtered products, with an index sheet), for `regulations.edit` "Add update" (secondary). Tabs: Overview · Compliance Matrix · EPR by Country · Updates.

### 4.8.1 Overview (`/compliance`)

| ID | Widget | Grid | Content and sample values | Interactions |
|---|---|---|---|---|
| REG-001 | KPI row (6) | R1 · 2 each | Compliance Coverage 100%, "All required documents" (D); Regulations Tracked 5 (D-derived); Products Compliant 41 of 41 (P; see OQ-05); Documents Expiring 38, "within 90 days" (D, from the Document Centre); Actions Required 5 (D, from the Document Centre), danger tint when above zero; Updates to Review 1 (D-derived: the PPWR update marked New). | Link to matrix, documents or updates with filters. |
| REG-002 | Regulation cards (5) | R2 · 12 (five equal cards; 3 + 2 below 1440 px) | One card per regulation, top border 3 px in the status colour. Content: code (weight 700), full name, legal reference, status badge, scope line, "Products in scope: n", next milestone with date, `ChevronRight`. Seed: **PPWR** — Packaging and Packaging Waste Regulation — (EU) 2025/40 — Compliant (D) — scope "All packaging placed on the EU market"; **EUDR** — EU Deforestation Regulation — (EU) 2023/1115 — Compliant (where applicable) (D) — scope "Wood- and paper-based products"; **EPR** — Extended Producer Responsibility — national schemes — Registered & reporting (all markets) (D); **Food-contact** — Framework Regulation (EC) 1935/2004, with (EU) 10/2011 for plastics and (EC) 2023/2006 on good manufacturing practice — Compliant (D); **PFAS / BPA** — (EU) 2024/3190 on bisphenols, and the PFAS limits for food-contact packaging in (EU) 2025/40 — Compliant (D). Milestones (P, to verify). | Card → regulation detail. |
| REG-003 | Compliance by regulation | R3 · 6 | Stacked status bars (DS-106), one per regulation: share of in-scope products that are Compliant (success), Review required or Expiring evidence (warning), Non-compliant or Action required (danger). Percentage of the first segment inside the bar. Seed: all 100% (P). | Bar → matrix filtered to that regulation. |
| REG-004 | Regulatory Updates & Alerts | R3 · 6 | List of the 5 newest updates: bullet in the status colour, "**PPWR** – New guidance published (Dec 2026)" with "New" marker (D); "**EPR** – Updated fee rates (IE, DK, SE)" (D); "**EUDR** – Implementation update (Q1 2027)" (D). Each shows review state for Circle K users: "To review" (warning) or "Reviewed by <name>, <date>". Link "View All Updates ›". | Row → update drawer. |
| REG-005 | Regulatory timeline | R4 · 12 | Horizontal timeline over the next 24 months, one lane per regulation, with milestone markers (diamond, status colour by days remaining) and labels. "Today" marker. Below 1024 px it becomes a dated list. Seed milestones (P, to verify): PPWR general application; PPWR recyclability and labelling stages; EUDR application dates; EPR annual reporting deadlines per market. | Marker hover: title, date, what it means for Circle K, link to the regulation. |
| REG-006 | Evidence expiring | R5 · 12 | Table of compliance evidence documents expiring within 90 days or expired: Document, SKU, Regulation, Expiry date, Days remaining, Status, Owner. Seed: includes "FSC Chain of Custody Certificate – expires in 45 days" (D, see OQ-07). | Row → document detail. |

### 4.8.2 Regulation detail (`/compliance/regulations/:code`)

| ID | Region | Specification |
|---|---|---|
| REG-010 | Header | Code and full name, legal reference (link to the official text, opens in a new tab with `ExternalLink` icon), status badge, "Last reviewed <date> by <Zeus QA name>". |
| REG-011 | Main: Summary | Plain-language sections edited by `zeus_qa` (rich text limited to paragraphs, bullet lists, bold and links): What it requires; What it means for Circle K packaging; How Zeus complies; Evidence available. |
| REG-012 | Main: Products in scope | Table: SKU, Product, Material, Status badge, Basis, Evidence document, Last reviewed, Next review. Filters by status. Export. |
| REG-013 | Main: Milestones | Timeline of dated obligations: date, title, description, status (Done, On track, At risk, Upcoming). |
| REG-014 | Side | Markets in scope (chips); Zeus owner (name, role; contact through "Ask Zeus"); documents of the regulation's category (download rows, 5 newest, link to all); updates for this regulation (5 newest). |
| REG-015 | Regulation status values | **Compliant** (success); **Registered & reporting** (success; EPR only); **Compliant (where applicable)** (success; displayed when some products are out of scope); **Review required** (warning); **Action required** (danger); **Not applicable** (neutral). The displayed regulation status is set by `zeus_qa` and is checked against product statuses: if any in-scope product is Action required the regulation cannot be saved as Compliant. |

### 4.8.3 Compliance Matrix (`/compliance/matrix`)

| ID | Element | Specification |
|---|---|---|
| REG-020 | Grid | Rows: products, grouped by store zone. Columns: PPWR, EUDR, EPR, Food-contact, PFAS / BPA, then the three sustainability attributes Recyclable, Recycled content %, Certified fibre. Cells for regulations: status icon with text for screen readers. Sticky first column and header. |
| REG-021 | Cell interaction | Tooltip: status, basis, evidence document name and expiry. Click opens a drawer with the product–regulation record: status, basis, evidence documents, review history, "Ask Zeus". `regulations.edit` can change status (reason required), basis, evidence and next review date. |
| REG-022 | Filters and export | Zone, category, material, regulation, status ("Show only items needing attention"). Excel export with text values. |
| REG-023 | Link with product checks | The matrix and the eight product tiles (CAT-025) read the same records: Food-Contact DoC ↔ Food-contact; PPWR Information ↔ PPWR; EUDR Applicability ↔ EUDR; EPR Data ↔ EPR; PFAS / BPA Statement ↔ PFAS / BPA. |

### 4.8.4 EPR by Country (`/compliance/epr`)

| ID | Element | Specification |
|---|---|---|
| REG-030 | Market cards | One card per market (Baltics has three sub-rows: Estonia, Latvia, Lithuania). Content: scheme / producer responsibility organisation; registration number; obligated party (Circle K entity, wholesaler or Zeus — OQ-11); status badge (Registered & reporting, Registration pending, Not required); last report (period and date); next report due (date and days remaining); fee basis. Seed scheme names (P, to verify): Ireland — Repak; Norway — Grønt Punkt Norge; Sweden — Näringslivets Producentansvar (NPA) with registration at Naturvårdsverket; Denmark — producer register (Dansk Producentansvar) and a collective scheme; Poland — BDO register with a packaging recovery organisation; Estonia, Latvia, Lithuania — national packaging schemes. |
| REG-031 | EPR data table | Per market and period (quarter or year, per scheme): material category, units placed on the market, weight in kg, fee rate, estimated fee (commercial only). Totals per market. Selectors: market, period. Download "EPR Data (by country)" as Excel — the same file as the Sustainability download (SUS-008). |
| REG-032 | Calculation | Weight placed on market = units delivered in the market in the period × component weight per unit, by material. Phase 1 uses seeded monthly volumes per product and market; phase 2 takes delivered volumes from SAP Business One (6.4). The page states "Calculated from delivered volumes and product weights held by Zeus." |
| REG-033 | Reporting deadlines | Each `next_due` date creates a notification to `ck_compliance` and `zeus_qa` at 30 and 7 days. |

### 4.8.5 Updates (`/compliance/updates`)

| ID | Element | Specification |
|---|---|---|
| REG-040 | List | Cards, newest first: regulation chip, title, published date, impact badge (High, Medium, Low, Information), "New" marker, markets affected, one-paragraph summary, review state. Filters: Regulation, Impact, Market, Review state. |
| REG-041 | Update drawer | Full text (what changed; who is affected; Zeus's assessment; what Circle K needs to do; what Zeus will do; effective date); source link; attached documents; affected products (list with links); comments thread (Circle K and Zeus). |
| REG-042 | Review | A user with `regulations.acknowledge` sees "Mark as reviewed" (optional note). The first acknowledgement records name and time; the update then shows as Reviewed for all Circle K users. High-impact updates that are not reviewed after 14 days notify `ck_compliance` and `ck_category` again and raise a warning alert. |
| REG-043 | Authoring (`regulations.edit`) | Form: Regulation, Title, Published date, Effective date, Impact, Markets, Summary, the five text sections, Source URL, Attachments, Affected products (multi-select), "Notify Circle K" (default on). Publishing creates notifications for `ck_compliance`, `ck_category` and `ck_viewer`, and a warning alert when impact is High or Medium ("Regulatory update – <code>" / "New guidance published – Review impacts"). Drafts are visible to Zeus only. |

## 4.9 Sustainability & PPWR

Routes `/sustainability/*`. Deck slide 4. Purpose: report the environmental performance of the packaging programme, the credentials behind it and the plan to improve it.

**Header block.** Icon `Leaf` in `success-solid`. Title "Sustainability & Circularity". Description "Circle K Packaging – Environmental Performance, Compliance and Commitments". Filters: Market / Country ("All Markets"), Product Category ("All Packaging"), Date Range ("Last 12 Months") (D). Tabs (added): Overview · Product Profile · Initiatives.

### 4.9.1 Overview (`/sustainability`)

| ID | Widget | Grid | Content and sample values (all D) | Interactions |
|---|---|---|---|---|
| SUS-001 | KPI row (6) | R1 · 2 each | **Packaging Weight Reduction** -7.5%, "vs. prior year (-132 tonnes)" (`Leaf`); **Recycled Content (avg.)** +18%, "of total packaging" (`Recycle`); **Certified Fibre (FSC/PEFC)** 100%, "of paper & board products" (`Trees`); **Estimated CO2e Reduction** -7.5%, "(~620 tCO2e)" (`Cloud`); **Packaging Recyclability** 93%, "(by weight)" (`RefreshCw`); **PPWR Readiness** 100%, "Core requirements met" (`Target`). Icons in `success-solid` on a success tint. | Each tile has an `Info` button opening the KPI's definition (Appendix B). |
| SUS-002 | Packaging Material Mix (by weight) | R2 · 4 | Donut (DS-104): centre "1,765 Tonnes" / "Total Packaging". Legend: Paper & Board 62%; Plastic (PP/PET/rPET) 24%; Compostable (D2E) 8%; Other (Foil, etc.) 6%. | Segment hover shows tonnes (1,094; 424; 141; 106 — calculated from the percentages). Segment click → Product Profile filtered by material group. |
| SUS-003 | Environmental Performance Trend | R2 · 5 | Dual-axis chart (DS-107): bars **Packaging Weight (tonnes)** `chart-2`, left axis 1,400–2,000, ticks every 100; line **CO2e (tonnes)** `chart-2-light` with markers, right axis 6,000–9,000, ticks every 500. Months Jan–Dec. Seed values read from the deck chart (6.3.6): weight from about 1,880 down to about 1,610; CO2e from about 8,450 down to about 7,100. The series are rolling 12-month totals (OQ-08). | Tooltip; table view. |
| SUS-004 | Key Sustainability Credentials | R2 · 3 | Six rows: scheme mark or icon, title weight 600, description, status at right (check icon + text). **FSC® Certified** — Responsible fibre sourcing — Certified; **PEFC® Certified** — Sustainable forest management — Certified; **Recycled Content** — Up to 100% (product dependent) — Compliant; **Recyclability** — Designed for recycling — ≥ 93%; **PPWR Alignment** — Packaging minimisation & design — Compliant; **Carbon Reporting** — Product and programme CO2e data — Available. | Row → the credential's certificate or evidence document. FSC and PEFC marks are trademarks: they are shown only as licensed artwork with Zeus's licence codes, supplied by Zeus (DS-140); until then the rows use the `Trees` icon. |
| SUS-005 | Packaging Reduction Initiatives | R3 · 5 | Three rows (most recent or largest): product image, name weight 600, change in `success-fg` weight 600, result line, status badge. **Coffee Cups (8/12/16oz)** — "-1.5 g per cup" — "= 75 tonnes less material p.a." — Delivered; **Pizza Boxes (Assorted)** — "-8% board usage" — "= 36 tonnes less material p.a." — Delivered; **Refuse Sacks** — "Higher recycled content (≥50%)" — "= 21 tonnes virgin plastic avoided p.a." — In progress. (The three total 132 tonnes, the KPI figure.) | Row → initiative drawer. "View all" → Initiatives tab. Pizza boxes and refuse sacks are not in the catalogue range (OQ-04). |
| SUS-006 | Circularity & End-of-Life | R3 · 4 | Five-step flow with arrows: **Design** (for recycling) → **Optimise** (material & weight) → **Use** (reduce waste) → **Recycle** (through local systems) → **Close the loop** (circular materials). Icons: Design `PencilRuler`, Optimise `Settings`, Use `Recycle`, Recycle `Trash2`, Close the loop `RefreshCw`, all in `success-solid`. | Each step opens a popover with two or three sentences of explanation and a link to the relevant initiative list or document (text maintained in settings). |
| SUS-007 | Product Sustainability Profile – Circle K Range | R4 · 7 | Table, first 4 rows, link "View full product list ›". Columns: (thumbnail), SKU, Product Description, Material, Recycled Content, Weight (each), Recyclability, FSC/PEFC, PPWR Status. Seed: CK-CUP-08 — Hot Cup 8oz (DW) — Paper (FSC) — 0% — 8.5 g — ✓ Recyclable — ✓ FSC — Compliant; CK-CUP-12 — Hot Cup 12oz (DW) — Paper (FSC) — 0% — 11.0 g — ✓ Recyclable — ✓ FSC — Compliant; CK-LID-12 — Lid – Black (12oz) — rPET — 50% — 2.6 g — ✓ Recyclable — "–" — Compliant; CK-BAG-170 — Retail Bag 170×170 — Paper (FSC) — 100% — 6.8 g — ✓ Recyclable — ✓ FSC — Compliant. | Row → product, Compliance tab. Link → Product Profile tab. |
| SUS-008 | Compliance & Reporting | R4 · 3 | Five download rows (DS-091): PPWR Compliance Pack; EPR Data (by country); Packaging Weight & Material Report; CO2e Emissions Report; Sustainability QBR (Report). Each is a pinned document or a generated file: the EPR data and the weight & material report are generated as Excel from current data for the active filters; the others are the latest approved document of their type. | Name → document or report; icon → download. |
| SUS-009 | Zeus & Circle K Sustainability Goal | R4 · 2 | Panel with image background (DS-147), white `Leaf` icon and title "Zeus & Circle K Sustainability Goal"; below on white: `Target` icon and "Reduce packaging material by 10% by 2028". Added: a thin progress bar and "7.5% achieved" under the text. | → Initiatives tab. Goal text, target and year are settings. |

### 4.9.2 Product Profile (`/sustainability/products`)

| ID | Element | Specification |
|---|---|---|
| SUS-020 | Table | All products. Columns as SUS-007 plus: Store Zone, Material group, Recycling stream, Carbon footprint (kg CO2e per 1,000 units), Annual volume (units), Annual weight (tonnes). Filters: Zone, Category, Material group, Recyclable (Yes, No, To confirm), Certified fibre, PPWR status. Sort by any column. Export. |
| SUS-021 | Summary strip | Above the table, recomputed for the filtered rows: products n; total weight (tonnes); weighted recycled content %; recyclable share by weight %; certified-fibre share of paper and board products %. |
| SUS-022 | Recyclability cell | "✓ Recyclable" (success), "✗ Not recyclable" (danger), "To confirm" (`ink-500`). FSC/PEFC cell: "✓ FSC", "✓ PEFC", "–" (not a fibre product), "To confirm". PPWR Status: Compliant, Review required, Action required. |

### 4.9.3 Initiatives (`/sustainability/initiatives`)

| ID | Element | Specification |
|---|---|---|
| SUS-030 | KPI strip (4) | Material saved per year 132 tonnes (D); Initiatives delivered 2 (D); In progress 1 (D); Progress to 2028 goal 7.5% of 10% (D). |
| SUS-031 | List | Cards or table (toggle): Title, Area (Weight reduction, Recycled content, Material switch, Reuse, Recyclability, Logistics), Products affected, Change, Impact per year (tonnes, tCO2e, and € saving for commercial roles), Status (Proposed, Approved, In progress, Delivered, Stopped), Delivered / target date, Owner. Filters: Status, Area. |
| SUS-032 | Initiative drawer | Description; baseline and new specification; impact calculation (units per year × change per unit); products (links); linked NPD project (link); evidence documents; timeline. `sustainability.edit` can create and edit. An initiative with a € saving also appears in Commercial → Savings (COM-030). |

| ID | Rule |
|---|---|
| SUS-040 | Every sustainability figure has a definition and a method note (Appendix B), opened from the `Info` button on the tile or card. |
| SUS-041 | Phase 1 figures are seeded from the deck and stored in `metrics_monthly` and `settings`; they are not recalculated from product data, because the deck figures refer to a wider range than the catalogue (OQ-04). The setting `kpi.mode` (`seed` or `computed`, per metric) switches a metric to its formula once the underlying data is loaded (6.3.7). |
| SUS-042 | CO2e is written "CO₂e" in the interface (subscript 2), "tCO₂e" for tonnes. |
| SUS-043 | Improvements over the deck: definitions behind every figure; goal progress shown; downloads state their period and filters in the file; the trend chart has a table view. |

## 4.10 Pricing & Commercial

Routes `/commercial/*`. Whole section requires `commercial.view`. The deck shows the Home KPI "Annual Spend", the shortcut "Pricing & Savings", the price column "€xx.xx" and the product "Pricing" tab; the section is designed here. Purpose: one agreed view of prices, spend, savings and contract terms.

**Header block.** Icon `Coins`. Title "Pricing & Commercial". Description "Agreed prices, spend, savings and agreements for the Circle K packaging programme". Global filters. Actions: "Export price list" (secondary); for `prices.publish` "New price notice" (primary). Tabs: Overview · Price List · Agreements · Savings · Price Notices.

> Confidentiality. Every page in this section shows a "Commercial – confidential" chip beside the title. Exports carry the same words in the file header and footer.

### 4.10.1 Overview (`/commercial`)

| ID | Widget | Grid | Content and sample values | Interactions |
|---|---|---|---|---|
| COM-001 | KPI row (6) | R1 · 2 each | Annual Spend €12.6M ▼ -3.2% vs prior year (D); Savings Delivered €412k year to date, target €500k (P); Average Price Change -1.8% vs prior year, volume-weighted (P); Active Agreements 2 (P); Price List Valid To 30 Jun 2027 (P), warning tint within 90 days; Notices Awaiting Response 1 (P). | Link to tabs. |
| COM-002 | Spend trend | R2 · 8 | Bars: monthly spend (`chart-1`); dashed line: prior year (`chart-6`). Toggle: Spend (€) / Volume (cases). Seed (P): twelve monthly values totalling €12.6M, following the shape of the usage chart. | Tooltip; table view. |
| COM-003 | Spend by store zone | R2 · 4 | Donut: spend share per zone in zone solid colours, centre "€12.6M". Seed shares (P): Coffee Station 38%, Cold Drinks 9%, Food Preparation 7%, Bakery & Sandwiches 8%, Salads 5%, Hot Food Counter 12%, Takeaway & Checkout 10%, Food Service 11%. | Segment → Price List filtered by zone. |
| COM-004 | Spend by market | R3 · 6 | Horizontal bars per market, value labels, share of total. Seed (P): Sweden €2.9M, Poland €2.6M, Ireland €2.3M, Norway €1.9M, Denmark €1.3M, Baltics €0.8M, Other €0.8M (total €12.6M). | Bar → sets Market filter. |
| COM-005 | Top products by spend | R3 · 6 | Table, 8 rows: SKU, Product, Cases, Spend, Share %, Price change vs prior year %. | Row → product Pricing tab. |
| COM-006 | Savings summary | R4 · 6 | Bar per savings type (Specification change, Material change, Logistics, Volume / rebate, Range rationalisation): delivered against target. Link to Savings tab. | – |
| COM-007 | Agreements and notices | R4 · 6 | Two short lists: agreements ending within 180 days (title, end date, days remaining); price notices not yet effective (title, effective date, status). | Row → drawer. |

### 4.10.2 Price List (`/commercial/prices`)

| ID | Element | Specification |
|---|---|---|
| COM-010 | Table | Columns: (thumbnail), SKU, Description, Size, Material, Case Qty, Pallet (cases), CBM, Price per case, Price per 1,000 units, Currency, Valid from, Valid to, Last change % (signed; increases `danger-fg`, decreases `success-fg`, with the effective date as tooltip). The first eight columns match the Home quick view (D). Prices with no value show "To confirm" (the deck's "€xx.xx"). |
| COM-011 | Filters | Global filters; Zone; "Changed in last 90 days"; "Price to confirm"; keyword. Currency selector when prices exist in more than one currency (prices are held per market currency if agreed so — OQ-12; the seed uses EUR only). |
| COM-012 | History drawer | Opened by a row click: product summary; step-line chart of price over time; table (Effective date, Price, Change %, Reason, Notice reference); volume and spend for the last 12 months. |
| COM-013 | Export | Excel and CSV with the visible columns, a "Commercial – confidential" header, export date and user. |
| COM-014 | Editing (`prices.publish`) | Prices are not edited in the table. A price changes only through a price notice (5.11) or, for the first load and corrections, through "Import price list (CSV)" with validation report, preview of changes (old, new, %), required reason, and commit. Both write `price_history`. |

### 4.10.3 Agreements (`/commercial/agreements`)

| ID | Element | Specification |
|---|---|---|
| COM-020 | Table | Title, Type (Supply agreement, Price agreement, Rebate, Service level, Non-disclosure), Scope (markets, zones), Start date, End date, Notice period, Status (Draft, Active, Expiring — within 180 days, Expired, Terminated), Value (annual, optional), Document. Seed (P): "Circle K – Zeus Packaging Supply Agreement" (Active, 1 Jul 2025 – 30 Jun 2028); "Price Agreement 2026/27" (Active, 1 Jul 2026 – 30 Jun 2027). |
| COM-021 | Drawer | Key terms as key–value (payment terms, incoterm, price review mechanism, service levels: availability ≥ 98.0%, OTIF ≥ 98.5%, quality ≥ 99.5% (D targets)), contacts on both sides, linked documents (the signed agreement, visibility `commercial`), renewal timeline. |
| COM-022 | Alerts | Agreement end dates notify `ck_category` and `zeus_am` at 180, 90 and 30 days. |

### 4.10.4 Savings (`/commercial/savings`)

| ID | Element | Specification |
|---|---|---|
| COM-030 | Tracker table | Initiative, Type, Products, Annualised saving (€), Delivered to date (€), Status (Idea, Approved, In progress, Delivered, Stopped), Start date, Owner, linked sustainability initiative or NPD project. Totals row. Seed (P): three rows mirroring the deck's reduction initiatives with € values, plus two logistics items, totalling €412k delivered. |
| COM-031 | Chart | Cumulative savings delivered by month against the annual target line. |
| COM-032 | Editing | `zeus_am` creates and updates; `ck_category` can comment and mark a delivered saving as "Agreed" (records name and date). A saving counts toward the KPI when Delivered; the "Agreed" mark is shown as a check beside it. |

### 4.10.5 Price Notices (`/commercial/notices`)

| ID | Element | Specification |
|---|---|---|
| COM-040 | List | Reference (`PN-2026-003`), Title, Issued, Effective date, Products (count), Average change %, Status (Draft — Zeus only, Issued, Acknowledged, Queried, Effective, Withdrawn). |
| COM-041 | Drawer | Covering text (reason — for example raw-material index movement — and basis); lines table: SKU, Product, Current price, New price, Change %, Effective date; attached evidence; thread of comments; actions. Circle K (`prices.acknowledge`): "Acknowledge" (confirm modal) or "Query" (comment required). Zeus (`prices.publish`): Edit while Draft, Issue, Withdraw (reason), Respond to query. |
| COM-042 | New notice (form) | Title; reason; effective date (at least the notice period in the agreement ahead; a shorter period needs the checkbox "Shorter notice agreed with Circle K" and a note); lines — add products singly or by filter, set a new price per line or apply a percentage to all; attachments. Save draft; Issue. Workflow in 5.11. |

## 4.11 Innovation & NPD

Routes `/innovation/*`. Not in the deck beyond the Home shortcut tile; designed here. Purpose: a shared pipeline of new and improved packaging — ideas from either side, taken through stage gates to launch, with Circle K's decisions on record.

**Header block.** Icon `Lightbulb` in `warning-solid`. Title "Innovation & NPD". Description "New product development and packaging improvements for Circle K". Filters: Product Category, Stage, Owner, Benefit type (Cost, Sustainability, Performance, Regulatory, Range). View toggle (DS-048): Board · List · Timeline. Action: "Submit an idea" (primary, `npd.submit`).

Stages, in order: **Idea** → **Feasibility** → **Development** → **Sampling & Trial** → **Approval** → **Launch** → **Launched**. Side states: **On hold**, **Rejected**. Gates G1 to G5 sit between the first six stages (5.6).

| ID | Widget | Grid | Content and sample values | Interactions |
|---|---|---|---|---|
| NPD-001 | KPI row (6) | R1 · 2 each | Active Projects 7 (P; every project not Launched, Rejected or On hold); In Trial 2 (P); Launched 3, "last 12 months" (P); Ideas Awaiting Review 2 (P); Average Time to Launch 5.2 months (P); Projected Material Saving 48 tonnes p.a. (P), from active projects. | Link to filtered views. |
| NPD-002 | Board view | R2 · 12 | Six columns (Idea to Launch), each with a header (stage name, count) on `canvas-alt`, cards stacked beneath. A collapsed strip at the right shows counts for Launched, On hold and Rejected and expands on click. Columns scroll vertically on their own; the board scrolls horizontally below 1280 px. | Drag a card to the next stage (only with `npd.manage`, and only if the gate rules allow — otherwise the card snaps back and a toast explains what is missing). Every card also has a "Move to…" menu (DS-167). |
| NPD-003 | Project card | In board | Reference (`NPD-014`), title weight 600 (two lines), zone chip, benefit chips (up to 2), owner avatar, target launch date, progress bar (gate checklist completion of the current stage), and a `Clock` badge "Awaiting Circle K decision" (pending) when a gate is submitted. | Click → project detail. |
| NPD-004 | List view | R2 · 12 | Table: Reference, Title, Zone / category, Stage, Benefit, Owner, Started, Target launch, Days in stage, Gate status, Projected impact. Sort and export. | Row → detail. |
| NPD-005 | Timeline view | R2 · 12 | Gantt-style rows per project from start to target launch, segments coloured by stage, gate diamonds, "Today" line; quarter headers. | Bar → detail. |

Seed projects (P; the first three mirror the deck's initiatives): NPD-009 "Coffee cup lightweighting (-1.5 g per cup)" — Launched; NPD-010 "Pizza box board reduction (-8%)" — Launched; NPD-011 "Refuse sacks with ≥50% recycled content" — Sampling & Trial; NPD-012 "Fibre-based lid for 8oz hot cup (replace PS)" — Feasibility; NPD-013 "Dome lid in 100% rPET" — Development; NPD-014 "Reusable cup pilot (PPWR reuse)" — Idea; NPD-015 "Wooden cutlery: unwrapped bulk pack option" — Idea; NPD-016 "Hot food bag: mono-material grease barrier" — Sampling & Trial; NPD-017 "Salad bowl lid: rPET 50% to 100%" — Approval; NPD-008 "12oz cup sleeve removal with double-wall cup" — Launched.

**Project detail (`/innovation/:ref`).** Main (8) and side (4).

| ID | Region | Specification |
|---|---|---|
| NPD-010 | Header | Reference, title, stage badge, zone chip. Actions: `npd.manage` — Edit, "Submit gate for decision", "Move to…", Put on hold, Reject (reason required), Reopen; `npd.decide` when a gate awaits Circle K — "Approve gate", "Request changes", "Reject" (comment required for the last two); all — "Follow" (notifications on change). |
| NPD-011 | Stage tracker | Stepper (DS-127) of the seven stages with the date each was entered. |
| NPD-012 | Main: Overview | Problem or opportunity; proposed solution; current product(s) affected (links); target markets; benefits as a small table (Benefit type, Measure, Baseline, Target, Evidence) — for example "Sustainability · material per unit · 2.6 g · 2.1 g". |
| NPD-013 | Main: Gate checklist | For the current stage, the gate's criteria as a checklist (5.6): each item has owner side (Zeus or Circle K), status (Open, Done, Not applicable), evidence link, completed by and date. Past gates are collapsed with their decision, decider and date. |
| NPD-014 | Main: Samples and trials | Linked sample requests (reference, status, feedback outcome); trial records (stores or market, start and end dates, result summary, document). "Request sample" for the project's prototype product. |
| NPD-015 | Main: Discussion | Thread (DS-128) open to all roles that can view the project. Attachments allowed. |
| NPD-016 | Side | Owner (Zeus), Circle K sponsor, submitted by, started, target launch, days in current stage; projected impact (tonnes per year, tCO2e per year, € per year for commercial roles); documents; history timeline. |
| NPD-017 | Launch | Moving to Launched requires a catalogue product: either "Create new product" (opens the product form pre-filled; status In development until approved) or "Link to existing product" (specification change). The launched project shows the product link, and a sustainability initiative or saving can be created from it in one step. |

**Submit an idea (`/innovation/new`).** Form, maximum width 720 px.

| ID | Field | Specification |
|---|---|---|
| NPD-020 | Title | Required, 120 characters. |
| NPD-021 | What is the problem or opportunity? | Required, text area, 2,000 characters. |
| NPD-022 | What do you suggest? | Optional, text area, 2,000 characters. |
| NPD-023 | Store zone / product | Optional: zone select and product multi-select. |
| NPD-024 | Expected benefit | Checkboxes: Cost, Sustainability, Performance, Regulatory, Range. At least one. |
| NPD-025 | Markets | Multi-select, default the user's scope. |
| NPD-026 | Attachments | Up to 5 files, 20 MB each (images, PDF, Office). |
| NPD-027 | Submit | Creates a project in stage Idea, status "Awaiting review", notifies `zeus_am`. The submitter follows the project automatically. Toast with link. |

## 4.12 Complaints & CAPA

Routes `/complaints/*`. Not in the deck; designed here. Purpose: Circle K raises a quality or service complaint in two minutes, sees who owns it and what is being done, and agrees the corrective and preventive action (CAPA). Lifecycle and service levels in 5.3.

**Header block.** Icon `MessageSquareWarning`. Title "Complaints & CAPA". Description "Raise and track complaints, root-cause investigations and corrective actions". Filters: Market, Product Category, Date Range, Status, Severity, Type. Action: "Raise a complaint" (primary, `complaints.raise`).

### 4.12.1 Overview and list (`/complaints`)

| ID | Widget | Grid | Content and sample values (P) | Interactions |
|---|---|---|---|---|
| CAP-001 | KPI row (6) | R1 · 2 each | Open Complaints 4, sub-label "1 awaiting Circle K"; Raised in Period 23 ▼ -5 vs prior period (down is good); Complaints per Million Units 1.7, target ≤ 3.0; Average First Response 6 h, target ≤ 1 working day; Average Time to Close 12 days, target ≤ 30 days; CAPA Actions Open 3, sub-label "0 overdue" (danger tint when any is overdue). | Tiles set the list filters. |
| CAP-002 | Complaints by month | R2 · 7 | Stacked bars per month by severity (Critical `danger-solid`, Major `warning-solid`, Minor `chart-1-light` with outline), with a line for complaints per million units on the right axis. | Tooltip; table view. |
| CAP-003 | Complaints by type | R2 · 5 | Horizontal bars, descending: Quality defect; Damage in transit; Short or late delivery; Wrong product or label; Print / artwork; Contamination / foreign matter; Food safety; Other. Seed: 9, 5, 4, 2, 2, 1, 0, 0. | Bar → list filter. |
| CAP-004 | List | R3 · 12 | Quick chips: "Open" (default), "Awaiting my action", "Mine", "Closed", "All". Table: Reference (`CMP-2026-0031`); Raised (date); Product (SKU and name); Market; Type; Severity badge (Critical danger, Major warning, Minor neutral); Status badge; Owner (Zeus); Age (days; `danger-fg` when a service level is breached); Next action ("Zeus: investigation due 18 Dec" or "Circle K: review CAPA plan"). Default sort: open first, then severity, then age descending. | Row → detail. Export. |

### 4.12.2 New complaint (`/complaints/new`)

Single-column form, maximum width 720 px, in three titled groups. Usable at 360 px (DS-152).

| ID | Field | Specification |
|---|---|---|
| CAP-010 | **What is affected** — Product | Required. Search select by SKU or name; "Product not listed" reveals a free-text field. Pre-filled from `sku`. |
| CAP-011 | Market | Required. Markets in scope. |
| CAP-012 | Store / site or wholesaler | Optional text, 120 characters ("Store number or name"). |
| CAP-013 | Batch / lot code | Optional, 40 characters, helper "Printed on the case label". When it matches a batch, the form shows "Batch found: produced <date> at <site>". Pre-filled from `batch`. |
| CAP-014 | Order or delivery reference | Optional; search select of the user's orders; pre-filled from `order`. |
| CAP-015 | **What happened** — Type | Required. The eight types in CAP-003. |
| CAP-016 | Severity | Required. Radio cards with guidance: **Critical** — "Food safety risk, injury, or product unusable across a market"; **Major** — "Product not fit for use in several stores or a full delivery affected"; **Minor** — "Isolated or cosmetic issue". Choosing type "Food safety" forces Critical. |
| CAP-017 | Quantity affected | Optional number with unit select (units, cases, pallets). |
| CAP-018 | Date noticed | Required, default today, not in the future. |
| CAP-019 | Description | Required, 20 to 4,000 characters. Helper "What did you find, where, and how was it noticed?" |
| CAP-020 | Photographs and files | Up to 10 files, 20 MB each; images (JPEG, PNG, HEIC, WebP), PDF, video (MP4, up to 100 MB). On a phone the control offers the camera. Helper "Include a photo of the defect and of the case label." |
| CAP-021 | **What you need** — Requested outcome | Checkboxes: Replacement, Credit (shown only with `commercial.view`), Investigation and report, Information only. |
| CAP-022 | Product on hold? | Radio: "Affected stock has been isolated" / "Stock is still in use" / "Not known". |
| CAP-023 | Contact | Defaults to the user; optional alternative name and phone. |
| CAP-024 | Submit | "Submit complaint" (primary), "Save draft", "Cancel". On submit: reference issued, toast with link, notifications per 5.3. A Critical complaint also shows a modal: "Zeus QA has been alerted. For an urgent food-safety issue also call <setting `portal.emergency_phone`>." |

### 4.12.3 Complaint detail (`/complaints/:ref`)

Main (8) and side (4).

| ID | Region | Specification |
|---|---|---|
| CAP-030 | Header | Reference, title (type + product), severity badge, status badge, "Raised by <name>, <date>". Actions depend on status and permission (5.3). |
| CAP-031 | Progress | Stepper: Raised → Acknowledged → Investigation → CAPA plan → Implementation → Verification → Closed. Under the stepper a service-level strip: "Acknowledged in 2 h (target 1 working day) · Investigation due 18 Dec (5 working days left)". Breached targets in `danger-fg`. |
| CAP-032 | Main: Details | The submitted fields, read-only; photographs as a thumbnail gallery with lightbox; links to product, batch, order. |
| CAP-033 | Main: Investigation | Completed by Zeus (`complaints.investigate`): containment action taken; root cause category (Material, Machine, Method, People, Measurement, Transport / handling, Supplier, Not confirmed) and description; method used (5 Whys, fishbone, other) with the analysis as text or attached file; batches and quantities affected; conclusion (Justified, Partly justified, Not justified — with reasons). Visible to Circle K once marked "Share with Circle K". |
| CAP-034 | Main: CAPA plan | Table of actions: number, type (Correction, Corrective, Preventive), description, owner (name and organisation), due date, status (Open, In progress, Done, Verified, Overdue — derived when past due and not Done), evidence (files), completed date. Zeus adds and updates actions. Circle K's decision on the plan is shown above the table: "Awaiting Circle K" / "Accepted by <name>, <date>" / "Changes requested by <name>, <date>: <comment>". |
| CAP-035 | Main: Outcome | Shown from Verification: effectiveness check (what was checked, result, date, by whom); commercial resolution (replacement quantity, credit note reference and value — value only with `commercial.view`); closure statement. |
| CAP-036 | Main: Conversation | Thread (DS-128) between Circle K and Zeus with attachments. Zeus users can tick "Internal note" — such messages have a `warning-bg` background and are never returned to Circle K by the API. |
| CAP-037 | Side | Owner (Zeus QA), Zeus account manager, Circle K contact; key dates (raised, acknowledged, investigation shared, plan accepted, closed); linked records (product, batch, order, shipment, audit finding, related complaints on the same batch or product in the last 90 days — shown as a warning when two or more exist: "3 complaints on this product in 90 days"); history timeline of every status change. |
| CAP-038 | Export | "Download complaint report (PDF)" — an 8D-style summary from the same fields, through the print layout. |

## 4.13 Reports & QBR

Routes `/reports/*`. The deck shows downloads named "Sustainability Report (Q3)" and "Sustainability QBR (Report)"; the section is designed here. Purpose: a library of periodic reports, and a builder that assembles a quarterly business review (QBR) pack from portal data with Zeus commentary. Workflow in 5.7.

**Header block.** Icon `FileChartColumn`. Title "Reports & QBR". Description "Performance reports and quarterly business review packs". Filters: Market, Date Range, Report type. Action: "New report" (primary, `reports.build`).

### 4.13.1 Library (`/reports`)

| ID | Widget | Grid | Content | Interactions |
|---|---|---|---|---|
| RPT-001 | Next QBR card | R1 · 4 | "Next QBR: Q4 2026 — 21 Jan 2027" (P; setting `qbr.next_date`), status of the pack (Not started, Draft, In review, Published), and for Zeus a "Continue" button. | → builder or viewer. |
| RPT-002 | Latest published | R1 · 8 | Three cards for the newest published reports: type chip, title, period, published date, "New" marker if unopened, buttons "Open" and "Download". Seed (P unless marked): "QBR Pack – Q3 2026"; "Sustainability Report (Q3)" (D); "Monthly Performance Pack – November 2026". | Open → viewer. |
| RPT-003 | Report table | R2 · 12 | Columns: Title, Type, Period, Markets, Status (Draft, In review, Published, Archived — drafts and reviews visible to Zeus only), Published date, Published by, Acknowledged (Circle K name and date, or "–"), actions (Open, Download PDF, Download data). Filters as header, plus keyword. Default sort: published date descending. | Row → viewer. |
| RPT-004 | Open actions from reviews | R3 · 12 | Table of actions recorded against QBRs that are not closed: Action, Raised in (report link), Owner (name, organisation), Due date, Status (Open, In progress, Done, Overdue). | Inline status update by the owner or `zeus_am`. |

Report types: **QBR pack** (quarterly), **Monthly performance pack**, **Sustainability report**, **EPR data pack**, **Complaints & CAPA summary**, **Ad hoc**.

### 4.13.2 Report viewer (`/reports/:id`)

| ID | Region | Specification |
|---|---|---|
| RPT-010 | Header | Title, type chip, period, markets, status badge, published date. Actions: "Download PDF" (print layout), "Download data (Excel)" (one sheet per section's data), "Acknowledge" (`reports.acknowledge`, Circle K, published QBR packs only), "Add action" (`reports.acknowledge`), for Zeus "Edit" (while Draft), "Archive". |
| RPT-011 | Body | A paged document, A4 landscape proportion on screen (max width 1120 px, centred), with a left contents list (sticky) linking to sections. Each section is a white page-card: section title; the section's widgets rendered from a **data snapshot stored at publication**, so a published report never changes when live data changes; then "Zeus commentary" (rich text) and, where given, "Circle K comments". |
| RPT-012 | QBR sections (in order; each can be switched off in the builder) | 1 Cover (logos per DS-143, title, period, markets, date). 2 Executive summary (commentary; scorecard of the eight Executive Dashboard KPIs for the quarter against target and against the previous quarter). 3 Supply performance (availability, OTIF trend; stock by market; late or short orders listed). 4 Quality (acceptance trend; defects by type; audits in the quarter). 5 Complaints & CAPA (counts by type and severity; per million units; open CAPAs; closed in quarter). 6 Compliance (regulation status; updates in the quarter; documents expiring). 7 Sustainability (the six KPIs; material mix; initiatives). 8 Commercial (spend against prior year; savings; price changes) — included only for commercial roles: a reader without `commercial.view` gets the report without section 8. 9 Innovation (pipeline by stage; launches; decisions needed). 10 Actions (previous actions and their status; new actions). 11 Appendix (KPI definitions). |
| RPT-013 | Comments | A comment thread per section, collapsed by default, with a count. Circle K and Zeus can comment on a published report. |
| RPT-014 | Acknowledgement | "Acknowledge" opens a modal: "I confirm Circle K has reviewed this report" with optional note. Records name and time, shown in the header and library. It does not lock comments or actions. |

### 4.13.3 Report builder (`/reports/builder`, `/reports/builder/:id`)

Wizard with four steps (stepper at the top; Back, Next, Save draft always available).

| ID | Step | Specification |
|---|---|---|
| RPT-020 | 1 Set-up | Type (required); Title (pre-filled, for example "QBR Pack – Q4 2026"); Period — quarter picker for QBR, month for monthly pack, custom range otherwise; Markets (all or selected); Comparison (previous period, same period last year). |
| RPT-021 | 2 Sections | Checklist of the sections for the type, reorderable with up / down buttons; "Add custom section" (title + rich text + optional uploaded image or file). |
| RPT-022 | 3 Content | One panel per section: a live preview of its widgets for the chosen period and markets, with "Refresh data"; a commentary editor (rich text: paragraphs, bullets, bold, links; 5,000 characters); an optional "Highlights" list (up to 5 bullets) shown at the top of the section. A section with no data shows "No data for this period" and can be switched off. |
| RPT-023 | 4 Review and publish | Full preview as the reader will see it; checklist "Every section has commentary", "Actions reviewed", "Commercial section checked"; "Submit for review" (status In review; notifies `reports.publish` users) or, for `reports.publish`, "Publish" — a confirm modal that states who will be notified. Publishing freezes the data snapshot. A published report can be withdrawn to Draft only by `zeus_admin` with a reason; that is logged and Circle K is notified of the reissue. |
| RPT-024 | Scheduled drafts | A monthly job on the third working day creates a Draft "Monthly Performance Pack – <month>" for the previous month and notifies `zeus_am`. Ten working days before `qbr.next_date` a Draft QBR pack is created the same way. |
| RPT-025 | Uploaded reports | "Upload a finished report" lets Zeus publish a PDF produced elsewhere as a report (type, title, period, file); it appears in the library with Open (inline PDF viewer) and Download, and is also registered in the Document Centre under "Other (Audits, Policies, QBRs)". |

## 4.14 Document Centre

Routes `/documents/*`. Deck slide 5. Purpose: the single controlled library of every product, technical, quality, compliance and commercial document, with versions, expiry and approval. Workflow in 5.4.

**Header block.** Icon `Folder`. Title "Document Centre". Description "All product, technical, quality, compliance and commercial documents for Circle K". Actions (D): "Upload Document" (secondary, `CloudUpload`, `documents.upload`); "Manage Access" (secondary, `Users`, `documents.manage_access`); "Document Alerts" with a red count badge "5" (secondary, `Bell`) → `/documents/alerts`. The badge counts open document alerts relevant to the user (expired, expiring within 30 days, rejected, pending the user's approval). Filter (added): Market.

### 4.14.1 Overview (`/documents`)

| ID | Widget | Grid | Content and sample values | Interactions |
|---|---|---|---|---|
| DOC-001 | KPI row (5 tiles, 2.4 columns each) | R1 | **All Documents** 1,842 (`FileText`, blue); **Approved & Current** 1,706 (`CircleCheck`, success); **Expiring (≤ 90 days)** 38 (`Clock`, warning); **Action Required** 5 (`TriangleAlert`, danger tint); **Latest Revisions** 134 (`History`, pending colour), sub-label "last 90 days" (added). Values (D). The build computes all five (definitions DOC-040). With the seed, All Documents is 1,742, the sum of the category counts (OQ-16). | Each tile → `/documents/browse` with the matching status filter. |
| DOC-002 | Browse by Category | R2–R3 · 4 | List of 12 rows: icon, category name, count chip at right. (D): Product Specifications 412; Technical Data & Artwork 278; Quality & Testing Reports 196; Food Contact & Migration 145; Regulatory Compliance 187; PPWR Documentation 96; EUDR & Sourcing 38; EPR (by Country) 74; Certificates (FSC/PEFC/ISO/BRC) 126; Sustainability & Carbon Data 84; Commercial (Prices & Agreements) 52; Other (Audits, Policies, QBRs) 54. Icons: `FileText`, `Image`, `FlaskConical`, `Utensils`, `ShieldCheck`, `Leaf`, `Trees`, `Recycle`, `Award`, `Sprout`, `Coins`, `Folder`. "Commercial" is not rendered without `commercial.view`. | Row → `/documents/browse?category=<slug>`. Counts are of documents the user may see. |
| DOC-003 | Quick Access | R2 · 8 | Seven tiles (D): Coffee Cups & Lids; Hot Food Packaging; Salad & Cold Food; Bags & Sacks; Gloves & PPE; Food Prep (Film, Foil, Parchment); All Products. Tile: 96 × 96 px, icon in the family colour, two-line label weight 600. Selected tile: 2 px `blue-500` border, `blue-50` background (D: Coffee Cups & Lids). Icons: `CupSoda`, `Sandwich`, `Salad`, `ShoppingBag`, `Hand`, `ScrollText`, `Files`. | Selecting a tile sets the family for DOC-004 (`?family=`). "Gloves & PPE" has no products in the seed range and shows the empty state (OQ-04). |
| DOC-004 | Key documents table | R3 · 8 | Title "<Family> – Key Documents" (D: "Coffee Cups & Lids – Key Documents"). Right: "Product:" select listing the family's products as "<SKU> – <name>" (D: "CK-CUP-12 – 12oz DW Cup"), default the family's first product by SKU, and "View All (n)" (D: 26) → `/documents/browse?sku=…`. Table columns (D): (file-type icon), Document Name, Product / SKU, Document Type, Version, Issue Date, Expiry Date, Status, (download). Ten rows: the product's current documents ordered by document type priority (Specification, Food Contact, Testing, Regulatory, EPR, Certification, Sustainability, Artwork, Audit). Seed rows in 6.3.5 (D). Status uses the inline variant (DS-081): Current, Expiring, Action Required. | Row → document detail. Download icon → file. |
| DOC-005 | Regulatory Updates & Alerts | R4 · 5 | Same data as REG-004 (D): "PPWR – New guidance published (Dec 2026)" New; "EPR – Updated fee rates (IE, DK, SE)"; "EUDR – Implementation update (Q1 2027)". Link "View All Updates ›" → `/compliance/updates`. | Row → update drawer. |
| DOC-006 | Document Status by Category | R4 · 7 | Four stacked status bars (DS-106) (D): Specification 96%; Compliance 93%; Testing 98%; Certificates 100%. Segments: Current (success), Expiring ≤ 90 days (warning), Action Required (danger). Legend right. Groups: Specification = Product Specifications + Technical Data & Artwork; Compliance = Food Contact & Migration + Regulatory Compliance + PPWR Documentation + EUDR & Sourcing + EPR (by Country); Testing = Quality & Testing Reports; Certificates = Certificates. The percentage printed is the Current share excluding expiring. | Bar segment → browse with that group and status. |

### 4.14.2 Browse (`/documents/browse`)

| ID | Element | Specification |
|---|---|---|
| DOC-010 | Layout | Left filter panel (3 columns): Category (12, with counts), Family (7), Product (search select), Document type, Status (Current, Expiring, Action Required, Pending approval, Rejected, Draft, Superseded, Archived — the last five only for roles that may see them), Market, Issued between, Expires between, Uploaded by organisation. Right (9 columns): keyword search over name, SKU and tags; active-filter chips; table. |
| DOC-011 | Table | Columns: (checkbox), (file icon), Document Name, Product / SKU, Category, Document Type, Version, Issue Date, Expiry Date, Status, Uploaded by, (download). Sort by any column; default Issue Date descending. Bulk actions on selected rows: "Download as ZIP" (maximum 50 files or 200 MB), for approvers "Approve", for `documents.archive` "Archive". |
| DOC-012 | Views | Toggle table / grid. Grid shows document cards (thumbnail of page 1 for PDFs and images when available, otherwise the type icon; name; SKU; status). |
| DOC-013 | Empty | DS-111, plus for uploaders "Upload a document". |

### 4.14.3 Document detail (`/documents/:id`)

Main (8) and side (4).

| ID | Region | Specification |
|---|---|---|
| DOC-020 | Header | Name, version chip ("v2.1"), status badge, file type and size. Actions: "Download" (primary); "Upload new version" (`documents.upload`); "Approve" / "Reject" (approvers, when Pending approval; reject needs a reason); "Archive" (`documents.archive`, reason required); "Subscribe to alerts" toggle; "Copy link"; "Ask Zeus about this document". |
| DOC-021 | Main: Preview | Inline viewer: PDFs in the browser's PDF viewer inside a sandboxed frame; images inline; other types show the icon and "Preview not available — download to view". |
| DOC-022 | Main: Versions | Table: Version, Issue date, Expiry date, Status (Current, Superseded, Rejected, Pending approval), Uploaded by, Approved by, Change note, download. Older versions remain downloadable by roles that may see the document. |
| DOC-023 | Side: Properties | Category; Document type; Family; Products (chips with links; a document can cover several SKUs); Market(s) ("All markets" or a list); Regulation(s); Issue date; Expiry date and days remaining (badge); Issuing body / laboratory; Reference number; Language; Tags; Visibility (All users, Commercial, Zeus internal); Uploaded by and date; Approved by and date; Checksum (SHA-256, first 12 characters, for integrity checks). Editable by approvers ("Edit properties"). |
| DOC-024 | Side: Used in | Where the document is evidence: product checks, product–regulation records, test results, audits, certificates, reports. |
| DOC-025 | Side: Activity | Timeline: uploaded, submitted, approved, rejected, new version, archived, alerts sent. Zeus roles also see the download log (user, time). |

### 4.14.4 Upload Document (modal, 880 px)

| ID | Field | Specification |
|---|---|---|
| DOC-030 | File(s) | Drop zone (DS-046). Up to 20 files per upload, 50 MB each. Allowed types: PDF, DOCX, XLSX, PPTX, CSV, PNG, JPEG, WebP, SVG (served as download only), AI / EPS / PSD / ZIP for artwork (download only). Executable and script types are refused. Each file becomes one document; the properties below apply to all, and name is editable per file (default: file name without extension). |
| DOC-031 | Category | Required. The 12 categories. |
| DOC-032 | Document type | Required. Depends on category (6.2.5): for example Specification, Declaration of Compliance, Migration test report, Performance test report, Certificate, Audit report, Artwork, EPR data, PPWR assessment, EUDR statement, PFAS / BPA statement, Safety data sheet, Price list, Agreement, Policy, QBR, Other. |
| DOC-033 | Products | Multi-select of SKUs, or "Applies to all products", or "Not product-specific". Required for product-level types. |
| DOC-034 | Markets | "All markets" (default) or a selection. |
| DOC-035 | Version | Text, default "v1.0". Uploading a new version to an existing document proposes the next minor number and is editable. |
| DOC-036 | Issue date / Expiry date | Issue date required, not in the future. Expiry date optional; must be after the issue date; for types flagged "expires" (certificates, DoC, audit reports, migration tests) leaving it empty needs the checkbox "This document does not expire". |
| DOC-037 | Other | Issuing body; reference number; regulation(s); tags; change note (required for a new version); visibility (Zeus uploaders only; Circle K uploads are always "All users" until Zeus changes it). |
| DOC-038 | Submit | "Upload". Zeus approvers may tick "Approve now" for types they can approve; otherwise status is Pending approval and approvers are notified. Per-file progress and result; partial failure leaves successful files uploaded and lists the failures with reasons. |
| DOC-039 | Duplicate check | If a file with the same SHA-256 already exists among documents the user can see, the dialog warns "This file is already in the Document Centre as '<name>' v<version>" with a link, and requires confirmation to continue. |

### 4.14.5 Status, counts and alerts

| ID | Rule |
|---|---|
| DOC-040 | **Stored lifecycle status** (5.4): Draft, Pending approval, Approved, Rejected, Superseded (versions only), Archived. **Displayed status** for an Approved document is derived from dates each time it is read: **Current** — no expiry or more than 90 days left; **Expiring** — 1 to 90 days left; **Action Required** — expired, or expiring within 30 days with no newer version Pending approval or Approved. Rejected documents and required documents that are missing also count as Action Required. KPI definitions: All Documents = documents not Archived (current versions only); Approved & Current = Approved and not expired (includes Expiring); Expiring = displayed Expiring; Action Required = as above; Latest Revisions = documents whose current version was approved in the last 90 days with version above the first. |
| DOC-041 | Thresholds 90 and 30 days are settings `documents.expiring_days` and `documents.action_days`. |
| DOC-042 | **Document Alerts page** (`/documents/alerts`): tabs "Needs action" (expired; expiring within 30 days; rejected; missing required documents), "Expiring soon" (31 to 90 days), "Pending approval" (approvers: awaiting me; uploaders: my uploads awaiting approval), "My subscriptions". Each row: document, SKU, reason, date, days remaining, owner, action button ("Upload new version", "Review", "Open"). |
| DOC-043 | Subscriptions: a user can subscribe to a document, a product, a category or a family; they are then notified of new versions and expiry. Defaults by role: `ck_compliance` — categories Regulatory Compliance, PPWR, EUDR, EPR, Certificates, Food Contact; `ck_category` — Product Specifications, Commercial; `zeus_qa` — all non-commercial; `zeus_am` — Commercial and Artwork. |
| DOC-044 | **Required documents**: table `document_requirements` lists, per product category, the document types that must exist and be current (for example every food-contact product needs a Specification and a Declaration of Compliance). A missing one produces a product check of "Review required" and counts in Action Required. Compliance Coverage (Appendix B) is computed from the same table. |

### 4.14.6 Manage Access (`/documents/access`)

| ID | Element | Specification |
|---|---|---|
| DOC-050 | Access by category | Matrix: rows = 12 categories; columns = the seven roles; cell = None / View / View and upload / Approve. Defaults come from 1.6 and 1.7 (Commercial visible to commercial roles only). `zeus_admin` can change View and upload rights per category for Circle K roles; a change needs a reason and is logged. Approve rights are fixed by the permission table. |
| DOC-051 | Access by document | Search a document and set its visibility (All users, Commercial, Zeus internal) and, optionally, restrict it to named markets. |
| DOC-052 | People | A read-only list of users who can see the selected category or document, by organisation and role, with a link to Administration → Users for those who may manage users. An `org_admin` of Circle K sees this page limited to documents uploaded by Circle K and to Circle K users. |

## 4.15 Enquiries / Ask Zeus

Routes `/enquiries/*`. Not in the deck beyond the navigation label; designed here. Purpose: ask Zeus anything about the programme and get a tracked answer from the right person. Phase 1 is a threaded enquiry desk with instant suggestions from portal content. The AI assistant is a later phase (8.2); the screen reserves its place. Workflow in 5.5.

**Header block.** Icon `Headset`. Title "Enquiries / Ask Zeus". Description "Ask the Zeus team a question and track the answer". Action: "New enquiry" (primary).

**Layout.** Master–detail: thread list (4 columns) and thread (8 columns). Below 1024 px the list is the page and a thread opens as its own page.

| ID | Region | Specification |
|---|---|---|
| ENQ-001 | Ask box | Above the thread list on first visit and on `/enquiries` with no thread selected, the right pane shows a large field "What would you like to know?" with the button "Ask". Typing three or more characters shows **Suggested answers** below it, from the global search (2.4): up to 3 products, 3 documents, 2 regulations and 2 reports, each with an "Open" link, under the heading "These may already answer your question". "Ask" opens the new-enquiry form with the text as subject. |
| ENQ-002 | Thread list | Quick chips: "Open" (default), "Awaiting me", "Resolved", "All"; toggle "Mine / Everyone's" (Circle K: everyone in Circle K within market scope; Zeus: all). Filter by category; keyword search. Item: subject (weight 600; weight 700 with a `blue-500` dot when unread), reference (`ENQ-2026-0118`), category chip, last message snippet (one line), last activity time, status badge, priority flag for Urgent. Sorted by last activity. |
| ENQ-003 | Thread header | Subject, reference, status badge, category, priority, "Opened by <name> on <date>", assignee (Zeus name and role) and the context chip linking to the related record (product, order, shipment, document, regulation, complaint, report). Actions: requester — "Mark as resolved", "Reopen" (within 30 days of closure); `enquiries.manage` — Assign, Change category, Change priority, "Mark resolved", "Convert to complaint" (opens the complaint form pre-filled and links both records), "Convert to NPD idea". |
| ENQ-004 | Messages | Chronological thread (DS-128), newest at the bottom, the view opens scrolled to the first unread message. System lines for status, assignment and category changes. Zeus "Internal note" option as CAP-036. |
| ENQ-005 | Composer | Text area (plain text with line breaks; links are made clickable; 5,000 characters), attach files (up to 5, 20 MB each), "Send". `Ctrl+Enter` sends. Zeus users have "Send and mark resolved" and "Insert link" (search for a product, document or report and insert a portal link). A draft is kept in local storage per thread. |
| ENQ-006 | Service-level strip | Under the header: "First response due <date-time>" or "Responded in 3 h"; `danger-fg` when breached. |
| ENQ-007 | Empty states | No threads: "No enquiries yet. Ask Zeus a question to get started." No thread selected: the ask box (ENQ-001). |

**New enquiry (`/enquiries/new`).** Form, maximum width 720 px.

| ID | Field | Specification |
|---|---|---|
| ENQ-010 | Subject | Required, 5 to 150 characters. Suggested answers appear under it as in ENQ-001. |
| ENQ-011 | Category | Required: Product & specification; Order & delivery; Quality & testing; Compliance & regulatory; Sustainability; Pricing & commercial (commercial roles only); Artwork; Samples; Document request; Portal support. Pre-selected from the query string or the context. |
| ENQ-012 | Related to | Optional context: product, order, shipment, document, regulation, complaint or report (search select; pre-filled from the query string). |
| ENQ-013 | Market | Optional; defaults to the user's market if they have one. |
| ENQ-014 | Priority | Normal (default) or Urgent. Urgent shows "Use Urgent only when supply or safety is at risk." |
| ENQ-015 | Message | Required, 10 to 5,000 characters. |
| ENQ-016 | Attachments | Up to 5 files, 20 MB each. |
| ENQ-017 | Share with | Checkbox "Visible to my Circle K colleagues" (default on). Off = visible to the requester and Zeus only. |
| ENQ-018 | Submit | "Send enquiry". Toast with reference; the thread opens. |

| ID | Rule |
|---|---|
| ENQ-020 | "Ask Zeus" links across the portal open this form with category and context pre-filled. |
| ENQ-021 | Ask Zeus assistant (later phase): the ask box will return an AI-written answer with citations to portal documents and data, limited to what the user may see, with "Was this helpful?" and "Send to the Zeus team" which opens an enquiry carrying the question and the answer. Phase 1 ships the ask box with search suggestions only, and no text in the interface implies an AI answer. |

## 4.16 Search results

Route `/search?q=`. Title "Search results for '<q>'". Tabs with counts: All · Products · Documents · Orders · Regulations · Complaints · Enquiries · Reports (tabs with zero results are disabled). "All" shows up to 5 per type with "View all (n)". Each type tab shows a paged list (25 per page) of rows as in NAV-043, with the matched text highlighted in `gold-100`. Empty: NAV-047. The search field in the header keeps the query.

## 4.17 Notifications

Bell panel (popover, 400 px wide, maximum height 560 px) and page `/notifications`.

| ID | Element | Specification |
|---|---|---|
| NTF-001 | Panel | Header "Notifications", "Mark all as read", link "View all". List of the 10 newest: type icon in status colour, title weight 600 (700 with a `blue-500` dot when unread), one-line detail, relative time ("2 h ago"; date after 7 days). Click opens the target and marks it read. Empty: "You are up to date". |
| NTF-002 | Page | Tabs: "For me" (personal notifications) and "Programme alerts" (the `alerts` table: open and resolved, with level, owner, age). Filters: unread only, type. Bulk "Mark as read". Paged, 25 per page. |
| NTF-003 | Types | Document (expiring, expired, pending my approval, approved, rejected, new version of a subscribed item); Regulatory (new update, review reminder, EPR deadline); Supply (low stock, order status change, shipment delayed, reorder request to confirm); Samples (status change, feedback requested); Complaints (raised, acknowledged, investigation shared, CAPA plan to review, action overdue, closed); Enquiries (new, reply, assigned, resolved); Commercial (price notice issued, acknowledged, queried; agreement ending); NPD (idea submitted, gate decision needed, stage changed, comment on followed project); Reports (published, acknowledged, action assigned); Account (invitation accepted, password changed, role changed). The full trigger table is 5.9. |
| NTF-004 | Delivery | In-app always. E-mail according to the user's preferences (PRF-004): immediately, daily digest (07:00 in the user's time zone), or off, per type group. Critical items (Critical complaint, failed test, expired required document, account security) are always e-mailed immediately. |
| NTF-005 | Polling | The client fetches the unread count every 60 seconds and on window focus. No web sockets in phase 1. |
| NTF-006 | Retention | Read notifications are deleted after 180 days; unread after 365 days. |

## 4.18 Profile

Route `/profile`. Tabs: Details · Preferences · Notifications · Security.

| ID | Tab | Specification |
|---|---|---|
| PRF-001 | Details | Name (editable), job title (editable), e-mail (read-only; changed by an administrator), phone (optional), organisation, role and market scope (read-only, with "Ask your administrator to change these"). |
| PRF-002 | Preferences | Default market (within scope); default date range; landing page (Home or Executive Dashboard, if permitted); time zone (default from the browser; list of IANA zones for the markets); number and date format (English only in phase 1; the control is present and disabled with the note "More languages are planned"); navigation collapsed by default. |
| PRF-003 | — | "Reset saved filters" button clears the stored global filters. |
| PRF-004 | Notifications | Matrix: rows = the type groups of NTF-003; columns = In-app (always on, disabled), E-mail immediately, E-mail daily digest, Off (radio per row). Defaults by role: immediate for items needing the user's action, digest for the rest. |
| PRF-005 | Security | Change password (current, new, confirm; policy AUTH-020); list of active sessions (device, browser, IP country, last used) with "Sign out" per session and "Sign out everywhere"; last sign-in time. |
| PRF-006 | Privacy | Link to the privacy notice; "Download my data" (JSON of the user's profile, preferences, favourites, and the records they created — reference and date only); "Request account deletion" (opens an enquiry to the administrator; see NFR-044). |

## 4.19 Administration

Routes `/admin/*`. Deck: the "Manage Access" button. Purpose: manage who can use the portal and how it behaves.

### 4.19.1 Users (`/admin/users`)

| ID | Element | Specification |
|---|---|---|
| ADM-001 | Table | Name, E-mail, Organisation, Role, Markets, Org admin (yes / no), Status (Invited, Active, Locked, Deactivated), Last sign-in, Created. Filters: organisation, role, market, status, keyword. An `org_admin` sees only their organisation. |
| ADM-002 | Invite user (modal) | First name, last name, e-mail (unique), job title, organisation (fixed for an `org_admin`), role (limited per AUTH-003), markets ("All markets" or a selection; at least one), org admin (checkbox; `zeus_admin` only for Zeus users). "Send invitation" e-mails a link valid for 7 days (AUTH-021). If e-mail is not configured (NFR-060), the modal shows the invitation link to copy. |
| ADM-003 | User detail | The same fields, editable; status actions: Resend invitation, Deactivate (confirm; ends all sessions at once), Reactivate, Unlock, "Send password reset". History of changes to the user (who, when, what). A user cannot change their own role, deactivate themselves, or remove the last active `zeus_admin`. |
| ADM-004 | Deactivation | Deactivated users cannot sign in; their records stay, shown with their name. E-mail addresses are not reused for a different person. |
| ADM-005 | Bulk invite | CSV upload (first name, last name, e-mail, role, markets) with validation report and preview. |

### 4.19.2 Audit Log (`/admin/audit-log`)

| ID | Element | Specification |
|---|---|---|
| ADM-010 | Table | Time, User, Organisation, Action, Entity type, Entity reference (link), Summary, IP address. Filters: date range, user, action, entity type, keyword. Row expands to show before and after values as a two-column difference. Export CSV. Read-only; no edit or delete exists in the interface or the API. |
| ADM-011 | Coverage | Listed in NFR-020. |

### 4.19.3 Settings (`/admin/settings`)

| ID | Group | Settings |
|---|---|---|
| ADM-020 | Portal | Customer name; support e-mail; emergency phone; announcement text and link; next QBR date; featured family on Home; seed notices per section (on / off). |
| ADM-021 | KPI definitions | For each KPI in Appendix B: target, good direction, amber margin, mode (seed or computed). |
| ADM-022 | Thresholds | Stock low / watch days; document expiring / action days; alert lead times for audits, agreements and EPR deadlines. |
| ADM-023 | Service levels | Complaint and enquiry response and closure targets by severity and priority (5.3, 5.5); working days (Monday–Friday) and public-holiday calendar per market. |
| ADM-024 | Sustainability goal | Goal text, target %, target year, baseline year. |
| ADM-025 | E-mail | Sender name and address; test e-mail button; view of the last 50 sent or failed messages. |
| ADM-026 | Data | "Import" jobs (stock, forecast, prices, documents metadata, users) with history; integration status (phase 2); "Re-seed" is available only when `NODE_ENV` is not `production`. |

### 4.19.4 Reference Data (`/admin/reference`)

| ID | Element | Specification |
|---|---|---|
| ADM-030 | Tabs | Markets (code, name, countries, sites, currency, time zone, sort); Wholesalers (name, market(s), address, contact, active); Store zones (name, colour, icon, hotspot position, sort); Product categories and families; Sites (manufacturing and warehouses); Document categories and types (with "expires" flag and default validity in months); Test types (name, method, unit, family, interval); Regulations (code, name, reference). Each is a simple table with add, edit and deactivate (never delete when referenced). |

## 4.20 Help (`/help`)

| ID | Element | Specification |
|---|---|---|
| GEN-010 | Content | Cards: "Your Zeus contacts" (account manager, QA contact, customer service — name, role, e-mail, phone, from settings); "How to…" short guides as expandable items (find a document, request a sample, raise a complaint, reorder, read the compliance matrix, set up alerts) — text in a Markdown file per guide in the repository; "KPI definitions" (Appendix B rendered from `kpi_definitions`); "Ask Zeus" button; portal version and release notes. |

## 4.21 System pages and states

| ID | Page | Specification |
|---|---|---|
| GEN-020 | 403 | DS-114, inside the shell. |
| GEN-021 | 404 | Inside the shell when signed in: `SearchX` icon, "Page not found", the search field, and links to Home and the previous page. |
| GEN-022 | 500 / unexpected client error | Error boundary per route: DS-112 with "Reload" and "Go to Home"; the error is reported to the server log with the request reference. |
| GEN-023 | Maintenance | When the API answers 503 with `Retry-After`, the client shows a full-page message "Zeus 360° is being updated. Please try again in a few minutes." and retries every 30 seconds. |
| GEN-024 | Session expired | Any 401 after a failed refresh returns the user to `/login?next=…` with the notice "Your session has ended. Sign in to continue." Unsaved form content is kept in session storage and restored after sign-in for the same user. |
| GEN-025 | Unsupported browser | Supported: the two latest versions of Chrome, Edge, Firefox and Safari (desktop, iPadOS, iOS, Android Chrome). Others see a banner "Your browser is not supported; some features may not work." |

---

# 5. Workflows

Conventions:

- Each workflow has a state table and a transition table. A transition not listed is not allowed; the API rejects it with `409 invalid_transition`.
- Every transition writes an event row for the record (who, when, from, to, comment) and an audit-log row, and sends the notifications listed.
- State values are stored as the lower-case snake-case code in brackets and displayed with the label.
- "Requester" is the user who created the record. "Working day" follows ADM-023.
- References are issued on first save as `<PREFIX>-<year>-<4-digit sequence>` (sequence per prefix per year): `SMP` sample, `ORD` order, `SHP` shipment, `CMP` complaint, `ENQ` enquiry, `PN` price notice (3 digits), `NPD-<3 digits>` (no year).

## 5.1 Sample request

| State | Meaning | Badge |
|---|---|---|
| Requested (`requested`) | Submitted by Circle K; awaiting Zeus | pending |
| Approved (`approved`) | Zeus will send the sample | info |
| Dispatched (`dispatched`) | Sent; carrier and tracking recorded | info |
| Delivered (`delivered`) | Received; feedback requested | success |
| Feedback received (`feedback_received`) | Requester gave feedback | success |
| Closed (`closed`) | Complete | neutral |
| Declined (`declined`) | Zeus cannot supply; reason given | danger |
| Cancelled (`cancelled`) | Withdrawn by the requester | neutral |

| ID | From → To | Who | Conditions and data | Notifies |
|---|---|---|---|---|
| WF-101 | (new) → Requested | `samples.request` | Form CAT-070 valid | `zeus_am` (immediate) |
| WF-102 | Requested → Approved | `samples.process` | Optional expected dispatch date and note | Requester |
| WF-103 | Requested → Declined | `samples.process` | Reason required | Requester |
| WF-104 | Requested → Cancelled | Requester | – | `zeus_am` |
| WF-105 | Approved → Dispatched | `samples.process` | Carrier, tracking reference, dispatch date required | Requester |
| WF-106 | Dispatched → Delivered | `samples.process` or requester ("I have received it") | Delivery date | Requester: "Please give feedback" |
| WF-107 | Delivered → Feedback received | Requester | Outcome, rating; comments optional | `zeus_am`; followers of a linked NPD project |
| WF-108 | Delivered or Feedback received → Closed | `samples.process`; automatic 30 days after Delivered with no feedback | – | – |

Rules: WF-109 — a request not approved or declined within 2 working days is flagged in the Zeus "My work" strip and reminds `zeus_am` daily. WF-110 — feedback of "Not suitable" offers the requester "Raise an enquiry" pre-filled. WF-111 — a sample request linked to an NPD project appears on that project (NPD-014). WF-112 — sample quantity limits and who bears the cost are per OQ-25; the default is the limit in CAT-070 and no charge.

## 5.2 Reorder request and order tracking

| State | Meaning | Badge |
|---|---|---|
| Draft (`draft`) | Saved, not submitted; visible to its author only | neutral |
| Submitted (`submitted`) | Awaiting Zeus confirmation | pending |
| Confirmed (`confirmed`) | Quantities and promised date agreed | info |
| In production (`in_production`) | One or more lines being made to order | info |
| Dispatched (`dispatched`) | Left the Zeus warehouse or factory; shipment linked | info |
| Delivered (`delivered`) | Received by the wholesaler | success |
| Closed (`closed`) | Delivered and 14 days passed with no open complaint, or closed by Zeus | neutral |
| On hold (`on_hold`) | Paused; reason given | warning |
| Rejected (`rejected`) | Zeus cannot fulfil; reason given | danger |
| Cancelled (`cancelled`) | Withdrawn | neutral |

| ID | From → To | Who | Conditions and data | Notifies |
|---|---|---|---|---|
| WF-201 | (new) → Draft | `orders.request` | – | – |
| WF-202 | Draft → Submitted | Author | Form SUP-021 to SUP-027 valid | `zeus_am` |
| WF-203 | Submitted → Confirmed | `orders.process` | Confirmed cases per line and promised delivery date required. If any confirmed quantity or the date differs from the request, a reason is required and the requester is asked to acknowledge (banner "Zeus amended this order" with "Accept" / "Query" — Query opens an enquiry linked to the order; no response in 2 working days counts as accepted). | Requester |
| WF-204 | Submitted → Rejected | `orders.process` | Reason required | Requester |
| WF-205 | Draft or Submitted → Cancelled | Author | After Confirmed, cancelling is a request: "Request cancellation" opens an enquiry; `orders.process` can then move Confirmed → Cancelled with a reason. | `zeus_am` / requester |
| WF-206 | Confirmed → In production | `orders.process` | Optional | – |
| WF-207 | Confirmed or In production → Dispatched | `orders.process`; automatic when a linked shipment becomes Departed | At least one linked shipment | Requester; order followers |
| WF-208 | Dispatched → Delivered | `orders.process`; automatic when all linked shipments are Delivered | Delivered date and delivered cases per line. The system sets `on_time` = delivered date ≤ promised date, and `in_full` = delivered cases ≥ confirmed cases on every line. | Requester |
| WF-209 | Delivered → Closed | Automatic after 14 days with no open complaint citing the order; or `orders.process` | – | – |
| WF-210 | Submitted, Confirmed or In production ↔ On hold | `orders.process` | Reason required to hold; release returns to the prior state | Requester |

Rules: WF-211 — orders created by Zeus customer service (source `zeus_cs`; in phase 2, imported from SAP Business One) enter at Confirmed and follow the same states. WF-212 — OTIF for a period = orders delivered in the period with `on_time` and `in_full` ÷ orders delivered in the period. WF-213 — a Submitted request not actioned within 1 working day reminds `zeus_am` daily. WF-214 — "Reorder" on any order creates a new Draft with the same market, wholesaler and lines; discontinued products are dropped with a notice.

**Shipment states.** Booked (`booked`) → Departed (`departed`) → In transit (`in_transit`) → At port (`at_port`, sea only) → Customs (`customs`, where applicable) → Arrived (`arrived`, at Zeus warehouse or wholesaler) → Delivered (`delivered`, receipt confirmed). Flag `delayed` is set when the current ETA is later than the original ETA by more than 1 day, or a milestone is overdue; setting it requires a delay reason and notifies requesters of linked orders and `zeus_am`, and raises a warning alert "Shipment delayed – <ref>". WF-215 — only `shipments.edit` changes shipment states; each change records a milestone with the actual date.

## 5.3 Complaint → CAPA lifecycle

| State | Meaning | Ball with | Badge |
|---|---|---|---|
| Draft (`draft`) | Saved, not submitted | Requester | neutral |
| New (`new`) | Submitted; awaiting acknowledgement | Zeus | danger for Critical, otherwise pending |
| Acknowledged (`acknowledged`) | Owner assigned; containment under way | Zeus | info |
| Under investigation (`investigating`) | Root-cause analysis in progress | Zeus | info |
| CAPA proposed (`capa_proposed`) | Investigation and action plan shared | Circle K | pending |
| Implementation (`implementing`) | Plan accepted; actions being carried out | Zeus | info |
| Verification (`verifying`) | Actions done; effectiveness being checked | Zeus | info |
| Closed (`closed`) | Verified and confirmed | – | success |
| Not justified (`not_justified`) | Investigation found no fault attributable to Zeus; explanation shared | Circle K to accept | neutral |
| Withdrawn (`withdrawn`) | Withdrawn by the requester | – | neutral |

| ID | From → To | Who | Conditions and data | Notifies |
|---|---|---|---|---|
| WF-301 | (new) / Draft → New | `complaints.raise` | Form CAP-010 to CAP-023 valid | `zeus_qa` (all), `zeus_am`; for Critical also `zeus_admin`, and `ck_category` — always immediate e-mail |
| WF-302 | New → Acknowledged | `complaints.investigate` | Owner (a `zeus_qa` user) required; containment action text required for Critical and Major | Requester |
| WF-303 | Acknowledged → Under investigation | Owner | – | – |
| WF-304 | Under investigation → CAPA proposed | Owner | Root cause category and description, conclusion Justified or Partly justified, and at least one corrective action with owner and due date; "Share with Circle K" set | Requester and `ck_category`: "CAPA plan to review" |
| WF-305 | Under investigation → Not justified | Owner | Conclusion Not justified with reasons and evidence | Requester |
| WF-306 | CAPA proposed → Implementation | `complaints.accept_capa` ("Accept plan") | – | Owner, action owners |
| WF-307 | CAPA proposed → Under investigation | `complaints.accept_capa` ("Request changes") | Comment required | Owner |
| WF-308 | Implementation → Verification | Owner | Every corrective and correction action is Done with evidence or marked Not applicable with a reason | Requester |
| WF-309 | Verification → Closed | `complaints.close` | Effectiveness check recorded (what, result, date); closure statement. The requester then has 10 working days to "Confirm closure" or "Reopen"; no response counts as confirmed. | Requester |
| WF-310 | Closed or Not justified → Under investigation (Reopen) | Requester or `ck_category`, within 30 days; `zeus_qa` at any time | Reason required. Reopen count is recorded. | Owner, `zeus_am` |
| WF-311 | Draft, New or Acknowledged → Withdrawn | Requester | Reason required | Owner / `zeus_qa` |

Service levels (defaults; settings ADM-023; to be agreed, OQ-26):

| Step | Critical | Major | Minor |
|---|---|---|---|
| Acknowledge (New → Acknowledged) | 4 working hours | 1 working day | 2 working days |
| Containment stated | 1 working day | 2 working days | – |
| Investigation and CAPA plan shared | 5 working days | 10 working days | 15 working days |
| Close | 30 calendar days | 45 calendar days | 60 calendar days |

Rules: WF-312 — at 75% of a service-level period the owner is reminded; at breach the complaint is marked overdue (age in `danger-fg`), `zeus_am` and `zeus_admin` are notified, and a warning alert is raised (danger for Critical). WF-313 — a CAPA action past its due date and not Done is Overdue: its owner and the complaint owner are reminded daily; it counts in "CAPA Actions Open … overdue". WF-314 — preventive actions may remain open after closure; they stay on the complaint and in the open-actions count until Verified. WF-315 — a Critical complaint citing a batch sets that batch to On hold (MFG-035) pending review by `zeus_qa`, who can release it with a reason. WF-316 — complaints per million units = complaints raised in the period (excluding Withdrawn and Not justified) ÷ units delivered in the period × 1,000,000. WF-317 — internal findings (failed test, failed audit, batch rejection) may be raised by Zeus as a complaint of type "Internal quality finding"; these are visible to Circle K only when "Share with Circle K" is set, and are excluded from WF-316.

## 5.4 Document upload, approval and expiry

| State | Meaning | Visible to |
|---|---|---|
| Draft (`draft`) | Upload saved but not submitted (bulk imports) | Uploader, approvers |
| Pending approval (`pending`) | Awaiting an approver | Uploader, approvers, Zeus roles |
| Approved (`approved`) | Released; displayed as Current, Expiring or Action Required by date (DOC-040) | Everyone permitted by visibility |
| Rejected (`rejected`) | Not accepted; reason given | Uploader, approvers, Zeus roles |
| Superseded (`superseded`) | An older version replaced by a newer approved one | As Approved, in version history only |
| Archived (`archived`) | Withdrawn from use; kept for record | Zeus roles; others only through a direct link they already had, shown with an "Archived" banner |

| ID | From → To | Who | Conditions and data | Notifies |
|---|---|---|---|---|
| WF-401 | (upload) → Pending approval | `documents.upload` | DOC-030 to DOC-037 valid; file passes checks (NFR-012) | Approvers for the category |
| WF-402 | (upload) → Approved | Approver ticking "Approve now" for a type they can approve | Same | Subscribers |
| WF-403 | Pending approval → Approved | `documents.approve` for the category; not the uploader unless they are `zeus_admin` (four-eyes rule; setting `documents.four_eyes`, default on) | Optional note. If this is a new version, the previous Approved version becomes Superseded in the same transaction. | Uploader; subscribers ("New version available") |
| WF-404 | Pending approval → Rejected | `documents.approve` | Reason required | Uploader |
| WF-405 | Rejected → Pending approval | Uploader (re-upload a corrected file as the same version) | – | Approvers |
| WF-406 | Approved → Archived | `documents.archive` | Reason required. Refused while the document is the only evidence for a product check or product–regulation record, unless "Archive anyway" is confirmed; the affected checks become Review required. | Subscribers |
| WF-407 | Archived → Approved (Restore) | `zeus_admin` | Reason required | – |

**Expiry alerts** (nightly job at 02:00 server time and at start-up):

| ID | Trigger | Action |
|---|---|---|
| WF-410 | Approved document reaches 90, 60, 30 and 7 days before expiry | Notification to the document's subscribers, its uploader's organisation approvers and `zeus_qa`; e-mail per preference. At 30 days with no newer version pending: an alert of level warning "Certificate expiry" / "<document> – Expires in <n> days" (info level between 90 and 31 days). |
| WF-411 | Document expires with no newer Approved version | Displayed status Action Required; danger alert "Document expired – <name>"; immediate e-mail to `zeus_qa` and `ck_compliance`; linked product checks become Action required; the product's status becomes Review required (CAT-053). |
| WF-412 | A newer version is approved | Open expiry alerts for the document resolve; linked product checks return to Current. |
| WF-413 | Required document missing (DOC-044) | Listed under "Needs action"; warning alert per product family (grouped, not one per document). |
| WF-414 | Pending approval for more than 3 working days | Daily reminder to approvers; shown in the Zeus "My work" strip. |

Rules: WF-415 — downloads are streamed through the API (`GET /documents/:id/download`), never served from a public folder; each download is logged (user, document, version, time). WF-416 — the file of an approved version is immutable; a correction is a new version. WF-417 — version numbers are free text but must be unique within a document.

## 5.5 Enquiry / Ask Zeus thread

| State | Meaning | Ball with | Badge |
|---|---|---|---|
| Open (`open`) | New; no Zeus reply yet | Zeus | pending |
| Awaiting Zeus (`awaiting_zeus`) | Circle K replied last | Zeus | pending |
| Awaiting Circle K (`awaiting_customer`) | Zeus replied last and asked for something | Circle K | info |
| Resolved (`resolved`) | Answered; open for 14 days in case of follow-up | – | success |
| Closed (`closed`) | Locked | – | neutral |

| ID | Event | Effect | Notifies |
|---|---|---|---|
| WF-501 | Created | State Open. Assignee set by category: Product & specification, Quality & testing, Compliance & regulatory, Sustainability, Document request → the `zeus_qa` default assignee; Order & delivery, Pricing & commercial, Artwork, Samples → the `zeus_am` default assignee; Portal support → `zeus_admin`. Default assignees per category are settings. | Assignee; other Zeus users of that role via digest |
| WF-502 | Zeus replies | State → Awaiting Circle K (or stays, if "Send and mark resolved" → Resolved). First reply stamps `first_response_at`. | Requester and Circle K participants |
| WF-503 | Circle K replies | State → Awaiting Zeus. A reply on a Resolved thread reopens it. | Assignee |
| WF-504 | Mark resolved | By requester or `enquiries.manage` | The other party |
| WF-505 | Auto-close | Resolved for 14 days with no reply → Closed. Awaiting Circle K for 10 working days → reminder; 20 working days → Resolved with a system line. | Requester |
| WF-506 | Reopen | Requester or `enquiries.manage`, within 30 days of Closed → Awaiting Zeus | Assignee |
| WF-507 | Assign / change category / priority | `enquiries.manage`; system line in the thread | New assignee |
| WF-508 | Convert | To complaint or NPD idea (ENQ-003): the new record links back; the enquiry gets a system line and is marked Resolved | Requester |

Service levels (defaults): first response within 1 working day (Urgent: 4 working hours); resolution target 5 working days (Urgent: 2). At breach: the assignee and `zeus_am` are notified and the thread shows the breach. Rules: WF-509 — visibility: requester, Zeus roles, and Circle K colleagues within market scope when "Visible to my Circle K colleagues" is on; category Pricing & commercial only to commercial roles. WF-510 — internal notes are stored with `internal = 1` and filtered out by the API for Circle K users. WF-511 — attachments follow the same file checks as documents (NFR-012) but are not Document Centre documents; Zeus can "Save to Document Centre", which starts WF-401.

## 5.6 NPD stage-gate

Stages and gates: **Idea** —G1→ **Feasibility** —G2→ **Development** —G3→ **Sampling & Trial** —G4→ **Approval** —G5→ **Launch** → **Launched**. Stored codes: `idea`, `feasibility`, `development`, `trial`, `approval`, `launch`, `launched`, plus `on_hold`, `rejected`.

| Gate | Leaving stage | Criteria (checklist items; owner side) | Decision by |
|---|---|---|---|
| G1 Idea screen | Idea | Problem and opportunity stated (submitter); fit with range and strategy (Zeus); rough benefit estimated (Zeus); no regulatory barrier known (Zeus QA) | `zeus_am` (accept into Feasibility, or reject with a reason visible to the submitter) |
| G2 Feasibility | Feasibility | Technical feasibility confirmed (Zeus QA); candidate materials and supplier or site identified (Zeus); indicative cost and price impact (Zeus AM — commercial roles only); regulatory and food-contact assessment (Zeus QA); sustainability impact estimated (Zeus); Circle K sponsor named (Circle K) | `zeus_am` records; Circle K (`npd.decide`) confirms it wishes to proceed |
| G3 Development | Development | Specification drafted; prototype or pre-production sample available; artwork brief received (Circle K) and artwork drafted; test plan agreed; trial plan agreed (stores, market, dates, success measures — Circle K) | `zeus_am` |
| G4 Trial | Sampling & Trial | Samples delivered (linked sample request Delivered); laboratory tests passed (linked test results); store trial completed with result recorded (Circle K); feedback outcome "Approved for use" (Circle K); final cost confirmed (Zeus AM) | Circle K (`npd.decide`): Approve, Request changes, Reject |
| G5 Approval | Approval | Final specification approved (both); artwork approved (Circle K); compliance documents ready (DoC, PPWR assessment — Zeus QA); price agreed or price notice issued (commercial); launch plan: first production date, stock run-down of the old item, markets and dates (both) | Circle K (`npd.decide`) and `zeus_am` — both required |

| ID | Rule |
|---|---|
| WF-601 | A project moves to the next stage only when its gate is **passed**: every checklist item is Done or Not applicable (with a reason) and the decision is recorded as Approved by the party or parties named. `npd.manage` then moves it, or it moves automatically on the final approval. |
| WF-602 | "Submit gate for decision" (`npd.manage`) is enabled when all Zeus-side items are Done. It sets gate status `submitted`, shows "Awaiting Circle K decision" on the card and notifies `npd.decide` users (and counts in the navigation badge). |
| WF-603 | Gate decisions: **Approve** → gate passed. **Request changes** (comment required) → gate status `changes_requested`; the project stays in its stage; Zeus is notified. **Reject** (comment required) → project state Rejected. Each decision records user and time and cannot be edited; a later decision adds a new row. |
| WF-604 | Moving backwards one stage is allowed to `npd.manage` with a reason; the gate between is reset to open and its previous decision is kept in history. |
| WF-605 | On hold: `npd.manage`, reason and review date required; the card moves to the On hold strip; on the review date the owner is reminded. Resume returns to the prior stage. |
| WF-606 | Launch → Launched requires a linked catalogue product (NPD-017) and a launch date. On Launched: followers are notified; a "New" marker appears on the product for 30 days; a prompt offers to create the sustainability initiative and the saving record. |
| WF-607 | Ideas (stage Idea) submitted by Circle K are reviewed by `zeus_am` within 10 working days (reminder at 5 and 10). A rejected idea shows the reason to its submitter. |
| WF-608 | Checklist templates per gate are stored in `npd_gate_templates` and copied to the project when it enters a stage, so later template changes do not alter running projects. |
| WF-609 | Notifications: stage change → followers; gate submitted → `npd.decide`; decision → owner and followers; comment → followers except the author. The owner, the submitter and the Circle K sponsor are followers by default. |

## 5.7 Report and QBR generation

| State | Meaning | Visible to |
|---|---|---|
| Draft (`draft`) | Being built | `reports.build` |
| In review (`in_review`) | Submitted for internal Zeus approval | `reports.build`, `reports.publish` |
| Published (`published`) | Released to Circle K; data snapshot frozen | Everyone permitted (market scope; commercial section per role) |
| Archived (`archived`) | Removed from the library's default view | As Published, under the "Archived" filter |

| ID | From → To | Who | Conditions and data | Notifies |
|---|---|---|---|---|
| WF-701 | (new) → Draft | `reports.build`, or the scheduled job (RPT-024) | Type, period, markets | `zeus_am` when created by the job |
| WF-702 | Draft → In review | `reports.build` | Every included section has commentary or is marked "No commentary needed" | `reports.publish` users |
| WF-703 | In review → Draft | `reports.publish` ("Return for changes") | Comment required | Author |
| WF-704 | In review or Draft → Published | `reports.publish` | The server recomputes every section's data for the period, stores it as the snapshot (`report_sections.data_json`), stamps `published_at`. | Circle K roles permitted to see the type, within market scope; Zeus roles |
| WF-705 | Published → acknowledged (attribute, not a state) | `reports.acknowledge` (Circle K) | Optional note | `zeus_am` |
| WF-706 | Published → Draft (Withdraw) | `zeus_admin` | Reason required; on re-publication the title gains "(reissued <date>)" and both versions' snapshots are kept | Previous readers |
| WF-707 | Published → Archived | `reports.publish` | – | – |

Rules: WF-708 — the snapshot holds the full dataset each widget needs, so the viewer renders a published report with no live queries and the Excel download is the snapshot. WF-709 — a section the reader may not see (commercial) is removed by the API, not hidden by the client; section numbers are renumbered in the viewer. WF-710 — report actions (RPT-004) have states Open → In progress → Done; Overdue is derived; the owner and `zeus_am` are reminded 3 days before and on the due date. WF-711 — QBR cadence: quarterly; the builder defaults to the last complete calendar quarter (OQ-21 covers whether Circle K's fiscal calendar applies).

## 5.8 Favourites and catalogue export

| ID | Rule |
|---|---|
| WF-801 | Favourite: `PUT /favourites/:sku` adds, `DELETE` removes; both are idempotent. The star state is per user and shown on tiles (CAT-004), list items, the detail header and search results. No notifications. Not audit-logged (personal preference). |
| WF-802 | Favourites of a deactivated user are kept; favourites pointing to a discontinued product remain, shown with the Discontinued badge. |
| WF-803 | Catalogue export: dialog (CAT-060) → `POST /catalogue/export` with scope, filters, format and content groups → the server checks permissions (pricing only with `commercial.view`), builds the file in memory (the range is small), responds with the file. The client shows a spinner on the Export button and a success toast "Catalogue exported (41 products)". Failure: error toast with the request reference; nothing partial is downloaded. |
| WF-804 | PDF export: the dialog opens the print route in a new tab with the chosen scope; the page calls `window.print()` when images have loaded. |
| WF-805 | Each export writes an audit-log row (CAT-063). Rate limit: 10 exports per user per 10 minutes. |

## 5.9 Notification triggers

Recipients are always narrowed by market scope and permissions. "Requester" includes the record's followers. Immediate = in-app at once and e-mail per the user's preference; Critical = e-mail always.

| ID | Event | Recipients | Priority |
|---|---|---|---|
| NTF-101 | Document pending approval | Approvers for the category | Immediate |
| NTF-102 | Document approved / rejected | Uploader | Immediate |
| NTF-103 | New version of subscribed document | Subscribers | Digest |
| NTF-104 | Document expiring (90, 60, 30, 7 days) | Subscribers, `zeus_qa` | Digest; 7 days Immediate |
| NTF-105 | Required document expired | `zeus_qa`, `ck_compliance` | Critical |
| NTF-106 | Regulatory update published | `ck_compliance`, `ck_category`, `ck_viewer` | Immediate for High impact; otherwise Digest |
| NTF-107 | Regulatory update not reviewed after 14 days (High) | `ck_compliance`, `ck_category` | Immediate |
| NTF-108 | EPR report due in 30 / 7 days | `ck_compliance`, `zeus_qa` | Digest / Immediate |
| NTF-109 | Low stock line | `orders.request` users in the market, `zeus_am` | Immediate |
| NTF-110 | Reorder request submitted | `zeus_am` | Immediate |
| NTF-111 | Order confirmed, amended, rejected, on hold, dispatched, delivered | Requester | Immediate |
| NTF-112 | Shipment delayed | Requesters of linked orders, `zeus_am` | Immediate |
| NTF-113 | Sample request submitted / status change / feedback requested / feedback given | Per 5.1 | Immediate |
| NTF-114 | Complaint raised | `zeus_qa`, `zeus_am` (Critical: also `zeus_admin`, `ck_category`) | Immediate; Critical for Critical |
| NTF-115 | Complaint acknowledged, CAPA plan to review, closed, reopened | Per 5.3 | Immediate |
| NTF-116 | Complaint or CAPA action service level at 75% / breached | Owner; at breach also `zeus_am`, `zeus_admin` | Immediate |
| NTF-117 | Test failed | `zeus_qa`, `zeus_am` | Critical |
| NTF-118 | Audit due in 60 days / overdue / failed | `zeus_qa` | Digest / Immediate / Critical |
| NTF-119 | Enquiry created, reply, assigned, resolved, service level breached | Per 5.5 | Immediate |
| NTF-120 | Price notice issued | `ck_category` | Immediate |
| NTF-121 | Price notice acknowledged / queried | `zeus_am` | Immediate |
| NTF-122 | Agreement ending in 180 / 90 / 30 days | `ck_category`, `zeus_am` | Digest / Digest / Immediate |
| NTF-123 | NPD idea submitted, gate submitted, decision, stage change, comment | Per 5.6 | Immediate for decisions needed; otherwise Digest |
| NTF-124 | Report published | Permitted Circle K roles, Zeus roles | Immediate |
| NTF-125 | Report acknowledged; report action assigned / due | `zeus_am`; action owner | Digest / Immediate |
| NTF-126 | Invitation accepted | Inviter | Digest |
| NTF-127 | Password changed, role or scope changed, new sign-in from a new device | The user | Critical |

Rules: NTF-130 — each notification has a title, a detail line, a link, a type, an entity reference and a de-duplication key (`type:entity:event:day`), so a job that runs twice does not notify twice. NTF-131 — e-mails contain the title, the detail line and a link to the portal; they never contain prices, attachments or document content. NTF-132 — the daily digest groups unread digest-priority items by type; no digest is sent when there are none.

## 5.10 Regulation status and regulatory update

| ID | Rule |
|---|---|
| WF-1001 | Product–regulation status values: Compliant, Not applicable, Review required, Action required. Set by `regulations.edit` with a basis and, for Compliant, at least one evidence document that is Approved and not expired (or the basis "Out of scope" for Not applicable). |
| WF-1002 | Automatic changes: evidence expires or is archived → Review required (Action required if no other valid evidence remains); new evidence approved → the record is listed for `zeus_qa` to confirm ("Evidence renewed — confirm status"), and returns to Compliant on confirmation. |
| WF-1003 | Each record has `next_review` (default 12 months from the last review). Past that date it shows "Review due" and is listed in the Zeus "My work" strip; status does not change by itself. |
| WF-1004 | Regulatory update states: Draft → Published → (Reviewed by Circle K, attribute). An update can be edited after publication; edits are versioned and marked "Updated <date>"; a material edit (checkbox) resets the review state and notifies again. |

## 5.11 Price notice

| State | Meaning | Badge |
|---|---|---|
| Draft (`draft`) | Being prepared; Zeus only | neutral |
| Issued (`issued`) | Sent to Circle K; awaiting response | pending |
| Acknowledged (`acknowledged`) | Circle K has acknowledged | info |
| Queried (`queried`) | Circle K raised a query; discussion open | warning |
| Effective (`effective`) | Effective date reached; price list updated | success |
| Withdrawn (`withdrawn`) | Cancelled by Zeus | neutral |

| ID | From → To | Who | Conditions and data | Notifies |
|---|---|---|---|---|
| WF-1101 | Draft → Issued | `prices.publish` | At least one line; effective date per COM-042 | `ck_category` |
| WF-1102 | Issued → Acknowledged | `prices.acknowledge` | Confirm modal | `zeus_am` |
| WF-1103 | Issued or Acknowledged → Queried | `prices.acknowledge` | Comment required | `zeus_am` |
| WF-1104 | Queried → Issued | `prices.publish` (reply, optionally with revised lines — revisions are versioned and shown as "Revised <date>") | – | `ck_category` |
| WF-1105 | Issued, Acknowledged → Effective | Automatic at 00:00 on the effective date (nightly job) | Writes one `price_history` row per line and updates `products.price_minor`. A notice still Queried on its effective date does **not** take effect; `zeus_am` is alerted. | `ck_category`, `zeus_am` |
| WF-1106 | Draft, Issued, Queried, Acknowledged → Withdrawn | `prices.publish` | Reason required | `ck_category` |

Rule: WF-1107 — acknowledgement records that Circle K has received and read the notice. Whether acknowledgement is also acceptance is a contract matter (OQ-12); the interface wording is "Acknowledge receipt".

## 5.12 Programme alerts

| ID | Rule |
|---|---|
| WF-1201 | An alert has a level (danger, warning, info), a pillar (supply_chain, quality, compliance, sustainability, commercial), a title, a detail line, a link, a market (optional), a source key and a state: Open → Resolved. |
| WF-1202 | Alerts are raised and resolved by rules, each identified by its source key so that one condition has one alert: low stock (SUP-037), shipment delayed (5.2), document expiring or expired or missing (5.4), regulatory update awaiting review (REG-042), test failed (TST-023), audit due / overdue / failed (MFG-022), batch on hold or rejected (MFG-035), complaint service level breached (WF-312), agreement ending (COM-022), price notice blocked (WF-1105). |
| WF-1203 | `zeus_am` and `zeus_admin` can also create a manual alert (level, pillar, title, detail, link, market) and resolve it. Rule-based alerts cannot be resolved by hand; they resolve when the condition clears. |
| WF-1204 | "Alerts & Actions (n)" on Home and the Programme Health card count Open alerts visible to the user (market scope; commercial-pillar alerts for commercial roles only). |

## 5.13 User lifecycle

Invited (`invited`) → Active (`active`) ⇄ Locked (`locked`, automatic, AUTH-017) ; Active ⇄ Deactivated (`deactivated`). Invitation expiry returns nothing: the user stays Invited and the administrator can resend. Role or scope change takes effect on the user's next token refresh (at most 15 minutes) and ends sessions immediately when access is reduced.

---

# 6. Data model, seed data, integration seam and API

## 6.1 Final database schema

Engine: SQLite through Node's built-in `node:sqlite` (`DatabaseSync`), one file `server/data/zeus360.db`, `PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;`.

**Decision on the draft schema (`server/src/db.js`).** The draft is **revised, not adopted as it stands**. Its helper functions (`all`, `get`, `run`, `tx`, `logAction`), file locations and pragmas are kept. Its table set is extended and several tables are reshaped. The build replaces the `SCHEMA` string with the DDL below, moved into numbered migration files (DATA-003). `server/src/db.js` was not modified in writing this specification.

| Draft table | Decision | Reason |
|---|---|---|
| `users` | Revised | `markets TEXT` becomes table `user_markets`; adds status, org admin flag, lock-out, profile and preference fields. |
| `markets` | Revised | `wholesaler TEXT` removed (a market can have several wholesalers; a wholesaler can serve several markets); adds currency, time zone, countries. |
| `zones` | Revised | Adds tint colour and hotspot coordinates. |
| `products` | Revised | Price as integer minor units; adds range status, family, provisional-field list, shape class, packing fields, external ids; `category` becomes a foreign key. |
| `product_checks` | Kept, extended | Adds evidence document, reviewer, dates. |
| `favourites` | Kept | Adds `created_at`. |
| `sample_requests` | Revised | Multi-product (`sample_request_items`), structured address, feedback, tracking, events. |
| `stock` | Revised | Key becomes product + market + location, so warehouse and wholesaler stock are separate rows. |
| `orders`, `order_lines` | Revised | Adds reference, source, promised date, per-line confirmed and delivered quantities, events. `wholesaler TEXT` becomes a foreign key. |
| `shipments` | Revised | Adds milestones, contents with batch, link to orders, delay fields. |
| `sites` | Revised | Adds status, address, description; certifications move to `site_certifications`. |
| `monthly` | **Replaced** by `metrics_monthly` and `usage_monthly` | The draft has one row per month with no market or category, so no filter could work. The new tables are tidy fact tables keyed by month, market and metric — the shape a Cube query returns (6.4). |
| `audits` | Revised | `site TEXT` becomes `site_id`; adds findings table and report document. |
| `batches` | Revised | `site TEXT` becomes `site_id`; adds trace fields, checks and destinations. |
| `tests` | Revised | Adds `test_types`, numeric value and unit, due date, visibility, document link. |
| `regulations`, `reg_updates`, `epr` | Revised | Adds `product_regulations`, milestones, update body, review state; `epr` splits into schemes and data. |
| `initiatives`, `credentials` | Kept, extended | Adds product links, units, NPD link, evidence document. |
| `price_history`, `agreements` | Kept, extended | Adds price notices and savings tables. |
| `npd` | **Replaced** by `npd_projects` plus gates, gate items, templates | The stage-gate workflow (5.6) needs gate records. |
| `complaints`, `complaint_events` | Revised | CAPA actions become rows in `capa_actions`; adds investigation and service-level fields. |
| `reports` | Revised | Adds status, sections with data snapshot, actions. |
| `documents` | Revised | Versions move to `document_versions`; many-to-many products; visibility; approval fields. |
| `enquiries`, `enquiry_messages` | Kept, extended | Adds assignee, context link, service-level stamps, internal flag. |
| `alerts` | Revised | Adds pillar, market, source key, resolved time. Personal notifications are a new table. |
| `audit_log` | Kept, extended | Adds before / after values, IP address, user agent, request id. |

Conventions:

| ID | Rule |
|---|---|
| DATA-001 | Every table has `id INTEGER PRIMARY KEY` unless a natural key is shown. Timestamps are `TEXT` in ISO 8601 UTC (`2026-12-12T09:30:00Z`); dates are `TEXT` `YYYY-MM-DD`; months are `TEXT` `YYYY-MM`. Booleans are `INTEGER` 0 / 1. Money is `INTEGER` minor units (cents) with a `currency` column. Lists and objects are JSON in `TEXT`. Enumerations are `TEXT` with a `CHECK` constraint listing the codes of section 5. |
| DATA-002 | Every business table has `created_at`, `updated_at`, and — where records come from outside in phase 2 — `source TEXT DEFAULT 'seed'` (`seed`, `portal`, `sapb1`, `cube`, `import`), `external_id TEXT` and `synced_at TEXT`. For brevity the DDL below writes these as the comment `-- +audit` (created_at, updated_at) and `-- +ext` (source, external_id, synced_at). |
| DATA-003 | Schema changes are numbered SQL files in `server/migrations/` (`001_init.sql`, …), applied in order at start-up inside a transaction and recorded in table `schema_migrations(version, applied_at)`. No `CREATE TABLE IF NOT EXISTS` drift. |
| DATA-004 | Nothing is hard-deleted from business tables through the application. Records are deactivated, archived, cancelled or superseded. Hard deletion exists only for GDPR erasure of a user's personal fields (NFR-044) and for retention jobs (NFR-046). |
| DATA-005 | All queries use prepared statements with bound parameters. No SQL is built by string concatenation of user input; sort columns are mapped through an allow-list. |
| DATA-006 | Indexes: every foreign key column; every status column used in list filters; `documents(expiry_date)`; `metrics_monthly(metric, market_code, month)`; `notifications(user_id, read_at)`; `audit_log(created_at)`, `audit_log(entity, entity_id)`. |

```sql
-- ───────── Identity and access ─────────
CREATE TABLE users (
  id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  first_name TEXT NOT NULL, last_name TEXT NOT NULL, job_title TEXT, phone TEXT,
  org TEXT NOT NULL CHECK (org IN ('circle_k','zeus')),
  role TEXT NOT NULL CHECK (role IN ('ck_category','ck_ops','ck_compliance','ck_viewer','zeus_am','zeus_qa','zeus_admin')),
  org_admin INTEGER NOT NULL DEFAULT 0, all_markets INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'invited' CHECK (status IN ('invited','active','locked','deactivated')),
  password_hash TEXT, password_changed_at TEXT, must_change_password INTEGER NOT NULL DEFAULT 0,
  failed_logins INTEGER NOT NULL DEFAULT 0, locked_until TEXT, last_login_at TEXT,
  timezone TEXT DEFAULT 'Europe/Dublin', locale TEXT DEFAULT 'en-GB',
  prefs TEXT NOT NULL DEFAULT '{}',            -- JSON: default_market, default_range, landing, nav_collapsed
  notify_prefs TEXT NOT NULL DEFAULT '{}',     -- JSON: { <type group>: 'immediate'|'digest'|'off' }
  terms_accepted_at TEXT, invited_by INTEGER REFERENCES users(id), erased_at TEXT   -- +audit
);
CREATE TABLE user_markets (user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  market_code TEXT NOT NULL REFERENCES markets(code), PRIMARY KEY (user_id, market_code));
CREATE TABLE sessions (              -- refresh tokens
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE, family TEXT NOT NULL, user_agent TEXT, ip TEXT,
  created_at TEXT NOT NULL, last_used_at TEXT, expires_at TEXT NOT NULL, revoked_at TEXT);
CREATE TABLE auth_tokens (           -- invitations and password resets
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('invite','reset')), token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL, used_at TEXT, created_at TEXT NOT NULL);

-- ───────── Reference ─────────
CREATE TABLE markets (code TEXT PRIMARY KEY, name TEXT NOT NULL, countries TEXT NOT NULL,   -- JSON ISO codes
  sites INTEGER, currency TEXT NOT NULL DEFAULT 'EUR', timezone TEXT, sort INTEGER, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE wholesalers (id INTEGER PRIMARY KEY, name TEXT NOT NULL, address TEXT, contact TEXT,
  active INTEGER NOT NULL DEFAULT 1);  -- +ext
CREATE TABLE wholesaler_markets (wholesaler_id INTEGER NOT NULL REFERENCES wholesalers(id),
  market_code TEXT NOT NULL REFERENCES markets(code), PRIMARY KEY (wholesaler_id, market_code));
CREATE TABLE zones (id TEXT PRIMARY KEY, name TEXT NOT NULL, color TEXT NOT NULL, tint TEXT NOT NULL,
  icon TEXT NOT NULL, hotspot_x REAL, hotspot_y REAL, chip_x REAL, chip_y REAL, sort INTEGER);
CREATE TABLE product_categories (id TEXT PRIMARY KEY, name TEXT NOT NULL, shape_class TEXT NOT NULL
  CHECK (shape_class IN ('round','flat','box','bag','stick','other')), silhouette TEXT, sort INTEGER);
CREATE TABLE families (id TEXT PRIMARY KEY, name TEXT NOT NULL, icon TEXT, quick_access INTEGER NOT NULL DEFAULT 0, sort INTEGER);
CREATE TABLE sites (id INTEGER PRIMARY KEY, code TEXT UNIQUE, name TEXT NOT NULL, display_name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('manufacturing','warehouse')), city TEXT, country TEXT, address TEXT,
  description TEXT, capacity TEXT, families TEXT, status TEXT NOT NULL DEFAULT 'approved'
  CHECK (status IN ('approved','conditional','suspended')), approved_year INTEGER);  -- +audit +ext
CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_by INTEGER, updated_at TEXT);
CREATE TABLE kpi_definitions (metric TEXT PRIMARY KEY, name TEXT NOT NULL, unit TEXT NOT NULL,
  pillar TEXT, good_direction TEXT NOT NULL CHECK (good_direction IN ('up','down')),
  target REAL, target_op TEXT CHECK (target_op IN ('>=','<=','=')), amber_margin REAL,
  aggregation TEXT NOT NULL CHECK (aggregation IN ('avg','sum','last','ratio')),
  mode TEXT NOT NULL DEFAULT 'seed' CHECK (mode IN ('seed','computed')),
  definition TEXT NOT NULL, method TEXT, commercial INTEGER NOT NULL DEFAULT 0);
CREATE TABLE sequences (prefix TEXT NOT NULL, year INTEGER NOT NULL, next INTEGER NOT NULL, PRIMARY KEY (prefix, year));

-- ───────── Catalogue ─────────
CREATE TABLE products (
  id INTEGER PRIMARY KEY, sku TEXT NOT NULL UNIQUE, name TEXT NOT NULL, tile_label TEXT, description TEXT,
  zone_id TEXT REFERENCES zones(id), category_id TEXT REFERENCES product_categories(id),
  family_id TEXT REFERENCES families(id), application TEXT, category_label TEXT,
  material TEXT, material_long TEXT, material_group TEXT CHECK (material_group IN ('paper_board','plastic','compostable','wood','other')),
  size TEXT, capacity_ml INTEGER, fits TEXT, fits_product_id INTEGER REFERENCES products(id), use_note TEXT,
  weight_g REAL, weight_tol TEXT, diameter_mm REAL, width_mm REAL, length_mm REAL, height_mm REAL, gusset_mm REAL, dim_tol TEXT,
  colour TEXT, print TEXT, gsm INTEGER, wall TEXT,
  units_per_sleeve INTEGER, case_qty INTEGER, case_l_mm REAL, case_w_mm REAL, case_h_mm REAL, case_weight_kg REAL,
  cbm REAL, cases_per_layer INTEGER, layers_per_pallet INTEGER, pallet_cases INTEGER, pallet_type TEXT,
  gtin TEXT, case_gtin TEXT, origin TEXT, site_id INTEGER REFERENCES sites(id), hs_code TEXT,
  lead_time_days INTEGER, moq_cases INTEGER, storage TEXT,
  price_minor INTEGER, currency TEXT, price_valid_from TEXT, price_valid_to TEXT, price_basis TEXT,
  recycled_pct INTEGER, recyclable INTEGER, recycling_stream TEXT, fibre_cert TEXT CHECK (fibre_cert IN ('FSC','PEFC','none')),
  ppwr_status TEXT, co2e_kg_per_1000 REAL, notes TEXT,
  status TEXT NOT NULL DEFAULT 'review_required' CHECK (status IN ('approved','review_required','in_development','discontinued')),
  range_status TEXT NOT NULL DEFAULT 'core' CHECK (range_status IN ('core','reference')),
  featured INTEGER NOT NULL DEFAULT 0, featured_sort INTEGER, art TEXT,
  provisional_fields TEXT NOT NULL DEFAULT '[]', sku_provisional INTEGER NOT NULL DEFAULT 0   -- +audit +ext
);
CREATE TABLE product_markets (product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  market_code TEXT NOT NULL REFERENCES markets(code), PRIMARY KEY (product_id, market_code));
CREATE TABLE product_components (id INTEGER PRIMARY KEY, product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  component TEXT NOT NULL, material TEXT NOT NULL, material_group TEXT, weight_g REAL, recycled_pct INTEGER);
CREATE TABLE product_images (id INTEGER PRIMARY KEY, product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  file_path TEXT NOT NULL, alt TEXT, sort INTEGER);
CREATE TABLE product_checks (product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  check_type TEXT NOT NULL CHECK (check_type IN ('food_contact_doc','ppwr','eudr','epr','pfas_bpa','factory_qc','independent_tests','zeus_trace')),
  status TEXT NOT NULL CHECK (status IN ('current','expiring','review_required','action_required','not_applicable')),
  document_id INTEGER REFERENCES documents(id), note TEXT, reviewed_by INTEGER REFERENCES users(id), reviewed_at TEXT,
  PRIMARY KEY (product_id, check_type));
CREATE TABLE favourites (user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL REFERENCES products(id), created_at TEXT NOT NULL, PRIMARY KEY (user_id, product_id));
CREATE TABLE sample_requests (id INTEGER PRIMARY KEY, ref TEXT NOT NULL UNIQUE, user_id INTEGER NOT NULL REFERENCES users(id),
  market_code TEXT NOT NULL REFERENCES markets(code), purpose TEXT, needed_by TEXT, notes TEXT,
  contact_name TEXT, company TEXT, address1 TEXT, address2 TEXT, city TEXT, postcode TEXT, country TEXT, phone TEXT,
  status TEXT NOT NULL DEFAULT 'requested', decline_reason TEXT, carrier TEXT, tracking_ref TEXT,
  dispatched_at TEXT, delivered_at TEXT, feedback_outcome TEXT, feedback_rating INTEGER, feedback_comment TEXT,
  npd_project_id INTEGER REFERENCES npd_projects(id));  -- +audit
CREATE TABLE sample_request_items (id INTEGER PRIMARY KEY, request_id INTEGER NOT NULL REFERENCES sample_requests(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL REFERENCES products(id), qty INTEGER NOT NULL);

-- ───────── Supply chain ─────────
CREATE TABLE stock (product_id INTEGER NOT NULL REFERENCES products(id), market_code TEXT NOT NULL REFERENCES markets(code),
  location_type TEXT NOT NULL CHECK (location_type IN ('warehouse','wholesaler')), location_id INTEGER NOT NULL,
  cases INTEGER NOT NULL, weekly_usage INTEGER, updated_at TEXT NOT NULL,
  PRIMARY KEY (product_id, market_code, location_type, location_id));  -- +ext
CREATE TABLE orders (id INTEGER PRIMARY KEY, ref TEXT NOT NULL UNIQUE, po_number TEXT,
  market_code TEXT NOT NULL REFERENCES markets(code), wholesaler_id INTEGER REFERENCES wholesalers(id),
  origin TEXT NOT NULL DEFAULT 'portal' CHECK (origin IN ('portal','zeus_cs')),
  status TEXT NOT NULL DEFAULT 'draft', prior_status TEXT, hold_reason TEXT, reject_reason TEXT,
  order_date TEXT, requested_date TEXT, promised_date TEXT, dispatched_date TEXT, delivered_date TEXT,
  urgent INTEGER NOT NULL DEFAULT 0, delivery_address TEXT, notes TEXT, currency TEXT DEFAULT 'EUR', value_minor INTEGER,
  on_time INTEGER, in_full INTEGER, amended INTEGER NOT NULL DEFAULT 0, amendment_ack TEXT,
  created_by INTEGER REFERENCES users(id), zeus_contact INTEGER REFERENCES users(id));  -- +audit +ext
CREATE TABLE order_lines (id INTEGER PRIMARY KEY, order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL REFERENCES products(id), cases INTEGER NOT NULL, cases_confirmed INTEGER, cases_delivered INTEGER,
  price_minor INTEGER, amend_reason TEXT);
CREATE TABLE shipments (id INTEGER PRIMARY KEY, ref TEXT NOT NULL UNIQUE, origin_site_id INTEGER REFERENCES sites(id),
  dest_type TEXT CHECK (dest_type IN ('warehouse','wholesaler')), dest_id INTEGER, market_code TEXT REFERENCES markets(code),
  mode TEXT CHECK (mode IN ('sea','road','air')), carrier TEXT, container_ref TEXT, status TEXT NOT NULL DEFAULT 'booked',
  delayed INTEGER NOT NULL DEFAULT 0, delay_reason TEXT, departed TEXT, eta TEXT, eta_original TEXT, arrived TEXT,
  cases INTEGER, containers INTEGER, pallets INTEGER);  -- +audit +ext
CREATE TABLE shipment_items (id INTEGER PRIMARY KEY, shipment_id INTEGER NOT NULL REFERENCES shipments(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL REFERENCES products(id), batch_id INTEGER REFERENCES batches(id), cases INTEGER NOT NULL);
CREATE TABLE shipment_milestones (id INTEGER PRIMARY KEY, shipment_id INTEGER NOT NULL REFERENCES shipments(id) ON DELETE CASCADE,
  code TEXT NOT NULL, planned TEXT, actual TEXT, note TEXT, sort INTEGER);
CREATE TABLE order_shipments (order_id INTEGER NOT NULL REFERENCES orders(id), shipment_id INTEGER NOT NULL REFERENCES shipments(id),
  PRIMARY KEY (order_id, shipment_id));
CREATE TABLE usage_monthly (month TEXT NOT NULL, market_code TEXT NOT NULL, product_id INTEGER NOT NULL DEFAULT 0,  -- 0 = all products
  wholesaler_id INTEGER NOT NULL DEFAULT 0, units_actual INTEGER, units_forecast INTEGER, units_prior INTEGER,
  PRIMARY KEY (month, market_code, product_id, wholesaler_id));  -- +ext
CREATE TABLE metrics_monthly (month TEXT NOT NULL, market_code TEXT NOT NULL,          -- 'ALL' or a market code
  dim TEXT NOT NULL DEFAULT 'all', dim_value TEXT NOT NULL DEFAULT '',                  -- 'all' | 'zone' | 'category' | 'material_group' | 'wholesaler' | 'site'
  metric TEXT NOT NULL REFERENCES kpi_definitions(metric), value REAL NOT NULL, weight REAL,
  PRIMARY KEY (month, market_code, dim, dim_value, metric));  -- +ext

-- ───────── Manufacturing, QC, testing ─────────
CREATE TABLE site_certifications (id INTEGER PRIMARY KEY, site_id INTEGER NOT NULL REFERENCES sites(id), scheme TEXT NOT NULL,
  grade TEXT, cert_number TEXT, body TEXT, issued TEXT, expires TEXT, document_id INTEGER REFERENCES documents(id));
CREATE TABLE audits (id INTEGER PRIMARY KEY, site_id INTEGER NOT NULL REFERENCES sites(id), audit_type TEXT NOT NULL, auditor TEXT,
  audit_date TEXT, status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled','completed')),
  result TEXT CHECK (result IN ('pass','pass_with_actions','fail')), score INTEGER, grade TEXT, scope TEXT,
  majors INTEGER DEFAULT 0, minors INTEGER DEFAULT 0, next_due TEXT, document_id INTEGER REFERENCES documents(id));  -- +audit
CREATE TABLE audit_findings (id INTEGER PRIMARY KEY, audit_id INTEGER NOT NULL REFERENCES audits(id) ON DELETE CASCADE, ref TEXT,
  clause TEXT, grade TEXT CHECK (grade IN ('major','minor','observation')), description TEXT, action TEXT, owner TEXT,
  due TEXT, status TEXT NOT NULL DEFAULT 'open', closed_at TEXT);
CREATE TABLE batches (id INTEGER PRIMARY KEY, batch TEXT NOT NULL UNIQUE, product_id INTEGER NOT NULL REFERENCES products(id),
  site_id INTEGER REFERENCES sites(id), line TEXT, shift TEXT, produced TEXT, qty_cases INTEGER,
  material_lot TEXT, material_supplier TEXT, material_claim TEXT,
  inspected INTEGER, defects INTEGER, defects_ppm INTEGER, aql TEXT, defect_type TEXT,
  result TEXT NOT NULL DEFAULT 'released' CHECK (result IN ('released','on_hold','rejected')), result_reason TEXT,
  released_at TEXT, coa_document_id INTEGER REFERENCES documents(id));  -- +audit +ext
CREATE TABLE batch_checks (id INTEGER PRIMARY KEY, batch_id INTEGER NOT NULL REFERENCES batches(id) ON DELETE CASCADE,
  check_name TEXT, spec TEXT, result TEXT, pass INTEGER);
CREATE TABLE test_types (id TEXT PRIMARY KEY, name TEXT NOT NULL, method TEXT, unit TEXT, numeric INTEGER NOT NULL DEFAULT 1,
  performance INTEGER NOT NULL DEFAULT 0, sort INTEGER);
CREATE TABLE test_requirements (category_id TEXT NOT NULL REFERENCES product_categories(id), test_type_id TEXT NOT NULL REFERENCES test_types(id),
  interval_months INTEGER NOT NULL DEFAULT 12, PRIMARY KEY (category_id, test_type_id));
CREATE TABLE tests (id INTEGER PRIMARY KEY, product_id INTEGER NOT NULL REFERENCES products(id), test_type_id TEXT NOT NULL REFERENCES test_types(id),
  method TEXT, value REAL, unit TEXT, result_text TEXT, conditions TEXT, spec_op TEXT, spec_limit REAL, spec_text TEXT,
  outcome TEXT NOT NULL CHECK (outcome IN ('pass','fail','info')), test_date TEXT NOT NULL, next_due TEXT, lab TEXT,
  independent INTEGER NOT NULL DEFAULT 0, accreditation TEXT, visible_to_customer INTEGER NOT NULL DEFAULT 1,
  series TEXT,                                   -- JSON time series, e.g. heat retention curve
  document_id INTEGER REFERENCES documents(id), notes TEXT, created_by INTEGER REFERENCES users(id));  -- +audit

-- ───────── Regulatory and sustainability ─────────
CREATE TABLE regulations (id INTEGER PRIMARY KEY, code TEXT NOT NULL UNIQUE, short_name TEXT NOT NULL, name TEXT NOT NULL,
  reference TEXT, reference_url TEXT, status TEXT NOT NULL, status_label TEXT, scope TEXT, markets TEXT,
  what_requires TEXT, what_means TEXT, how_complies TEXT, evidence_note TEXT,
  owner_id INTEGER REFERENCES users(id), reviewed_at TEXT, reviewed_by INTEGER REFERENCES users(id), sort INTEGER);  -- +audit
CREATE TABLE regulation_milestones (id INTEGER PRIMARY KEY, regulation_id INTEGER NOT NULL REFERENCES regulations(id) ON DELETE CASCADE,
  due TEXT, due_label TEXT, title TEXT NOT NULL, description TEXT, status TEXT NOT NULL DEFAULT 'upcoming', verified INTEGER NOT NULL DEFAULT 0);
CREATE TABLE product_regulations (product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  regulation_id INTEGER NOT NULL REFERENCES regulations(id), status TEXT NOT NULL
  CHECK (status IN ('compliant','not_applicable','review_required','action_required')),
  basis TEXT, document_id INTEGER REFERENCES documents(id), reviewed_by INTEGER REFERENCES users(id), reviewed_at TEXT, next_review TEXT,
  PRIMARY KEY (product_id, regulation_id));
CREATE TABLE reg_updates (id INTEGER PRIMARY KEY, regulation_id INTEGER NOT NULL REFERENCES regulations(id), title TEXT NOT NULL,
  period_label TEXT, published TEXT, effective TEXT, impact TEXT CHECK (impact IN ('high','medium','low','info')), markets TEXT,
  summary TEXT, what_changed TEXT, who_affected TEXT, zeus_assessment TEXT, customer_action TEXT, zeus_action TEXT, source_url TEXT,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published')),
  reviewed_by INTEGER REFERENCES users(id), reviewed_at TEXT, review_note TEXT, created_by INTEGER REFERENCES users(id));  -- +audit
CREATE TABLE reg_update_products (update_id INTEGER NOT NULL REFERENCES reg_updates(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL REFERENCES products(id), PRIMARY KEY (update_id, product_id));
CREATE TABLE epr_schemes (id INTEGER PRIMARY KEY, market_code TEXT NOT NULL REFERENCES markets(code), country TEXT NOT NULL,
  scheme TEXT, registration TEXT, obligated_party TEXT, status TEXT NOT NULL, period_type TEXT, last_report TEXT, last_report_date TEXT,
  next_due TEXT, fee_basis TEXT, verified INTEGER NOT NULL DEFAULT 0);
CREATE TABLE epr_data (id INTEGER PRIMARY KEY, scheme_id INTEGER NOT NULL REFERENCES epr_schemes(id), period TEXT NOT NULL,
  material_category TEXT NOT NULL, units INTEGER, weight_kg REAL, fee_rate_minor INTEGER, fee_minor INTEGER, currency TEXT);  -- +ext
CREATE TABLE initiatives (id INTEGER PRIMARY KEY, title TEXT NOT NULL, area TEXT, description TEXT, change_label TEXT, impact_label TEXT,
  tonnes_saved REAL, tco2e_saved REAL, saving_minor INTEGER, currency TEXT, status TEXT NOT NULL, delivered TEXT, target_date TEXT,
  owner_id INTEGER REFERENCES users(id), npd_project_id INTEGER REFERENCES npd_projects(id), art TEXT, products TEXT, sort INTEGER);  -- +audit
CREATE TABLE credentials (id INTEGER PRIMARY KEY, name TEXT NOT NULL, description TEXT, status_label TEXT NOT NULL, status TEXT NOT NULL,
  icon TEXT, valid_until TEXT, document_id INTEGER REFERENCES documents(id), sort INTEGER);

-- ───────── Commercial ─────────
CREATE TABLE price_history (id INTEGER PRIMARY KEY, product_id INTEGER NOT NULL REFERENCES products(id), market_code TEXT,
  effective TEXT NOT NULL, price_minor INTEGER NOT NULL, currency TEXT NOT NULL, change_pct REAL, reason TEXT,
  notice_id INTEGER REFERENCES price_notices(id), created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL);  -- +ext
CREATE TABLE agreements (id INTEGER PRIMARY KEY, title TEXT NOT NULL, kind TEXT, scope TEXT, start_date TEXT, end_date TEXT,
  notice_days INTEGER, status TEXT NOT NULL, value_minor INTEGER, currency TEXT, terms TEXT, notes TEXT,
  document_id INTEGER REFERENCES documents(id));  -- +audit
CREATE TABLE savings (id INTEGER PRIMARY KEY, title TEXT NOT NULL, kind TEXT, products TEXT, annual_minor INTEGER, delivered_minor INTEGER,
  currency TEXT, status TEXT NOT NULL, start_date TEXT, owner_id INTEGER REFERENCES users(id),
  initiative_id INTEGER REFERENCES initiatives(id), npd_project_id INTEGER REFERENCES npd_projects(id),
  agreed_by INTEGER REFERENCES users(id), agreed_at TEXT);  -- +audit
CREATE TABLE price_notices (id INTEGER PRIMARY KEY, ref TEXT NOT NULL UNIQUE, title TEXT NOT NULL, reason TEXT, effective TEXT NOT NULL,
  short_notice INTEGER NOT NULL DEFAULT 0, short_notice_note TEXT, status TEXT NOT NULL DEFAULT 'draft', revision INTEGER NOT NULL DEFAULT 1,
  issued_at TEXT, acknowledged_by INTEGER REFERENCES users(id), acknowledged_at TEXT, withdrawn_reason TEXT,
  created_by INTEGER REFERENCES users(id));  -- +audit
CREATE TABLE price_notice_lines (id INTEGER PRIMARY KEY, notice_id INTEGER NOT NULL REFERENCES price_notices(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL REFERENCES products(id), old_minor INTEGER, new_minor INTEGER NOT NULL, currency TEXT NOT NULL);

-- ───────── Innovation ─────────
CREATE TABLE npd_projects (id INTEGER PRIMARY KEY, ref TEXT NOT NULL UNIQUE, title TEXT NOT NULL, problem TEXT, proposal TEXT,
  zone_id TEXT REFERENCES zones(id), category_id TEXT, benefits TEXT, benefit_table TEXT, markets TEXT,
  stage TEXT NOT NULL DEFAULT 'idea', prior_stage TEXT, hold_reason TEXT, hold_review TEXT, reject_reason TEXT, stage_entered TEXT,
  owner_id INTEGER REFERENCES users(id), sponsor_id INTEGER REFERENCES users(id), target_date TEXT, launched TEXT,
  tonnes_pa REAL, tco2e_pa REAL, saving_minor_pa INTEGER, product_id INTEGER REFERENCES products(id),
  created_by INTEGER REFERENCES users(id));  -- +audit
CREATE TABLE npd_project_products (project_id INTEGER NOT NULL REFERENCES npd_projects(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL REFERENCES products(id), PRIMARY KEY (project_id, product_id));
CREATE TABLE npd_gate_templates (id INTEGER PRIMARY KEY, gate TEXT NOT NULL, item TEXT NOT NULL, owner_side TEXT NOT NULL
  CHECK (owner_side IN ('zeus','circle_k','both')), commercial INTEGER NOT NULL DEFAULT 0, sort INTEGER);
CREATE TABLE npd_gates (id INTEGER PRIMARY KEY, project_id INTEGER NOT NULL REFERENCES npd_projects(id) ON DELETE CASCADE, gate TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','submitted','changes_requested','passed','reset')), submitted_at TEXT, UNIQUE (project_id, gate));
CREATE TABLE npd_gate_items (id INTEGER PRIMARY KEY, gate_id INTEGER NOT NULL REFERENCES npd_gates(id) ON DELETE CASCADE, item TEXT NOT NULL,
  owner_side TEXT NOT NULL, commercial INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','done','na')),
  na_reason TEXT, evidence_document_id INTEGER, evidence_note TEXT, done_by INTEGER REFERENCES users(id), done_at TEXT, sort INTEGER);
CREATE TABLE npd_gate_decisions (id INTEGER PRIMARY KEY, gate_id INTEGER NOT NULL REFERENCES npd_gates(id) ON DELETE CASCADE,
  side TEXT NOT NULL CHECK (side IN ('zeus','circle_k')), decision TEXT NOT NULL CHECK (decision IN ('approve','changes','reject')),
  comment TEXT, user_id INTEGER NOT NULL REFERENCES users(id), created_at TEXT NOT NULL);
CREATE TABLE npd_trials (id INTEGER PRIMARY KEY, project_id INTEGER NOT NULL REFERENCES npd_projects(id) ON DELETE CASCADE, market_code TEXT,
  stores TEXT, start_date TEXT, end_date TEXT, result TEXT, document_id INTEGER);

-- ───────── Complaints ─────────
CREATE TABLE complaints (id INTEGER PRIMARY KEY, ref TEXT NOT NULL UNIQUE, product_id INTEGER REFERENCES products(id), product_text TEXT,
  market_code TEXT NOT NULL REFERENCES markets(code), store TEXT, batch_code TEXT, batch_id INTEGER REFERENCES batches(id),
  order_id INTEGER REFERENCES orders(id), ctype TEXT NOT NULL, severity TEXT NOT NULL CHECK (severity IN ('critical','major','minor')),
  qty REAL, qty_unit TEXT, noticed TEXT, description TEXT NOT NULL, outcomes TEXT, stock_isolated TEXT, contact_name TEXT, contact_phone TEXT,
  status TEXT NOT NULL DEFAULT 'draft', internal INTEGER NOT NULL DEFAULT 0, shared INTEGER NOT NULL DEFAULT 0,
  raised_by INTEGER NOT NULL REFERENCES users(id), raised_at TEXT, owner_id INTEGER REFERENCES users(id),
  acknowledged_at TEXT, containment TEXT, root_cause_category TEXT, root_cause TEXT, method TEXT, analysis TEXT, conclusion TEXT,
  investigation_shared_at TEXT, capa_decision TEXT, capa_decided_by INTEGER REFERENCES users(id), capa_decided_at TEXT, capa_comment TEXT,
  effectiveness TEXT, effectiveness_date TEXT, replacement_qty TEXT, credit_ref TEXT, credit_minor INTEGER, closure_statement TEXT,
  closed_at TEXT, closure_confirmed_at TEXT, reopen_count INTEGER NOT NULL DEFAULT 0,
  due_ack TEXT, due_investigation TEXT, due_close TEXT, breached INTEGER NOT NULL DEFAULT 0);  -- +audit
CREATE TABLE capa_actions (id INTEGER PRIMARY KEY, complaint_id INTEGER NOT NULL REFERENCES complaints(id) ON DELETE CASCADE, seq INTEGER,
  kind TEXT NOT NULL CHECK (kind IN ('correction','corrective','preventive')), description TEXT NOT NULL,
  owner_id INTEGER REFERENCES users(id), owner_text TEXT, due TEXT, status TEXT NOT NULL DEFAULT 'open'
  CHECK (status IN ('open','in_progress','done','verified','na')), na_reason TEXT, done_at TEXT, verified_at TEXT);

-- ───────── Reports ─────────
CREATE TABLE reports (id INTEGER PRIMARY KEY, title TEXT NOT NULL, rtype TEXT NOT NULL, period_from TEXT, period_to TEXT, period_label TEXT,
  markets TEXT, comparison TEXT, status TEXT NOT NULL DEFAULT 'draft', uploaded_document_id INTEGER REFERENCES documents(id),
  created_by INTEGER REFERENCES users(id), published_by INTEGER REFERENCES users(id), published_at TEXT, reissued_at TEXT,
  acknowledged_by INTEGER REFERENCES users(id), acknowledged_at TEXT, ack_note TEXT);  -- +audit
CREATE TABLE report_sections (id INTEGER PRIMARY KEY, report_id INTEGER NOT NULL REFERENCES reports(id) ON DELETE CASCADE, kind TEXT NOT NULL,
  title TEXT NOT NULL, sort INTEGER, included INTEGER NOT NULL DEFAULT 1, commercial INTEGER NOT NULL DEFAULT 0,
  highlights TEXT, commentary TEXT, no_commentary INTEGER NOT NULL DEFAULT 0, data_json TEXT);
CREATE TABLE report_actions (id INTEGER PRIMARY KEY, report_id INTEGER NOT NULL REFERENCES reports(id), action TEXT NOT NULL,
  owner_id INTEGER REFERENCES users(id), owner_text TEXT, due TEXT, status TEXT NOT NULL DEFAULT 'open', done_at TEXT, created_by INTEGER);

-- ───────── Documents ─────────
CREATE TABLE doc_categories (id TEXT PRIMARY KEY, name TEXT NOT NULL, icon TEXT, status_group TEXT, commercial INTEGER NOT NULL DEFAULT 0, sort INTEGER);
CREATE TABLE doc_types (id TEXT PRIMARY KEY, name TEXT NOT NULL, category_id TEXT NOT NULL REFERENCES doc_categories(id),
  expires INTEGER NOT NULL DEFAULT 0, validity_months INTEGER, product_level INTEGER NOT NULL DEFAULT 1,
  approver TEXT NOT NULL DEFAULT 'zeus_qa', priority INTEGER);
CREATE TABLE documents (id INTEGER PRIMARY KEY, name TEXT NOT NULL, category_id TEXT NOT NULL REFERENCES doc_categories(id),
  type_id TEXT NOT NULL REFERENCES doc_types(id), family_id TEXT REFERENCES families(id), all_products INTEGER NOT NULL DEFAULT 0,
  markets TEXT, regulations TEXT, issuing_body TEXT, reference_no TEXT, language TEXT DEFAULT 'en', tags TEXT,
  visibility TEXT NOT NULL DEFAULT 'all' CHECK (visibility IN ('all','commercial','zeus_internal')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('draft','pending','approved','rejected','archived')),
  no_expiry INTEGER NOT NULL DEFAULT 0, current_version_id INTEGER, archive_reason TEXT,
  owner_org TEXT NOT NULL, created_by INTEGER REFERENCES users(id));  -- +audit +ext
CREATE TABLE document_versions (id INTEGER PRIMARY KEY, document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  version TEXT NOT NULL, issue_date TEXT NOT NULL, expiry_date TEXT, change_note TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','superseded')), reject_reason TEXT,
  file_path TEXT NOT NULL, file_name TEXT NOT NULL, mime TEXT NOT NULL, size INTEGER NOT NULL, sha256 TEXT NOT NULL,
  uploaded_by INTEGER REFERENCES users(id), uploaded_at TEXT NOT NULL, approved_by INTEGER REFERENCES users(id), approved_at TEXT,
  UNIQUE (document_id, version));
CREATE TABLE document_products (document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL REFERENCES products(id), PRIMARY KEY (document_id, product_id));
CREATE TABLE document_requirements (category_id TEXT NOT NULL REFERENCES product_categories(id), type_id TEXT NOT NULL REFERENCES doc_types(id),
  applies_if TEXT, PRIMARY KEY (category_id, type_id));          -- applies_if: NULL | 'food_contact' | 'fibre' | 'plastic'
CREATE TABLE document_subscriptions (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target TEXT NOT NULL CHECK (target IN ('document','product','category','family')), target_id TEXT NOT NULL, UNIQUE (user_id, target, target_id));
CREATE TABLE document_downloads (id INTEGER PRIMARY KEY, version_id INTEGER NOT NULL REFERENCES document_versions(id),
  user_id INTEGER NOT NULL REFERENCES users(id), created_at TEXT NOT NULL);
CREATE TABLE category_access (category_id TEXT NOT NULL REFERENCES doc_categories(id), role TEXT NOT NULL,
  level TEXT NOT NULL CHECK (level IN ('none','view','upload')), PRIMARY KEY (category_id, role));
CREATE TABLE pinned_items (id INTEGER PRIMARY KEY, place TEXT NOT NULL CHECK (place IN ('home_docs','sustainability_reports')), label TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('document','collection','generated','report')), document_id INTEGER, query TEXT, generator TEXT, sort INTEGER);

-- ───────── Enquiries ─────────
CREATE TABLE enquiries (id INTEGER PRIMARY KEY, ref TEXT NOT NULL UNIQUE, subject TEXT NOT NULL, category TEXT NOT NULL,
  context_type TEXT, context_id TEXT, market_code TEXT, priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('normal','urgent')),
  status TEXT NOT NULL DEFAULT 'open', shared INTEGER NOT NULL DEFAULT 1, created_by INTEGER NOT NULL REFERENCES users(id),
  assignee_id INTEGER REFERENCES users(id), first_response_at TEXT, due_first_response TEXT, due_resolution TEXT,
  resolved_at TEXT, closed_at TEXT, last_message_at TEXT, converted_type TEXT, converted_id TEXT);  -- +audit
CREATE TABLE enquiry_messages (id INTEGER PRIMARY KEY, enquiry_id INTEGER NOT NULL REFERENCES enquiries(id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES users(id), kind TEXT NOT NULL DEFAULT 'message' CHECK (kind IN ('message','system')),
  internal INTEGER NOT NULL DEFAULT 0, body TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE enquiry_reads (enquiry_id INTEGER NOT NULL, user_id INTEGER NOT NULL, read_at TEXT NOT NULL, PRIMARY KEY (enquiry_id, user_id));

-- ───────── Shared ─────────
CREATE TABLE events (                 -- status history for every workflow entity (replaces complaint_events)
  id INTEGER PRIMARY KEY, entity TEXT NOT NULL, entity_id INTEGER NOT NULL, kind TEXT NOT NULL,   -- 'status' | 'edit' | 'note'
  from_status TEXT, to_status TEXT, comment TEXT, user_id INTEGER REFERENCES users(id), created_at TEXT NOT NULL);
CREATE TABLE comments (               -- threads on orders, complaints, NPD, updates, notices, report sections, savings
  id INTEGER PRIMARY KEY, entity TEXT NOT NULL, entity_id INTEGER NOT NULL, user_id INTEGER NOT NULL REFERENCES users(id),
  internal INTEGER NOT NULL DEFAULT 0, body TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE attachments (            -- files that are not Document Centre documents
  id INTEGER PRIMARY KEY, entity TEXT NOT NULL, entity_id INTEGER NOT NULL, file_path TEXT NOT NULL, file_name TEXT NOT NULL,
  mime TEXT NOT NULL, size INTEGER NOT NULL, sha256 TEXT NOT NULL, uploaded_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL);
CREATE TABLE followers (entity TEXT NOT NULL, entity_id INTEGER NOT NULL, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (entity, entity_id, user_id));
CREATE TABLE alerts (id INTEGER PRIMARY KEY, level TEXT NOT NULL CHECK (level IN ('danger','warning','info')), pillar TEXT NOT NULL,
  title TEXT NOT NULL, detail TEXT, link TEXT, market_code TEXT, source_key TEXT UNIQUE, manual INTEGER NOT NULL DEFAULT 0,
  commercial INTEGER NOT NULL DEFAULT 0, owner_side TEXT, created_at TEXT NOT NULL, resolved_at TEXT, resolved_by INTEGER);
CREATE TABLE notifications (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, type TEXT NOT NULL,
  type_group TEXT NOT NULL, priority TEXT NOT NULL CHECK (priority IN ('critical','immediate','digest')), title TEXT NOT NULL, detail TEXT,
  link TEXT, entity TEXT, entity_id TEXT, dedupe_key TEXT, created_at TEXT NOT NULL, read_at TEXT, emailed_at TEXT, UNIQUE (user_id, dedupe_key));
CREATE TABLE email_outbox (id INTEGER PRIMARY KEY, to_email TEXT NOT NULL, subject TEXT NOT NULL, body_text TEXT NOT NULL, body_html TEXT,
  kind TEXT, status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','sent','failed')), attempts INTEGER NOT NULL DEFAULT 0,
  error TEXT, created_at TEXT NOT NULL, sent_at TEXT);
CREATE TABLE audit_log (id INTEGER PRIMARY KEY, user_id INTEGER, user_email TEXT, org TEXT, action TEXT NOT NULL, entity TEXT, entity_id TEXT,
  summary TEXT, before_json TEXT, after_json TEXT, ip TEXT, user_agent TEXT, request_id TEXT, created_at TEXT NOT NULL);
CREATE TABLE sync_runs (id INTEGER PRIMARY KEY, provider TEXT NOT NULL, domain TEXT NOT NULL, started_at TEXT NOT NULL, finished_at TEXT,
  status TEXT NOT NULL, rows_read INTEGER, rows_upserted INTEGER, error TEXT);
CREATE TABLE schema_migrations (version TEXT PRIMARY KEY, applied_at TEXT NOT NULL);
-- search_index: FTS5 virtual table (type, entity_id, title, body, market_code, commercial) kept in step by the service layer (NAV-048).
```

## 6.2 Reference data

### 6.2.1 Markets

| Code | Name | Countries | Sites (P) | Currency (seed) | Wholesalers (P, placeholder names) |
|---|---|---|---|---|---|
| `IE` | Ireland | IE | 410 | EUR | Wholesaler IE-1 |
| `NO` | Norway | NO | 480 | EUR | Wholesaler NO-1 |
| `SE` | Sweden | SE | 540 | EUR | Wholesaler SE-1 |
| `DK` | Denmark | DK | 310 | EUR | Wholesaler DK-1 |
| `PL` | Poland | PL | 380 | EUR | Wholesaler PL-1, Wholesaler PL-2 |
| `BALT` | Baltics | EE, LV, LT | 220 | EUR | Wholesaler BALT-1 |
| `OTHER` | Other | to confirm (OQ-22) | 110 | EUR | Wholesaler OTHER-1 |
| | **Total** | | **2,450 (D)** | | **8 partners (D)** |

The deck gives only the totals (2,450 sites, 8 partners). The split per market and all wholesaler names are provisional. Seed prices and spend are in EUR for every market (OQ-12).

### 6.2.2 Sites

| Code | Display name (P) | Kind | Families (P) |
|---|---|---|---|
| `MFG-A` | Manufacturing Site A (paper cups) | manufacturing | Coffee cups, cold cups |
| `MFG-B` | Manufacturing Site B (lids and plastics) | manufacturing | Lids, salad bowl lids |
| `MFG-C` | Manufacturing Site C (bags and papers) | manufacturing | Bags, papers, pockets, wraps |
| `WH-1` | Zeus Warehouse 1 | warehouse | Serves IE, OTHER |
| `WH-2` | Zeus Warehouse 2 | warehouse | Serves NO, SE, DK, PL, BALT |

Counts are from the deck (3 manufacturing sites, 2 warehouse locations). Names, countries, certifications and which site makes what are to confirm (OQ-06).

### 6.2.3 Zones, product categories, families, material groups

Zones: the eight in 3.3.4, in that order (`sort` 1–8).

| Category id | Name | Shape class | Silhouette |
|---|---|---|---|
| `cups` | Cups | round | cup |
| `lids` | Lids | round | lid |
| `bowls` | Bowls | round | bowl |
| `bags` | Bags | bag | bag |
| `papers` | Papers & Wraps | flat | sheet / roll |
| `pockets-trays` | Pockets, Trays & Boxes | box | tray |
| `cutlery` | Cutlery & Stirrers | stick | fork |
| `straws` | Straws | stick | straw |
| `accessories` | Accessories | other | generic box |

| Family id | Name | Quick access in Document Centre (deck order) |
|---|---|---|
| `coffee-cups-lids` | Coffee Cups & Lids | 1 |
| `hot-food` | Hot Food Packaging | 2 |
| `salad-cold-food` | Salad & Cold Food | 3 |
| `bags-sacks` | Bags & Sacks | 4 |
| `gloves-ppe` | Gloves & PPE | 5 (no products in the seed range, OQ-04) |
| `food-prep` | Food Prep (Film, Foil, Parchment) | 6 |
| `cold-cups-lids` | Cold Cups & Lids | – (reached through "All Products") |
| `cutlery-service` | Cutlery, Straws & Stirrers | – |

Material groups: `paper_board` "Paper & Board"; `plastic` "Plastic (PP/PET/rPET)"; `compostable` "Compostable (D2E)" (includes bagasse); `wood` "Wood"; `other` "Other (Foil, etc.)". In the material-mix donut `wood` is shown inside "Other".

### 6.2.4 Test types and requirements

| Test type id | Name | Method / standard (P, to confirm) | Unit | Applies to |
|---|---|---|---|---|
| `heat-retention` | Heat retention | In-house method: fill at 92°C, lid on, ambient 20°C | °C at n min | cups (hot) |
| `external-temp` | External temperature | In-house method: wall temperature after fill | °C at n min | cups (hot) |
| `lid-retention` | Lid retention force | In-house pull-off test | N | lids, cups |
| `leakage` | Leakage (static & dynamic) | In-house tilt and shake test | pass / fail | cups, lids, bowls |
| `compression` | Cup strength (compression) | Top-load compression | pass / fail (N) | cups, bowls |
| `migration-overall` | Overall migration | EU 10/2011 (plastics) | mg/dm² | plastic food-contact items |
| `migration-specific` | Specific migration | EU 10/2011 or as applicable | mg/kg | as applicable |
| `grease-resistance` | Grease resistance | Kit test | kit level | papers, pockets, bags (hot food) |
| `cobb` | Water absorption (Cobb) | ISO 535 | g/m² | papers, board |
| `seam-strength` | Seam / handle strength | In-house load test | N / pass | bags |
| `sensory` | Odour and taint | EN 1230 | score | all food-contact |
| `splinter` | Surface and splinter check | In-house | pass / fail | cutlery, stirrers |

Requirements: each category requires the tests listed in "Applies to", with a 12-month retest interval, except migration tests (36 months or on change of material or supplier). Methods are placeholders until Zeus QA confirms (OQ-10).

### 6.2.5 Document categories and types

| Category id | Name (deck) | Status group (DOC-006) | Types (`doc_types`); * = expires |
|---|---|---|---|
| `specifications` | Product Specifications | Specification | Specification; Technical data sheet |
| `technical-artwork` | Technical Data & Artwork | Specification | Artwork; Technical drawing; Print proof |
| `quality-testing` | Quality & Testing Reports | Testing | Performance test report; Factory QC record; Certificate of analysis; Audit report* |
| `food-contact` | Food Contact & Migration | Compliance | Declaration of Compliance*; Migration test report*; Supporting documentation |
| `regulatory` | Regulatory Compliance | Compliance | PFAS / BPA statement*; REACH / SVHC statement*; Regulatory assessment |
| `ppwr` | PPWR Documentation | Compliance | PPWR compliance assessment; PPWR declaration of conformity; Recyclability assessment |
| `eudr` | EUDR & Sourcing | Compliance | EUDR statement; Due-diligence statement; Sourcing declaration |
| `epr` | EPR (by Country) | Compliance | EPR material data; EPR registration; EPR report |
| `certificates` | Certificates (FSC/PEFC/ISO/BRC) | Certificates | FSC certificate*; PEFC certificate*; ISO certificate*; BRCGS certificate*; Other certificate* |
| `sustainability` | Sustainability & Carbon Data | – | Packaging weight & material breakdown; Carbon footprint report; Sustainability report; LCA |
| `commercial` | Commercial (Prices & Agreements) | – | Price list; Agreement; Price notice; Rebate statement (visibility `commercial`; approver `zeus_am`) |
| `other` | Other (Audits, Policies, QBRs) | – | Policy; QBR pack; Meeting minutes; Other |

The deck's "Document Type" column uses short labels — Specification, Food Contact, Testing, Regulatory, EPR, Certification, Sustainability, Artwork, Audit. Each `doc_types` row has a `name` (full) and the table shows the short label of its group; the seed stores both.

## 6.3 Seed data plan

| ID | Rule |
|---|---|
| DATA-010 | `npm run seed` builds a complete, internally consistent data set. It is deterministic: the same command gives the same data (pseudo-random values use a fixed seed). It refuses to run when `NODE_ENV=production` unless `--force-empty-db` is given and the database has no users. |
| DATA-011 | The seed is anchored to an "as-at" date. Default `SEED_ASAT=2026-12-15`, which matches the deck's dates. With `--relative` every date is shifted so that the as-at date is today; use this for demonstrations after December 2026. "Last 12 months" at the default anchor is January to December 2026. |
| DATA-012 | Seed sources are JSON files in `server/seed/` (one per table group), not code, so that Zeus can correct values without a developer. The script validates them against schemas (zod) before inserting. |
| DATA-013 | Every seeded row has `source = 'seed'`. A later import or sync never overwrites a row whose `source` is `portal` (entered by a user) without an explicit rule. |
| DATA-014 | Values marked (D) below must match the deck exactly; a test compares the seeded API output with a fixture of deck values (acceptance criterion in 8.3). |

### 6.3.1 Users

One account per role, plus extras to exercise market scope. E-mail addresses use the reserved `.example` domain; they are not real people. Passwords come from the environment variable `SEED_PASSWORD` (required; no default in the repository) and `must_change_password` is set.

| Name (fictional) | E-mail | Role | Markets | Org admin |
|---|---|---|---|---|
| Clara Kelly | `clara.kelly@circlek.example` | `ck_category` | All | Yes |
| Olav Berg | `olav.berg@circlek.example` | `ck_ops` | NO | No |
| Aoife Byrne | `aoife.byrne@circlek.example` | `ck_ops` | IE | No |
| Sanna Lind | `sanna.lind@circlek.example` | `ck_compliance` | All | No |
| Erik Dahl | `erik.dahl@circlek.example` | `ck_viewer` | All | No |
| Conor Walsh | `conor.walsh@zeus.example` | `zeus_am` | All | No |
| Marta Nowak | `marta.nowak@zeus.example` | `zeus_qa` | All | No |
| Zeus Admin | `admin@zeus.example` | `zeus_admin` | All | Yes |

The deck's avatar "CK" corresponds to Clara Kelly.

### 6.3.2 Stock by market

Market totals are from the deck; the split by location is provisional and sums to the totals.

| Market | Stock, cases (D) | In Zeus warehouses (P) | At wholesalers (P) |
|---|---|---|---|
| Ireland | 24,560 | 15,200 | 9,360 |
| Norway | 18,320 | 11,300 | 7,020 |
| Sweden | 31,450 | 19,450 | 12,000 |
| Denmark | 12,980 | 8,000 | 4,980 |
| Poland | 28,410 | 17,600 | 10,810 |
| Baltics | 8,760 | 5,400 | 3,360 |
| Other | 15,230 | 9,450 | 5,780 |
| **Total** | **139,710** | **86,400** | **53,310** |

Distribution to products (P): within each market and location, cases are shared across the 41 core products by zone weight — Coffee Station 38, Cold Drinks 9, Food Preparation 7, Bakery & Sandwiches 8, Salads 5, Hot Food Counter 12, Takeaway & Checkout 10, Food Service 11 — split equally among the zone's products, rounded, with the remainder added to the first product of the Coffee Station zone so that each total is exact. Weekly usage per line = cases ÷ (cover ÷ 7), where cover is a fixed pseudo-random value from 21 to 45 days. **One override (D-derived):** CK-CUP-12 in Ireland totals 1,030 cases with weekly usage 1,200 cases, giving 6 days of cover and the low-stock alert on Home; the difference is moved to CK-CUP-08 in Ireland. In Poland, cases at wholesalers are split 60 / 40 between the two wholesalers.

### 6.3.3 Products

Source column: **D** = the value is printed in the deck; **N** = derived from the product's name in the deck; **P** = provisional. SKUs marked P follow the deck's pattern (`CK-<type>-<size>`) and are stored with `sku_provisional = 1`; they must be replaced by the codes in the Circle K Product & Specs workbook (OQ-17). Any field not listed for a product is NULL and displays "To confirm". All 41 core products are listed for all seven markets. Product status in the seed: `review_required` for all products (the deck shows "Review required" on the one product it details; OQ-05).

**Coffee Station (7 tiles; deck count 7)**

| # | SKU | Name | Tile label (D) | Category | Family | Material | Other seeded fields |
|---|---|---|---|---|---|---|---|
| 1 | CK-LID-08 (D) | 08 OZ LID (D) | 08 OZ Lid | lids | coffee-cups-lids | PS — Polystyrene (D), group plastic | Application "Coffee" (D); category label "Hot Beverage Lid" (D); weight 2.6 g, tolerance "±0.2 g" (D); diameter 80 mm, height 20 mm, tolerance "±2%" (D); fits "08 oz cup" (D) → product 4; use "Hot beverages" (D); GTIN, case quantity, price, currency, recyclability, notes: To confirm (D) |
| 2 | CK-LID-1220 (D) | 12-20 OZ LID (D) | 12 – 20 OZ Lid | lids | coffee-cups-lids | To confirm (deck shows "–") | Application "Coffee" (D) |
| 3 | CK-CUP-04SW (P) | 4oz SW Cup (N) | 4oz SW | cups | coffee-cups-lids | Paper, single wall (N), group paper_board | Size "4oz" (N); wall "single" (N) |
| 4 | CK-CUP-08 (D) | Circle K Hot Cup 8oz (D) | 8oz DW Cup | cups | coffee-cups-lids | Paper (DW) (D); "Paper (FSC)" in the sustainability table (D); group paper_board | Size "8oz (237 ml)" (D); case quantity 1,000 (D); cases per pallet 48 (D); CBM 1.12 (D); weight 8.5 g (D); recycled content 0% (D); recyclable yes (D); fibre certificate FSC (D); PPWR status Compliant (D); featured 1 |
| 5 | CK-CUP-12 (D) | Circle K Hot Cup 12oz (D) | 12oz DW Cup | cups | coffee-cups-lids | Paper (DW) (D); group paper_board | Size "12oz (355 ml)" (D); case quantity 1,000 (D); cases per pallet 40 (D); CBM 1.16 (D); weight 11.0 g (D); recycled content 0% (D); recyclable yes (D); FSC (D); PPWR Compliant (D); featured 2 |
| 6 | CK-CUP-16 (P) | 16oz DW Cup (N) | 16oz DW Cup | cups | coffee-cups-lids | Paper (DW) (N); group paper_board | Size "16oz" (N) |
| 7 | CK-CUP-20 (P) | 20oz DW Cup (N) | 20oz DW Cup | cups | coffee-cups-lids | Paper (DW) (N); group paper_board | Size "20oz" (N) |

**Cold Drinks / K-freeze (3 tiles; deck count 3)**

| # | SKU | Name | Tile label (D) | Category | Family | Material | Other seeded fields |
|---|---|---|---|---|---|---|---|
| 8 | CK-LID-DOME-1220 (D) | DOME LID (12 - 20 OZ) (D) | Dome Lid (12 – 20oz) | lids | cold-cups-lids | PET (≥50% recycled) (D); group plastic | Application "Ice Coffee / K-freeze" (D); recycled content 50% (D, minimum) |
| 9 | CK-CCUP-12 (P) | 12oz Beverage Cup (D) | 12oz Beverage Cup | cups | cold-cups-lids | To confirm | Size "12oz" (N) |
| 10 | CK-CCUP-20 (P) | 20oz Beverage Cup (D) | 20oz Beverage Cup | cups | cold-cups-lids | To confirm | Size "20oz" (N) |

**Food Preparation (6 tiles; deck count 6)**

| # | SKU | Name / tile label (D) | Category | Family | Material |
|---|---|---|---|---|---|
| 11 | CK-BKP-L (P) | Baking Paper (Large) | papers | food-prep | Paper (N), paper_board |
| 12 | CK-BKP-M (P) | Baking Paper (Medium) | papers | food-prep | Paper (N), paper_board |
| 13 | CK-BKP-S (P) | Baking Paper (Small) | papers | food-prep | Paper (N), paper_board |
| 14 | CK-CNP-HD (P) | Coin Paper (Hot Dogs) | papers | food-prep | Paper (N), paper_board |
| 15 | CK-FNL-OIL (P) | Oil Funnel | accessories | food-prep | To confirm |
| 16 | CK-PCL-01 (P) | Paper Pastry Cloth | papers | food-prep | Paper (N), paper_board |

**Salads (2 tiles; deck count 2)**

| # | SKU | Name / tile label (D) | Category | Family | Material |
|---|---|---|---|---|---|
| 17 | CK-BWL-BAG (P) | Bagasse Salad Bowl | bowls | salad-cold-food | Bagasse (N), compostable |
| 18 | CK-LID-BWL (P) | PET Lid (Salad Bowl) | lids | salad-cold-food | PET (N), plastic; fits product 17 |

**Bakery & Sandwiches (4 tiles; deck count 4)**

| # | SKU | Name / tile label (D) | Category | Family | Material |
|---|---|---|---|---|---|
| 19 | CK-BAG-BGT (P) | Baguette Bag | bags | bags-sacks | To confirm |
| 20 | CK-BAG-PST-L (P) | Pastry Bag (Large) | bags | bags-sacks | To confirm |
| 21 | CK-BAG-PST-S (P) | Pastry Bag (Small) | bags | bags-sacks | To confirm |
| 22 | CK-CPW-01 (P) | Cupcake Wrapper | accessories | food-prep | To confirm |

**Hot Food Counter (5 tiles; deck count 5)**

| # | SKU | Name / tile label (D) | Category | Family | Material |
|---|---|---|---|---|---|
| 23 | CK-PKT-BRG (P) | Burger Pocket (Double Folded) | pockets-trays | hot-food | To confirm |
| 24 | CK-TRY-FOOD (P) | Food Tray | pockets-trays | hot-food | To confirm |
| 25 | CK-PKT-HD (P) | Hot Dog Pocket | pockets-trays | hot-food | To confirm |
| 26 | CK-PKT-FHD-1 (P) | Single French Hot Dog Pocket | pockets-trays | hot-food | To confirm |
| 27 | CK-PKT-FHD-2 (P) | Double French Hot Dog | pockets-trays | hot-food | To confirm |

**Takeaway & Checkout (5 tiles; deck header and overview say 4 — OQ-01)**

| # | SKU | Name / tile label (D) | Category | Family | Material |
|---|---|---|---|---|---|
| 28 | CK-BAG-OWN (P) | Food Bag (for Own Use) | bags | bags-sacks | To confirm |
| 29 | CK-BOX-LID (P) | Food Box (with Lid) | pockets-trays | hot-food | To confirm |
| 30 | CK-BAG-BB (P) | Food to Go Block Bottom Bag | bags | bags-sacks | To confirm |
| 31 | CK-BAG-HF-L (P) | Hot Food Bag (Large) | bags | bags-sacks | To confirm |
| 32 | CK-BAG-HF-S (P) | Hot Food Bag (Small) | bags | bags-sacks | To confirm |

**Food Service (9 tiles; deck count 9)**

| # | SKU | Name / tile label (D) | Category | Family | Material |
|---|---|---|---|---|---|
| 33 | CK-STR-PAP (P) | Paper Beverage Straw (Single Wrapped) | straws | cutlery-service | Paper (N), paper_board |
| 34 | CK-BAG-CAR (P) | Paper Carrier Bag (Flat Handles) | bags | bags-sacks | Paper (N), paper_board |
| 35 | CK-BAG-XS (P) | Single Paper Bag (XS) | bags | bags-sacks | Paper (N), paper_board |
| 36 | CK-CUT-FRK (P) | Wooden Fork (Single Wrapped) | cutlery | cutlery-service | Wood (N), wood |
| 37 | CK-CUT-KNF (P) | Wooden Knife (Single Wrapped) | cutlery | cutlery-service | Wood (N), wood |
| 38 | CK-CUT-SPN (P) | Wooden Spoon (Single Wrapped) | cutlery | cutlery-service | Wood (N), wood |
| 39 | CK-STI-UW (P) | Wooden Stirrer (Unwrapped) | cutlery | cutlery-service | Wood (N), wood |
| 40 | CK-STI-SW (P) | Wooden Stirrer (Single Wrapped) | cutlery | cutlery-service | Wood (N), wood |
| 41 | CK-WRP-3341 (P) | Wrap Paper (33 x 41 cm) | papers | food-prep | Paper (N), paper_board; width 330 mm, length 410 mm (D, from the name) |

**Totals.** Tiles: 7 + 3 + 6 + 2 + 4 + 5 + 5 + 9 = **41**. Deck overview table: 7 + 3 + 6 + 4 + 2 + 5 + 4 + 9 = **40**. The seed holds 41 core products; the interface shows computed counts (CAT-002). See OQ-01.

**Reference products (deck SKUs that are not among the zone tiles; `range_status = 'reference'`, no zone — OQ-03)**

| SKU (D) | Name (D) | Where in the deck | Seeded fields (D) |
|---|---|---|---|
| CK-LID-12 | Lid – Black (12oz) | Home quick view; sustainability table | Size "12oz"; material "PET" (Home) / "rPET" (sustainability table) — stored as "rPET", flagged; recycled content 50%; weight 2.6 g; recyclable yes; fibre certificate none ("–"); PPWR Compliant; case quantity 1,000; cases per pallet 72; CBM 0.89; featured 3 |
| CK-SLV-12 | Cup Sleeve | Home quick view | Size "12oz"; material "Paper"; case quantity 1,000; cases per pallet 150; CBM 0.62; featured 4 |
| CK-BAG-170 | Retail Bag 170×170 | Sustainability table | Material "Paper (FSC)"; recycled content 100%; weight 6.8 g; recyclable yes; FSC; PPWR Compliant |

Product checks (table `product_checks`): CK-LID-08 has all eight checks at `review_required` (D). The seed sets the same for every other product (OQ-05), except that EUDR is `not_applicable` for products in material group plastic.

Product–regulation status (`product_regulations`): seeded `compliant` for all in-scope pairs so that the Home card and the compliance matrix agree with the deck's regulation statuses, and `not_applicable` for EUDR on plastic products. This sits beside "Review required" product checks exactly as the deck does; the contradiction is OQ-05.

### 6.3.4 Orders, shipments, batches, tests, audits, complaints, enquiries (all P)

| Entity | Seed |
|---|---|
| Orders | 60 orders over the last 6 months across all markets and wholesalers: 18 open (5 Submitted, 6 Confirmed, 2 In production, 5 Dispatched) and 42 Delivered or Closed, of which all but one are on time and in full. 2 to 6 lines each from the core range. |
| Shipments | 12 In transit (D count): 7 sea from Sites A–C to Warehouses 1–2, 5 road from warehouses to wholesalers; one flagged delayed by 3 days. 30 Delivered. |
| Batches | 248 in the period (matching MFG-001), spread over the three sites and the core products; defect rates 0–400 ppm averaging 118; 246 Released, 1 On hold, 1 Rejected (not shipped). |
| Tests | 186 results (TST-001). The five deck results belong to CK-CUP-12 with CK-LID-1220, dated 20 Oct 2026, independent laboratory "Independent laboratory (to confirm)", linked to the document "Independent Performance Test – Cup & Lid". 1 failed result with an open retest. 6 due within 90 days. |
| Audits | 5 completed in the last 12 months (all Pass or Pass with actions; 2 open minor findings); 3 scheduled. The BRCGS audit of Site A is dated 18 Aug 2026, next due 18 Aug 2027 (D, from the Document Centre row). |
| Complaints | 23 in the period (CAP-001): 4 open in different states (one each in Acknowledged, Under investigation, CAPA proposed, Implementation), 19 Closed; 3 open CAPA actions. |
| Enquiries | 12 threads across categories and states, 3 with unread replies for Clara Kelly. |
| Sample requests | 7, one in each main state. |
| NPD | The 10 projects in 4.11 with gates and checklists filled to match their stage. |
| Regulations | The 5 in REG-002; updates: the 3 deck items (REG-004) — the PPWR item published 1 Dec 2026 with impact Medium, unreviewed; milestones flagged `verified = 0`. |
| Initiatives, credentials | The 3 initiatives and 6 credentials of deck slide 4. |
| Agreements, savings, notices | As COM-020, COM-030 and one Issued notice `PN-2026-003`. With `SEED_DEMO_PRICES=true` the seed also sets illustrative prices on every product and a price history; **default is off**, so prices show "To confirm" as in the deck. Spend figures come from `metrics_monthly` and do not depend on product prices. |
| Reports | 3 published (RPT-002) and 1 Draft QBR for Q4 2026. |
| Alerts | The 3 deck alerts (HOME-005) as rule-sourced rows: low stock CK-CUP-12 / IE (danger, supply_chain); regulatory update PPWR (warning, compliance); certificate expiry FSC Chain of Custody in 45 days (info, compliance) — the last is seeded as a manual alert because the seeded certificate's expiry is 01 Sep 2029 (OQ-07). |

### 6.3.5 Documents

The ten rows of the deck table for CK-CUP-12 (all status Current, all (D)):

| Document name | Type (short) | Category | Version | Issue date | Expiry date | File |
|---|---|---|---|---|---|---|
| Product Specifications – 12oz DW Cup | Specification | specifications | v3.0 | 15 Oct 2026 | – | PDF |
| Declaration of Compliance (DoC) | Food Contact | food-contact | v2.1 | 10 Oct 2026 | 10 Oct 2028 | PDF |
| Migration Test Report (EU 10/2011) | Testing | food-contact | v1.0 | 10 Oct 2026 | 10 Oct 2028 | PDF |
| PPWR Compliance Assessment | Regulatory | ppwr | v1.0 | 12 Oct 2026 | – | PDF |
| EPR Material Data – IE | EPR | epr | v1.0 | 12 Oct 2026 | – | PDF |
| FSC Chain of Custody Certificate | Certification | certificates | v5.0 | 01 Sep 2026 | 01 Sep 2029 | PDF |
| Packaging Weight & Material Breakdown | Sustainability | sustainability | v1.0 | 12 Oct 2026 | – | XLSX |
| Independent Performance Test – Cup & Lid | Testing | quality-testing | v1.0 | 20 Oct 2026 | – | PDF |
| Artwork – Circle K 12oz Cup (Approved) | Artwork | technical-artwork | v6.0 | 05 Oct 2026 | – | PDF |
| Factory Audit Report (BRCGS) | Audit | quality-testing | v1.0 | 18 Aug 2026 | 18 Aug 2027 | PDF |

CK-CUP-12 has 26 documents in total (D: "View All (26)"): these ten plus 16 generated ones (EPR material data for the other six markets, earlier specification-related technical sheets, certificates of analysis).

Generated register. The seed generates document metadata so that the Document Centre shows the deck's category counts: Product Specifications 412; Technical Data & Artwork 278; Quality & Testing Reports 196; Food Contact & Migration 145; Regulatory Compliance 187; PPWR Documentation 96; EUDR & Sourcing 38; EPR (by Country) 74; Certificates 126; Sustainability & Carbon Data 84; Commercial 52; Other 54 — **1,742 documents**. The deck's "All Documents" tile says 1,842; the tile is computed and shows 1,742 with this seed (OQ-16). Names follow "<type name> – <product name>" (plus market for EPR), spread across products and families. Every generated version points at one of two placeholder files stored once (`seed-placeholder.pdf`, `seed-placeholder.xlsx`), each a single page stating "Seed document — placeholder content", so that preview and download work.

Status distribution, chosen to reproduce the deck's tiles and bars:

| Group | Documents | Approved, more than 90 days left or no expiry | Expiring ≤ 90 days | Action Required | Pending approval | Bar % (D) |
|---|---|---|---|---|---|---|
| Specification (specifications + technical-artwork) | 690 | 662 | 20 | 2 | 6 | 96% |
| Compliance (food-contact + regulatory + ppwr + eudr + epr) | 540 | 502 | 15 | 3 | 20 | 93% |
| Testing (quality-testing) | 196 | 192 | 3 | 0 | 1 | 98% |
| Certificates | 126 | 126 | 0 | 0 | 0 | 100% |
| Others (sustainability, commercial, other) | 190 | 186 | 0 | 0 | 4 | – |
| **Total** | **1,742** | **1,668** | **38 (D)** | **5 (D)** | **31** | |

Approved & Current = 1,668 + 38 = **1,706 (D)**. Action Required = 3 expired + 2 rejected. Latest Revisions: 134 documents (D) have a current version above their first, approved in the 90 days before the as-at date.

### 6.3.6 Time series

Monthly values, January to December 2026. "≈" marks values read from a deck chart by eye; they are approximations of the picture, not data (OQ-08).

| Month | Usage actual, M units (≈D) | Forecast, M units (≈D) | Prior year, M units (≈D) | Rolling packaging weight, tonnes (≈D) | Rolling CO2e, tonnes (≈D) | Availability % (P) | OTIF % (P) | Quality % (P) | Spend, €M (P) |
|---|---|---|---|---|---|---|---|---|---|
| Jan | 0.62 | 0.66 | 0.75 | 1,880 | 8,450 | 98.4 | 99.0 | 99.7 | 0.78 |
| Feb | 0.58 | 0.62 | 0.72 | 1,830 | 8,250 | 98.5 | 99.1 | 99.8 | 0.74 |
| Mar | 0.72 | 0.75 | 0.80 | 1,780 | 8,050 | 98.6 | 99.1 | 99.8 | 0.86 |
| Apr | 0.82 | 0.88 | 0.90 | 1,740 | 7,800 | 98.6 | 99.2 | 99.8 | 0.92 |
| May | 1.05 | 1.10 | 1.10 | 1,700 | 7,650 | 98.7 | 99.2 | 99.7 | 1.06 |
| Jun | 1.45 | 1.48 | 1.25 | 1,680 | 7,500 | 98.8 | 99.3 | 99.8 | 1.24 |
| Jul | 1.62 | 1.58 | 1.40 | 1,660 | 7,400 | 98.9 | 99.1 | 99.8 | 1.32 |
| Aug | 1.75 | 1.72 | 1.50 | 1,640 | 7,300 | 98.7 | 99.2 | 99.9 | 1.38 |
| Sep | 1.45 | 1.50 | 1.50 | 1,630 | 7,250 | 98.8 | 99.3 | 99.8 | 1.20 |
| Oct | 1.35 | 1.40 | 1.52 | 1,625 | 7,200 | 98.8 | 99.3 | 99.8 | 1.10 |
| Nov | 1.25 | 1.30 | 1.50 | 1,620 | 7,150 | 98.8 | 99.3 | 99.8 | 1.02 |
| Dec | 1.22 | 1.28 | 1.55 | 1,610 | 7,100 | 98.8 | 99.3 | 99.9 | 0.98 |
| **Period** | 13.88 (sum) | 14.27 (sum) | 14.49 (sum) | – | – | **98.7 (D)** (mean) | **99.2 (D)** (mean) | **99.8 (D)** (mean) | **12.60 (D)** (sum) |

Prior-year rows (January to December 2025) are seeded so that the deltas equal the deck: availability each month 0.8 lower, OTIF 0.5 lower, quality 0.2 lower, spend each month ÷ 0.968 (annual €13.02M, so the change is -3.2%).

Rows are stored in `metrics_monthly` with `market_code = 'ALL'` and, for each market, a second set derived by a fixed offset (availability and OTIF: IE +0.1, NO 0.0, SE +0.2, DK -0.1, PL -0.2, BALT -0.3, OTHER +0.1 points; spend: the shares in COM-004). `usage_monthly` holds the usage series at `ALL` and per market by the same spend shares.

### 6.3.7 Headline KPIs and KPI mode

| ID | Rule |
|---|---|
| DATA-020 | Each KPI in Appendix B has a row in `kpi_definitions` with its formula (for `computed` mode) and is served by one function `getKpi(metric, filters)`. |
| DATA-021 | In `seed` mode the function aggregates `metrics_monthly` rows for the filters: market `ALL` when no market filter is set, otherwise the market's rows; months of the date range; aggregation per the definition (mean for rates, sum for volumes and spend, last for point-in-time values). Filters for which no seeded dimension exists (category, wholesaler) leave the value unchanged, and the widget shows the note in NAV-059. |
| DATA-022 | In `computed` mode the function runs the KPI's formula over operational tables (orders, stock, batches, documents and so on). Phase 1 ships every formula with unit tests, but the default mode for the deck's headline KPIs is `seed`, because the seeded operational data is illustrative and would not reproduce the deck figures. Counts that are naturally operational (open orders, shipments in transit, open complaints, document counts, product counts) are always computed. |
| DATA-023 | Point-in-time sustainability figures of the deck are stored as `metrics_monthly` rows for the as-at month with `aggregation = 'last'`: weight reduction -7.5%; material reduction -132 t; recycled content +18%; certified fibre 100%; CO2e reduction -7.5% and -620 t; recyclability 93%; PPWR readiness 100%; total packaging 1,765 t; material mix 62 / 24 / 8 / 6%. |

## 6.4 Integration seam

Phase 1 has no live integration. The seam is defined now so that phase 2 changes data sources without touching screens, API contracts or permissions.

| ID | Rule |
|---|---|
| INT-001 | **Three layers on the server.** Routes (HTTP, validation, permissions) call services (business rules, workflows); services call repositories (SQL). Routes never contain SQL. |
| INT-002 | **The portal database is the read model.** External systems are not queried while a user waits. A provider reads from the external system on a schedule and upserts into the portal's tables. The portal therefore stays fast and available when SAP or the VPN is down, and every screen shows "as at <time>" from `synced_at`. |
| INT-003 | **Provider interface.** `server/src/providers/<domain>.js` exports `{ name, domains, pull(since) → AsyncIterable<row>, healthcheck() }`. A sync runner maps rows to tables through one mapping module per domain, upserts by (`source`, `external_id`), writes a `sync_runs` row, and raises a warning alert when a run fails twice in a row. Phase 1 ships `SeedProvider` only, plus the CSV importers (stock, forecast, prices), which use the same mapping and upsert path. |
| INT-004 | **Ownership per field.** Each table column is owned by exactly one source. Phase 2 ownership: SAP Business One owns item master basics (SKU, name, case quantity, GTIN, weights), price lists, orders and deliveries, stock by warehouse. Cube owns aggregated metrics (`metrics_monthly`, `usage_monthly`). The portal owns everything Circle K-facing that has no ERP home: zones, families, provisional flags, compliance checks, documents, tests, audits, complaints, enquiries, NPD, regulations, sustainability attributes. A sync writes only the columns it owns. |
| INT-005 | **Keys.** `products.external_id` = SAP item code; `orders.external_id` = SAP document entry; `wholesalers.external_id` = SAP business partner code; `sites.external_id` = SAP warehouse code. A mapping table for Circle K's own stock codes can be added as `product_aliases` (not in phase 1). |

| Domain | Phase 1 source | Phase 2 source | Notes |
|---|---|---|---|
| Products (master basics) | Seed, portal edits | SAP Business One items (Service Layer) for the Circle K range | Portal-owned fields are kept |
| Prices | Seed, price notices, CSV import | SAP Business One price lists / special prices for the Circle K business partners | Price notices remain the portal's change workflow; on Effective the portal value and SAP must agree — a mismatch raises an alert |
| Orders and deliveries | Seed, portal reorder requests | SAP Business One sales orders and deliveries | Portal requests stay portal records; once Zeus books the order in SAP, the request is linked to the SAP order by `external_id`. Write-back from the portal to SAP is a later phase |
| Stock | Seed, CSV import | SAP Business One warehouse stock; wholesaler stock by file from wholesalers | |
| Shipments | Seed, manual | SAP deliveries; freight forwarder data if available | |
| KPI and usage series | Seed | Cube semantic layer (REST API, JWT) | `metrics_monthly` rows map one-to-one to Cube query results: measure → `metric`, time dimension by month → `month`, market and zone dimensions → `market_code`, `dim`, `dim_value` |
| Spend | Seed | Cube (`sales_transactions` by customer group Circle K) | |
| Batches, QC | Seed, manual | Zeus quality system or site returns (to be scoped) | |
| Documents | Portal | Portal (system of record) | Optional later import from SharePoint |
| Users | Portal | Portal; sign-in by Microsoft Entra ID for Zeus staff (OQ-18) | |

| ID | Rule |
|---|---|
| INT-006 | Configuration is by environment variables only (`SAPB1_BASE_URL`, `SAPB1_COMPANY_DB`, `SAPB1_USER`, `SAPB1_PASSWORD`, `CUBE_API_URL`, `CUBE_JWT_SECRET`, sync schedules). No credential is stored in the database or the repository. Phase 2 integration uses read-only service accounts. |
| INT-007 | Circle K scope in SAP and Cube (which business partner codes, item groups and warehouses constitute "Circle K") is a configuration list, agreed in phase 2 discovery. |
| INT-008 | The API response for every list and dashboard endpoint includes `meta.asAt` (the oldest `synced_at` or `updated_at` among the sources used), which the client shows as "Data as at …". |

## 6.5 API

### 6.5.1 Conventions

| ID | Rule |
|---|---|
| API-001 | Base path `/api/v1`. JSON request and response bodies (`application/json; charset=utf-8`), except file upload (`multipart/form-data`) and file download (binary with `Content-Disposition`). Property names are camelCase. |
| API-002 | Authentication: `Authorization: Bearer <access token>` on every route except `/auth/login`, `/auth/refresh`, `/auth/forgot`, `/auth/reset`, `/auth/invite/:token`, `/auth/accept-invite` and `/health`. |
| API-003 | Every route names one permission key from 1.7 (or "any" for any signed-in user). Middleware order: request id → rate limit → authenticate → `requirePermission` → validate (zod schema for params, query and body) → handler. Market scope and commercial-field filtering are applied in the service layer for every query (AUTH-002, AUTH-004). |
| API-004 | Success: `200` with body, `201` for creation (body = the created object), `204` for no content. Lists return `{ "items": [...], "total": 412, "page": 1, "pageSize": 25, "meta": { "asAt": "2026-12-12T06:00:00Z" } }`. Single objects are returned bare. |
| API-005 | Errors: `{ "error": { "code": "validation_failed", "message": "Human-readable sentence", "fields": { "requestedDate": "Must be a future date" }, "requestId": "…" } }`. Codes: `400 validation_failed`; `401 unauthenticated`, `401 token_expired`; `403 forbidden`; `404 not_found` (also returned for a record outside the user's market scope, so that existence is not revealed); `409 conflict`, `409 invalid_transition`, `409 duplicate`; `413 file_too_large`; `415 unsupported_file_type`; `422 rule_violation` (a business rule, with the rule's message); `423 account_locked`; `429 rate_limited` (with `Retry-After`); `500 internal_error`; `503 maintenance`. |
| API-006 | List query parameters: `page` (from 1), `pageSize` (25 default, 100 maximum), `sort` (`field:asc` or `field:desc`, allow-listed per route), `q` (keyword), then filters named as in the screen specifications. Multi-value filters are comma-separated (`status=submitted,confirmed`). Global filters: `market`, `category`, `wholesaler`, `range` (`30d`, `90d`, `6m`, `12m`, `ytd`, `prev_year`) or `from` and `to` (`YYYY-MM`). |
| API-007 | Any list route accepts `format=csv` or `format=xlsx` and then streams the whole filtered result as a file, if the user has the section's export right. |
| API-008 | Dates and times as in DATA-001. Money as `{ "amount": 1234.5, "currency": "EUR" }` in responses (converted from minor units) and the same shape in requests. Absent commercial fields are omitted, not null. Unknown values are `null` and the client renders "To confirm". |
| API-009 | Workflow transitions are `POST /<entity>/:id/transitions` with `{ "to": "<state>", "comment": "…", …data required by the transition }`. The response is the updated object, including `allowedTransitions: [{ "to": "confirmed", "label": "Confirm", "requires": ["promisedDate","lines"] }]` computed for the current user — the client renders action buttons from this list and never decides on its own what is allowed. |
| API-010 | Concurrency: objects carry `updatedAt`; `PATCH` and transitions accept `If-Unmodified-Since` (or body field `expectedUpdatedAt`) and answer `409 conflict` when the record changed, so that two editors do not overwrite each other. |
| API-011 | Idempotency: `POST` routes that create records accept an `Idempotency-Key` header; a repeat within 24 hours returns the first result. |
| API-012 | Every response has `X-Request-Id`. Responses to authenticated routes have `Cache-Control: no-store`, except reference data (`/reference/*`: `private, max-age=300`) and product images (`private, max-age=86400`). |

Shapes used below: `User { id, email, firstName, lastName, jobTitle, org, role, orgAdmin, allMarkets, markets[], status, lastLoginAt }`; `ProductSummary { sku, name, tileLabel, zoneId, categoryId, familyId, application, material, status, imageUrl, favourite, provisionalFields[] }`; `Product` = `ProductSummary` plus every column of `products` grouped as `specs`, `logistics`, `pricing` (commercial), `sustainability`, plus `checks[]`, `regulations[]`, `markets[]`; `DocumentSummary { id, name, categoryId, typeId, typeShort, skus[], version, issueDate, expiryDate, displayStatus, status, fileType, size, visibility }`; `Kpi { metric, name, value, unit, formatted, delta, deltaFormatted, deltaGood, target, targetFormatted, rag, subLabel, spark[] }`; `Event { at, user, kind, from, to, comment }`.

### 6.5.2 Authentication and profile

| Method | Path | Permission | Request | Response |
|---|---|---|---|---|
| POST | `/auth/login` | public | `{ email, password }` | `{ accessToken, expiresIn, user: User, permissions: string[], mustChangePassword }`; sets refresh cookie. `401`, `423` |
| POST | `/auth/refresh` | refresh cookie | – | `{ accessToken, expiresIn }`; rotates the cookie. Reuse of a rotated token revokes the whole session family |
| POST | `/auth/logout` | any | – | `204`; revokes the session |
| POST | `/auth/forgot` | public | `{ email }` | `204` always |
| POST | `/auth/reset` | public | `{ token, password }` | `204`; revokes all sessions |
| GET | `/auth/invite/:token` | public | – | `{ firstName, lastName, email, org, role }` or `404` |
| POST | `/auth/accept-invite` | public | `{ token, password, acceptTerms: true }` | As `/auth/login` |
| GET | `/auth/me` | any | – | `{ user, permissions, prefs, notifyPrefs, counts: { notifications, enquiries, complaints, approvals, gates } }` |
| PATCH | `/profile` | any | `{ firstName?, lastName?, jobTitle?, phone?, timezone?, prefs? }` | `User` |
| PUT | `/profile/notify-prefs` | any | `{ <typeGroup>: "immediate"\|"digest"\|"off" }` | `204` |
| POST | `/profile/password` | any | `{ currentPassword, newPassword }` | `204`; revokes other sessions |
| GET | `/profile/sessions` | any | – | `[{ id, userAgent, ip, lastUsedAt, current }]` |
| DELETE | `/profile/sessions/:id` | any | – | `204` (`:id` may be `others`) |
| GET | `/profile/export` | any | – | JSON file (PRF-006) |

### 6.5.3 Reference, search, home, executive

| Method | Path | Permission | Request | Response |
|---|---|---|---|---|
| GET | `/reference` | any | – | `{ markets[], wholesalers[], zones[], categories[], families[], materialGroups[], docCategories[], docTypes[], testTypes[], regulations[], enquiryCategories[], complaintTypes[], settings: { public keys } }` — filtered to the user's scope |
| GET | `/search` | any | `q`, `type?`, `limit?`, `page?` | `{ groups: [{ type, total, items: [{ id, title, subtitle, status, url, thumb }] }] }` |
| GET | `/kpis` | any | `metrics=a,b,c`, global filters | `Kpi[]` (commercial metrics omitted without `commercial.view`) |
| GET | `/kpis/:metric/series` | any | global filters, `compare=target,prior` | `{ metric, unit, points: [{ month, value, target, prior }] }` |
| GET | `/home/pipeline` | any | global filters | `[{ node, label, count, countLabel, detail, status, alertTitle, url }]` |
| GET | `/home/stock-by-market` | any | global filters | `[{ market, name, cases, daysCover, status }]` |
| GET | `/home/performance` | any | `family?` | `{ family, product: ProductSummary, results: [{ label, value, outcome, spec, date, testId }], reportDocumentId }` |
| GET | `/home/sustainability` | any | global filters | `{ ring: { value, target, label }, rows: [{ icon, value, label }] }` |
| GET | `/home/regulatory` | any | – | `[{ code, label, statusLabel, status, reference }]` |
| GET | `/home/quick-view` | any | – | `ProductSummary[]` with `size, caseQty, palletCases, cbm, price?` |
| GET | `/home/usage` | any | global filters, `sku?`, `unit?` | `{ unit, points: [{ month, actual, forecast, prior }] }` |
| GET | `/home/key-documents` | any | – | `[{ id, label, kind, documentId?, query?, downloadable }]` |
| GET | `/home/my-work` | Zeus roles | – | `[{ key, label, count, url }]` |
| GET | `/executive/health` | Executive access | global filters | `[{ pillar, status, reason, url }]` |
| GET | `/executive/market-scorecard` | Executive access | global filters | `[{ market, sites, cases, daysCover, availability, otif, openComplaints, spend? }]` |
| GET | `/executive/spend-savings` | `commercial.view` | global filters | `{ points: [{ month, spend, spendPrior, savingsCumulative }] }` |
| GET | `/executive/coming-up` | Executive access | `days=120` | `[{ date, type, title, daysRemaining, url }]` |
| GET | `/alerts` | any | `state=open\|resolved\|all`, `pillar?`, `level?`, paging | List of `{ id, level, pillar, title, detail, link, market, ownerSide, createdAt, resolvedAt, manual }` |
| POST | `/alerts` | `zeus_am`, `zeus_admin` | `{ level, pillar, title, detail, link?, market? }` | Alert |
| POST | `/alerts/:id/resolve` | `zeus_am`, `zeus_admin` (manual alerts) | – | Alert |

### 6.5.4 Catalogue

| Method | Path | Permission | Request | Response |
|---|---|---|---|---|
| GET | `/catalogue/zones` | any | `market?`, `zone?`, `category?`, `material?` | `{ total, zones: [{ id, name, color, tint, icon, hotspot, count, products: ProductSummary[] }] }` |
| GET | `/products` | any | `q`, `zone`, `category`, `family`, `market`, `material`, `status`, `favourites=1`, `sort`, paging | List of `ProductSummary`; `totalAll` in `meta` |
| GET | `/products/:sku` | any | – | `Product` |
| PATCH | `/products/:sku` | `products.edit.technical` and / or `products.edit.commercial` (per field) | Partial `Product` fields; `confirm: ["weightG", …]` clears provisional flags | `Product`. `403` names any field the user may not edit |
| POST | `/products` | `products.edit.technical` | `{ sku, name, zoneId, categoryId, familyId, … }` | `Product` |
| PUT | `/products/:sku/checks/:checkType` | `products.edit.technical` | `{ status, documentId?, note? }` | Check |
| POST | `/products/:sku/images` | `products.edit.technical` | multipart `file`, `alt` | Image |
| GET | `/products/:sku/image` | any | `size=thumb\|full` | Image bytes (or the category silhouette) |
| GET | `/products/:sku/stock` | any | – | `[{ market, locationType, location, cases, weeklyUsage, daysCover, status, updatedAt }]` |
| GET | `/products/:sku/price-history` | `commercial.view` | – | `[{ effective, price, changePct, reason, noticeRef }]` |
| GET | `/products/:sku/tests` | any | `history=1` | Test results |
| GET | `/products/:sku/batches` | any | `limit` | Batches |
| GET | `/products/:sku/documents` | any | `type?` | `DocumentSummary[]` |
| GET | `/products/:sku/history` | Zeus roles | – | `Event[]` with field changes |
| PUT | `/favourites/:sku` | `favourites.manage` | – | `204` |
| DELETE | `/favourites/:sku` | `favourites.manage` | – | `204` |
| POST | `/catalogue/export` | `products.export` | `{ scope: "filters"\|"product"\|"favourites"\|"all", filters?, sku?, format: "xlsx"\|"csv", content: ["specs","logistics","compliance","pricing"] }` | File. `403` if `pricing` without `commercial.view` |
| GET | `/samples` | any (own; `ck_category` all Circle K; Zeus all) | `status`, `market`, `mine`, paging | List of `{ ref, items[], market, requestedBy, createdAt, neededBy, status }` |
| POST | `/samples` | `samples.request` | `{ items: [{ sku, qty }], market, purpose, neededBy?, notes?, delivery: { contactName, company, address1, address2?, city, postcode, country, phone }, npdRef? }` | Sample request |
| GET | `/samples/:ref` | owner or as above | – | Sample request with `events[]`, `comments[]`, `allowedTransitions[]` |
| POST | `/samples/:ref/transitions` | per 5.1 | `{ to, comment?, carrier?, trackingRef?, dispatchedAt?, deliveredAt?, feedback?: { outcome, rating, comment } }` | Sample request |

### 6.5.5 Supply chain

| Method | Path | Permission | Request | Response |
|---|---|---|---|---|
| GET | `/supply/overview` | Supply chain access | global filters | `{ kpis: Kpi[], pipeline[], lowStock[], inTransit[], recentOrders[] }` |
| GET | `/orders` | Supply chain access | `status`, `origin`, `q`, global filters, `sort`, paging | List of `{ ref, poNumber, market, wholesaler, orderDate, requestedDate, promisedDate, status, lines, cases, value?, onTime, inFull }` |
| POST | `/orders` | `orders.request` | `{ market, wholesalerId, requestedDate, urgent?, poNumber?, deliveryAddress, notes?, lines: [{ sku, cases }], submit: boolean }` | Order (`draft` or `submitted`) |
| GET | `/orders/:ref` | Supply chain access | – | Order with `lines[]`, `shipments[]`, `documents[]`, `events[]`, `comments[]`, `allowedTransitions[]` |
| PATCH | `/orders/:ref` | Author (draft) or `orders.process` | Editable fields and `lines[]` | Order |
| POST | `/orders/:ref/transitions` | per 5.2 | `{ to, comment?, promisedDate?, lines?: [{ id, casesConfirmed?, casesDelivered?, amendReason? }], deliveredDate? }` | Order |
| POST | `/orders/:ref/amendment` | Requester | `{ response: "accept"\|"query", comment? }` | Order (a query also returns `enquiryRef`) |
| POST | `/orders/:ref/comments` | Supply chain access | `{ body }` | Comment |
| POST | `/orders/:ref/documents` | `orders.process` | multipart `file`, `kind` | Attachment |
| GET | `/shipments` | Supply chain access | `status`, `mode`, `origin`, `delayed`, global filters, paging | List |
| POST | `/shipments` | `shipments.edit` | `{ originSiteId, destType, destId, market, mode, carrier?, containerRef?, eta, items: [{ sku, batch?, cases }], orderRefs?: [] }` | Shipment |
| GET | `/shipments/:ref` | Supply chain access | – | Shipment with `milestones[]`, `items[]`, `orders[]`, `documents[]` |
| PATCH | `/shipments/:ref` | `shipments.edit` | Fields; `eta` change needs `delayReason` when later | Shipment |
| POST | `/shipments/:ref/transitions` | `shipments.edit` | `{ to, actual, note? }` | Shipment |
| GET | `/stock` | Supply chain access | `view=product\|market`, `status`, `zone`, `q`, global filters, paging | List (rows per SUP-032 or SUP-033) with `meta.asAt` |
| PATCH | `/stock` | `stock.edit` | `[{ sku, market, locationType, locationId, cases, weeklyUsage }]` | `{ updated }` |
| POST | `/stock/import` | `stock.edit` | multipart `file` (CSV), `commit=0\|1` | `{ rows, valid, errors: [{ line, message }], preview: [...] }`; with `commit=1` applies |
| GET | `/forecast` | Supply chain access | `sku?`, `unit`, global filters | `{ kpis: Kpi[], points: [{ month, actual, forecast, prior, variance, variancePct }] }` |
| POST | `/forecast/import` | `stock.edit` | multipart CSV, `commit` | As stock import |

### 6.5.6 Manufacturing, QC and testing

| Method | Path | Permission | Request | Response |
|---|---|---|---|---|
| GET | `/manufacturing/overview` | Manufacturing access | global filters, `site?` | `{ kpis, sites[], acceptanceTrend[], defectsByType[], audits[], batches[] }` |
| GET | `/sites` | Manufacturing access | `kind?` | `[{ id, displayName, name?, kind, country, status, families, certifications[], lastAudit, acceptance }]` (`name` and address only per MFG-013) |
| GET | `/sites/:id` | Manufacturing access | – | Site with `certifications[]`, `products[]`, `audits[]`, `batches[]`, `trend[]` |
| POST / PATCH | `/sites`, `/sites/:id` | `quality.edit` | Site fields | Site |
| PUT | `/sites/:id/certifications/:certId?` | `quality.edit` | `{ scheme, grade?, certNumber?, body?, issued, expires, documentId? }` | Certification |
| GET | `/audits` | Manufacturing access | `site`, `type`, `result`, `status`, date range, paging | List |
| POST / PATCH | `/audits`, `/audits/:id` | `quality.edit` | `{ siteId, auditType, auditor, auditDate, status, result?, score?, grade?, scope?, nextDue?, documentId? }` | Audit |
| GET | `/audits/:id` | Manufacturing access | – | Audit with `findings[]` |
| POST / PATCH | `/audits/:id/findings`, `/audits/:id/findings/:fid` | `quality.edit` | `{ ref, clause, grade, description, action, owner, due, status }` | Finding |
| GET | `/batches` | Manufacturing access | `site`, `sku`, `result`, `defectType`, `q`, date range, paging | List |
| GET | `/batches/:batch` | Manufacturing access | – | Batch with `trace: { rawMaterial, production, qcRelease, shipments[], warehouses[], markets[] }`, `checks[]`, `orders[]`, `complaints[]`, `documents[]` |
| GET | `/batches/lookup` | any | `code` | `{ batch }` or `404` |
| POST / PATCH | `/batches`, `/batches/:batch` | `quality.edit` | Batch fields, `checks[]` | Batch |
| GET | `/testing/overview` | Testing access | filters, `family?` | `{ kpis, featured, curve, coverage[], due[], latest[] }` |
| GET | `/testing/matrix` | Testing access | `family`, `category`, `testType` | `{ testTypes[], groups: [{ family, rows: [{ sku, name, cells: { <testTypeId>: { state, testId?, label, due? } } }] }] }` |
| GET | `/tests` | Testing access | `sku`, `testType`, `lab`, `outcome`, `family`, date range, paging | List |
| GET | `/tests/:id` | Testing access | – | Test with `history[]`, `document` |
| POST / PATCH | `/tests`, `/tests/:id` | `quality.edit` | TST-022 fields; multipart when a report file is attached | Test (and `documentId` of the created document) |

### 6.5.7 Regulatory and sustainability

| Method | Path | Permission | Request | Response |
|---|---|---|---|---|
| GET | `/compliance/overview` | Compliance access | `market`, `category` | `{ kpis, regulations[], byRegulation[], updates[], timeline[], expiringEvidence[] }` |
| GET | `/regulations/:code` | Compliance access | – | Regulation with `milestones[]`, `products[]`, `documents[]`, `updates[]` |
| PATCH | `/regulations/:code` | `regulations.edit` | Text sections, status, owner; `milestones[]` | Regulation. `422` if status conflicts with product statuses (REG-015) |
| GET | `/compliance/matrix` | Compliance access | `zone`, `category`, `material`, `regulation`, `attention=1` | `{ regulations[], groups: [{ zone, rows: [{ sku, name, cells: { <code>: { status, basis, documentId, expiry } }, recyclable, recycledPct, fibreCert }] }] }` |
| PUT | `/products/:sku/regulations/:code` | `regulations.edit` | `{ status, basis, documentId?, nextReview?, reason }` | Record |
| GET | `/compliance/pack` | Compliance access with X | `market`, `category`, `regulation` | ZIP of evidence documents with `index.xlsx` |
| GET | `/epr/schemes` | Compliance access | `market` | `[{ id, market, country, scheme, registration, obligatedParty, status, lastReport, nextDue, daysRemaining, feeBasis }]` |
| PATCH | `/epr/schemes/:id` | `regulations.edit` | Scheme fields | Scheme |
| GET | `/epr/data` | Compliance access | `market`, `period`, `format?` | `{ period, rows: [{ materialCategory, units, weightKg, feeRate?, fee? }], totals }` |
| GET | `/reg-updates` | Compliance access | `regulation`, `impact`, `market`, `review`, paging | List (drafts only for `regulations.edit`) |
| GET | `/reg-updates/:id` | Compliance access | – | Update with `products[]`, `attachments[]`, `comments[]` |
| POST / PATCH | `/reg-updates`, `/reg-updates/:id` | `regulations.edit` | REG-043 fields, `publish: boolean`, `material: boolean` | Update |
| POST | `/reg-updates/:id/review` | `regulations.acknowledge` | `{ note? }` | Update |
| POST | `/reg-updates/:id/comments` | Compliance access | `{ body }` | Comment |
| GET | `/sustainability/overview` | Sustainability access | global filters | `{ kpis, materialMix: { totalTonnes, segments[] }, trend[], credentials[], initiatives[], profile[], downloads[], goal: { text, targetPct, achievedPct, year } }` |
| GET | `/sustainability/products` | Sustainability access | SUS-020 filters, paging | `{ summary, items[] }` |
| GET | `/sustainability/reports/:generator` | Sustainability access with X | global filters | Excel file (`weight-material`, `epr-by-country`) |
| GET | `/initiatives` | Sustainability access | `status`, `area` | List (saving fields only with `commercial.view`) |
| POST / PATCH | `/initiatives`, `/initiatives/:id` | `sustainability.edit` | Initiative fields | Initiative |
| PATCH | `/credentials/:id` | `sustainability.edit` | Credential fields | Credential |

### 6.5.8 Commercial

All routes require `commercial.view` in addition to the permission shown.

| Method | Path | Permission | Request | Response |
|---|---|---|---|---|
| GET | `/commercial/overview` | `commercial.view` | global filters | `{ kpis, spendTrend[], spendByZone[], spendByMarket[], topProducts[], savingsSummary[], agreementsEnding[], noticesOpen[] }` |
| GET | `/prices` | `commercial.view` | `zone`, `changed=90d`, `toConfirm=1`, `q`, `currency`, global filters, paging | List of `{ sku, name, size, material, caseQty, palletCases, cbm, price, per1000, validFrom, validTo, lastChangePct, lastChangeDate }` |
| POST | `/prices/import` | `prices.publish` | multipart CSV, `reason`, `commit` | Validation and preview; applies on commit |
| GET | `/agreements` | `commercial.view` | `status` | List |
| GET | `/agreements/:id` | `commercial.view` | – | Agreement with `terms`, `document`, `timeline[]` |
| POST / PATCH | `/agreements`, `/agreements/:id` | `prices.publish` | Agreement fields | Agreement |
| GET | `/savings` | `commercial.view` | `status`, `kind` | `{ totals, items[], cumulative[] }` |
| POST / PATCH | `/savings`, `/savings/:id` | `prices.publish` | Saving fields | Saving |
| POST | `/savings/:id/agree` | `prices.acknowledge` | – | Saving |
| GET | `/price-notices` | `commercial.view` | `status` | List (drafts only for `prices.publish`) |
| GET | `/price-notices/:ref` | `commercial.view` | – | Notice with `lines[]`, `attachments[]`, `comments[]`, `allowedTransitions[]` |
| POST / PATCH | `/price-notices`, `/price-notices/:ref` | `prices.publish` | `{ title, reason, effective, shortNotice?, shortNoticeNote?, lines: [{ sku, newPrice }] }` | Notice |
| POST | `/price-notices/:ref/transitions` | per 5.11 | `{ to, comment? }` | Notice |

### 6.5.9 Innovation

| Method | Path | Permission | Request | Response |
|---|---|---|---|---|
| GET | `/npd` | NPD access | `stage`, `owner`, `benefit`, `category`, `view` | `{ kpis, projects: [{ ref, title, zoneId, stage, benefits[], owner, targetDate, daysInStage, gateStatus, checklistProgress, impact }] }` |
| POST | `/npd` | `npd.submit` | NPD-020 to NPD-026 (multipart when files attached) | Project |
| GET | `/npd/:ref` | NPD access | – | Project with `gates: [{ gate, status, items[], decisions[] }]`, `samples[]`, `trials[]`, `comments[]`, `documents[]`, `events[]`, `following`, `allowedTransitions[]` |
| PATCH | `/npd/:ref` | `npd.manage` | Project fields | Project |
| PATCH | `/npd/:ref/gates/:gate/items/:itemId` | `npd.manage` (Zeus items), Circle K roles with NPD create rights (Circle K items) | `{ status, naReason?, evidenceDocumentId?, evidenceNote? }` | Gate |
| POST | `/npd/:ref/gates/:gate/submit` | `npd.manage` | – | Gate |
| POST | `/npd/:ref/gates/:gate/decision` | `npd.decide` (Circle K side), `npd.manage` (Zeus side) | `{ decision: "approve"\|"changes"\|"reject", comment? }` | Project |
| POST | `/npd/:ref/transitions` | `npd.manage` | `{ to, reason?, holdReview?, productSku?, launched? }` | Project. `422` when the gate is not passed |
| POST | `/npd/:ref/trials` | `npd.manage` | Trial fields | Trial |
| POST | `/npd/:ref/comments` | NPD access | `{ body }` (multipart with files) | Comment |
| PUT / DELETE | `/npd/:ref/follow` | NPD access | – | `204` |

### 6.5.10 Complaints

| Method | Path | Permission | Request | Response |
|---|---|---|---|---|
| GET | `/complaints/overview` | Complaints access | global filters | `{ kpis, byMonth[], byType[] }` |
| GET | `/complaints` | Complaints access | `status`, `severity`, `type`, `mine`, `awaitingMe`, `capa=open`, global filters, paging | List per CAP-004 |
| POST | `/complaints` | `complaints.raise` | CAP-010 to CAP-023 as JSON, `submit: boolean`; files then go to `/complaints/:ref/attachments` | Complaint |
| GET | `/complaints/:ref` | Complaints access | – | Complaint with `investigation` (if shared or Zeus), `actions[]`, `outcome`, `messages[]` (internal ones only for Zeus), `attachments[]`, `related[]`, `sla`, `events[]`, `allowedTransitions[]` |
| PATCH | `/complaints/:ref` | Requester (draft) or `complaints.investigate` | Draft fields, or investigation and outcome fields | Complaint |
| POST | `/complaints/:ref/transitions` | per 5.3 | `{ to, comment?, ownerId?, containment?, … }` | Complaint |
| POST / PATCH | `/complaints/:ref/actions`, `/complaints/:ref/actions/:id` | `complaints.investigate` | `{ kind, description, ownerId?, ownerText?, due, status, naReason? }` | Action |
| POST | `/complaints/:ref/messages` | Complaints access | `{ body, internal? }` | Message |
| POST | `/complaints/:ref/attachments` | Complaints access | multipart `files[]`, `actionId?` | Attachment[] |
| GET | `/attachments/:id` | Access to the parent record | – | File |

### 6.5.11 Reports

| Method | Path | Permission | Request | Response |
|---|---|---|---|---|
| GET | `/reports` | Reports access | `type`, `status`, `q`, `market`, date range, paging | List; plus `nextQbr` in `meta` |
| POST | `/reports` | `reports.build` | `{ rtype, title, periodFrom, periodTo, markets, comparison, sections?: [{ kind, included, sort }] }` | Report (Draft) with sections |
| POST | `/reports/upload` | `reports.build` | multipart `file`, `rtype`, `title`, `periodFrom`, `periodTo` | Report |
| GET | `/reports/:id` | Reports access (drafts: builders) | – | Report with `sections[]` (snapshot data when published; commercial sections omitted without `commercial.view`), `actions[]`, `comments` counts |
| PATCH | `/reports/:id` | `reports.build` (Draft) | Set-up fields | Report |
| PATCH | `/reports/:id/sections/:sid` | `reports.build` | `{ included?, sort?, title?, highlights?, commentary?, noCommentary? }` | Section |
| GET | `/reports/:id/sections/:sid/preview` | `reports.build` | – | Live data for the section |
| POST | `/reports/:id/transitions` | per 5.7 | `{ to, comment? }` | Report |
| POST | `/reports/:id/acknowledge` | `reports.acknowledge` (Circle K) | `{ note? }` | Report |
| GET | `/reports/:id/data` | Reports access with X | – | Excel file of the snapshot |
| POST | `/reports/:id/sections/:sid/comments` | Reports access | `{ body }` | Comment |
| GET | `/report-actions` | Reports access | `status` | List |
| POST / PATCH | `/reports/:id/actions`, `/report-actions/:id` | `reports.acknowledge` | `{ action, ownerId?, ownerText?, due, status }` | Action |

### 6.5.12 Documents

| Method | Path | Permission | Request | Response |
|---|---|---|---|---|
| GET | `/documents/overview` | Documents access | `market?` | `{ kpis: { all, current, expiring, actionRequired, latestRevisions }, categories: [{ id, name, icon, count }], families[], statusByGroup: [{ group, current, expiring, action, pctCurrent }], alertCount }` |
| GET | `/documents` | Documents access | `category`, `family`, `sku`, `type`, `status`, `market`, `issuedFrom`, `issuedTo`, `expiresFrom`, `expiresTo`, `org`, `q`, `sort`, paging | List of `DocumentSummary` |
| GET | `/documents/key` | Documents access | `family`, `sku?` | `{ family, products: [{ sku, name }], sku, total, items: DocumentSummary[] }` (10 rows, DOC-004) |
| POST | `/documents` | `documents.upload` | multipart: `files[]`, `meta` (JSON per DOC-031 to DOC-037), `approveNow?` | `{ created: DocumentSummary[], failed: [{ fileName, code, message }], duplicates: [{ fileName, documentId }] }` |
| GET | `/documents/:id` | Documents access, by visibility | – | Document with `versions[]`, `products[]`, `usedIn[]`, `events[]`, `subscribed`, `allowedTransitions[]` |
| PATCH | `/documents/:id` | `documents.approve` | Properties | Document |
| POST | `/documents/:id/versions` | `documents.upload` | multipart `file`, `version`, `issueDate`, `expiryDate?`, `noExpiry?`, `changeNote` | Document |
| POST | `/documents/:id/transitions` | per 5.4 | `{ to, comment?, versionId? }` | Document |
| GET | `/documents/:id/download` | By visibility | `version?` | File; logs the download |
| GET | `/documents/:id/preview` | By visibility | `version?` | File with `Content-Disposition: inline` (PDF and images only) |
| POST | `/documents/zip` | Documents access with X | `{ ids: [] }` | ZIP. `422` above 50 files or 200 MB |
| GET | `/documents/alerts` | `documents.alerts` | `tab` | `{ needsAction[], expiringSoon[], pendingApproval[], subscriptions[] }` |
| PUT / DELETE | `/documents/subscriptions` | `documents.alerts` | `{ target, targetId }` | `204` |
| GET | `/documents/access` | `documents.manage_access` | – | `{ matrix: [{ categoryId, role, level }] }` |
| PUT | `/documents/access` | `documents.manage_access` | `{ categoryId, role, level, reason }` | `204` |
| PUT | `/documents/:id/visibility` | `documents.manage_access` | `{ visibility, markets?, reason }` | Document |

### 6.5.13 Enquiries, notifications

| Method | Path | Permission | Request | Response |
|---|---|---|---|---|
| GET | `/enquiries` | `enquiries.create` | `status`, `category`, `mine`, `awaitingMe`, `q`, paging | List of `{ ref, subject, category, status, priority, lastMessageAt, snippet, unread, assignee }` |
| GET | `/enquiries/suggest` | `enquiries.create` | `q` | `{ products[], documents[], regulations[], reports[] }` |
| POST | `/enquiries` | `enquiries.create` | `{ subject, category, contextType?, contextId?, market?, priority, message, shared }`; files to the messages route | Enquiry |
| GET | `/enquiries/:ref` | Visibility per WF-509 | – | Enquiry with `messages[]`, `context`, `sla`, `allowedTransitions[]`; marks as read |
| POST | `/enquiries/:ref/messages` | Participants | multipart: `body`, `internal?`, `files[]`, `resolve?` | Message |
| PATCH | `/enquiries/:ref` | `enquiries.manage` | `{ assigneeId?, category?, priority? }` | Enquiry |
| POST | `/enquiries/:ref/transitions` | Requester or `enquiries.manage` | `{ to: "resolved"\|"awaiting_zeus" }` | Enquiry |
| POST | `/enquiries/:ref/convert` | `enquiries.manage` | `{ to: "complaint"\|"npd" }` | `{ type, ref, prefill }` |
| GET | `/notifications` | any | `unread=1`, `type`, paging | List; `meta.unread` |
| GET | `/notifications/count` | any | – | `{ unread }` |
| POST | `/notifications/read` | any | `{ ids: [] }` or `{ all: true }` | `204` |

### 6.5.14 Administration and system

| Method | Path | Permission | Request | Response |
|---|---|---|---|---|
| GET | `/admin/users` | `users.manage` | `org`, `role`, `market`, `status`, `q`, paging | List of `User` |
| POST | `/admin/users` | `users.manage` | `{ firstName, lastName, email, jobTitle?, org, role, allMarkets, markets[], orgAdmin }` | `User` and, when e-mail is not configured, `inviteUrl` |
| POST | `/admin/users/import` | `users.manage` | multipart CSV, `commit` | Validation and preview |
| GET | `/admin/users/:id` | `users.manage` | – | `User` with `history[]` |
| PATCH | `/admin/users/:id` | `users.manage` | Editable fields | `User`. `422` for the rules in ADM-003 |
| POST | `/admin/users/:id/actions` | `users.manage` | `{ action: "resend_invite"\|"deactivate"\|"reactivate"\|"unlock"\|"send_reset" }` | `User` |
| GET | `/admin/audit-log` | `audit.view` | `from`, `to`, `user`, `action`, `entity`, `q`, paging, `format?` | List of `{ at, user, org, action, entity, entityId, summary, ip, before?, after? }` |
| GET | `/admin/settings` | `settings.edit` | – | `{ <key>: value }` |
| PUT | `/admin/settings` | `settings.edit` | `{ <key>: value }` | `204` |
| GET / PUT | `/admin/kpi-definitions`, `/admin/kpi-definitions/:metric` | `settings.edit` | `{ target, targetOp, amberMargin, goodDirection, mode }` | Definition(s) |
| GET / POST / PATCH | `/admin/reference/:table`, `/admin/reference/:table/:id` | `settings.edit` | Row fields; `:table` ∈ markets, wholesalers, zones, categories, families, sites, doc-categories, doc-types, test-types, regulations | Row(s) |
| GET | `/admin/email-outbox` | `settings.edit` | paging | Last messages and status |
| POST | `/admin/email-test` | `settings.edit` | `{ to }` | `204` |
| GET | `/admin/sync-runs` | `settings.edit` | paging | List |
| GET | `/health` | public | – | `{ status: "ok", version, time }` (no detail) |
| GET | `/health/detail` | `settings.edit` | – | Database, disk space, upload folder, e-mail, last job runs |

---

# 7. Non-functional requirements

## 7.1 Technical architecture

| ID | Requirement |
|---|---|
| NFR-001 | **Stack (decided).** Client: React 18+, Vite, Tailwind CSS, React Router, Recharts, lucide-react, TanStack Query for server state. Server: Node 24, Express, SQLite through built-in `node:sqlite`, JSON Web Tokens (`jsonwebtoken`), `bcryptjs`, `multer`. Added by this specification: `zod` (validation, shared schemas), `helmet` (security headers), `express-rate-limit`, `cookie-parser`, `pino` (structured logs), `exceljs` (Excel export), `archiver` (ZIP), `nodemailer` (e-mail), `file-type` (content sniffing). Client tests: Vitest, Testing Library, Playwright, `axe-core`. No other runtime dependency without review. |
| NFR-002 | **Repository layout.** `client/` (`src/app` routing and shell; `src/pages/<section>`; `src/components/ui` design-system components; `src/components/charts`; `src/api` typed client and query hooks; `src/lib` formatters, permissions, status styles; `public/brand`). `server/` (`src/index.js`; `src/routes/<domain>.js`; `src/services/<domain>.js`; `src/repositories/<domain>.js`; `src/auth`; `src/jobs`; `src/providers`; `src/db.js`; `migrations/`; `seed/`; `uploads/`; `data/`). `shared/` (zod schemas, permission table, enumerations — imported by both sides). `docs/`. |
| NFR-003 | **Deployment unit.** One Node process serves the API under `/api/v1` and the built client as static files with history fallback. One SQLite database file. One uploads directory. Scheduled jobs run inside the same process (a simple scheduler; each job takes a database lock row so that a second instance cannot run it twice). |
| NFR-004 | **Jobs.** Nightly 02:00: document expiry and alerts (5.4), price notices becoming effective (WF-1105), stock alerts (SUP-037), audit and agreement and EPR reminders, service-level checks, retention. Every 15 minutes: service-level breaches for Critical complaints and Urgent enquiries; e-mail outbox dispatch (every minute). 07:00 per time zone: daily digest. Third working day: monthly report draft. Each job logs start, end, counts and errors; a failed job raises a warning alert for `zeus_admin`. |
| NFR-005 | **Environments.** `development` (local, seeded), `test` (shared, seeded with `--relative`, used for UAT; banner "TEST" in the navigation), `production`. Configuration only through environment variables, documented in `.env.example`: `PORT`, `NODE_ENV`, `APP_URL`, `JWT_SECRET`, `DATA_DIR`, `UPLOAD_DIR`, `SMTP_*`, `MAIL_FROM`, `SEED_PASSWORD`, `SEED_ASAT`, `SEED_DEMO_PRICES`, `LOG_LEVEL`. The server refuses to start in production without `JWT_SECRET` (at least 32 random bytes) and `APP_URL`. |

## 7.2 Security

| ID | Requirement |
|---|---|
| NFR-006 | Transport: HTTPS only (TLS 1.2 or later) terminated at a reverse proxy; HSTS (`max-age` one year, include subdomains); HTTP redirects to HTTPS. |
| NFR-007 | Passwords: `bcryptjs` with cost 12; policy AUTH-020; never logged, never returned; reset and invitation tokens are 32 random bytes, stored only as SHA-256 hashes, single use. |
| NFR-008 | Tokens: access JWT (HS256, 15 minutes) carries `sub`, `role`, `org`, `sid`; role, status and market scope are re-read from the database on every request (cached 60 seconds), so a deactivation takes effect at once. Refresh tokens are opaque, hashed at rest, rotated on use, with reuse detection (API 6.5.2). |
| NFR-009 | Headers (`helmet`): Content-Security-Policy `default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; frame-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'`; `X-Content-Type-Options: nosniff`; `Referrer-Policy: strict-origin-when-cross-origin`; `Permissions-Policy` denying camera except on the complaint form's file input (which uses the system picker and needs no permission). No third-party scripts, fonts or analytics. |
| NFR-010 | Cross-site request forgery: the API authenticates by bearer header, not by cookie, so state-changing routes are not exposed; the refresh cookie is `SameSite=Strict`, path-restricted, and `/auth/refresh` checks the `Origin` header against `APP_URL`. CORS allows only `APP_URL`. |
| NFR-011 | Rate limits: login 10 per 15 minutes per IP and 5 per account (AUTH-017); password reset 5 per hour per IP; general API 300 per minute per user; uploads 60 files per hour per user; exports 10 per 10 minutes per user; search 60 per minute per user. |
| NFR-012 | **File upload checks** (documents, attachments, images): size limits per screen; extension allow-list; content type determined by sniffing the bytes (`file-type`) and required to agree with the extension; file names sanitised and never used as storage paths — files are stored as `<UPLOAD_DIR>/<yyyy>/<mm>/<random 32 hex>` with the original name kept in the database; SHA-256 calculated and stored; SVG and HTML are never served inline; downloads set `Content-Disposition: attachment` (inline only for PDF and raster images through the preview route, with `X-Content-Type-Options: nosniff` and a sandboxed frame). An antivirus scan hook (`scanFile(path)` returning clean or infected) is called before a file is accepted; phase 1 ships the hook with a ClamAV adapter that is enabled when `CLAMAV_HOST` is set, and logs a start-up warning when it is not (OQ-18). |
| NFR-013 | Injection and output: prepared statements only (DATA-005); all input validated by zod schemas with unknown keys rejected; React escaping for all output; rich text (report commentary, regulation summaries) is stored as a restricted Markdown subset and rendered through a sanitiser that allows paragraphs, lists, bold, italic and `https` links only. CSV and Excel exports prefix cells that begin with `=`, `+`, `-` or `@` with an apostrophe (formula injection). |
| NFR-014 | Authorisation tests: an automated test iterates over every route and every role and asserts the expected status from the permission table; a second suite asserts market scoping (a `ck_ops` user for Norway cannot read an Irish order by guessing its reference) and commercial-field omission. |
| NFR-015 | Secrets: none in the repository. `.env` is git-ignored (already so). Seed passwords come from the environment. Dependencies are checked with `npm audit` in the build; high-severity findings block release. |
| NFR-016 | Error handling: no stack traces or SQL in responses; errors are logged with the request id. Logs never contain passwords, tokens, file contents or message bodies. |
| NFR-017 | A penetration test by a party independent of the build team is required before Circle K production access (go-live checklist). |

## 7.3 Audit log

| ID | Requirement |
|---|---|
| NFR-020 | **Coverage.** An audit row is written for: sign-in success and failure, sign-out, password change and reset, invitation sent and accepted; user created, edited, deactivated, reactivated, role or scope changed; every create, update and workflow transition of products, product checks, product–regulation records, prices, price notices, agreements, savings, orders, shipments, stock edits and imports, sample requests, sites, audits, batches, tests, regulations, regulatory updates, EPR schemes, initiatives, NPD projects and gate decisions, complaints and CAPA actions, reports, documents and versions, document access changes, enquiries (status and assignment, not message text), settings and reference data; every export and bulk download; every document download (in `document_downloads`, shown with the audit log for the document). |
| NFR-021 | Each row holds user id and e-mail (copied, so the row survives erasure of the user), organisation, action, entity and id, a one-line summary, before and after values for updates (changed fields only; never passwords or file bytes), IP address, user agent, request id, time. |
| NFR-022 | The audit log is append-only: the application has no update or delete path for it, and a database trigger rejects `UPDATE` and `DELETE` on `audit_log`. Retention: 7 years (OQ-19), then deleted by the retention job. |
| NFR-023 | Audit writes happen in the same transaction as the change they record. |

## 7.4 Performance and capacity

| ID | Requirement |
|---|---|
| NFR-030 | Expected load, phase 1: up to 200 named users, up to 30 at once, about 2,000 documents (20 GB of files), 50 products, 5,000 orders a year. The single-process SQLite design is sized for at least ten times this. |
| NFR-031 | Server response time at that load, 95th percentile: list and detail routes under 300 ms; dashboard overview routes under 500 ms; search under 300 ms; exports of up to 5,000 rows under 5 s. |
| NFR-032 | Client: Home is interactive within 2.5 s on a typical office laptop and connection (Largest Contentful Paint under 2.5 s, Interaction to Next Paint under 200 ms, Cumulative Layout Shift under 0.1). Initial JavaScript under 300 kB compressed; routes are code-split per section; charts load with the routes that use them. |
| NFR-033 | Caching: TanStack Query with a 60-second stale time for dashboards and 5 minutes for reference data; mutations invalidate the affected queries. Static assets are fingerprinted and cached for one year; `index.html` is not cached. Responses are compressed (Brotli or gzip at the proxy). |
| NFR-034 | Images: product images are resized on upload to 160 px and 800 px WebP; lists use the small size with `loading="lazy"` and explicit width and height. |
| NFR-035 | Database: WAL mode; indexes per DATA-006; no query in a request path scans more than 10,000 rows without an index (checked with `EXPLAIN QUERY PLAN` in tests for the list routes). |
| NFR-036 | Availability target: 99.5% monthly during 06:00–22:00 Central European Time, excluding announced maintenance. Maintenance returns 503 (GEN-023). |

## 7.5 GDPR and data protection

| ID | Requirement |
|---|---|
| NFR-040 | **Personal data held.** Users' names, work e-mail addresses, job titles, optional phone numbers, IP addresses and user agents (sessions, audit log), and names and phone numbers given as contacts in sample requests and complaints. No special-category data. Complaint photographs must not show people; the upload helper text says so. |
| NFR-041 | **Roles.** Zeus Packaging is the controller for the portal's account data and its own operational data; the position for data Circle K enters (for example complaint contacts) is to be set in the data-processing terms between the parties (OQ-19). |
| NFR-042 | Lawful basis and notice: a privacy notice (text from Zeus Legal, OQ-20) is linked from the login page, the invitation page and the profile; acceptance of terms is recorded with a timestamp (`terms_accepted_at`). |
| NFR-043 | Data residency: all data and backups are stored in the EU or EEA. No personal data is sent to a third-party service; fonts, icons and maps are bundled; e-mail goes through Zeus's own mail service. |
| NFR-044 | **Erasure and rectification.** Users can correct their own details (PRF-001). An erasure request is handled by `zeus_admin`: the user is deactivated and the personal fields on `users` are overwritten ("Former user #<id>", e-mail replaced by `erased-<id>@invalid`), `erased_at` is set, sessions and tokens are deleted. Business records the person created remain, attributed to the anonymised label. The audit log keeps the e-mail copy until its retention ends, on the basis of legal obligation and legitimate interest; the privacy notice states this. |
| NFR-045 | Access and portability: "Download my data" (PRF-006). |
| NFR-046 | **Retention** (defaults; to confirm, OQ-19): sessions 30 days after expiry; used or expired tokens 30 days; notifications per NTF-006; e-mail outbox 90 days; deactivated users' personal fields erased after 24 months; complaints, enquiries, orders and documents 7 years after closure or archiving; audit log 7 years. A monthly job applies these and logs counts. |
| NFR-047 | Access to personal data is limited: Circle K users see names and job titles of other users only where they appear on records; e-mail addresses and phone numbers of other users are visible only to administrators and on the Help contacts card. |
| NFR-048 | A record of processing and a data-protection impact screening are completed by Zeus before go-live (go-live checklist). Breach procedure: Zeus's existing incident process; the portal's part is the audit log and session revocation. |
| NFR-049 | Cookies: one strictly necessary cookie (refresh token). No consent banner is needed and none is shown. Local storage holds only interface preferences and filter state. |

## 7.6 Hosting, operations and e-mail

| ID | Requirement |
|---|---|
| NFR-050 | **Hosting assumption** (OQ-18): one Linux or Windows server (or one container with a persistent volume) in Zeus's cloud tenant, EU region; 2 vCPU, 4 GB RAM, 100 GB SSD for the database and uploads; a reverse proxy (nginx, Caddy or IIS) for TLS, compression and request size limits (110 MB for the complaint video route, 55 MB otherwise). A public host name supplied by Zeus (for example `zeus360.<zeus domain>`). |
| NFR-051 | The SQLite file and the uploads directory must be on local or block storage, not on a network file share (file locking). Exactly one application instance writes to the database. |
| NFR-052 | **Backup.** Nightly: `VACUUM INTO` a dated copy of the database, plus an incremental copy of the uploads directory, to storage separate from the server, encrypted at rest; 30 daily and 12 monthly copies kept. A restore is rehearsed before go-live and every six months. Recovery point objective 24 hours; recovery time objective 4 hours. |
| NFR-053 | Monitoring: `/health` polled every minute by an external monitor; alerts to the Zeus Digital Team on downtime, on disk below 15% free, on job failures and on error rates above 1% of requests over 5 minutes. Logs are structured JSON, rotated daily, kept 90 days. |
| NFR-054 | Release: versioned builds (`major.minor.patch`), database migrations applied at start-up, a release note per version shown on the Help page. A release goes to test, passes the automated suite and a smoke checklist, then to production. Roll-back: previous build plus the pre-release database copy. |
| NFR-055 | Scale-out path (not phase 1): if concurrency or integration load outgrows one SQLite writer, the repositories layer is the only layer to change for a move to PostgreSQL or Azure SQL; uploads move to object storage behind the same storage interface (`put`, `get`, `delete`, `stream`). |
| NFR-060 | **E-mail.** Sent through SMTP (`nodemailer`) from a Zeus address (`MAIL_FROM`), with SPF and DKIM set up by Zeus IT. All messages go through `email_outbox` with three attempts. If SMTP is not configured, messages stay queued, the invitation dialog shows the link to copy (ADM-002) and a start-up warning is logged. E-mails are plain-text with an HTML alternative using the Zeus 360° mark, a title, one paragraph and one button; footer: why the recipient got it and a link to notification preferences. |

## 7.7 Internationalisation

| ID | Requirement |
|---|---|
| NFR-070 | Phase 1 ships in English (United Kingdom) only. |
| NFR-071 | The build is localisation-ready from day one: every interface string comes from a message catalogue (`client/src/locales/en-GB.json`, keys by section; `react-i18next` or an equivalent thin layer) — no literal user-facing text in components; server-generated text (notifications, e-mails, error messages) comes from a server catalogue keyed by code. |
| NFR-072 | Numbers, dates and currencies are formatted only through one formatter module built on `Intl`, taking the user's locale and time zone. All times are stored in UTC and shown in the user's time zone. Weeks start on Monday. |
| NFR-073 | Planned locales (later phase, OQ-22): Norwegian Bokmål (`nb-NO`), Swedish (`sv-SE`), Danish (`da-DK`), Polish (`pl-PL`), and for the Baltics Estonian, Latvian and Lithuanian if Circle K asks. Layouts must tolerate strings 40% longer than English (no fixed-width labels; two-line wrapping allowed in navigation, tiles and buttons). |
| NFR-074 | Data is not translated in phase 1: product names, document names, regulatory text and enquiries remain in the language entered. Documents carry a `language` property so that market-language documents (for example a Polish declaration) can be filtered. |
| NFR-075 | Currency: amounts are stored with their currency. Phase 1 seeds EUR only. If prices are agreed in NOK, SEK, DKK or PLN (OQ-12), totals across markets are shown in EUR using a monthly rate table (phase 2, from Cube `currency_rates`), and each converted figure is marked "converted". |

## 7.8 Quality and testing

| ID | Requirement |
|---|---|
| NFR-080 | Unit tests for services, workflow transition tables, KPI formulas, permission table and formatters; coverage of at least 80% of lines in `server/src/services` and `shared/`. |
| NFR-081 | API tests for every route: success, validation failure, permission denial, market scope, commercial omission (NFR-014). |
| NFR-082 | End-to-end tests (Playwright) for the journeys in the acceptance criteria (8.3), run against a seeded database in Chrome, Firefox and WebKit at 1440 × 900 and 820 × 1180, and the mobile-complete tasks (DS-152) at 390 × 844. |
| NFR-083 | Visual check: screenshots of Home, Catalogue zones, product detail, Sustainability and Document Centre at 1440 px are compared with the deck slides side by side in the review of each section; differences must be those listed in Appendix A or agreed. |
| NFR-084 | Accessibility checks per DS-170. |
| NFR-085 | Definition of done for a section: requirements implemented; tests passing; no serious accessibility issue; empty, loading and error states present for every widget; all strings in the catalogue; audit rows written; reviewed by a second developer; demonstrated on the test environment. |

---

# 8. Delivery

## 8.1 Phase 1 build order

Each step ends with a demonstrable increment on the test environment. Steps 4 to 12 can overlap between two developers once step 3 is done. Durations are indicative for a team of two full-stack developers and one designer-tester.

| Step | Content | Depends on | Indicative duration |
|---|---|---|---|
| 0 | **Foundations.** Repository layout, tooling, lint, test runners, CI build; migrations runner and full schema (6.1); shared schemas and permission table; seed framework and reference data; logging, error format, request id; storage interface for uploads | – | 1.5 weeks |
| 1 | **Design system.** Tailwind tokens (3.3.7), fonts, all components of 3.7 in a component gallery route (`/dev/gallery`, development only), chart wrappers, states | 0 | 2 weeks |
| 2 | **Authentication and shell.** Login, invitations, reset, sessions; header, navigation, pillar links, page header pattern, global filters with persistence, 403 / 404, profile basics | 0, 1 | 1.5 weeks |
| 3 | **Product Catalogue.** Product seed (6.3.3); zones page; products list and detail with all seven tabs; favourites; export; sample requests | 2 | 2.5 weeks |
| 4 | **Document Centre.** Upload, versions, approval, statuses, browse, detail, alerts, subscriptions, access; nightly expiry job; document seed generator; product checks linked to documents | 2 (and 3 for product links) | 2.5 weeks |
| 5 | **Metrics, Home, Executive Dashboard.** `kpi_definitions`, `metrics_monthly`, KPI service; all Home widgets; alerts engine; Executive Dashboard and print layout; global search | 3, 4 | 2 weeks |
| 6 | **Supply Chain & Orders.** Stock, cover rules, imports; orders and reorder workflow; shipments; forecast | 5 | 2.5 weeks |
| 7 | **Quality.** Manufacturing & QC (sites, audits, batches, Zeus Trace); Testing & Performance (matrix, results, add result) | 4 | 2 weeks |
| 8 | **Complaints & CAPA.** Form, lifecycle, service levels, actions, conversation, PDF summary | 6, 7 | 2 weeks |
| 9 | **Regulatory & Compliance and Sustainability.** Regulations, matrix, EPR, updates and review; sustainability overview, product profile, initiatives, generated downloads | 4, 5 | 2.5 weeks |
| 10 | **Pricing & Commercial and Innovation & NPD.** Price list, history, agreements, savings, price notices; NPD board, gates, decisions, idea form | 3, 5 | 3 weeks |
| 11 | **Enquiries, Notifications, Reports & QBR.** Enquiry threads and suggestions; notification triggers, panel, preferences, e-mail outbox and digest; report builder, snapshot, viewer, scheduled drafts | all above | 3 weeks |
| 12 | **Administration and hardening.** Users, audit log viewer, settings, reference data; authorisation test suite; performance checks; accessibility pass; backup and restore rehearsal; penetration test fixes; help content | all | 2 weeks |
| 13 | **User acceptance and go-live.** UAT with Zeus account team and Circle K nominees on the test environment; real logos, product images and confirmed data loaded; production set-up; go-live checklist | all | 2 weeks |

Go-live checklist (all must be true): open questions marked "blocks go-live" answered; real brand files in place (DS-141); provisional SKUs replaced or accepted in writing; regulatory content verified by Zeus QA (OQ-10); privacy notice and terms published; penetration test passed; backup restored successfully once; production users invited; seed notices switched off for sections with confirmed data.

## 8.2 Later phases

| Phase | Content |
|---|---|
| **2 — Live data** | SAP Business One provider (items, price lists, orders, deliveries, warehouse stock) and Cube provider (KPI and usage series, spend) behind the seam in 6.4; KPI mode switched from `seed` to `computed` or Cube-fed per metric; integration status page; currency conversion; Microsoft Entra ID sign-in for Zeus staff and optional federation for Circle K; data-quality report comparing portal and SAP values. |
| **3 — Ask Zeus assistant** | AI answers in the ask box: retrieval over approved documents, product data, regulations and reports, restricted to what the asking user may see; answers cite their sources with links; no answer without a source; unanswerable or sensitive questions are handed to the enquiry desk with the conversation attached; Zeus QA can review answer logs and mark corrections; no customer data is used to train any model; the model provider, region and data-processing terms are agreed before the phase starts. |
| **4 — Reach** | Localised interface for the Nordic, Polish and Baltic markets (NFR-073); wholesaler logins with their own role and scope (stock upload, order view); installable mobile web app with offline reading of favourites and documents; push notifications. |
| **5 — Depth** | Order write-back to SAP Business One; carrier tracking feeds; Zeus Trace at case level (serialised case labels, scan-to-trace page); EPR report generation in each scheme's own template; digital product passport data for PPWR; supplier (factory) logins for audit and batch data entry; PostgreSQL or Azure SQL and object storage if scale requires (NFR-055). |

## 8.3 Acceptance criteria

A section is accepted when every requirement with its prefix is met and the criteria below pass on the test environment with the default seed. "Deck values" are those marked (D).

| Area | Acceptance criteria |
|---|---|
| **Global, shell, authentication** | (1) A user can be invited, accept, sign in, reset a password and sign out; a locked account behaves per AUTH-017. (2) The header and navigation match 2.3 at 1440 px; the 15 navigation items appear for `zeus_admin`, and each role sees exactly the items of 1.6. (3) The four global filters persist across pages and reloads, are in the URL, and respect market scope: Olav Berg (Norway) sees no figure, row or search result of another market on any page. (4) No commercial figure, column, document or search result appears for `ck_ops`, `ck_compliance` or `zeus_qa`, in the interface or in any API response. (5) Global search returns products, documents, orders and regulations for "CK-CUP-12", "PPWR" and "FSC". (6) Every page passes the automated accessibility check and is operable by keyboard. |
| **Home** | (1) All six KPI tiles, the pipeline counts, the seven stock-by-market rows, three alerts, five performance results, the sustainability ring and four rows, five regulatory rows, four quick-view rows and five key-document rows show the deck values. (2) Selecting Ireland on the map filters every filterable widget and shows the note on those that are not. (3) Each tile, row and link navigates to the target named in 4.2. (4) One failing card request leaves the other cards working. |
| **Executive Dashboard** | (1) Eight scorecard tiles with RAG and sparklines; RAG changes when a target is edited in settings. (2) Programme Health shows Supply Chain "Action needed" and Compliance "Watch" with the seed alerts. (3) Board view and PDF export produce a readable single document. (4) `ck_ops` gets the 403 page. |
| **Supply Chain & Orders** | (1) Stock totals per market equal the deck; CK-CUP-12 in Ireland shows 6 days of cover, status Low, and the Home alert links to it. (2) Aoife Byrne raises a reorder request for it; Conor Walsh confirms it with a changed quantity; Aoife sees the amendment banner and accepts; the order then moves through Dispatched to Delivered with OTIF marks set by the rules in WF-208. (3) A shipment marked delayed raises an alert and notifies the requester. (4) Stock CSV import rejects a file with an unknown SKU and reports the line. |
| **Product Catalogue** | (1) The zones page shows eight panels with the tile labels of 6.3.3 in deck order; counts are computed (41 with the seed; Takeaway & Checkout 5). (2) 08 OZ LID detail matches deck slide 3 field for field, including every "To confirm" and the eight "Review required" tiles. (3) All seven tabs render for every product without an empty cell or the word "null". (4) Favourites toggle and persist per user. (5) Excel, CSV and PDF exports contain the filtered products, mark provisional values, and include prices only for commercial roles. (6) A sample request can be raised, approved, dispatched, delivered and given feedback, with notifications at each step. |
| **Manufacturing & QC** | (1) Three site cards with certifications and status dots. (2) A batch detail shows the Zeus Trace chain to markets; the trace lookup finds a batch by code from the product page. (3) `zeus_qa` can add an audit with findings; a Fail result raises an alert. (4) With `manufacturing.show_site_names` off, no Circle K API response contains a site's legal name or address. |
| **Testing & Performance** | (1) The featured card shows the five deck results. (2) The matrix shows a state for every product and required test, and its export matches the screen. (3) Adding a result with a report file creates a document pending approval; adding a Fail raises an alert and does not show to Circle K until published. |
| **Regulatory & Compliance** | (1) Five regulation cards with the deck statuses and references. (2) The matrix and the product Compliance tab show the same status for the same product and regulation. (3) Sanna Lind marks the PPWR update as reviewed; it then shows as reviewed for all Circle K users and its alert resolves. (4) The EPR page lists every market (three rows for the Baltics) and the Excel download opens with per-market sheets. (5) The legal-notice footer is present on every page of the section. |
| **Sustainability & PPWR** | (1) Deck slide 4 is reproduced: six KPIs, material mix (1,765 tonnes; 62 / 24 / 8 / 6%), trend chart with both axes, six credentials, three initiatives, five circularity steps, four profile rows, five downloads, the goal panel. (2) Every KPI opens its definition. (3) The two generated downloads produce Excel files that state period and filters. |
| **Pricing & Commercial** | (1) Spend totals €12.6M by month, by zone and by market. (2) With the default seed every price shows "To confirm"; with `SEED_DEMO_PRICES` the price list, history drawer and export work. (3) Conor Walsh issues a price notice; Clara Kelly queries it, receives a reply and acknowledges; on the effective date the job updates the price list and history. (4) The section and all its API routes return 403 for non-commercial roles. |
| **Innovation & NPD** | (1) The board shows the ten seed projects in their stages; list and timeline show the same set. (2) A Circle K idea appears in Idea and notifies Zeus. (3) A project cannot move past a gate with open checklist items or without the required decision; the API returns `422` and the board explains. (4) Clara Kelly approves a submitted gate and the project advances. (5) Launching requires a linked product. |
| **Complaints & CAPA** | (1) Aoife Byrne raises a Major complaint with two photographs from a 390 px-wide screen. (2) Marta Nowak acknowledges, investigates, proposes a CAPA plan; Aoife requests changes, then accepts; actions are completed with evidence; the complaint is verified and closed; Aoife confirms closure. Each step notifies the right party and appears in the timeline. (3) Service-level due dates follow ADM-023, and a breached step shows in red and raises an alert. (4) Internal notes never appear in a Circle K API response. (5) A Critical complaint citing a batch puts the batch on hold. |
| **Reports & QBR** | (1) Conor Walsh builds a QBR pack for Q4 2026, adds commentary, submits; the administrator publishes; Circle K users are notified. (2) After publication, changing seed data does not change the report. (3) Sanna Lind opens the report and does not receive the commercial section (verified in the API response). (4) Clara Kelly acknowledges and adds an action, which appears in the open-actions table. (5) PDF and Excel downloads match the viewer. |
| **Document Centre** | (1) Deck slide 5 is reproduced: five KPI tiles (All Documents computed — 1,742 with the seed — the other four at deck values), twelve category counts, seven quick-access tiles, the ten CK-CUP-12 rows exactly, three regulatory updates, four status bars at 96 / 93 / 98 / 100%. (2) A Circle K upload goes to Pending approval; a Zeus approver other than the uploader approves it; it becomes Current; a new version supersedes the old one, which stays downloadable. (3) Setting an expiry date 20 days ahead makes the document Action Required after the nightly job and notifies subscribers; uploading a new version clears it. (4) A renamed executable is rejected; a duplicate file is detected. (5) Commercial documents are invisible to non-commercial roles in lists, search, ZIPs and direct links. (6) Every download is logged. |
| **Enquiries / Ask Zeus** | (1) Typing "migration test CK-CUP-12" in the ask box suggests the migration test document. (2) An enquiry is routed to the default assignee for its category; replies move the state between Awaiting Zeus and Awaiting Circle K; unread markers and navigation badge update. (3) Resolve, auto-close after 14 days (verified by advancing the job clock) and reopen work. (4) A private enquiry is not visible to other Circle K users. (5) Nothing in the interface states or implies an AI answer. |
| **Notifications and Profile** | (1) Each trigger in 5.9 produces exactly one notification per recipient (run each job twice). (2) E-mail preferences are honoured; critical items are always e-mailed; the digest contains only unread digest items. (3) A user can change password, see and end sessions, and download their data. |
| **Administration** | (1) A Circle K organisation admin can invite and manage Circle K users only, and cannot assign a Zeus role. (2) The last `zeus_admin` cannot be deactivated. (3) The audit log shows every action of the journeys above with before and after values and cannot be altered (a direct `UPDATE` fails). (4) Changing a threshold in settings changes behaviour without a restart. |
| **Non-functional** | Authorisation suite green for every route × role; performance targets of 7.4 met on the test environment with the seed; backup restored to a clean server; print layouts correct on A4; layouts hold at 1920, 1440, 1280, 1024, 820 and 390 px. |

## 8.4 Open questions

Each question has an owner, the default the build uses until it is answered, and whether it blocks go-live. None blocks the start of the build.

| ID | Question | Why it matters | Default used by the build | Owner | Blocks go-live |
|---|---|---|---|---|---|
| OQ-01 | **Product count: 40 or 41?** The Range Overview table and the Takeaway & Checkout header say 4 products and a total of 40, but five Takeaway tiles are drawn (Food Bag (for Own Use), Food Box (with Lid), Food to Go Block Bottom Bag, Hot Food Bag (Large), Hot Food Bag (Small)), making 41. Which is right, and if 40, which tile is not in the range or belongs to another zone? | Seed, counts, catalogue export | Seed all 41 tiles; counts are computed and show 5 and 41 | Zeus account manager with the Circle K Product & Specs workbook | Yes |
| OQ-02 | **Navigation sections: 14 or 15?** The deck's left navigation has 14 items; the brief says 15. | Scope | Administration is the 15th, role-gated | Zeus Digital Team | No |
| OQ-03 | **SKUs shown outside the catalogue tiles.** CK-LID-12 (Lid – Black 12oz), CK-SLV-12 (Cup Sleeve) and CK-BAG-170 (Retail Bag 170×170) appear on Home and Sustainability but not among the zone tiles. Are they in the Circle K range, and in which zones? Is CK-LID-12 the same item as CK-LID-1220? Its material is "PET" on Home and "rPET" on Sustainability — which? Does "Circle K Hot Cup 8oz / 12oz" (Home) equal "8oz / 12oz DW Cup" (catalogue)? | Seed, counts | Seeded as three "reference" products outside the zones and counts; CK-LID-12 stored as rPET, 50% recycled; the hot cups treated as the same items | Zeus account manager | Yes |
| OQ-04 | **Wider range.** The deck mentions pizza boxes, refuse sacks, "Gloves & PPE", "Bags & Sacks" and "Film, Foil, Parchment", none of which is in the 41 tiles, and a programme weight of 1,765 tonnes. Does the Circle K programme include non-food-service lines, and should they be in the catalogue? | Catalogue scope; whether sustainability figures can be computed from product data | Catalogue = the 41 tiles; "Gloves & PPE" family exists and is empty; sustainability figures are seeded, not computed | Zeus account manager | No |
| OQ-05 | **Compliance status contradiction.** Home shows Compliance Coverage 100% and all regulations Compliant; the product page shows every document tile as "Review required" and status "Review required". What is the true state per product today? | Seed; product status; KPI credibility | Regulation statuses and KPI as Home; product checks "Review required" for every product, as the deck's product page | Zeus QA & Compliance | Yes |
| OQ-06 | **Manufacturing sites and warehouses.** Names, countries, certifications and products of the 3 manufacturing sites and 2 Zeus warehouses. May site names and addresses be shown to Circle K? | Manufacturing section; trace | Placeholders "Site A/B/C", "Warehouse 1/2"; names hidden from Circle K (`manufacturing.show_site_names` off) | Zeus QA; Zeus commercial lead | Yes |
| OQ-07 | **FSC certificate expiry.** Home says the FSC Chain of Custody certificate expires in 45 days; the Document Centre lists it as issued 01 Sep 2026, expiring 01 Sep 2029. Which, and which certificate (Zeus's or a supplier's)? | Seed alert; credibility | Document dated as in the Document Centre; the Home alert seeded as a manual alert | Zeus QA | No |
| OQ-08 | **Sustainability baselines and series.** (a) The trend chart shows about 1,600–1,900 tonnes per month while total packaging is 1,765 tonnes — is the chart a rolling 12-month figure? (b) -132 tonnes is 7.5% of 1,765, but as a reduction from a prior year it would be 7.0% — which baseline? (c) ~620 tCO2e saved against a chart scale of 6,000–9,000 tonnes. (d) Baseline year for "10% by 2028". (e) Is "+18%" recycled content a share or an increase? (f) CO2e method and emission factors. | KPI definitions; computed mode | Chart treated as rolling 12 months; figures seeded as printed; baseline "prior year"; definitions in Appendix B marked provisional | Zeus sustainability lead | No (yes before `computed` mode) |
| OQ-09 | **Zeus Trace scope.** The deck promises "case-level traceability". Do case labels carry a serial today, or a batch code only? | Trace feature | Batch-level trace in phase 1; wording "Case-level scanning is planned" | Zeus operations | No |
| OQ-10 | **Regulatory content.** All regulation references, statuses, milestones, test methods and EPR scheme details need verification, including the reference shown for PFAS / BPA ((EU) 2024/3190 concerns bisphenols; PFAS limits for food-contact packaging sit in the PPWR) and the EUDR dates. | Legal accuracy | Seed text flagged unverified; milestone rows `verified = 0` show a "To confirm" tag | Zeus QA & Compliance | Yes |
| OQ-11 | **EPR obligations.** For each market: who is the obligated producer (Circle K entity, wholesaler, Zeus), which scheme, registration numbers, reporting periods, and what data Circle K needs from Zeus. How are the Baltics and "Other" reported? | EPR page and downloads | Scheme names as placeholders; obligated party "To confirm" | Zeus QA with Circle K compliance | No |
| OQ-12 | **Commercial model.** (a) Real prices (the deck shows "€xx.xx" and "To confirm"). (b) Currency per market. (c) Does Circle K buy from Zeus directly or through wholesalers — whose price and whose spend is "Annual Spend €12.6M"? (d) Price basis and validity. (e) Is acknowledging a price notice acceptance? (f) May Circle K executives and category managers all see prices? | Pricing section; permissions | Prices empty; EUR; spend = Zeus sales value of the Circle K programme; acknowledgement = receipt only; visibility per AUTH-004 | Zeus commercial lead | Yes |
| OQ-13 | **Brand assets and approvals.** Zeus Packaging logo (reversed and colour), Zeus 360° mark, Circle K logo and its usage approval, official Circle K red, licensed FSC and PEFC marks, product photography (and approval to show Circle K-branded products), the store-zone illustration, the forest image. | Look and legality | Text placeholders, generic silhouettes, schematic store plan (DS-141, DS-144, DS-145) | Zeus Marketing; Circle K brand team | Yes |
| OQ-14 | **App launcher.** The nine-dot icon on slides 2–5: a launcher for other Zeus applications, or decoration? | Header | Not rendered | Zeus Digital Team | No |
| OQ-15 | **Order model and wholesalers.** Who places orders on Zeus (wholesalers, Circle K, both)? Should Circle K be able to raise reorder requests in the portal at all? Names of the 8 wholesalers and which markets they serve. Will wholesalers need logins? | Supply chain section | Circle K raises requests; Zeus confirms; wholesalers are reference data without logins; placeholder names | Zeus account manager; Zeus customer service | Yes |
| OQ-16 | **Document counts.** "All Documents" says 1,842; the twelve category counts add up to 1,742. Approved & Current 1,706 + Expiring 38 + Action Required 5 does not equal either total — is Expiring a subset of Approved & Current? What are the other documents? | Document Centre seed and KPI definitions | Seed the category counts (1,742); Expiring is a subset of Approved & Current; 31 documents pending approval | Zeus QA | No |
| OQ-17 | **Product master data.** Real SKU codes for the 36 products whose codes are provisional; material of the 12–20 oz lid; and for every product the fields the deck marks "To confirm": GTIN, case quantity, price, currency, recyclability, additional notes; plus dimensions, weights and pallet data. | Catalogue completeness | Provisional codes flagged; empty fields show "To confirm" | Zeus account manager (workbook) | Yes |
| OQ-18 | **Hosting and IT.** Hosting location and server, public host name, TLS certificate, SMTP service and sender address, antivirus service, monitoring, who operates it; single sign-on with Microsoft Entra ID for Zeus staff in phase 1 or 2? | Go-live | Assumptions of 7.6; password sign-in for everyone in phase 1 | Zeus IT | Yes |
| OQ-19 | **Data protection.** Controller and processor roles between Zeus and Circle K; retention periods; where Circle K requires data to be hosted; whether Circle K requires its own security review. | GDPR | Zeus as controller; retention per NFR-046; EU hosting | Zeus Legal; Circle K | Yes |
| OQ-20 | **Legal texts.** Privacy notice, terms of use, confidentiality wording on commercial pages, the "not legal advice" footer. | Login, footers | Placeholder pages | Zeus Legal | Yes |
| OQ-21 | **KPI definitions and targets.** Exact definitions, data sources and targets for Stock Availability (≥ 98.0%), OTIF (≥ 98.5%), Quality Acceptance (≥ 99.5%) and Compliance Coverage — are these contractual? At which point in the chain is each measured? Does the QBR follow calendar quarters or Circle K's fiscal year? | Dashboards, QBR, agreement view | Appendix B definitions; calendar quarters | Zeus commercial lead with Circle K | No (yes before `computed` mode) |
| OQ-22 | **Markets.** Is "Baltics" one market or three? What is "Other"? Site counts per market (the deck gives only the total, 2,450). Which languages does Circle K want, and when? | Market scope, EPR, localisation | Seven markets as the deck; split of sites provisional; English only | Zeus account manager | No |
| OQ-23 | **Header pillar links.** Are "Supply Chain \| Quality \| Compliance \| Sustainability \| Commercial" navigation links, as specified, or a descriptive strapline? | Header behaviour | Links to the pillar's main section with active state | Zeus Digital Team | No |
| OQ-24 | **Users.** Who at Circle K gets access (numbers per role and market), who is the Circle K organisation admin, and who are the Zeus default assignees for enquiries and complaints? | Roles, routing | Seed users; assignees = the seed `zeus_am` and `zeus_qa` | Zeus account manager | Yes |
| OQ-25 | **Sample policy.** Quantity limits, cost, delivery to stores or offices, lead time. | Sample workflow | Up to 500 units, no charge, any address | Zeus account manager | No |
| OQ-26 | **Service levels.** Complaint and enquiry response and closure times — to be agreed with Circle K and aligned with the supply agreement. | Complaints, enquiries | Defaults in 5.3 and 5.5 | Zeus QA; Zeus commercial lead | No |
| OQ-27 | **Chart values.** The usage and sustainability series were read from the deck pictures by eye. Real series, the unit of "usage" (units or cases) and what the forecast covers. | Charts | Approximate values in 6.3.6; unit = individual units | Zeus demand planning | No |
| OQ-28 | **Circle K uploads.** Should Circle K users upload documents at all (the deck shows "Upload Document" to the Circle K user), and which types? | Document permissions | `ck_category` and `ck_compliance` may upload; everything goes to Zeus for approval | Zeus QA | No |

---

# Appendix A — Deck fidelity notes

What is kept exactly, and where the build deliberately differs from each slide.

| Slide | Kept | Deliberate differences |
|---|---|---|
| All | Header content and order; three brand marks with dividers; title; pillar links; search, bell with count, help, avatar; 14 navigation items in deck order with matching icons; navy shell, white cards, blue active state | Administration added as the 15th item; nine-dot icon omitted (OQ-14); the search placeholder varies by section as in the deck, but search scope is always global; colours normalised to tokens (the deck's gradients and glows are flattened); real logos replace the drawn ones |
| 1 Home | Every widget, its position, title, values and wording | Everything is a link; CO2e tile gains "vs. prior year"; price column shows "To confirm" not "€xx.xx" and obeys permissions; charts gain a table view; alert count excludes personal notifications; "My work" strip for Zeus users |
| 2 Catalogue zones | Store illustration with eight hotspots; overview table; eight zone panels in the same positions with the same tile labels; four filters; two buttons; footer note | Counts computed (41, not 40 — OQ-01); tab strip added; favourite and review markers on tiles; keyboard-operable hotspots; bakery chip uses dark text for contrast |
| 3 Product detail | Three header buttons; filter row; product list with three sample rows; detail header with four "To confirm" fields; status card; seven tabs; three specification cards with the same rows; dimension drawing; eight document tiles; footer note | Store-zone filter added; "–" replaced by "To confirm"; key documents shown under every tab; provisional-value tag; Pricing tab and price rows hidden from non-commercial roles; six further tabs fully specified |
| 4 Sustainability | Six KPIs; donut with centre total; dual-axis trend; six credentials; three initiatives; five circularity steps; four-row product profile; five downloads; goal panel | Tabs added (Product Profile, Initiatives); definition button on each KPI; goal progress bar; FSC and PEFC marks only as licensed artwork; trend labelled as rolling 12 months (OQ-08) |
| 5 Document Centre | Three header buttons with alert count; five KPI tiles; twelve categories with counts; seven quick-access tiles; key-documents table with the ten rows and product selector; regulatory updates; four status bars with legend | "All Documents" is computed (1,742 with the seed — OQ-16); "Latest Revisions" gains "last 90 days"; market filter added; Commercial category hidden from non-commercial roles; statuses derived from dates |

# Appendix B — KPI dictionary

Definitions are those the build implements for `computed` mode. Those marked "provisional" await OQ-08 or OQ-21. `Period` is the selected date range; rates are calculated on the filtered set.

| Metric key | Name | Unit | Good | Target (default) | Definition (computed mode) | Seed (12 months, all markets) |
|---|---|---|---|---|---|---|
| `stock_availability` | Stock Availability | % | up | ≥ 98.0 | Mean over the days of the period of: product-market lines with stock above zero and cover of at least `stock.low_days` ÷ all active product-market lines. Provisional | 98.7, +0.8pp |
| `otif` | Delivery Performance (OTIF) | % | up | ≥ 98.5 | Orders delivered in the period that were on time and in full ÷ orders delivered in the period (WF-212). Provisional | 99.2, +0.5pp |
| `quality_acceptance` | Quality Acceptance | % | up | ≥ 99.5 | Cases in batches released in the period that have no justified complaint or rejection ÷ cases produced in the period. Provisional | 99.8, +0.2pp |
| `compliance_coverage` | Compliance Coverage | % | up | = 100 | Required documents (DOC-044) that are Approved and not expired ÷ required documents, over active products | 100 |
| `annual_spend` | Annual Spend | € | down | – | Sum of the value of Zeus sales to the Circle K programme in the period (commercial). Provisional (OQ-12) | 12.6M, -3.2% |
| `savings_delivered` | Savings Delivered | € | up | 500k per year | Sum of `savings.delivered` for savings with status Delivered whose delivery falls in the period (commercial) | 412k (P) |
| `co2e_change` | Packaging CO2e | % | down | -10 by 2028 | (CO2e of packaging supplied in the period − CO2e in the comparison period) ÷ CO2e in the comparison period. Provisional | -7.5 |
| `co2e_reduction_t` | Estimated CO2e Reduction | tCO2e | up | – | Comparison-period CO2e − period CO2e. Provisional | ~620 |
| `weight_change` | Packaging Weight Reduction | % | down | -10 by 2028 | (Packaging weight supplied in the period − comparison period) ÷ comparison period, where weight = units delivered × unit weight. Provisional | -7.5 |
| `material_reduction_t` | Material reduction | tonnes | up | – | Sum of `initiatives.tonnes_saved` for initiatives Delivered or In progress, annualised | 132 |
| `packaging_weight_t` | Total Packaging | tonnes | down | – | Units delivered in the period × unit weight, summed | 1,765 |
| `recycled_content` | Recycled Content (avg.) | % | up | – | Weight-weighted mean of recycled content across packaging supplied. Provisional (OQ-08 e) | +18 |
| `certified_fibre` | Certified Fibre (FSC/PEFC) | % | up | = 100 | Paper and board products with a valid FSC or PEFC claim ÷ paper and board products (by weight supplied) | 100 |
| `recyclability` | Packaging Recyclability | % | up | – | Weight of packaging supplied that is classed recyclable ÷ total weight supplied | 93 |
| `ppwr_readiness` | PPWR Readiness | % | up | = 100 | In-scope products with PPWR status Compliant ÷ in-scope products | 100 |
| `open_orders` | Open Orders | count | – | – | Orders in Submitted, Confirmed, In production, Dispatched or On hold (always computed) | 18 |
| `shipments_in_transit` | Shipments In Transit | count | – | – | Shipments in Departed, In transit, At port or Customs (always computed) | 12 |
| `lead_time_days` | Average Lead Time | days | down | – | Mean of delivered date − order date for orders delivered in the last 90 days | 9.5 (P) |
| `low_stock_lines` | Low-Stock Lines | count | down | 0 | Product-market lines with status Low (always computed) | 1 |
| `defect_ppm` | Average Defect Rate | ppm | down | ≤ 250 | Defects found ÷ units inspected × 1,000,000 over batches produced in the period | 118 (P) |
| `test_pass_rate` | Test Pass Rate | % | up | ≥ 99.0 | Tests with outcome Pass ÷ tests with outcome Pass or Fail in the period | 99.5 (P) |
| `complaints_open` | Open Complaints | count | down | – | Complaints not Closed, Withdrawn or Not justified, excluding internal findings (always computed) | 4 |
| `complaints_ppm` | Complaints per Million Units | per million | down | ≤ 3.0 | WF-316 | 1.7 (P) |
| `complaint_first_response_h` | Average First Response | hours | down | ≤ 1 working day | Mean working time from New to Acknowledged for complaints raised in the period | 6 (P) |
| `complaint_close_days` | Average Time to Close | days | down | ≤ 30 | Mean calendar days from raised to Closed for complaints closed in the period | 12 (P) |
| `docs_all`, `docs_current`, `docs_expiring`, `docs_action`, `docs_revisions` | Document Centre counts | count | – | – | DOC-040 (always computed) | 1,742; 1,706; 38; 5; 134 |
| `usage_units` | Usage | units | – | – | Units delivered to wholesalers in the period | 13.88M |
| `forecast_accuracy` | Forecast accuracy | % | up | – | 100 − mean absolute percentage error of monthly forecast against actual | 95.7 |

# Appendix C — Glossary

| Term | Meaning |
|---|---|
| 8D | Eight-disciplines problem-solving report used for complaint investigations |
| AQL | Acceptable quality limit; the sampling standard applied at batch inspection |
| BRCGS | Brand Reputation Compliance Global Standards; here the Packaging Materials standard for factories |
| CAPA | Corrective and preventive action |
| CBM | Cubic metres; case volume |
| CoA | Certificate of analysis for a production batch |
| CO2e | Carbon dioxide equivalent |
| D2E | The deck's label for compostable material ("Compostable (D2E)"); meaning to confirm with Zeus sustainability |
| DoC | Declaration of Compliance for food-contact materials |
| DW / SW | Double wall / single wall (cups) |
| EPR | Extended producer responsibility; national packaging fee and reporting schemes |
| EUDR | EU Deforestation Regulation |
| FSC / PEFC | Forest certification schemes; "CoC" is a chain-of-custody certificate |
| GTIN | Global trade item number (barcode) |
| K-freeze | Circle K's frozen drink offer; the deck's cold-drinks zone |
| NPD | New product development |
| OTIF | On time, in full |
| PFAS / BPA | Per- and polyfluoroalkyl substances / bisphenol A |
| PPWR | Packaging and Packaging Waste Regulation, (EU) 2025/40 |
| ppm | Parts per million |
| PS / PET / rPET / PP | Polystyrene / polyethylene terephthalate / recycled PET / polypropylene |
| QBR | Quarterly business review |
| RAG | Red, amber, green status |
| SKU | Stock keeping unit; the product code |
| Zeus Trace | Zeus's traceability feature linking a batch to its factory, QC record, shipments and destination markets |
