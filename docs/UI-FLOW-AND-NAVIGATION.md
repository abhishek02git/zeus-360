# Zeus 360 — UI flow and navigation spec

Status: design spec for implementation. Date: 2026-12-12. No application code was changed to write it.
Scope: every route in `client/src/routes.js` (69 at the time of the audit, including `/assistant`, `/assistant/:id` and `/admin/assistant-log`, which were added while the audit ran).
Follows `docs/BUILD-CONVENTIONS.md`, "Design rules v2 — no AI slop": sentence case, no decorative icons, colour only for meaning.

How the audit was done: all route, shell and page-header code was read; every `to=`, `navigate(`, `rowTo`, `crumbs` and server-generated `link:`/`url:` was grepped; 63 routes were screenshotted in headless Edge as clara.kelly@circlek.example and conor.walsh@zeus.example, including ten invalid record ids. Items marked "verify" were read in code but not clicked through.

---

## 0. What is wrong today (summary)

| # | Problem | Evidence |
|---|---|---|
| 1 | Record not found is a dead end. Ten detail routes render only "Not found. It may have been removed, or it is outside your markets." with no breadcrumb, no link and no button. | `/supply-chain/orders/ORD-NOPE`, shipments, batches, sites, complaints, innovation, regulations, reports (generic `Async` error). Only `/documents/:id` has a button. |
| 2 | Breadcrumbs exist on about 16 of 69 routes. No section sub-page (Orders, Shipments, Stock, Audits, Batches, Matrix, Prices …) has one; the product page, enquiry thread, user page and all utility pages have none. | `crumbs=` grep. |
| 3 | The breadcrumb link to a list drops the list's filters. `Orders` always goes to `/supply-chain/orders`, so a user who filtered, opened an order and clicked the crumb lands on the unfiltered list. Browser Back keeps the filters, the visible link does not. | `OrderDetail.jsx:47`, `ShipmentDetail.jsx:27`, `BatchDetail.jsx:29`, `Detail.jsx` (complaints, innovation, documents, reports). |
| 4 | No scroll handling anywhere. There is no scroll-to-top on a new page and no restore on Back (`scrollTo`/`ScrollRestoration` do not appear in the shell). A detail opened from row 40 of a list starts scrolled down. | grep of `client/src`. |
| 5 | Links that send a query parameter the target ignores. | See section 0.1. |
| 6 | Cross-record links are one-way or buried. Shipment → orders sits under a 50-row contents table; order → batches, order → complaints, document → products ("Used in" is empty for most), complaint → shipment, product → orders/shipments do not exist. Drawers (audit, test result, price notice, agreement, compliance record) have almost no links out. | Screenshots of `SHP-2026-0691`, `ORD-2026-0400`, document 1119. |
| 7 | Tabs are used for three different things with one look: section navigation (links), in-page views (state) and wizard steps. Section tabs render as `role="tab"` although they are links. `SiteDetail` shows the section tabs with "Overview" selected on a detail page. | `core.jsx` `Tabs`, `SiteDetail.jsx:24`, `Builder.jsx:50`. |
| 8 | Sidebar active state breaks for Administration (the item's `to` is `/admin/users`, so `/admin/audit-log`, `/admin/settings`, `/admin/reference`, `/admin/assistant-log` highlight nothing) and for Traceability → batch (the highlight jumps from Traceability to Manufacturing & QC). | `AppShell.jsx:98-139`. |
| 9 | Forms return inconsistently: order form Cancel = `navigate(-1)`; complaint, enquiry and idea forms Cancel = hard-coded list, even when opened from an order, batch or product. | `OrderNew.jsx:155`, `complaints/New.jsx:193`, `enquiries/New.jsx:114`, `innovation/New.jsx:105`. |
| 10 | Table rows navigate with `onClick` on `<tr>`, not a link: no open-in-new-tab, no keyboard focus, no visited state. | `DataTable.jsx:48`. |
| 11 | Opening a drawer replaces the history entry (`setParams(..., { replace: true })`), so Back leaves the list instead of closing the drawer. | `lib/hooks.js` `useParam`, `useListParams`. |
| 12 | Dashboard KPI tiles mostly open a section landing, not the list behind the number (Home: 5 of 6 tiles; Executive: 6 of 8). | `Home.jsx:9-13`, `Executive.jsx:18-21`. |
| 13 | Section names differ between sidebar, page title and breadcrumb ("Supply chain & orders" / "Supply chain and orders" / "Supply chain"; "Regulatory" / "Regulatory & Compliance"; "Innovation & NPD" / "Innovation and NPD"). | `AppShell.jsx`, section headers. |
| 14 | 403 and 404 pages offer only "Go to home". The avatar menu's Administration link is hard-coded to `/admin/users` while the sidebar computes the first permitted admin page, so a user with only `assistant.review` or `audit.view` gets a 403 from the avatar menu (verify). | `System.jsx`, `AppShell.jsx:263`. |

### 0.1 Links whose parameter is ignored or wrong

| Link (where) | Target reads | Result | Fix |
|---|---|---|---|
| `/compliance/updates?update=<id>` (`documents/Overview.jsx:77`) | `id` | Updates list opens, no drawer | Send `?id=` |
| `/catalogue/samples?ref=<ref>` (`innovation/Detail.jsx:229`) | `id` | List opens, no drawer | Send `?id=` |
| `/catalogue/products/<sku>?sample=1` (`innovation/Detail.jsx:225`) | nothing reads `sample` | Product opens, sample dialog does not | `Products.jsx` opens `SampleDialog` when `sample=1`, then removes the param |
| `/enquiries/new?context=product&id=<sku>` (`compliance/RecordDrawer.jsx:22`) and `?context=regulation&id=<slug>` (`compliance/Regulation.jsx:62`) | `contextType`/`contextId` or short keys `sku`, `regulation`, … | Subject is filled, the record context is lost | Send `?sku=<sku>` / `?regulation=<code>` |
| `/complaints?ball=zeus` (server `supply/home.js`, Home "My work") | client never passes `ball` to the API | Unfiltered open list, no filter chip (confirmed by screenshot) | Use `/complaints?view=action` (the "Awaiting my action" view) or add `ball` to the list query and the "Filtered by" line |
| `/enquiries?status=awaiting_zeus` (server `supply/home.js`) | chips `open`, `awaiting_me`, `resolved`, `all` | Not a known chip (verify what the API returns) | Use `?status=awaiting_me` |
| `/commercial/agreements`, `/commercial/notices` from the product page pricing tab (`ProductDetail.jsx:244, 257`) | — | Lists are not filtered to the product | Send `/commercial/notices?sku=<sku>`; add `sku` filter to notices; agreements link stays unfiltered but labelled "All agreements" |
| `/sustainability/reports/<generator>` (`href` from server `sustainability/overview.js:162`) | no client route | Only safe if used as a download path (verify it is never rendered as a `<Link>`) | Rename the field `downloadPath` |
| `/supply-chain/orders/<ref>#shipments` (`Orders.jsx:46`) | anchor exists, nothing scrolls to it | Opens at top | Scroll manager handles `location.hash` (rule 3.5) |

Parameters that are honoured (checked): `/supply-chain/stock?sku=&market=`, `/supply-chain/shipments?status=|delayed=`, `/supply-chain/orders?chip=`, `/commercial/notices?ref=|status=`, `/commercial/agreements?id=`, `/commercial/prices?sku=`, `/documents/browse?sku=|category=|status=|group=`, `/documents/alerts?tab=`, `/compliance/matrix?regulation=&attention=1`, `/compliance/updates?id=|review=|new=1`, `/manufacturing/audits?id=|new=1`, `/manufacturing/batches?defectType=|new=1`, `/testing/results?id=`, `/testing/matrix?family=`, `/sustainability/products?materialGroup=`, `/sustainability/initiatives?id=|area=`, `/innovation?view=list&stage=|review=1|awaiting=1`, `/complaints?capa=open`, `/catalogue?zone=`, `/catalogue/products?zone=`, `/profile?tab=`, `/search?q=&type=`.

---

## 1. Research findings and the principles adopted

| Source | Finding | Principle adopted here |
|---|---|---|
| Nielsen Norman Group, Breadcrumbs: 11 design guidelines — https://www.nngroup.com/articles/breadcrumbs/ ; Breadcrumb navigation increasingly useful — https://www.nngroup.com/articles/breadcrumb-navigation-useful/ | Breadcrumbs show the site hierarchy, not the session history; history trails duplicate the browser Back button. On mobile a full trail costs more than it gives; show one level up instead. | P1. The breadcrumb is always the fixed hierarchy of the page. It never changes with how the user arrived. Below `lg` it collapses to one "parent" link. |
| Baymard, breadcrumbs and "return to the same place" — https://baymard.com/blog/ecommerce-breadcrumbs , https://baymard.com/blog/return-same-place | Users use the parent breadcrumb as "back to my list" and expect the list as they left it; some sites add a "Back to results" item for the history case. | P2. The parent crumb returns to the list with its last filters. A separate "Back to …" link exists only for the history case (arrived from somewhere other than the parent). |
| GOV.UK Design System, Back link and Breadcrumbs — https://design-system.service.gov.uk/components/back-link/ , https://design-system.service.gov.uk/components/breadcrumbs/ ; NHS service manual — https://service-manual.nhs.uk/design-system/components/back-link , https://service-manual.nhs.uk/design-system/components/breadcrumbs | Back link for multi-page transactions (forms); breadcrumbs for hierarchy; do not show two links that go to the same place. | P3. Never show a back link and a crumb with the same destination. Forms always have Cancel that returns to the origin. |
| Atlassian Design System, Page header, Breadcrumbs, Tabs — https://atlassian.design/components/page-header , https://atlassian.design/components/breadcrumbs , https://atlassian.design/components/tabs | Page header is one strict pattern: breadcrumbs, title, actions, then filters. Tabs group content of one page; moving between different pages is navigation, not tabs. | P4. One `PageHeader` layout for every page. Section navigation and in-page tabs are two components with different semantics. |
| HubSpot, Work with records — https://knowledge.hubspot.com/records/work-with-records | Record page = summary and actions on the left, activity in the middle, association cards for related records in the right sidebar; every association card links to the related record and to the full filtered list. The assistant opens from the top navigation as a side panel while the record stays in place. | P5. Every record page has a "Related" card in the right rail that links both ways. P6. Ask Zeus is a docked side panel that survives navigation. |
| Salesforce Lightning: split view, related lists, record home defaults — https://www.lightningdesignsystem.com/components/split-view/ , https://admin.salesforce.com/blog/2018/how-to-configure-lightning-pages-that-work-for-your-users , https://trailhead.salesforce.com/content/learn/modules/lightning-experience-for-salesforce-classic-users/work-with-your-data | Split view (list + record) lets users move through records without losing the list. Record pages should open on Details, not Related. Related lists show a few rows with "View all". | P7. Master-detail (split view) is kept for products and enquiries. Related shows at most five rows per type plus "All n". Detail pages open on their main content. |
| Dynatrace developer guide, URL sharing and navigation — https://developer.dynatrace.com/develop/navigation/url-sharing/ ; GitLab issue "Maintain filter and pagination when returning to search results" — https://gitlab.com/gitlab-org/gitlab-docs/-/issues/1606 | Filters, sort and page belong in the URL; scroll position belongs in history state or session storage, not the URL; restore scroll only after the data has rendered. | P8. List state lives in the URL (already true). Scroll is saved per history entry and restored on Back after data is on screen. |

The research did not return an official HubSpot statement on breadcrumbs, and the "do not combine back link and breadcrumbs" wording comes from the NHS guidance built on GOV.UK, not from the GOV.UK page itself.

---

## 2. Information architecture

### 2.1 Canonical section names

One name per section, used identically in the sidebar, the page title, the first breadcrumb and the document title. "and", never "&".

| Sidebar group | Section (canonical name) | Landing | Short crumb label |
|---|---|---|---|
| — | Home | `/` | Home |
| — | Executive | `/executive` | Executive |
| Operations | Supply chain | `/supply-chain` | Supply chain |
| Operations | Catalogue | `/catalogue` | Catalogue |
| Operations | Manufacturing and QC | `/manufacturing` | Manufacturing |
| Operations | Testing | `/testing` | Testing |
| Compliance | Regulatory | `/compliance` | Regulatory |
| Compliance | Sustainability | `/sustainability` | Sustainability |
| Compliance | Documents | `/documents` | Documents |
| Commercial | Pricing | `/commercial` | Pricing |
| Commercial | Innovation | `/innovation` | Innovation |
| Commercial | Reports | `/reports` | Reports |
| Support | Complaints | `/complaints` | Complaints |
| Support | Enquiries | `/enquiries` | Enquiries |
| Admin | Administration | first permitted `/admin/*` | Administration |

IA change: Traceability stops being a sidebar item and becomes the fourth sub-page of Manufacturing and QC (`/manufacturing/traceability`; `/traceability` redirects to it, query preserved). Reason: its only onward link is the batch page, which lives in Manufacturing, so today the sidebar highlight jumps sections mid-task.

Utility pages reached from the top bar (not in the sidebar): Search, Notifications, Profile, Help, Ask Zeus history.

### 2.2 Section map

```
Sidebar item (section landing)
 └─ section sub-pages (SectionNav links, same level as the landing)
     └─ list (table)                       — filters, sort, page in the URL
         ├─ record page                    — breadcrumb, Related card
         │    └─ form page (edit/new)      — Cancel returns to origin
         └─ drawer (?id= on the list URL)  — peek at a row, links out

Home ─────────────── KPI tiles and cards deep-link into filtered lists and records
Executive ────────── same

Supply chain   /supply-chain          Overview · Orders · Shipments · Stock · Forecast
  Orders       list → /orders/:ref (page) → /orders/new (form; ?from= ?edit= ?sku=)
  Shipments    list → /shipments/:ref (page)
  Stock        list (expandable rows; ?sku= focuses one product)
  Forecast     chart page (?sku=)
Catalogue      /catalogue             By store zone · All products · Favourites · Sample requests
  Products     split view: list + /catalogue/products/:sku (record with in-page tabs)
  Samples      list → drawer ?id=
Manufacturing  /manufacturing         Overview · Audits · Batches · Traceability
  Sites        /manufacturing/sites/:id (page; reached from Overview)
  Audits       list → drawer ?id=
  Batches      list → /manufacturing/batches/:batch (page)
  Traceability search → batch page
Testing        /testing               Overview · Test matrix · Results
  Results      list → drawer ?id=
Regulatory     /compliance            Overview · Compliance matrix · EPR by country · Updates
  Regulation   /compliance/regulations/:code (page)
  Matrix       grid → drawer ?cell=
  Updates      list → drawer ?id=
Sustainability /sustainability        Overview · Product profile · Initiatives
  Initiatives  list → drawer ?id=
Documents      /documents             Overview · Browse · Alerts · Access
  Browse       list → /documents/:id (page)
Pricing        /commercial            Overview · Price list · Agreements · Savings · Price notices
  each         list → drawer (?sku= / ?id= / ?ref=)
Innovation     /innovation            (board | list | timeline are views of one page)
  Project      /innovation/:ref (page) ; /innovation/new (form)
Reports        /reports               Library → /reports/:id (page) → /reports/builder/:id (form, 3 steps)
Complaints     /complaints            list → /complaints/:ref (page) ; /complaints/new (form)
Enquiries      /enquiries             split view: list + /enquiries/:ref ; /enquiries/new (form)
Administration /admin/*               Users · Audit log · Assistant log · Settings · Reference data
  Users        list → drawer on /admin/users/:id
```

### 2.3 Record relationships (drives the Related card)

```
                 ┌────────── Document ──────────┐
                 │                              │
Regulation ── Product ── Batch ── Shipment ── Order
                 │   \      │  \                │
                 │    \   Site  Complaint ──────┘
                 │     \           │
           NPD project  Test    Enquiry (can reference any record)
                 │      result
           Sample request / Initiative / Price notice / Agreement
```

---

## 3. Navigation rules (binding for every page)

### 3.1 Global chrome

1. Sidebar. One item per section in 2.1. An item is active when the pathname equals its landing or starts with `landing + '/'`. Home is exact match. Administration is active for every `/admin/*` path. Exactly one item is active on any section page; none on utility pages, 404 and 403.
2. Sidebar labels use the canonical names in 2.1.
3. Top bar, left to right: menu button (below `lg`), search, Ask Zeus button, then right-aligned notifications, help, account menu. The top bar never changes between pages.
4. The account menu's Administration entry uses the same computed first-permitted admin path as the sidebar.
5. The logo links to Home.
6. Document title: `<page title> · <section> · Zeus 360°` for sub-pages and records, `<section> · Zeus 360°` for landings.

### 3.2 Page header (one layout)

Order, top to bottom: breadcrumb row → title row (H1 left, actions right) → status/meta line → global filters → section navigation or in-page tabs. `PageHeader` renders nothing else. Rules:

1. H1 on a landing or section sub-page = the section name. H1 on a record page = the record's reference or name (`ORD-2026-0400`, `Retail Bag 170×170`). H1 on a form = the action ("New reorder request").
2. At most one primary (blue) button per header. Record actions go right of the title. "Ask about this …" stays a text link, placed first.

### 3.3 Section navigation and tabs

There are three components. They must not be mixed.

| Component | Use | Semantics | Look |
|---|---|---|---|
| `SectionNav` | Moves between the landing and sub-pages of one section. Each item is a route. | `<nav aria-label="<Section> pages">` with links, `aria-current="page"` | Current underline strip |
| `Tabs` | Switches views of the same page or record (product detail tabs, document alerts, profile, notifications, search type). State in `?tab=`. | `role="tablist"`, buttons | Same strip, `size="sm"` when inside a card |
| `Steps` | Wizard steps of a form (report builder). | Ordered list, current step `aria-current="step"` | Numbered text steps, not an underline strip |

Rules:

1. `SectionNav` appears on the section landing and on every sub-page listed for that section in 2.2, in the same order, with the same items. It never appears on record pages, form pages or drawers. (Remove it from `SiteDetail`.)
2. `SectionNav` links carry the global filters (`market`, `category`, `wholesaler`, `range`, `from`, `to`) and nothing else. Every section must carry the same set (today compliance drops `wholesaler`/`from`/`to`, catalogue drops `range`).
3. A sub-page's own filters are restored from list memory (3.5) when the user returns to that sub-page through `SectionNav`.
4. `Segmented` controls are for a display mode of one list (board/list/timeline, by product/by market, status chips). They never navigate to another route.

### 3.4 Breadcrumbs

1. Format: `Section / Sub-page / Record`, plain text, separator ` / ` in `text-ink-400` (replace the chevron icon; design rule 5). Example: `Supply chain / Shipments / SHP-2026-0650`.
2. Every page except a section landing and a utility landing has a breadcrumb. Landings have none (the sidebar already shows where you are).
3. The first crumb is always the section landing, labelled with the short crumb label in 2.1. The last crumb is the current page and is text, not a link. All crumbs before it are links.
4. A crumb is only present if it is a real page. No unlinked middle crumbs (today `Manufacturing & QC / Sites / Site A` has a dead "Sites"; it becomes `Manufacturing / Site A`).
5. The crumb for a record is its reference or short name, truncated at 40 characters with the full name in `title`.
6. Crumbs are hierarchy only (P1). They never show the path the user took.
7. A crumb that points at a list is built with `listHref(path)` (3.5), so it returns to that list with the filters, sort and page the user last had in this browser tab.
8. Forms: `Section / List / Action` or `Section / List / Record / Action` when the form acts on a record (`Supply chain / Orders / ORD-2026-0400 / Edit draft`).
9. Below `lg` the trail collapses to one link to the parent: `‹ Shipments` (text chevron character allowed here as a direction marker; it is the only back affordance on small screens).
10. Split-view pages: `Catalogue / Products / CK-CUP-12`, `Enquiries / ENQ-2026-0118`. Favourites: `Catalogue / Favourites / CK-CUP-12`.
11. Drawers do not add a crumb. The drawer title is the record name; the page behind keeps its own breadcrumb.

### 3.5 Back behaviour and list memory

Definitions. Parent = the page the last linked crumb points to. Origin = the in-app page the user was on immediately before this one (from the navigation stack below), if any.

1. Navigation stack. `AppShell` keeps a per-tab stack in `sessionStorage` (`z360.nav`): for each history entry `{ key: location.key, path: pathname + search, title }`. `title` is what `useTitle` set for that page. PUSH appends, REPLACE updates the top, POP moves the pointer. A page opened by deep link or in a new tab has no origin.
2. List memory. Every list page (anything using `useListParams` or `useGlobalFilters`) writes its current `location.search` to `sessionStorage` under `z360.list.<pathname>` whenever it changes. `listHref('/supply-chain/orders')` returns the path plus that saved search (or the bare path if none).
3. Parent crumb click:
   - if origin path (without search) equals the parent path → `navigate(-1)`. The list comes back with its exact URL and its scroll position.
   - otherwise → `navigate(listHref(parent))`. Filters, sort and page are restored; scroll starts at the top.
4. "Back to …" link. Shown at the start of the breadcrumb row, before the trail, only when an origin exists and its path differs from the parent path and from the current path. Label: `Back to <origin title>` (for example `Back to SHP-2026-0650`, `Back to search results`, `Back to Home`). Action: `navigate(-1)`. Separated from the trail by a thin vertical rule. It is never shown together with a crumb that goes to the same place (P3). Example: Shipment → batch shows `Back to SHP-2026-0650 | Manufacturing / Batches / A26-1101`.
5. Scroll. On PUSH and REPLACE-to-a-new-pathname: scroll the window to top, unless `location.hash` is set, in which case scroll that element into view after data renders. On POP: restore the saved `scrollY` for that `location.key` (saved in `sessionStorage` on every navigation away and on `pagehide`); retry on animation frames until the document is tall enough or 2 s pass. A change of search params on the same pathname (filter, sort, page, tab, drawer) never moves the scroll, except a page change, which scrolls to the top of the table.
6. Lists keep TanStack Query data (`placeholderData: prev => prev` and a `staleTime` of at least 30 s on list queries) so the restored list renders from cache and the scroll restore lands.
7. History entries. Filter, sort, search-text and page changes replace the entry (as now). Opening a drawer and switching a `SectionNav` page push. Switching an in-page tab replaces. Closing a drawer: `navigate(-1)` if the drawer was opened in-app from this list, otherwise replace the param away. Result: Back closes a drawer; Back from a list never steps through twenty filter states.
8. The browser Back button and the in-app links must give the same result in every case above.

### 3.6 Links to records

1. Any visible reference to a record that has a page is a link to that page: order ref, shipment ref, batch code, SKU or product name, document name, complaint ref, enquiry ref, NPD ref, regulation code, site name, report title. No exceptions inside tables, drawers, timelines, alerts and assistant answers.
2. Link style: `text-blue-600`, underline on hover. A whole-row link in a table keeps the first cell styled as the link.
3. Table rows that open a page are real anchors (`<a href>` on the first cell stretched over the row, or a `<Link>` per row), so Ctrl/Cmd-click opens a new tab and keyboard users can tab to them. Rows that open a drawer are buttons.
4. Canonical URLs (use `encodeURIComponent` on every id):

| Record | URL | Opens as |
|---|---|---|
| Order | `/supply-chain/orders/:ref` | page |
| Shipment | `/supply-chain/shipments/:ref` | page |
| Product | `/catalogue/products/:sku` (`?tab=` for a tab) | split view |
| Batch | `/manufacturing/batches/:batch` | page |
| Site | `/manufacturing/sites/:id` | page |
| Audit | `/manufacturing/audits?id=` | drawer |
| Test result | `/testing/results?id=` | drawer |
| Regulation | `/compliance/regulations/:code` | page |
| Regulatory update | `/compliance/updates?id=` | drawer |
| Compliance record | `/compliance/matrix?cell=` | drawer |
| Initiative | `/sustainability/initiatives?id=` | drawer |
| Document | `/documents/:id` | page |
| Price (history) | `/commercial/prices?sku=` | drawer |
| Agreement | `/commercial/agreements?id=` | drawer |
| Saving | `/commercial/savings?id=` | drawer |
| Price notice | `/commercial/notices?ref=` | drawer |
| NPD project | `/innovation/:ref` | page |
| Sample request | `/catalogue/samples?id=` | drawer |
| Complaint | `/complaints/:ref` | page |
| Report | `/reports/:id` | page |
| Enquiry | `/enquiries/:ref` | split view |
| User | `/admin/users/:id` | drawer |

   Put these in one module (`lib/links.js`: `linkTo.order(ref)` …) and use it on client and mirror it on the server; hand-written paths are how the mismatches in 0.1 happened.
5. A link to a filtered list must only use parameters the list reads, and the list must show the applied filter as a removable chip or a "Filtered by … · Clear" line (complaints already does this). A filter that is applied but invisible is a defect.

### 3.7 Related card (cross-record links)

Component `RelatedPanel`, placed in the right rail of every record page, directly under "Details" (before History/Activity). On split-view product pages it is a card at the end of the Specifications tab and a "Related" in-page tab is not added.

Layout: card title "Related". One group per record type: group label with count in grey (`Shipments 3`), up to five rows (reference link, one line of context, status badge), then `All 12 shipments` linking to the filtered list when there are more than five. Groups with zero records are omitted; if every group is empty the card shows "No related records." No icons.

| Record page | Groups (in order) → link target → "All n" list |
|---|---|
| Order | Shipments → shipment page → `/supply-chain/shipments?order=<ref>` · Products (the order lines' SKUs, already linked in the lines table, so omit here) · Batches (batches on its shipments) → batch page · Complaints → complaint page → `/complaints?order=<ref>` · Enquiries → thread · Documents (delivery notes, CoA) → document page |
| Shipment | Orders → order page · Batches → batch page · Complaints (on its batches/orders) · Enquiries · Documents |
| Batch | Product (one row) · Site (one row) · Shipments → `/supply-chain/shipments?batch=` · Orders → `/supply-chain/orders?batch=` · Complaints → `/complaints?batch=` · Test results → drawer URL · Documents (CoA) |
| Site | Products made here → `/catalogue/products?site=` (new filter, or keep the on-page table) · Batches → `/manufacturing/batches?site=<id>` · Audits → `/manufacturing/audits?site=<id>` · Documents (certificates) |
| Product | Open orders → `/supply-chain/orders?sku=` · Shipments in transit → `/supply-chain/shipments?sku=` · Stock → `/supply-chain/stock?sku=` (one row: total cover) · Batches → `/manufacturing/batches?sku=` · Complaints → `/complaints?sku=` · Test results → `/testing/results?sku=` · Regulations → regulation page · Documents → `/documents/browse?sku=` · NPD projects · Price notices → `/commercial/notices?sku=` (commercial roles only) |
| Complaint | Product · Batch · Order · Shipment (the one that carried the batch to that market) · Linked complaints · Enquiries · Documents (8D, evidence) |
| Document | Products → product page (`All n` → `/catalogue/products?document=` or list in a drawer) · Regulations it evidences · Sites · Batches (CoA) · NPD projects · Reports. This replaces the current "Used in" card. |
| Regulation | Products in scope → `/compliance/matrix?regulation=<code>` · Evidence documents → `/documents/browse?regulation=` · Updates → `/compliance/updates?regulation=<code>` · Enquiries |
| NPD project | Products · Sample requests → `/catalogue/samples?id=` · Initiative · Saving · Documents · Complaints on the launched product (none is fine) |
| Report | Records cited in its sections are linked inline; Related shows Actions and Source documents only |
| Enquiry thread | The context record (one row, already shown) · Converted complaint · Other enquiries on the same record |

Drawers show the same card in compact form at the bottom of the drawer body (audit: site, findings' documents; test result: product, batch, document, complaint raised from it; price notice: products affected → price list filtered, agreement; agreement: document, price list; saving: initiative, NPD project; initiative: products, NPD project, saving; regulatory update: regulation, products affected, documents; compliance record: product, regulation, evidence documents; sample request: product, NPD project, enquiry).

Permission and market scope apply: a related record the user cannot open is not listed (not shown greyed out).

API: `GET /<entity>/:id` returns `related: { shipments: { total, items: [...5] }, ... }`. Several pages already carry the data (order.shipments, shipment.orders, batch shipments/orders/complaints, complaint product/batch/order); the others need the service to add it. New list filters required are listed in 5.

### 3.8 Dashboard and KPI deep links

1. Every KPI tile, chart segment, count and card heading link opens the list that the number counts, filtered so that the list's total equals the number (BUILD-CONVENTIONS: "every number … must add up to its drill-down"). If no such list exists the tile is not a link.
2. Tiles carry the page's global filters into the target.
3. A tile for a rate (OTIF 99.3%) opens the list of the denominator sorted so the failures are first, with the failure filter pre-applied when the list has one.
4. Required targets:

| Page | Tile / element | Today | Target |
|---|---|---|---|
| Home, Executive | Stock availability | `/supply-chain/stock` | `/supply-chain/stock?chip=low_watch` |
| Home, Executive | On time in full | `/supply-chain/orders?chip=delivered` | `/supply-chain/orders?chip=delivered&otif=missed` (the `otif` param exists; verify value) |
| Home, Executive | Quality acceptance | `/manufacturing` | `/manufacturing/batches?result=rejected,on_hold` |
| Home, Executive | Compliance coverage | `/compliance` | `/compliance/matrix?attention=1` |
| Home, Executive | Spend | `/commercial` | `/commercial` (no list behind it; acceptable, landing shows the breakdown) |
| Home, Executive | Packaging CO₂e | `/sustainability` | `/sustainability/products?sort=annualTonnes:desc` |
| Executive | Savings delivered | `/commercial/savings` | `/commercial/savings?status=delivered` |
| Executive | Open complaints | `/complaints` | `/complaints?view=open` |
| Executive | Open CAPA link | `/complaints?capa=open` | keep |
| Home | Alerts rows | record link | keep; "All alerts" → `/notifications?tab=alerts` |
| Home | Supply chain stage rows | `n.url` | Manufacturing → `/manufacturing/batches?result=on_hold`; In transit → `/supply-chain/shipments?status=in_transit` (add `&delayed=1` on the amber/red dot); Warehouses → `/supply-chain/stock?view=market`; Wholesalers → `/supply-chain/stock?view=market` |
| Home | My work rows | see 0.1 | fix the three wrong params |
| Supply chain overview | Six tiles | already filtered lists | keep; add tile "Delayed shipments" → `/supply-chain/shipments?delayed=1` |
| Manufacturing, Testing, Complaints overviews | `ApiKpiRow` links | partly filtered | each metric maps to a filtered list or has no link |
| Regulatory overview | KPI tiles | filtered matrix / updates / alerts | keep |
| Documents overview | KPI tiles → browse with status | keep |
| Innovation | KPI tiles → `?view=list&…` | keep |

5. A filtered list reached from a tile shows the filter visibly (3.6 rule 5) and the "Back to Home" link (3.5 rule 4 does not apply because the list is a section sub-page whose parent is the landing; the origin differs from the parent, so the link is shown).

### 3.9 Forms

1. A form is a page when it has more than six fields or more than one step (order request, complaint, enquiry, idea, report builder). Shorter create/edit forms are modals over their list (audit, batch, test, price notice, regulatory update, upload, invite) and return to the list in place.
2. Form pages have a breadcrumb (3.4 rule 8) and two exits: Cancel and submit.
3. Cancel: if the form is dirty, confirm ("Discard changes?" / "Keep editing" · "Discard"). Then `navigate(-1)` when an origin exists, else go to the parent list via `listHref`. Cancel is never hard-coded to a list.
4. Submit success: `navigate(recordUrl, { replace: true })` so Back from the new record returns to where the user started, not to an empty form. Toast: "Order ORD-2026-0401 submitted". Save-as-draft stays on the form.
5. Forms opened from a record carry it in the URL (`/complaints/new?order=ORD-…`, `/enquiries/new?shipment=SHP-…`), show it as a read-only "About" line with a link to the record, and the breadcrumb is still the form's own hierarchy; the "Back to ORD-…" link appears by rule 3.5.4.
6. Leaving a dirty form by any in-app link asks the same confirmation (`useBlocker` or a `beforeunload` plus link interception).
7. Wizard (`/reports/builder/:id?step=`): step changes push history; Back moves one step back; the first step's Back leaves to the origin.

### 3.10 Drawers or pages

Use a page when any of these is true: the record has a workflow with transitions; other sections link to it; it has child records; it needs more than one screen. Use a drawer when the user is scanning a list and needs one row's detail and then the next row. The assignment in 3.6.4 is binding.

Drawer rules: always URL-addressed on the list's route (`?id=` etc.), opened by push (3.5.7), closed by the X, Escape, click on the scrim or Back. Width 480–640 px, on the right, list visible and scrollable behind on `xl`. Title = record name; under it the status. Previous/next row buttons ("Previous", "Next", text) step through the current list page without closing. An unknown id shows "Not found" inside the drawer with a Close button; it does not blank the list. A drawer never opens another drawer; links inside a drawer navigate the page.

When Ask Zeus is docked and a drawer opens, the drawer sits to the left of the assistant panel (it does not cover it).

### 3.11 Empty, not found, no access, error

1. Record not found (API 404 on a detail route): keep the page header with the breadcrumb `Section / List / Not found`, then a card: title "Order not found", text "ORD-NOPE does not exist, or it is outside your markets.", buttons `Back to orders` (primary secondary-style, `listHref`) and `Search for "ORD-NOPE"` (→ `/search?q=`). Same pattern for every record type; in split views the message sits in the detail pane and the list stays usable (already true for enquiries and products; add the button "Clear selection").
2. Route not found: "Page not found", buttons `Go back` (only when an origin exists) and `Go to home`.
3. No access (403 route): "You don't have access to this page", the role line, buttons `Go back` (when an origin exists) and `Go to home`. Links and buttons that lead to a page the user cannot open are not rendered (today `New report` and the avatar Administration entry can lead to 403; verify each).
4. Load error: `ErrorState` with Retry inside the page header frame; the breadcrumb still renders from the route params.
5. Empty list with filters: "No orders match these filters" + `Reset filters`. Empty list without filters: one plain sentence and the create action if the user has it.
6. Every one of these states keeps the sidebar, top bar and breadcrumb, so there is always a way back and a way onward.

### 3.12 Ask Zeus panel

1. Opens from the top-bar button to the right of search. Docked on the right at `xl` and above (432 px; main content narrows, nothing is covered). Below `xl` it is an overlay sheet.
2. The panel lives in `AppShell`, so it and its conversation survive every in-app navigation (already true).
3. Links inside answers, source lists, tables and handoff cards are in-app `<Link>`s built from `lib/links.js`. Clicking one navigates the main area. At `xl` and above the panel stays open with the conversation unchanged and its scroll position kept. Below `xl` the sheet closes on navigation and the top-bar button shows a dot while a conversation is open, so one click brings it back.
4. Navigation caused by an assistant link is a normal PUSH: the navigation stack records it, so the target page shows `Back to <previous page>` and Back returns the main area while the panel still stays open.
5. The context line at the top of the composer follows the current route ("Asking about SHP-2026-0650"). Changing page does not start a new chat; it only changes the context for the next question.
6. "Ask about this …" on a record page opens the panel with that record as context; it never navigates.
7. Opening or closing the panel does not touch the URL or history. The open state persists in `localStorage` (already true).
8. `/assistant` and `/assistant/:id` (history, full page) are utility pages: no breadcrumb on `/assistant`; `/assistant/:id` shows `Ask Zeus / <conversation title>`. "Open in side panel" returns to the origin page with the panel open (or Home when there is no origin).
9. Focus: opening moves focus to the composer; closing returns focus to the top-bar button; Escape closes the panel only when focus is inside it.

---

## 4. Page-by-page table

Legend. Type: L landing, S section sub-page (list unless noted), R record page, SV split view, F form page, U utility. "Nav" = `SectionNav` items shown. "Back target" = where the parent crumb goes (always through `listHref`, rule 3.5.3); the `Back to <origin>` link is added automatically by rule 3.5.4 and is not repeated in each row.

### 4.1 Home and Executive

| Route | Type · title | Breadcrumb | Nav / tabs | Links out | Related links to add | Back target | Problems → fix |
|---|---|---|---|---|---|---|---|
| `/` | L · Home | none | none | KPI tiles, alerts, stock by market, pipeline stages, forecast, documents, regulations, tests, featured products, My work | — | — | Tiles open landings → targets in 3.8. My work params wrong (0.1). P1/P2 |
| `/executive` | L · Executive | none | in-page `?view=`, `?metric=` | KPI tiles, programme health rows → section landings, coming up rows → records, open CAPA | — | — | Tiles open landings → 3.8. Health rows may stay as landing links (they summarise a section). P2 |

### 4.2 Supply chain

| Route | Type · title | Breadcrumb | Nav / tabs | Links out | Related links to add | Back target | Problems → fix |
|---|---|---|---|---|---|---|---|
| `/supply-chain` | L · Supply chain | none | Overview · Orders · Shipments · Stock · Forecast | KPI tiles → filtered lists; low stock rows → stock `?sku=&market=`, reorder; shipments and orders rows → records | Add tile "Delayed shipments" | — | Title text → canonical. P3 |
| `/supply-chain/orders` | S · Supply chain | Supply chain / Orders | same | Row → order; row menu → reorder, shipments anchor | New filters `sku`, `batch` for Related "All n" links | Supply chain | No crumb → add. Row is `onClick` → anchor. `#shipments` not scrolled → 3.5.5. P1/P2 |
| `/supply-chain/orders/new` | F · New reorder request | Supply chain / Orders / New reorder request (with `?edit=`: … / ORD-… / Edit draft) | none | Submit → order page (replace) | "About" line when `?from=` | Orders | Cancel already `navigate(-1)`; add dirty check and no-origin fallback. P2 |
| `/supply-chain/orders/:ref` | R · ORD-… | Supply chain / Orders / ORD-… | none | Lines → product; shipments card → shipment; reorder; raise complaint; enquiry | Related: Shipments, Batches, Complaints, Enquiries, Documents (replaces the separate Shipments and Documents cards) | Orders | Crumb drops filters → `listHref`. 404 dead end → 3.11. No batches/complaints links. P1 |
| `/supply-chain/shipments` | S · Supply chain | Supply chain / Shipments | same | Row → shipment | Filters `order`, `batch`, `sku` | Supply chain | No crumb. Row anchor. P1/P2 |
| `/supply-chain/shipments/:ref` | R · SHP-… | Supply chain / Shipments / SHP-… | none | Contents → product, batch; linked orders → order | Related in right rail: Orders, Batches (distinct), Complaints, Enquiries, Documents. Move "Linked orders" out from under the 50-row table. | Shipments | Crumb drops filters. 404 dead end. Linked orders buried. No raise-complaint / enquiry actions (add `Send an enquiry` → `/enquiries/new?shipment=`). P1 |
| `/supply-chain/stock` | S · Supply chain | Supply chain / Stock | same; Segmented by product / by market | SKU → product; reorder link on low rows | Row expansion: link "Orders for this product" → orders `?sku=` | Supply chain | No crumb. `?sku=` chip works. P2 |
| `/supply-chain/forecast` | S (chart) · Supply chain | Supply chain / Forecast | same | — (verify) | Selected product name → product page; "Reorder" when cover is low | Supply chain | No crumb; no links out → add. P2 |

### 4.3 Catalogue

| Route | Type · title | Breadcrumb | Nav / tabs | Links out | Related links to add | Back target | Problems → fix |
|---|---|---|---|---|---|---|---|
| `/catalogue` | L · Catalogue | none | By store zone · All products · Favourites · Sample requests | Zone tiles → products `?zone=`; view specs | — | — | Title "Product catalogue" → canonical. P3 |
| `/catalogue/products` | SV · Catalogue | Catalogue / Products | same | List item → product | — | Catalogue | No crumb. P1 |
| `/catalogue/products/:sku` | SV record · product name | Catalogue / Products / CK-… | same `SectionNav` is hidden when a product is open on `< lg`; in-page tabs Specifications · Logistics · Pricing · Quality and testing · Compliance · Zeus Trace · Artwork and documents (`?tab=`) | Batches, complaints, regulations, documents, sites, reorder, enquiries, agreements, notices | Related card (3.7): open orders, shipments, stock, NPD projects, price notices. `?sample=1` opens the sample dialog | Products (list filters kept in the same URL) | No crumb. H1 stays "Product catalogue" while a product is shown → document title and crumb carry the product; keep H1 as section (split view). `?sample=1` ignored. Pricing-tab links unfiltered. P1/P2 |
| `/catalogue/favourites` | SV · Catalogue | Catalogue / Favourites (with `?sku=`: … / CK-…) | same | as products | as products | Catalogue | Uses `?sku=` while products uses a path segment → acceptable; links to a product from elsewhere always use `/catalogue/products/:sku`. P3 |
| `/catalogue/samples` | S · Catalogue | Catalogue / Sample requests | same | Row → drawer `?id=`; product, NPD project, enquiry | Drawer Related: product, NPD project, enquiry | Catalogue | `?ref=` links broken (0.1). Drawer open should push. P1/P2 |

### 4.4 Manufacturing and QC

| Route | Type · title | Breadcrumb | Nav / tabs | Links out | Related links to add | Back target | Problems → fix |
|---|---|---|---|---|---|---|---|
| `/manufacturing` | L · Manufacturing and QC | none | Overview · Audits · Batches · Traceability | Site rows → site; defect types → batches `?defectType=`; audits → drawer; batches → batch | — | — | Add Traceability to nav. P2 |
| `/manufacturing/sites/:id` | R · site name | Manufacturing / Site A | none | Certificates → documents; products; audits → drawer; batches | Related: Documents, Audits (`All n` → audits `?site=`), Batches (`All n` → batches `?site=`). "View all" links must carry `?site=` (verify they do) | Manufacturing | Shows section tabs with Overview selected → remove. Dead "Sites" crumb → remove. 404 dead end. P1 |
| `/manufacturing/audits` | S · Manufacturing and QC | Manufacturing / Audits | same | Row → drawer `?id=`; PDF | Drawer: site link, report document link, related complaints | Manufacturing | No crumb. Site name in rows not linked → link. P2 |
| `/manufacturing/batches` | S · Manufacturing and QC | Manufacturing / Batches | same | Row → batch | SKU cell → product | Manufacturing | No crumb. P1 |
| `/manufacturing/batches/:batch` | R · Batch A26-… | Manufacturing / Batches / A26-… | none | Product, site, shipments, orders, complaints, CoA, raise complaint | Related in right rail replaces the three bottom tables when each has ≤ 5 rows; adds Test results and Documents | Batches | Crumb drops filters. 404 dead end. When reached from a shipment there is no way back to it except browser Back → `Back to SHP-…`. P1 |
| `/manufacturing/traceability` (today `/traceability`) | S · Manufacturing and QC | Manufacturing / Traceability | same | Batches → batch; trace result nodes → order, shipment, complaint; "All batches" | Complaint refs in "Why" column → complaint page (today plain text, verify) | Manufacturing | Separate sidebar item, highlight jumps on drill-down → move under Manufacturing, redirect old path. P2 |

### 4.5 Testing

| Route | Type · title | Breadcrumb | Nav / tabs | Links out | Related links to add | Back target | Problems → fix |
|---|---|---|---|---|---|---|---|
| `/testing` | L · Testing | none | Overview · Test matrix · Results | Family rows → matrix `?family=`; recent → results `?id=`; featured report → document; request a test → enquiry form | — | — | Title → canonical. P3 |
| `/testing/matrix` | S (grid) · Testing | Testing / Test matrix | same | Cell → test drawer `?id=` | Row header (product) → product page | Testing | No crumb. P2 |
| `/testing/results` | S · Testing | Testing / Results | same | Row → drawer `?id=`; drawer actions → enquiry, complaint form | Drawer Related: product, batch, document, complaint. SKU cell → product. New filter `sku` | Testing | No crumb. Drawer has no record links. P2 |

### 4.6 Regulatory

| Route | Type · title | Breadcrumb | Nav / tabs | Links out | Related links to add | Back target | Problems → fix |
|---|---|---|---|---|---|---|---|
| `/compliance` | L · Regulatory | none | Overview · Compliance matrix · EPR by country · Updates | Regulation cards → matrix `?regulation=`, regulation page; updates → drawer; expiring docs → document | — | — | Title "Regulatory & Compliance" → canonical; drop the description line (rule 4). P3 |
| `/compliance/regulations/:code` | R · code — name | Regulatory / PPWR | none | Evidence documents; search; enquiry | Related: Products in scope, Documents, Updates, Enquiries | Regulatory | Enquiry link sends wrong params (0.1). 404: header renders but body is bare "Not found" → 3.11. P1 |
| `/compliance/matrix` | S (grid) · Regulatory | Regulatory / Compliance matrix | same | Cell → record drawer `?cell=` | Drawer: product link, regulation link, evidence document links. Row header → product; column header → regulation | Regulatory | No crumb. Drawer enquiry link wrong params (0.1). P1/P2 |
| `/compliance/epr` | S · Regulatory | Regulatory / EPR by country | same; `?period=` | — (verify) | Country row → `/documents/browse?category=<epr>&market=` ; scheme document links | Regulatory | No crumb; no links out. P2 |
| `/compliance/updates` | S · Regulatory | Regulatory / Updates | same | Row → drawer `?id=`; affected products → product | Drawer: regulation link, documents | Regulatory | No crumb. `?update=` link broken (0.1). P1/P2 |

### 4.7 Sustainability

| Route | Type · title | Breadcrumb | Nav / tabs | Links out | Related links to add | Back target | Problems → fix |
|---|---|---|---|---|---|---|---|
| `/sustainability` | L · Sustainability | none | Overview · Product profile · Initiatives | KPI → PPWR regulation, products, initiatives, EPR; initiative rows → drawer; product rows → product; certificates → documents; reports | — | — | Sidebar says "Sustainability & PPWR" → canonical. P3 |
| `/sustainability/products` | S · Sustainability | Sustainability / Product profile | same | Row → product page | Link should open the product on `?tab=compliance` | Sustainability | No crumb. Row leaves the section with no way back but browser Back → `Back to Product profile` by 3.5.4. P1 |
| `/sustainability/initiatives` | S · Sustainability | Sustainability / Initiatives | same | Row → drawer `?id=`; NPD project; products | Drawer: saving link (`/commercial/savings?id=`) | Sustainability | No crumb. P2 |

### 4.8 Documents

| Route | Type · title | Breadcrumb | Nav / tabs | Links out | Related links to add | Back target | Problems → fix |
|---|---|---|---|---|---|---|---|
| `/documents` | L · Documents | none | Overview · Browse · Alerts · Access (Access only with permission) | KPI → browse with status; categories → browse; updates → regulatory update; key documents by product → browse `?sku=`, document | — | — | Sub-pages are reached by header buttons, not a nav strip → add `SectionNav`. `?update=` link broken. Title "Document centre" → canonical. P1/P2 |
| `/documents/browse` | S · Documents | Documents / Browse | same; view table/grid | Row → document | Product chip in rows → product | Documents | Has crumb; H1 "Documents" ok. Add nav strip. P2 |
| `/documents/alerts` | S · Documents | Documents / Alerts | same; in-page tabs `?tab=` | Rows → document | — | Documents | H1 "Document alerts" → "Documents" with nav strip. P3 |
| `/documents/access` | S · Documents | Documents / Access | same; `?category=`, `?doc=` | Document link | — | Documents | as above. P3 |
| `/documents/:id` | R · document name | Documents / Browse / name | none | Products, used-in links, versions, download | Related replaces "Used in": Products, Regulations, Sites, Batches, NPD projects, Reports | Browse (with saved filters) | Middle crumb is the category (`/documents/browse?category=`), which discards the user's filters → middle crumb becomes Browse via `listHref`; show the category as a link in Properties. "Products: All products" not linked. P1/P2 |

### 4.9 Pricing

| Route | Type · title | Breadcrumb | Nav / tabs | Links out | Related links to add | Back target | Problems → fix |
|---|---|---|---|---|---|---|---|
| `/commercial` | L · Pricing | none | Overview · Price list · Agreements · Savings · Price notices | Tiles → sub-pages; top products → prices `?sku=`; agreements `?id=`; notices `?ref=` | — | — | Title "Pricing & commercial" → canonical (keep the Confidential chip). P3 |
| `/commercial/prices` | S · Pricing | Pricing / Price list | same | Row → history drawer `?sku=`; drawer → notices | Drawer: product page link, agreement link | Pricing | No crumb. Product name in rows not linked to product (the row opens the drawer; put the product link in the drawer header). P2 |
| `/commercial/agreements` | S · Pricing | Pricing / Agreements | same | Row → drawer `?id=` | Drawer: agreement document → document page; "Prices under this agreement" → price list filtered | Pricing | No crumb; drawer has no links. P2 |
| `/commercial/savings` | S · Pricing | Pricing / Savings | same | Row → drawer `?id=`; initiative; NPD project | — | Pricing | No crumb. P2 |
| `/commercial/notices` | S · Pricing | Pricing / Price notices | same | Row → drawer `?ref=` | Drawer: affected products → product page and price list `?sku=`; enquiry raised from a query → thread. New filter `sku` | Pricing | No crumb. Unknown `?ref=` → drawer "Not found" state (API 404 confirmed; verify what renders). P2 |

### 4.10 Innovation

| Route | Type · title | Breadcrumb | Nav / tabs | Links out | Related links to add | Back target | Problems → fix |
|---|---|---|---|---|---|---|---|
| `/innovation` | L · Innovation | none | Segmented board / list / timeline (`?view=`) | Cards and rows → project; KPI tiles → list views; submit an idea | — | — | Title → canonical. P3 |
| `/innovation/new` | F · Submit an idea | Innovation / Submit an idea | none | Submit → project (replace) | — | Innovation | Cancel hard-coded → 3.9.3. P2 |
| `/innovation/:ref` | R · project title | Innovation / NPD-… | none | Products, documents, evidence, samples, launched product | Related: Products, Sample requests, Initiative, Saving, Documents | Innovation (with `?view=` and filters via `listHref`) | Crumb drops view and filters. Samples link wrong param; `?sample=1` ignored (0.1). 404 dead end. P1 |

### 4.11 Reports

| Route | Type · title | Breadcrumb | Nav / tabs | Links out | Related links to add | Back target | Problems → fix |
|---|---|---|---|---|---|---|---|
| `/reports` | L · Reports | none | none | Rows → viewer or builder; QBR schedule → pack; actions → report; new report | — | — | "New report" shown only with `reports.build` (verify). Title → canonical. P3 |
| `/reports/builder` | F · New report | Reports / New report | Steps 1–3 (`?step=`) | Save → `/reports/builder/:id`; publish → viewer | — | Reports | Steps rendered as tabs → `Steps`. 403 for users without permission shows only "Go to home" → 3.11.3. P2 |
| `/reports/builder/:id` | F · report title | Reports / title / Edit | Steps | View link | — | Reports | Crumb lacks the "Edit" level and a link to the viewer when published → add. P2 |
| `/reports/:id` | R · report title | Reports / title | none; in-page section anchors | Edit; section links to documents, NPD | Related: Actions, Source documents | Reports | 404 renders bare error with no header → 3.11. `?print=1` fine. P1 |

### 4.12 Complaints and Enquiries

| Route | Type · title | Breadcrumb | Nav / tabs | Links out | Related links to add | Back target | Problems → fix |
|---|---|---|---|---|---|---|---|
| `/complaints` | L (list) · Complaints | none | in-page views Open · Awaiting my action · Mine · Closed · All (`?view=`) | Row → complaint; KPI tiles filter the list; raise a complaint | New filters `sku`, `batch`, `order` with visible chip | — | `?ball=` ignored (0.1). Product cell not linked → link SKU. P1/P2 |
| `/complaints/new` | F · Raise a complaint | Complaints / Raise a complaint | none | Submit → complaint (replace) | "About" line for `?order=`, `?batch=`, `?sku=`, `?test=` | Complaints | Cancel hard-coded to `/complaints` even when opened from an order or batch → 3.9.3. P1 |
| `/complaints/:ref` | R · CMP-… · title | Complaints / CMP-… | none | Product, batch, order, linked complaints | Related: adds Shipment, Enquiries, Documents | Complaints (with view and filters) | Crumb drops filters. 404 dead end. P1 |
| `/enquiries` | SV · Enquiries | none | list chips Open · Awaiting me · Resolved · All | Thread list; ask box → new enquiry | — | — | `?status=awaiting_zeus` link (0.1). P2 |
| `/enquiries/new` | F · New enquiry | Enquiries / New enquiry | none | Submit → thread (replace) | "About" line with link to the context record | Enquiries | Cancel hard-coded → 3.9.3. P1 |
| `/enquiries/:ref` | SV record · Enquiries | Enquiries / ENQ-… | none | Context record link; converted complaint | Related: other enquiries on the same record | Enquiries (list params kept in URL) | No crumb. Unknown ref shows "Not found" in the pane, list usable (good) → add "Clear selection". P2 |

### 4.13 Utility and administration

| Route | Type · title | Breadcrumb | Nav / tabs | Links out | Related links to add | Back target | Problems → fix |
|---|---|---|---|---|---|---|---|
| `/search` | U · Search | none | in-page tabs by type (`?type=`) | Results → records; "View all" per type | — | — | Results reached from search get `Back to search results` by 3.5.4 (title of the search page = "Search: cup"). P1 (comes with the back mechanism) |
| `/notifications` | U · Notifications | none | in-page tabs For me · Programme alerts | Rows → record links; settings → `/profile?tab=notifications` | — | — | Rows with no `link` are not clickable; make that visible (no hover state). P3 |
| `/profile` | U · Profile | none | in-page tabs (`?tab=`) | Account deletion → enquiry form | — | — | — |
| `/help` | U · Help | none | none | New enquiry; guides; contacts | Guides should link to the page they describe ("Open the compliance matrix") | — | P3 |
| `/assistant` | U · Ask Zeus | none | conversation list + thread | Open in side panel; answer links | — | — | No top-bar Ask Zeus button on this page (correct). |
| `/assistant/:id` | U · Ask Zeus | Ask Zeus / conversation title | same | same | — | `/assistant` | Add crumb. P3 |
| `/admin/users` | S · Administration | Administration / Users | Users · Audit log · Assistant log · Settings · Reference data (by permission) | Row → `/admin/users/:id` drawer; invite | — | — | Sidebar highlight only works here → 3.1.1. P1 |
| `/admin/users/:id` | drawer on list · Administration | Administration / Users | same | Close → list with search kept | Drawer: "Activity in audit log" → `/admin/audit-log?user=<id>` | Users | Good pattern (URL drawer, list params kept). Uses a path segment while other drawers use `?id=` → leave. |
| `/admin/audit-log` | S · Administration | Administration / Audit log | same | Row entity link → record | User cell → `/admin/users/:id` | — | Sidebar not highlighted. P1 |
| `/admin/assistant-log` | S · Administration | Administration / Assistant log | same | `?id=` drawer; conversation | User → user drawer | — | Sidebar not highlighted. P1 |
| `/admin/settings` | S (form) · Administration | Administration / Settings | same; in-page `?section=` | — | — | — | Sidebar not highlighted. Unsaved-changes guard (3.9.6). P1/P3 |
| `/admin/reference` | S · Administration | Administration / Reference data | same; in-page `?table=` | — | — | — | Sidebar not highlighted. P1 |
| `*` | 404 | none | none | Go back · Go to home | — | origin | Only "Go to home" today → 3.11.2. P1 |
| 403 | No access | none | none | Go back · Go to home | — | origin | → 3.11.3. P2 |
| `/login`, `/forgot-password`, `/reset-password/:token`, `/accept-invite/:token` | auth | none | none | Each links to the others where relevant; after login go to `?next=` | — | `/login` | `?next=` is honoured by `RequireAuth` (keep). Forgot/reset must link back to sign in (verify). P3 |

---

## 5. Implementation change list (work top-down)

### P1 — fixes the reported problem

1. `client/src/lib/nav.js` (new). Exports:
   - `NavTracker` logic / `useNavStack()` — the sessionStorage stack of rule 3.5.1 (needs `useLocation`, `useNavigationType`).
   - `useOrigin()` → `{ path, title } | null`.
   - `rememberList(pathname, search)` and `listHref(path)` — rule 3.5.2.
   - `useScrollMemory()` — rule 3.5.5 (set `history.scrollRestoration = 'manual'`).
   - `useReturnTo(fallbackPath)` → function used by Cancel and by not-found buttons: `navigate(-1)` when an origin exists, else `navigate(listHref(fallbackPath))`.
2. `client/src/components/layout/AppShell.jsx`.
   - Mount the nav stack and scroll memory once in `Shell`.
   - Sidebar: replace `NavLink` default matching with an explicit `match` prefix per item; Administration `match: '/admin'`; remove the Traceability item; rename labels to 2.1.
   - `AvatarMenu`: use the computed `adminTo`.
3. `client/src/lib/hooks.js`.
   - `useTitle` also reports the title to the nav stack.
   - `useListParams` and `useGlobalFilters` call `rememberList` on change.
   - `useParam(name, fallback, { push })`: drawers pass `push: true`; add `useDrawerParam(name)` that opens with push and closes with `navigate(-1)` or replace (rule 3.5.7).
4. `client/src/components/ui/Page.jsx`.
   - `PageHeader` new props: `section` (key into the section table), `trail` (array of `{ label, to }` after the section crumb), `nav` (the `SectionNav` element), `tabs` (in-page), `back` (override, rarely needed). It builds the first crumb itself, resolves list crumbs through `listHref`, applies rule 3.5.3 on click and renders `Back to <origin>` by rule 3.5.4. Keep `crumbs` working during migration.
   - `Breadcrumbs`: text ` / ` separator, last item `aria-current="page"`, collapse to parent link below `lg`.
   - New `SectionNav` component (rule 3.3).
   - New `RecordNotFound({ section, list, noun, id })` and use it from `Async` when `error.status` is 403/404 and the caller passes `notFound` props.
5. `client/src/lib/sections.js` (new). The table in 2.1 plus each section's sub-pages; consumed by the sidebar, `SectionNav`, `PageHeader` and document titles. Section headers (`components/supply/common.jsx` `SupplyHeader`, `quality/common.jsx` `MfgTabs`/`TestTabs`, `compliance/Section.jsx`, `commercial/Section.jsx`, `sustainability/parts.jsx`, `catalogue/shared.jsx` `CatalogueTabs`, `platform/common.jsx` `AdminTabs`) become thin wrappers that pass `section` and the active sub-page; all carry the same global-filter keys.
6. Record pages — pass `section`/`trail`, add the not-found state, remove hand-built crumbs:
   `pages/supply/OrderDetail.jsx`, `pages/supply/ShipmentDetail.jsx`, `pages/manufacturing/BatchDetail.jsx`, `pages/manufacturing/SiteDetail.jsx` (also remove `tabs={<MfgTabs …/>}` and the "Sites" crumb), `pages/complaints/Detail.jsx`, `pages/innovation/Detail.jsx`, `pages/compliance/Regulation.jsx`, `pages/documents/Detail.jsx` (middle crumb = Browse), `pages/reports/Viewer.jsx`, `pages/catalogue/Products.jsx` (crumb for the selected product), `pages/enquiries/Threads.jsx`.
7. Sub-pages — add the breadcrumb through the section header wrappers (no per-page work once item 5 is done): all S rows in section 4.
8. Broken parameters (0.1): `pages/documents/Overview.jsx:77`, `pages/innovation/Detail.jsx:225, 229`, `components/compliance/RecordDrawer.jsx:22`, `pages/compliance/Regulation.jsx:62`, `pages/catalogue/Products.jsx` (read `sample=1`), `server/src/services/supply/home.js` (three My work URLs), `components/catalogue/ProductDetail.jsx:244, 257`.
9. Forms: `pages/complaints/New.jsx:193`, `pages/enquiries/New.jsx:114`, `pages/innovation/New.jsx:105`, `pages/supply/OrderNew.jsx:155` use `useReturnTo`; all four navigate with `{ replace: true }` after submit.
10. `pages/system/System.jsx`: `NotFound` and `Forbidden` get `Go back` when an origin exists.

### P2 — cross-linking and deep links

11. `client/src/components/ui/RelatedPanel.jsx` (new, exported from `components/ui/index.js`): props `groups: [{ key, label, total, items: [{ to, title, sub, status }], allTo }]`, `compact` for drawers.
12. Server: add `related` to `GET /orders/:ref`, `/shipments/:ref`, `/batches/:batch`, `/sites/:id`, `/products/:sku`, `/complaints/:ref`, `/documents/:id`, `/regulations/:code`, `/npd/:ref`, and to the drawer endpoints (audits, tests, price notices, agreements, savings, initiatives, updates, samples). SQL in `server/src/services/<module>/related.js`; apply market scope and commercial stripping.
13. Server + client list filters for the "All n" links: orders `sku`, `batch`; shipments `order`, `batch`, `sku`; complaints `sku`, `batch`, `order`; test results `sku`; audits `site`; price notices `sku`; documents `regulation`. Each list shows the filter as a removable chip.
14. Use `RelatedPanel` on the pages in item 6 and in the drawers: `components/commercial/NoticeDrawer.jsx`, `PriceHistoryDrawer.jsx`, `pages/commercial/Agreements.jsx`, `Savings.jsx`, `components/compliance/RecordDrawer.jsx`, `pages/compliance/Updates.jsx` (drawer), `components/quality/testing.jsx` (test drawer), `pages/manufacturing/Audits.jsx` (drawer), `pages/sustainability/Initiatives.jsx`, `pages/catalogue/Samples.jsx`.
15. `client/src/lib/links.js` (new) and `server/src/lib/links.js` (new; shared files, agree with the owner): canonical URL builders of 3.6.4; replace hand-written record paths.
16. `client/src/components/ui/DataTable.jsx`: `rowTo` renders an anchor (stretched link in the first cell); `onRow` rows are focusable buttons. Add `aria-current` for `selectedKey`.
17. KPI targets (3.8): `pages/home/Home.jsx` `TILES`, `pages/executive/Executive.jsx` `TILE`, `server/src/services/supply/home.js` pipeline `url`s, `pages/supply/Overview.jsx` (add delayed tile), `pages/manufacturing/Overview.jsx`, `pages/testing/Overview.jsx` `links` maps.
18. Traceability move: `routes.js` add `/manufacturing/traceability` and a redirect route for `/traceability`; `pages/manufacturing/Traceability.jsx` uses the manufacturing header; server links that point to `/traceability` (grep).
19. `components/ui/core.jsx` `Tabs`: buttons only (remove the `to` branch once `SectionNav` is in use). `pages/reports/Builder.jsx`: `Steps` instead of `Tabs`.
20. Drawers push history: every `useParam('id' | 'ref' | 'sku' | 'cell' | 'doc')` drawer switches to `useDrawerParam`. Add Previous/Next to `Drawer` in `components/ui/Overlay.jsx`. Drawer not-found state.
21. Unlinked references: audits site cell, complaints list product cell, traceability "Why" complaint refs, testing SKU cells, document Properties products, matrix row and column headers, price drawer product.
22. `pages/documents/Overview.jsx`, `Alerts.jsx`, `Access.jsx`, `Browse.jsx`: shared Documents header with `SectionNav`.

### P3 — consistency

23. Canonical names everywhere (2.1): sidebar labels, H1s, crumbs, document titles. Remove the compliance header's default description.
24. Dirty-form guard (3.9.6) on the four form pages, report builder and admin settings.
25. Ask Zeus: below-`xl` close-on-navigate and button dot; drawer offset when docked; `/assistant/:id` crumb (`components/assistant/Panel.jsx`, `pages/assistant/Assistant.jsx`, `components/ui/Overlay.jsx`).
26. Help guides link to the pages they describe; notification rows without a link lose the hover state.
27. Add a lint check (script in `client/`): fail when a string literal matching `/^\/(supply-chain|catalogue|manufacturing|…)\//` appears outside `lib/links.js`, `lib/sections.js` and `routes.js`.

---

## 6. Acceptance checks

Run as clara.kelly@circlek.example unless stated. "Back" means the browser Back button; "crumb" means clicking the named breadcrumb. Each path must work with the Ask Zeus panel closed and docked.

1. Supply chain → tile "Delayed shipments" → shipments list shows the Delayed filter chip → scroll down, open a shipment → open a batch from Contents → page shows `Back to SHP-…` and `Manufacturing / Batches / <batch>` → Back → Back → lands on the delayed shipments list at the same scroll position, filter still applied.
2. Orders list: set market Ireland, status chip Delivered, sort by date, go to page 2 → open an order → click crumb `Orders` → same filters, sort and page 2, same scroll.
3. Same as 2, but open the order in a new tab (Ctrl-click the row) → in the new tab click crumb `Orders` → list opens with the filters last used in that tab's session, or the default list if none; no error, no `Back to` link shown.
4. Open `/supply-chain/orders/ORD-NOPE` directly → header shows `Supply chain / Orders / Not found`, message names the reference, `Back to orders` and `Search for "ORD-NOPE"` both work. Repeat for shipment, batch, site, complaint, NPD project, regulation, report, document, enquiry.
5. Home → KPI "Compliance coverage" → compliance matrix with "Only items needing attention" ticked; the number of flagged cells matches the gap the tile implies → `Back to Home` returns to Home with the same global filters.
6. Home → KPI "Stock availability" → stock list with "Low and watch only" on → expand a row → SKU link → product page shows `Back to Stock` → click it → stock list, same row expanded state not required, same filters and scroll.
7. Order page → Related → a shipment → Related → the same order is listed → click it → Back twice returns to the first order view. Sidebar highlight stays on Supply chain throughout.
8. Order page → Raise complaint → form shows "About ORD-…" → Cancel → returns to the order (not the complaints list). Repeat: submit → complaint page; Back → the order, not the form.
9. Batch page → Raise complaint → submit → complaint page lists the batch, product, order and shipment under Related; each link opens the record; each of those records lists the complaint under Related.
10. Product page (Catalogue / Products / CK-CUP-12) → Related shows open orders, shipments, batches, complaints, documents → `All n complaints` opens the complaints list with a visible product chip → clearing the chip shows all complaints.
11. Catalogue: filter by zone and material → select a product → switch in-page tab to Compliance → Back leaves the product page in one step (tabs do not add history) and the list filters are intact.
12. Every section sub-page (all S rows in section 4): the breadcrumb is `Section / Sub-page`, the section crumb goes to the landing, the `SectionNav` shows the same items in the same order as on the landing, exactly one item is current.
13. Manufacturing → Site A: no section nav strip, crumb `Manufacturing / Site A`, "View all" under Batches opens the batches list filtered to Site A with a chip.
14. Manufacturing → Traceability → trace a shipment ref → open a batch → sidebar highlight stays on Manufacturing and QC; `/traceability?q=A26-1108` redirects to `/manufacturing/traceability?q=A26-1108`.
15. Price notices: click a row → drawer opens and the URL has `?ref=` → Back closes the drawer and stays on the list → reopen, click a product in the drawer → product page shows `Back to Price notices` → Back reopens the list with the drawer open.
16. `/commercial/notices?ref=does-not-exist` → drawer shows "Not found" with Close; the list is still usable.
17. Documents overview → regulatory update row → Updates page opens with that update's drawer open. Innovation project → sample request link → Sample requests with that request's drawer open. Innovation project → "Request sample" → product page with the sample dialog open.
18. Compliance matrix → cell → drawer → "Send an enquiry" → enquiry form has the product as context → Cancel returns to the matrix with the drawer open.
19. Global search "cup" → Enter → open a document result → page shows `Back to search results` and `Documents / Browse / <name>` → `Back to search results` returns to the results with the same type tab and scroll.
20. Notification bell → click a notification about a complaint → complaint page → crumb `Complaints` → complaints list (default view) → sidebar shows Complaints active.
21. As conor.walsh@zeus.example: sidebar Administration and avatar menu Administration open the same page, with no 403; on every `/admin/*` page the Administration sidebar item is highlighted and the breadcrumb is `Administration / <tab>`.
22. Admin users: search "kelly", open a user (drawer, URL `/admin/users/:id?q=kelly`) → close → list still filtered → open again → Back closes the drawer.
23. Ask Zeus docked: ask "Show delayed shipments" → click a shipment link in the answer → main area shows the shipment, panel still open with the conversation and its scroll position, context line reads "Asking about SHP-…" → Back returns the main area to the previous page, panel still open.
24. Ask Zeus on a 1280 px wide window (overlay): click a link in an answer → sheet closes, page navigates, top-bar button shows the open-conversation dot → click it → same conversation.
25. With Ask Zeus docked, open a drawer on Price notices → the drawer is fully visible to the left of the panel; closing either does not close the other.
26. New enquiry from the Help page: type in the form → click a sidebar item → "Discard changes?" appears → Keep editing stays; Discard navigates.
27. Report builder: step 1 → Next → step 2 → Back returns to step 1 with the fields kept → Back again leaves to the Reports library.
28. Long list scroll: open Batches, scroll to the bottom, open the last batch → the batch page starts at the top → Back → the list is at the bottom again within 2 s.
29. Open `/supply-chain/orders/<ref>#shipments` from the orders row menu → the page scrolls to the Shipments group in Related.
30. Keyboard: on the orders list, Tab reaches each row link; Enter opens the order; Ctrl-Enter (or middle-click) opens it in a new tab. Screen reader announces "Breadcrumb" navigation and "Supply chain pages" navigation separately.
31. At 390 px width: order page shows a single `‹ Orders` link above the title; tapping it returns to the filtered list; enquiries and catalogue split views show the list first and the record with a `‹ Enquiries` / `‹ Products` link.
32. Grep check: no section landing has a breadcrumb; every other route in `routes.js` renders one (automate by visiting each route in the headless script and asserting `nav[aria-label="Breadcrumb"]` exists).
