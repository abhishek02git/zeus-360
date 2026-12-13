# Zeus 360 — Build conventions (read before writing code)

Sources of truth, in order: `docs/BUILD-AND-DATA-PLAN.md` (wins where it differs), `docs/ZEUS-360-SPEC.md`, this file.

## Run
- `npm run seed` (in `server/`) rebuilds the DB deterministically. Password for all demo users: `Zeus360-Demo!`.
- API: `node --disable-warning=ExperimentalWarning src/index.js` in `server/` → http://localhost:4360/api/v1 (may already be running; it does not auto-reload — restart your own copy on another port with `PORT=43xx` if you need to test changes).
- Client: `npx vite` in `client/` → http://localhost:5360 (proxies /api to 4360). `npx vite build` must succeed.
- Login for API tests: `POST /api/v1/auth/login {email,password}` → `accessToken`; send `Authorization: Bearer …`.

## Server (Node 24, ESM, Express, node:sqlite)
- Schema: `server/migrations/001_init.sql` (spec §6.1 verbatim, +audit = `created_at, updated_at`, +ext = `source, external_id, synced_at`) and `002_indexes_search.sql`. **Do not edit existing migrations.** If you truly need a column/table, add `server/migrations/0NN_<module>.sql` (use your module number: 010 catalogue, 020 supply, 030 quality, 040 compliance, 050 documents, 060 enquiries/admin, 090 seed) and say so in your report.
- DB helpers `server/src/db.js`: `all/get/run(sql, ...params)`, `insert(table, obj) → id`, `update(table, id, obj)`, `tx(fn)`, `nowIso()`, `nextRef(prefix, year)`.
- HTTP helpers `server/src/lib/http.js`: `h(asyncHandler)`, `parse(zodSchema, data)`, errors `badRequest/forbidden/notFound/conflict/ruleViolation`, `paging(query)`, `sortClause(query, allowList, fallback)`, `list(items,total,pg)`, `sendExport(res, format, filename, columns, rows)`, `money(minor)`, `today()` (portal as-at date, 2026-12-15 in seed), `dateRange(query)` (global range → months/days + prior-year), `addDays/addMonths/daysBetween`, `camel(row)`, `json(text)`.
- Scope `server/src/lib/scope.js`: `marketFilter(req)`, `marketSql(req, 'col')` → `{sql, params}`, `assertMarket(req, code)`, `seesCommercial(req)`, `stripCommercial(req, obj, keys)`. **Every query with a market dimension must apply market scope.** Commercial fields (prices, spend, savings €, agreements) are omitted for users without `commercial.view`.
- Activity `server/src/lib/activity.js`: `audit(req, action, entity, id, summary, before, after)`, `event(entity, id, {from,to,comment,userId})`, `eventsFor(entity,id)`, `notify(userIds | {roles, org, market}, {type, group, priority, title, detail, link, entity, entityId, dedupeKey})`, `raiseAlert/resolveAlert`.
- Auth `server/src/auth/auth.js`: `requirePermission('perm' | 'section.x', …)`. Permission keys in `server/src/auth/permissions.js` (spec §1.7). `can(user, perm)`.
- Files `server/src/lib/files.js`: `storeBuffer(buf) → {file_path, sha256, size}`, `sendStored(res, {file_path,file_name,mime}, inline)`.
- Compliance `server/src/lib/compliance.js`: `computeChecks`, `recomputeProductChecks(productId?)`, `complianceCoverage()`. Product checks are derived from approved documents — call `recomputeProductChecks(pid)` after any document approval/expiry change.
- Routers: one or more files in `server/src/routes/<name>.js`, each `export const mountPath = '/x'` and `export default router`. They are auto-mounted under `/api/v1` after authentication. Put SQL in `server/src/services/<module>/*.js`, not in routes (spec INT-001).
- API shape (spec §6.5.1): camelCase JSON; lists `{items,total,page,pageSize,meta:{asAt}}`; money `{amount,currency}`; workflow `POST /x/:id/transitions {to, comment, …}` returning the object with `allowedTransitions`; `?format=csv|xlsx` on lists.
- Status codes: use the state names of spec §5 for each workflow (snake_case).
- Never invent data in routes. All demo data comes from the seed.

## Client (React 18, Vite, Tailwind 3 with spec tokens, TanStack Query, Recharts, lucide-react)
- Import UI from `@/components/ui` (core, KpiTile/KpiRow/ShortcutTile, DataTable, Modal/Drawer/ConfirmDialog/useToast/Menu, PageHeader/GlobalFilters/useFilters/Grid/Col/Breadcrumbs, Timeline/Stepper/Pipeline/DocRow/DocTile/FileTypeIcon/ThreadMessage, ProductArt, charts: ChartFrame/ComboChart/SimpleBar/TrendLine/Donut/ProgressRing/StatusBar/LegendKey/C).
- Hooks `@/lib/hooks.js`: `useApi(key, path, query)`, `useReference()`, `useGlobalFilters(keys)` (alias `useFilters`), `useParam(name, fallback)`, `useListParams(defaults)`, `useTitle`.
- API `@/lib/api.js`: `api(path, {method, body, query})`, `download(path, query)`, `openInline(path)`. Auth `@/lib/auth.jsx`: `useAuth()` → `{user, can}`.
- Format `@/lib/format.js`: `num, pct, signed, money, date, dateTime, month, monthYear, ago, bytes`. Status colours only via `StatusBadge` / `statusStyle` (`@/lib/statusStyles.js`).
- Colours: **only Tailwind tokens** (`bg-navy-900`, `text-ink-700`, `bg-success-bg` …). No hex in components except chart colours from `C` in charts. Circle K red only in product art.
- Layout: every page starts with `<PageHeader icon title description filters actions tabs crumbs>`; content in `<Grid><Col span={4}>…</Col></Grid>` cards; sub-pages get a `Tabs` strip with `to` links; empty/loading/error via `Async`, `EmptyState`, `ErrorState`; "To confirm" via `<TC value>`; demo footnote `<SeedNote />` at the bottom of each section root.
- Every filter, tab, sort, page and open drawer lives in the URL (spec NAV-001).
- Pages are files in `client/src/pages/<area>/<Page>.jsx` already routed in `client/src/routes.js`. Replace the placeholders you own. Module-private components go in `client/src/components/<area>/`.
- **Do not edit shared files** (`components/ui/*`, `components/layout/*`, `lib/*`, `routes.js`, `App.jsx`, `server/src/lib/*`, `server/src/auth/*`, `server/src/db.js`, `server/seed/world.js`, `server/seed/reference.js`). If you need a change there, describe it in your final report instead.

## Quality bar
Professional, Zeus-themed, dense-but-calm (deck slides). Match the deck for the five mocked screens. Every number on screen must come from the API and add up to its drill-down. Keyboard accessible, labelled controls, real tables.

## Design rules v2 — no AI slop (user directive, overrides the deck and any earlier rule)
The user rejected both the deck look and "AI slop". The UI must look like a serious, modern B2B tool (Linear, Stripe, Vercel dashboards), not a template.
1. **No decorative icons.** Icons only in the left nav, inside buttons, and for file types / status dots. Never on KPI cards, section headers, list rows, category lists, page headers, empty states or tiles.
2. **No icon tiles, no coloured icon circles, no "Quick access" grids of pictograms.** Use plain text tabs, a segmented control, a select, or a simple text list.
3. **Colour has meaning or it is not there.** Neutral (ink/line/canvas) by default; blue-600 only for primary actions, links and the selected state; status colours only on status badges. No gradients, tints, coloured bands or coloured borders for decoration.
4. **Copy is short and plain.** Sentence case everywhere ("Document centre", "Approved and current"). No page descriptions unless they add information. No marketing lines, no "Welcome back!", no exclamation marks, no emoji, no filler such as "All your … in one place".
5. **No fake affordances.** Every control does something; no decorative chevrons, keyboard hints, or "View all" links that go nowhere.
6. **Fewer numbers, not more.** Counts in plain grey text (e.g. `Specifications  87`), not pills. One delta per KPI. Don't show the same figure twice on a page.
7. **Density and alignment over ornament.** Tables for lists of records; cards only to group related content; consistent 20 px gutters; right-aligned tabular numbers.
