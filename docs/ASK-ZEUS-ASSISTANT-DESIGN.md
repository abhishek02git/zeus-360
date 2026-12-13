# Ask Zeus assistant — design spec

Status: design, ready to build. Implements ENQ-021 and roadmap phase "3 — Ask Zeus assistant" of `docs/ZEUS-360-SPEC.md`.
Binding rules: `docs/BUILD-CONVENTIONS.md`, including "Design rules v2 — no AI slop". Where this spec and those rules differ, the rules win.
All figures, references and names in examples and wireframes are illustrative. On screen, every value comes from the API.

Requirement IDs in this document use the prefix `AST-`.

---

## 1. Purpose and principles

Ask Zeus answers questions about Circle K's packaging programme from data already in the portal, on any page, and hands the question to a person at Zeus when it cannot.

| ID | Principle |
|---|---|
| AST-001 | **Portal data only.** An answer is built from portal records the asking user may open. Market scope applies to every lookup. Prices, spend, savings and agreements are used only for users with `commercial.view`. |
| AST-002 | **No source, no answer.** Every answer lists at least one source record with a link. If the engine returns no source, the UI shows the "no answer" state, never the text. |
| AST-003 | **A person is always one step away.** "Talk to a person" is visible under every answer and in every failure state. It creates an enquiry with the conversation attached. |
| AST-004 | **Honest about what it is.** One fixed line says answers are automated, come from portal data and can be wrong. No claims of intelligence, no "AI-powered", no sparkle or wand icons, no gradients, no avatar, no persona, no typing-dots animation. |
| AST-005 | **One UI, two engines.** The answer engine is Claude with tools over portal data when an API key is configured, otherwise a built-in engine that recognises common questions. The client cannot tell which one answered and never shows it. Both emit the same event stream (section 7). |
| AST-006 | **Reviewable.** Every question, answer, source list and lookup is logged. Zeus staff with `assistant.review` can review, correct and reuse answers (section 5). |
| AST-007 | **Looks like the rest of the portal.** Neutral surfaces, `blue-600` only for the primary action, links and selected state, status colours only on status badges, sentence case, existing components. |
| AST-008 | **Read only.** The assistant never changes portal data. The only write it leads to is an enquiry the user chooses to send. |

Sensitive topics are always handed off, whatever the data says: liability or compensation for a complaint, contract terms and legal interpretation, product safety incidents, personal data about named people, and anything about another customer of Zeus.

Naming. The assistant is called "Ask Zeus". The human channel is "the Zeus team" and its records are "enquiries". To remove the clash, the left navigation item currently labelled "Ask Zeus" (`/enquiries`) is renamed "Enquiries" (the page title already says so).

---

## 2. Entry points

### 2.1 Launcher (every authenticated page)

| ID | Item | Specification |
|---|---|---|
| AST-010 | Placement | `fixed bottom-6 right-6 z-30`, class `no-print`. Rendered by `AppShell`. Hidden while the panel is open, on `/assistant`, on auth pages and while any `Modal` is open. |
| AST-011 | Form | A text button, no icon at `md` and up: label "Ask Zeus". `h-10 px-4 rounded-pill bg-navy-900 text-white text-body font-semibold shadow-raised`, hover `bg-navy-800`, focus `shadow-focus`. Below `md`: a 48 × 48 px circle, `bottom-4 right-4`, with the `MessageSquare` lucide icon (20 px, white) and `aria-label="Ask Zeus"`. Navy, not blue, so it does not compete with the page's primary action. |
| AST-012 | Badge | An 8 px `bg-blue-600` dot with `ring-2 ring-surface` at the top right of the launcher when an answer finished while the panel was closed. Cleared when the panel opens. No counts. No pulse, bounce or attention animation, ever. No unprompted greeting bubble. |
| AST-013 | Shortcut | `Ctrl + .` (`Cmd + .` on macOS) toggles the panel from anywhere, including inside inputs. `Ctrl + K` and `/` stay with global search. The shortcut is shown only in the launcher's `title` tooltip: "Ask Zeus (Ctrl + .)". |
| AST-014 | Toasts | The toast stack (`Overlay.jsx`, `bottom-4 right-4`) moves to `bottom-20` while the launcher is visible so the two never overlap. Shared-file change. |
| AST-015 | Persistence | Open or closed state and the active conversation ID are kept in `localStorage` (`zeus360.assistant`) and survive navigation and reload. This is the one exception to NAV-001: the panel is shell chrome, so its state is not in the URL. |

### 2.2 Top bar

| ID | Item | Specification |
|---|---|---|
| AST-020 | Button | In `TopBar`, left of the notification bell, `md` and up: a ghost button with the text "Ask Zeus", `h-9 px-3 rounded-md text-small font-medium text-ink-700 hover:bg-canvas-alt`. `aria-pressed` reflects the panel state; when open it takes `bg-canvas-alt text-ink-900`. It toggles the same panel as the launcher. No icon, no "New" marker. |

### 2.3 Enquiries page (`/enquiries`)

| ID | Item | Specification |
|---|---|---|
| AST-030 | Ask box | The existing `AskBox` card (right pane, no thread selected) keeps its field and "Ask" button. Helper text becomes "Get an answer from portal data, or send your question to the Zeus team." The field limit rises from 150 to 1,000 characters. |
| AST-031 | Answer in place | "Ask" renders the answer inside the same card, below the field, using the same answer block as the panel (3.5 to 3.9): status line, answer, sources, feedback. Follow-up chips are replaced by two buttons under the answer: "Send to the Zeus team" (secondary) and "Continue in Ask Zeus" (tertiary; opens the panel on this conversation). |
| AST-032 | Send to the Zeus team | Goes to `/enquiries/new?fromAssistant=<conversationId>`. The existing form opens with subject, category, related record and message pre-filled (3.11) and a read-only row "Conversation attached · 1 question, 1 answer". This is the full-form variant of the handoff; the result is the same enquiry. |
| AST-033 | Search suggestions | The "These may already answer your question" list stays while typing and disappears once an answer is requested. |
| AST-034 | Thread view | An enquiry created by handoff shows the conversation as the first item in the thread: a collapsed block "Ask Zeus conversation · 3 questions" that expands to the transcript, with sources as links. Zeus sees it; so does the requester. |

### 2.4 Contextual "Ask about this"

| ID | Item | Specification |
|---|---|---|
| AST-040 | Where | Product detail, order detail, shipment detail, batch (Zeus Trace) detail, document detail, regulation detail, report viewer, complaint detail. |
| AST-041 | Control | A tertiary button in the page header actions, text only: "Ask about this product" / "order" / "shipment" / "batch" / "document" / "regulation" / "report" / "complaint". It sits beside the existing "Ask Zeus" action, which is relabelled "Send an enquiry" so the two cannot be confused. |
| AST-042 | Behaviour | Opens the panel in a new conversation with the context chip set to the record (3.2) and the suggested prompts for that record type (3.3). Nothing is sent until the user asks. The composer is focused. |
| AST-043 | Automatic context | Without the button, opening the panel on a record page still offers the record as context: the chip is shown pre-set in a new conversation. On list and dashboard pages no chip is set; the route and global filters (market, date range) travel with the question silently and decide the suggested prompts. |

---

## 3. Panel anatomy

### 3.1 Container

| ID | Item | Specification |
|---|---|---|
| AST-100 | Element | `<aside role="complementary" aria-label="Ask Zeus">`, not a dialog. No scrim. The page behind stays usable. |
| AST-101 | Size and position | `fixed top-14 bottom-0 right-0 z-30 w-[400px] bg-surface border-l border-line`, class `no-print`. No shadow at `xl` and up (it is docked); `shadow-overlay` below `xl` (it floats). Opens with `animate-slide-in` (200 ms); no animation with reduced motion. |
| AST-102 | Docking | `xl` (1280 px) and up: the main content area gets `pr-[400px]`, so nothing is covered. `md` to `xl`: the panel overlays the right 400 px of the page. Below `md`: see 3.16. |
| AST-103 | Stacking | Existing `Drawer` and `Modal` (z-40, z-50) open above the panel. Toasts sit above everything. |
| AST-104 | Layout | Column flex: header 48 px, scrolling message region (`flex-1 overflow-y-auto px-4 py-4`), composer block pinned to the bottom. |
| AST-105 | Closing | Close button, `Esc` while focus is inside the panel, or the shortcut. Closing never stops a running answer; it finishes and sets the launcher dot. |

### 3.2 Header (48 px, `border-b border-line px-3`)

Left to right:

| ID | Item | Specification |
|---|---|---|
| AST-110 | Title | "Ask Zeus", `text-section text-ink-900`. No logo, no avatar, no status dot. |
| AST-111 | New chat | `IconButton` 32 px, lucide `SquarePen`, label "New chat". Starts an empty conversation; the current one is already saved. Disabled when the conversation is already empty. |
| AST-112 | History | `IconButton`, lucide `History`, label "History". Swaps the message region for the conversation list (3.15). `aria-pressed`. |
| AST-113 | Expand | `IconButton`, lucide `Maximize2`, label "Open full page". Goes to `/assistant/<conversationId>` and closes the panel. Hidden below `md`. |
| AST-114 | Close | `IconButton`, lucide `X`, label "Close". |
| AST-115 | Context row | Present only when a context is set: a 36 px row under the header, `bg-canvas px-4 border-b border-line`. Text "About" in `text-caption text-ink-500`, then a `Chip` with the record's type and reference, for example "Product · CK-CUP-12", linking to the record, with a remove button (`aria-label="Remove context"`). Max one context. Long labels truncate in the middle of the name, never the reference. |
| AST-116 | Context change | If the user navigates to a different record while a conversation has a context, the chip does not change. A one-line prompt appears above the composer: "You are now on ORD-2026-0412." with the link button "Ask about this instead", which starts a new conversation with the new context. |

### 3.3 Greeting (empty conversation)

| ID | Item | Specification |
|---|---|---|
| AST-120 | Layout | Top-aligned, not centred. No illustration, no icon. |
| AST-121 | Heading | "Ask about your packaging programme", `text-section text-ink-900`. |
| AST-122 | Body | "Answers come from portal data you have access to, with links to the records used." `text-small text-ink-500`, `mt-1`. No user name, no time-of-day greeting. |
| AST-123 | Suggested prompts | Overline "Try asking" (`text-overline uppercase text-ink-500`, `mt-5 mb-1`), then up to 4 prompts as a plain list: each a full-width button row, `min-h-10 px-3 py-2 text-body text-ink-900 text-left rounded-md hover:bg-canvas-alt`, rows separated by `border-b border-line-soft`. No icons, no chevrons, no cards. Clicking a prompt sends it at once. |
| AST-124 | Source of prompts | `GET /assistant/suggestions` with the current route, context and filters. The server returns only prompts the user's scope can answer (no spend prompts without `commercial.view`; market names from the user's markets). Loading: four `Skeleton` rows of 40 px. On failure the block is omitted; the composer still works. |

Prompt sets (server-side, shown here as the design intent):

| Page | Prompts |
|---|---|
| Home, Executive | What's our OTIF this year? · Show delayed shipments · Which certificates expire in the next 90 days? · When is the next price change? |
| Supply chain, order, shipment | Show delayed shipments · Stock cover for CK-CUP-12 in Ireland · Which orders are due this week? · What's our OTIF this year? |
| Product (context set) | Is this product PPWR compliant? · What is the stock cover by market? · Which documents expire soon for this product? · When was it last tested? |
| Batch (context set) | Where did this batch go? · Which QC checks did this batch pass? · Are there complaints against this batch? |
| Document (context set) | When does this document expire? · Which products does this document cover? · Is there a newer version? |
| Compliance, sustainability | Is the 12oz hot cup PPWR compliant? · Which certificates expire in the next 90 days? · Which products have a review required? |
| Commercial (`commercial.view`) | What did we spend on cups last quarter? · When is the next price change? · Which price notices are awaiting acknowledgement? |
| Complaints | How many complaints are open? · Where did batch B26-1165 go? · Which CAPAs are overdue? |

### 3.4 Message list

| ID | Item | Specification |
|---|---|---|
| AST-130 | Order and spacing | Oldest at the top. `space-y-5` between a question and its answer and between turns. The list scrolls to the newest question when it is sent, placing the question at the top of the region so the answer grows downwards into view. |
| AST-131 | Auto-scroll | Follows the stream only while the user is within 80 px of the bottom. If they scroll up, following stops and a small button "Jump to latest" (`h-8 px-3 rounded-pill bg-surface border border-line shadow-raised text-small`) appears, centred above the composer. |
| AST-132 | Date lines | When a conversation spans days, a centred `text-caption text-ink-500` line with the date, as DS-128 system lines. |
| AST-133 | System lines | Handoff, correction and "Stopped" events are centred `text-caption text-ink-500` lines, as DS-128. |

### 3.5 User question

`ml-auto max-w-[85%] rounded-lg bg-canvas-alt px-3 py-2 text-body text-ink-900 whitespace-pre-wrap break-words`. Right-aligned. No avatar, no name, no time (time is in the `title` attribute). The only bubble in the design.

### 3.6 Answer block

Bubble-less, full width, left-aligned, following DS-128. No avatar and no "Zeus" name label; alignment tells the two sides apart. Children in this order, `space-y-3`:

1. Status line (only while working, 3.7)
2. Answer body: blocks (3.8)
3. Sources (3.9)
4. Action row: feedback, copy, "Talk to a person" (3.10, 3.11)
5. Follow-up chips (latest answer only, 3.10)

Body text is `text-body text-ink-900`. Paragraphs `space-y-2`. Bold is allowed for a key value only. Links inside text use the `link` class. Markdown from the engine is limited to paragraphs, bold, and bullet lists of up to 6 items; headings, images, code and raw HTML are dropped by the renderer.

Inline citations: a source number after the sentence it supports, rendered as a superscript-sized link `text-caption text-blue-600` "[1]" that scrolls to and briefly outlines (`shadow-focus`, 1.5 s) the matching source row. `aria-label="Source 1: <title>"`.

### 3.7 Working and streaming state

| ID | Item | Specification |
|---|---|---|
| AST-140 | Status line | Before the first text arrives: one line, `text-small text-ink-500`, preceded by the existing 14 px `Spinner` glyph (static dot with reduced motion). Text comes from the `status` event and names what is being read: "Checking orders and shipments…", "Checking stock…", "Reading documents…", "Checking certificates and expiry dates…", "Checking compliance records…", "Checking prices and spend…", "Checking batch trace…", "Checking KPIs…". Default: "Checking portal data…". Shown for at least 400 ms so it never flashes. |
| AST-141 | Streaming text | Text appears as received, no per-character animation and no blinking cursor. Structured blocks (figures, table) appear whole when their event arrives. |
| AST-142 | Completion | Sources, action row and follow-ups appear together on `done`. Until then the answer has no feedback controls. |
| AST-143 | Stop | While working, the send button becomes "Stop" (3.13). Stopping keeps any text received, greyed to `text-ink-500`, followed by the system line "Stopped." and a link button "Ask again". A stopped answer has no sources, no feedback and is logged with outcome `stopped`. |
| AST-144 | Built-in engine | Emits the same events. It may send the whole text in one `text` event; the UI makes no assumption about chunk size. |

### 3.8 Answer blocks

An answer is an ordered list of blocks. The panel renders four types.

| ID | Block | Specification |
|---|---|---|
| AST-150 | `text` | Paragraphs and lists as 3.6. |
| AST-151 | `figures` | 1 to 3 key figures in a row, `grid grid-cols-3 gap-3`, inside `rounded-md border border-line p-3`. Each: label `text-caption text-ink-500`, value `text-kpi-sm text-ink-900 tabular-nums`, optional one line `text-caption text-ink-500` for target or comparison ("Target 95.0%", "−1.2 pts vs 2025"). One comparison per figure. No colour on the value; a `StatusBadge` may follow only when the record itself has a status (for example "Below target"). No icons, no sparklines. |
| AST-152 | `table` | A real `<table>` with `<caption class="sr-only">`. `text-small`, header `text-caption font-medium text-ink-500 border-b border-line`, rows `h-9 border-b border-line-soft`, numbers right-aligned `tabular-nums`. At most 4 columns and 6 rows in the panel (6 columns and 12 rows on the full page). The first column may link to the record. A status column uses `StatusBadge inline`. If there are more rows, a line under the table: "Showing 6 of 14." and a `TextLink` to the filtered portal list, for example "Open all 14 in Document centre". The table never scrolls horizontally; extra columns are dropped by the server, not the client. |
| AST-153 | `notice` | One line `text-small text-ink-700` in `rounded-md bg-canvas px-3 py-2`, for a caveat that changes how the answer should be read: "Stock figures were last updated on 14 Dec 2026." or "Norway is outside your markets and is not included." Neutral, no icon, no colour. |

Rules: dates, numbers and money use `@/lib/format.js`. The as-at date of the data is stated in the text or a `notice` whenever the answer contains a figure. Charts are not rendered in answers; the answer links to the report or dashboard that has the chart.

### 3.9 Sources

| ID | Item | Specification |
|---|---|---|
| AST-160 | Heading | "Sources" as `text-overline uppercase text-ink-500`. |
| AST-161 | Container | One list, `rounded-md border border-line divide-y divide-line-soft`. Not separate cards, no icons, no thumbnails. |
| AST-162 | Row | A link (`<a>` via router), `flex gap-3 px-3 py-2 hover:bg-canvas`, min height 48 px. Left: the number "1" in `text-caption text-ink-500 tabular-nums w-4`. Middle, two lines: title `text-small font-medium text-ink-900 truncate`; below it `text-caption text-ink-500 truncate` with type and reference, then one fact, separated by " · " — for example "Document · v2.1 · Expires 14 Mar 2027". Right: a `StatusBadge inline` only if the record has a status worth showing (Expired, Delayed, Review required). The whole row opens the record in the same tab; the panel stays open. |
| AST-163 | Fields by type | Product: name; "Product · SKU". Document: name; "Document · version · expiry". Order: reference; "Order · market · requested date". Shipment: reference; "Shipment · route · ETA". Batch: batch number; "Batch · product · production date". Regulation: short name; "Regulation · market or EU · next review". Report: title; "Report · period". KPI: name; "KPI · period · definition" and links to the dashboard with filters applied. |
| AST-164 | Count | 1 to 8 sources per answer. The first 3 are shown; a button row "Show 2 more" (`text-small text-blue-600`, inside the list) reveals the rest. Order matches the citation numbers. |
| AST-165 | Access | A source the user can no longer open (scope changed since the answer) renders as plain text with "No longer available to you" in place of the fact. |

### 3.10 Action row and follow-ups

Action row: `flex items-center gap-1`, under the sources.

| ID | Item | Specification |
|---|---|---|
| AST-170 | Thumbs up | `IconButton` 32 px, lucide `ThumbsUp`, label "Good answer". Selected: `text-blue-600 bg-blue-50`, `aria-pressed="true"`. Clicking again clears it. |
| AST-171 | Thumbs down | `IconButton`, lucide `ThumbsDown`, label "Bad answer". Opens a `Menu` anchored to it titled "What was wrong?" with: "Wrong figure or fact", "Out of date", "Did not answer the question", "Wrong or missing source", "Something else". Choosing one records the rating at once. "Something else" also opens a one-line input (500 characters) with "Send". |
| AST-172 | After a thumbs down | A line replaces the menu: "Thanks. Zeus will review this answer." followed by the link button "Talk to a person". |
| AST-173 | Copy | `IconButton`, lucide `Copy`, label "Copy answer". Copies text, tables as tab-separated text, and the source titles with absolute links. Toast: "Answer copied". |
| AST-174 | Talk to a person | Right-aligned in the row (`ml-auto`), tertiary text button "Talk to a person". Circle K roles only. For Zeus roles it is replaced by "Flag for review", which sets the answer's review status to "Needs review" and shows the toast "Flagged for review". |
| AST-175 | Follow-ups | Under the action row of the latest answer only: up to 3 chips, wrapping, `gap-2`. Each `h-8 px-3 rounded-pill border border-line bg-surface text-small text-ink-700 hover:bg-canvas-alt`. Max 60 characters, sentence case, no icon. Clicking sends the text. They disappear when the next question is sent. No heading. |
| AST-176 | Correction | If Zeus corrects an answer (5.3) and chooses to tell the user, the original text stays as it was (no strikethrough) and a block is added under it: `rounded-md border border-line p-3`, overline "Corrected by Zeus · 16 Dec 2026", then the corrected text. The launcher dot is set and a portal notification is sent. |

### 3.11 "Talk to a person" handoff

| ID | Item | Specification |
|---|---|---|
| AST-180 | Where | Inline in the panel: the composer block is replaced by a form card (`border-t border-line p-4`, max height 70% of the panel, own scroll). No modal. The conversation stays visible above. |
| AST-181 | Title and text | "Send to the Zeus team" (`text-section`). "The Zeus team will reply in Enquiries. This conversation is attached." (`text-small text-ink-500`). |
| AST-182 | Subject | `Input`, required, 5 to 150 characters. Pre-filled with the first question of the conversation, cut at a word boundary. |
| AST-183 | Category | `Select`, required, the ENQ-011 list. Pre-selected by the server from the question and context (`handoffDraft.category`). "Pricing & commercial" only for commercial roles. |
| AST-184 | Related to | Read-only chip from the conversation context, removable. Empty if there is none. |
| AST-185 | Add a note | `TextArea`, optional, 3 rows, 2,000 characters, placeholder "Anything the team should know". The enquiry message is composed by the server: the note (if any), then the last question. |
| AST-186 | Urgent | `Checkbox` "Urgent". When ticked, helper text "Use Urgent only when supply or safety is at risk." |
| AST-187 | Share | `Checkbox` "Visible to my Circle K colleagues", default on (ENQ-017). |
| AST-188 | Attached | Read-only line: "Attached: 3 questions and answers from this conversation." |
| AST-189 | Actions | "Send" (primary), "Cancel" (tertiary). Market defaults as ENQ-013. Attachments are not offered here; the user can add files in the thread afterwards. |
| AST-190 | Result | The form closes, the composer returns, and a system block is appended to the chat: "Sent to the Zeus team as ENQ-2026-0131. First response target: 1 working day." (urgent: "4 working hours"). The reference is a link to `/enquiries/ENQ-2026-0131`. Toast: "Enquiry ENQ-2026-0131 sent" with action "View". |
| AST-191 | Afterwards | The conversation stays open for more questions. "Talk to a person" on later answers becomes "Add to ENQ-2026-0131", which posts the new turns to the same enquiry as a message after a one-line confirm. People reply in the enquiry thread only; human replies are not mirrored into the chat. When the enquiry has an unread reply, the system block gains the line "The Zeus team has replied." with the link "Open enquiry". |
| AST-192 | Automatic offer | When the outcome is `no_answer`, `restricted`, `sensitive` or `error`, the answer block shows "Send to the Zeus team" as a secondary button directly under the text (3.12). The enquiry is never created without the user pressing "Send". |

### 3.12 "No answer", restricted and error states

All are rendered as an answer block with a `text` block and buttons. No red, no warning icon, except the technical error which uses `text-danger-fg` for its first line only. None of them shows sources, follow-ups or thumbs (the action row shows only "Talk to a person").

| ID | Outcome | Copy | Buttons |
|---|---|---|---|
| AST-200 | `no_answer` | "I could not find this in the portal data you have access to. The Zeus team can answer it." | "Send to the Zeus team" (secondary), "Rephrase" (tertiary; focuses the composer with the question restored) |
| AST-201 | `no_answer`, related records found | Same first sentence, then "These records may help:" and up to 3 source rows. | As above |
| AST-202 | `restricted` (commercial) | "Pricing and spend are not available on your account. The Zeus team can help with commercial questions." | "Send to the Zeus team" |
| AST-203 | `restricted` (market) | "That market is outside your access. I can answer for Ireland and Poland." (the user's markets, from the server) | "Send to the Zeus team" |
| AST-204 | `sensitive` | "This is a question for the Zeus team. I can pass it on with this conversation attached." | "Send to the Zeus team" |
| AST-205 | `out_of_scope` | "I can only answer questions about your packaging programme in this portal." | none |
| AST-206 | `clarify` | The engine's question, for example "Which market do you mean?", with its options as follow-up chips ("Ireland", "Poland", "All my markets"). | chips only |
| AST-207 | `error` | "Something went wrong and this was not answered." then `text-caption text-ink-500` "Reference: <X-Request-Id>". | "Try again" (secondary), "Send to the Zeus team" (tertiary) |
| AST-208 | Offline | The DS-116 banner applies. The composer is disabled with the helper "You are offline." A question in flight ends as AST-207. |
| AST-209 | Rate limit (30 questions per hour) | "You have reached the limit of 30 questions an hour. Try again after 14:20." | "Send to the Zeus team" |
| AST-210 | Assistant switched off (setting) | Launcher, top-bar button and contextual buttons are not rendered. The Enquiries ask box falls back to phase 1 behaviour. |

First person ("I") is used only in these states and in `clarify`, where it reads more plainly than the passive. Answers themselves state facts without "I".

### 3.13 Composer

| ID | Item | Specification |
|---|---|---|
| AST-220 | Block | `border-t border-line bg-surface p-3`. |
| AST-221 | Field | Auto-growing `<textarea>`, 1 to 6 rows (40 px to 136 px), then scrolls. Class `field`, `resize-none pr-11`. Placeholder "Ask a question". Label "Ask a question" (`sr-only`). |
| AST-222 | Keys | `Enter` sends. `Shift + Enter` inserts a new line. `Enter` during IME composition does nothing. `Esc` in an empty field closes the panel. `ArrowUp` in an empty field restores the last question for editing. (The enquiry thread composer keeps `Ctrl + Enter` as ENQ-005; the two are different controls.) |
| AST-223 | Limit | 1,000 characters. A counter "940 / 1,000" in `text-caption text-ink-500` appears from 900; at the limit it is `text-danger-fg` and typing stops. |
| AST-224 | Send button | 32 px `IconButton` inside the field, bottom right: lucide `ArrowUp`, `bg-blue-600 text-white rounded-md`, label "Send". Disabled (`bg-canvas-alt text-ink-400`) when the field is empty or only spaces. |
| AST-225 | Stop button | While an answer is running the same position holds lucide `Square` (filled, 12 px), `bg-ink-900 text-white`, label "Stop". The field stays editable but `Enter` does nothing until the answer ends. |
| AST-226 | No extras | No attachments, no voice, no model picker, no slash commands, no "tone" options. |
| AST-227 | Disclaimer | Under the field, `mt-2 text-caption text-ink-500`, always visible: "Automated answers from portal data. They can be wrong. Check the sources or " + link button "talk to a person" + ".". The link is hidden for Zeus roles, where the sentence ends after "sources". |
| AST-228 | Draft | Unsent text is kept per conversation in memory for the session. |

### 3.14 Privacy note

Shown once, the first time a user opens the panel, as a dismissible `notice`-style block above the greeting; also always available on the Help page. Copy: "Questions and answers are saved. Zeus staff may read them to check and improve answers. They are not used to train AI models." Button: "OK".

### 3.15 Conversation history (in panel)

| ID | Item | Specification |
|---|---|---|
| AST-230 | View | Replaces the message region; the composer is hidden. Header title changes to "History" with a back `IconButton` (`ArrowLeft`, "Back to chat") on its left. |
| AST-231 | Search | `SearchInput`, placeholder "Search conversations", filters by title and question text (server-side, 300 ms debounce). |
| AST-232 | List | Grouped under overlines "Today", "Last 7 days", "Older". Row: `min-h-11 px-3 py-2 rounded-md hover:bg-canvas-alt`, title `text-body text-ink-900 truncate` (the first question, 80 characters), second line `text-caption text-ink-500`: context if any, then relative time — "Product · CK-CUP-12 · 2 h ago". An enquiry reference is appended when handed off: "· ENQ-2026-0131". The current conversation has `bg-blue-50`. 30 rows per page, "Show more" at the end. |
| AST-233 | Row menu | `Menu` on hover or focus: "Delete". Confirm (`ConfirmDialog`, 480): title "Delete this conversation?", message "It is removed from your history. Zeus keeps the answer log for 12 months.", button "Delete" (danger). |
| AST-234 | Retention | Conversations are kept in the user's history for 12 months. Only the owner sees them; colleagues do not. |
| AST-235 | Empty | "No conversations yet." in `text-small text-ink-500`. No icon, no button. |
| AST-236 | Resuming | Opening a conversation loads it and restores its context chip. Answers are shown as saved; they are not re-run. A line above the composer in conversations older than 24 hours: "Data may have changed since these answers." |

### 3.16 Mobile (below `md`)

| ID | Item | Specification |
|---|---|---|
| AST-240 | Sheet | The panel is a full-screen sheet: `fixed inset-0 z-50 bg-surface`, uses `100dvh`, covers the top bar. Here it is a dialog: `role="dialog" aria-modal="true"`, focus trapped, background scroll locked. |
| AST-241 | Header | 56 px. Close on the left (`ArrowLeft`, "Close"), title, then New chat and History. No expand. |
| AST-242 | Composer | Stays above the on-screen keyboard (`visualViewport`), text 16 px to prevent zoom, send button 44 px. All icon buttons 44 × 44 px (DS-154). |
| AST-243 | Content | Tables keep at most 3 columns (the server marks column priority); follow-up chips scroll horizontally in one row; `figures` stack to one column below 360 px. Source rows open the record and close the sheet; the launcher dot is not set. |
| AST-244 | Launcher | 48 px circle (AST-011). Hidden on pages with a sticky bottom action bar (the complaint and enquiry forms). Asking a question, reading the answer and handing off must work fully at 360 px. |

---

## 4. Full-page view (`/assistant`, `/assistant/:id`)

For long sessions and wide tables. Same components as the panel.

| ID | Item | Specification |
|---|---|---|
| AST-300 | Route | `/assistant` (new conversation) and `/assistant/:id`. No section permission; any signed-in user. `PageHeader title="Ask Zeus"`, action "New chat" (secondary). No nav item: it is reached from the panel's expand button and from the avatar menu item "Ask Zeus history". |
| AST-301 | Layout | One `Card padded={false}` filling the viewport height under the page header (`h-[calc(100dvh-9.5rem)]`), two panes. |
| AST-302 | Left pane | 320 px, `border-r border-line`: search and conversation list exactly as 3.15. Below `lg` the list is a separate view (list first, chat on selection, back link), as the Enquiries page does. |
| AST-303 | Right pane | The chat. Content column `max-w-[760px] mx-auto px-6`. Context row at the top of the pane. Tables may use 6 columns and 12 rows; `figures` up to 4. Composer pinned to the bottom of the pane, same width as the column. |
| AST-304 | Return | Header action "Open in side panel" (tertiary) goes back to the previous page and opens the panel on the same conversation. |
| AST-305 | State | The conversation ID is in the URL. The launcher and top-bar button are hidden on this page. |

---

## 5. Zeus admin: Assistant log

### 5.1 Access and placement

| ID | Item | Specification |
|---|---|---|
| AST-400 | Route | `/admin/assistant-log`, detail in a drawer via `?id=<messageId>`. Listed in Administration after "Audit log" as "Assistant log". |
| AST-401 | Permission | New permission `assistant.review`: `zeus_qa`, `zeus_am`, `zeus_admin`. Circle K roles, including org admins, never see the log. |
| AST-402 | Unit | One row is one question with its answer (a turn). The conversation is reachable from the drawer. |
| AST-403 | Scope shown | Reviewers see the answer exactly as the user saw it, including commercial figures the user was entitled to. A reviewer without `commercial.view` (`zeus_qa`) sees commercial values in answers masked as "Hidden" and cannot correct those rows; the review section reads "Commercial answer. Review by an account manager." |

### 5.2 Page

`PageHeader title="Assistant log"`, action "Export" (secondary; CSV or XLSX of the filtered list).

Summary line under the header, plain text `text-small text-ink-500`, for the selected period: "412 questions · 356 answered · 38 sent to the Zeus team · 21 thumbs down · 14 need review". "14 need review" is a link that applies that filter. No KPI tiles.

Filters (one row, all in the URL): date range (default last 30 days); Outcome (`Select`: All, Answered, No answer, Restricted, Sensitive, Clarify, Error, Stopped); Feedback (All, Thumbs up, Thumbs down, None); Review (`Segmented`: Needs review (default), Reviewed, All); Organisation (All, Circle K, Zeus); Market; Engine (All, Claude, Built-in); `SearchInput` "Search questions and answers".

"Needs review" is set automatically on a turn when any of these is true: thumbs down; outcome `no_answer`, `sensitive` or `error`; the turn was handed off; a Zeus user flagged it.

Table (`DataTable`, default sort newest first, 50 per page, row opens the drawer):

| Column | Content | Width |
|---|---|---|
| Time | Date and time, `tabular-nums` | 132 px |
| User | Name; second line role and `OrgBadge` | 180 px |
| Market | Market codes of the user's scope at the time | 72 px |
| Question | Text, 2 lines max; context below in `text-caption text-ink-500` ("Product · CK-CUP-12") | flexible |
| Outcome | `StatusBadge`: Answered (success), No answer (warning), Restricted (neutral), Sensitive (neutral), Clarify (neutral), Error (danger), Stopped (neutral) | 112 px |
| Sources | Count, right-aligned | 72 px |
| Feedback | "Up", "Down · Wrong figure or fact", or "–" as text; no icons | 168 px |
| Enquiry | Reference link if handed off | 128 px |
| Review | `StatusBadge`: Needs review (pending), Correct (success), Partly correct (warning), Incorrect (danger), blank when not flagged | 120 px |
| Engine | "Claude" or "Built-in", `text-ink-500` | 80 px |

Empty (filters): the standard `FilterEmpty`. Empty (no data): "No questions yet."

### 5.3 Detail drawer (640 px)

Title: the question (2 lines max). Subtitle: "<User> · <role> · <date time>". Sections in order, each with a `text-overline` heading:

| ID | Section | Content |
|---|---|---|
| AST-410 | Asked as | `DefList`: user, organisation, role, markets in scope, "Commercial data: Yes / No", page asked from (link), context record (link), global filters in force. |
| AST-411 | Answer | Rendered with the same answer-block component as the chat, read-only, including sources. Outcome badge beside the heading. |
| AST-412 | How it was answered | Engine, duration ("2.4 s"), then the lookups as a small table: Lookup (for example `shipments.list`), Parameters (`status=delayed, market=IE`), Rows returned. For the built-in engine: the matched question pattern. This is what a reviewer needs to see whether the wrong data or the wrong reading caused an error. |
| AST-413 | Feedback | Rating, reason, comment, time. "None" if absent. |
| AST-414 | Handoff | Enquiry reference, status, assignee, link. |
| AST-415 | Conversation | "Turn 2 of 4" with links to the previous and next turn (swap the drawer content) and "Open whole conversation" (read-only transcript in the same drawer). |
| AST-416 | Review | The form below. |

Review form:

| Field | Specification |
|---|---|
| Verdict | `Segmented`, required: "Correct", "Partly correct", "Incorrect". |
| Cause | `Select`, required unless "Correct": "Portal data is wrong or missing", "Wrong record used", "Question misunderstood", "Out-of-date document or figure", "Should have gone to the Zeus team", "Showed something it should not have", "Other". |
| Corrected answer | `TextArea`, 6 rows, 4,000 characters, required for "Partly correct" and "Incorrect" unless the cause is "Should have gone to the Zeus team". Plain text; "Insert link" as ENQ-005 adds portal record links, which become the corrected answer's sources. A correction with no source link cannot be saved: "Add at least one source." |
| Tell the user | `Checkbox` "Show the correction to <first name> in their chat and notify them", default on for "Incorrect". |
| Use for similar questions | `Checkbox` "Use this answer when the same question is asked again", with helper "Applies to users with the same access. Review again if the data changes." Saves an approved answer both engines check first. Not offered for answers containing figures that change over time (the server sets `canReuse`). |
| Internal note | `TextArea`, 2 rows, 1,000 characters, optional. Never shown to Circle K. |
| Actions | "Save review" (primary), "Cancel". After save: toast "Review saved", the drawer shows "Reviewed by <name> on <date>" with "Edit review". Every save is written to the audit log. |

"Showed something it should not have" raises a high-priority notification to `zeus_admin` on save.

---

## 6. Copy deck

Sentence case. No exclamation marks, no emoji. `<…>` marks a value.

| Key | String |
|---|---|
| Launcher, top bar, panel title | Ask Zeus |
| Launcher tooltip | Ask Zeus (Ctrl + .) |
| Header buttons | New chat · History · Open full page · Close · Back to chat |
| Context label | About |
| Context remove | Remove context |
| Context changed | You are now on <reference>. · Ask about this instead |
| Greeting heading | Ask about your packaging programme |
| Greeting body | Answers come from portal data you have access to, with links to the records used. |
| Prompt list heading | Try asking |
| Privacy note | Questions and answers are saved. Zeus staff may read them to check and improve answers. They are not used to train AI models. · OK |
| Composer placeholder and label | Ask a question |
| Composer buttons | Send · Stop |
| Disclaimer | Automated answers from portal data. They can be wrong. Check the sources or talk to a person. |
| Disclaimer (Zeus roles) | Automated answers from portal data. They can be wrong. Check the sources. |
| Status lines | Checking portal data… · Checking orders and shipments… · Checking stock… · Reading documents… · Checking certificates and expiry dates… · Checking compliance records… · Checking prices and spend… · Checking batch trace… · Checking KPIs… |
| Stopped | Stopped. · Ask again |
| Jump | Jump to latest |
| Sources heading | Sources |
| More sources | Show <n> more |
| Source not available | No longer available to you |
| Table overflow | Showing <n> of <total>. · Open all <total> in <section> |
| Feedback labels | Good answer · Bad answer · Copy answer |
| Feedback menu | What was wrong? · Wrong figure or fact · Out of date · Did not answer the question · Wrong or missing source · Something else |
| Feedback comment | Tell us more (optional) · Send |
| Feedback thanks | Thanks. Zeus will review this answer. |
| Copy toast | Answer copied |
| Handoff link | Talk to a person |
| Handoff link after handoff | Add to <ENQ ref> |
| Zeus roles | Flag for review · Flagged for review |
| Handoff form | Send to the Zeus team · The Zeus team will reply in Enquiries. This conversation is attached. · Subject · Category · Related to · Add a note · Anything the team should know · Urgent · Use Urgent only when supply or safety is at risk. · Visible to my Circle K colleagues · Attached: <n> questions and answers from this conversation. · Send · Cancel |
| Handoff done | Sent to the Zeus team as <ENQ ref>. First response target: 1 working day. |
| Handoff done, urgent | Sent to the Zeus team as <ENQ ref>. First response target: 4 working hours. |
| Handoff toast | Enquiry <ENQ ref> sent · View |
| Handoff reply | The Zeus team has replied. · Open enquiry |
| Handoff failed | The enquiry could not be sent. Your text is kept. · Try again |
| No answer | I could not find this in the portal data you have access to. The Zeus team can answer it. |
| No answer, related | These records may help: |
| Restricted, commercial | Pricing and spend are not available on your account. The Zeus team can help with commercial questions. |
| Restricted, market | That market is outside your access. I can answer for <markets>. |
| Sensitive | This is a question for the Zeus team. I can pass it on with this conversation attached. |
| Out of scope | I can only answer questions about your packaging programme in this portal. |
| Error | Something went wrong and this was not answered. · Reference: <id> · Try again |
| Offline | You are offline. |
| Rate limit | You have reached the limit of 30 questions an hour. Try again after <time>. |
| Buttons in states | Send to the Zeus team · Rephrase · Try again |
| Old conversation | Data may have changed since these answers. |
| Correction heading | Corrected by Zeus · <date> |
| Correction notification | Zeus corrected an answer you were given · <first 80 characters of the question> |
| History | History · Search conversations · Today · Last 7 days · Older · Show more · No conversations yet. · Delete |
| Delete confirm | Delete this conversation? · It is removed from your history. Zeus keeps the answer log for 12 months. · Delete · Cancel |
| Contextual buttons | Ask about this product / order / shipment / batch / document / regulation / report / complaint |
| Existing enquiry action, relabelled | Send an enquiry |
| Enquiries ask box | Get an answer from portal data, or send your question to the Zeus team. · What would you like to know? · Ask · Send to the Zeus team · Continue in Ask Zeus |
| Enquiry thread block | Ask Zeus conversation · <n> questions |
| Full page | Ask Zeus · New chat · Open in side panel · Ask Zeus history (avatar menu) |
| Admin title and nav | Assistant log |
| Admin summary | <n> questions · <n> answered · <n> sent to the Zeus team · <n> thumbs down · <n> need review |
| Admin filters | Outcome · Feedback · Review · Organisation · Market · Engine · Search questions and answers |
| Admin outcomes | Answered · No answer · Restricted · Sensitive · Clarify · Error · Stopped |
| Admin review statuses | Needs review · Correct · Partly correct · Incorrect |
| Admin drawer headings | Asked as · Answer · How it was answered · Feedback · Handoff · Conversation · Review |
| Admin review form | Verdict · Cause · Corrected answer · Insert link · Add at least one source. · Show the correction to <first name> in their chat and notify them · Use this answer when the same question is asked again · Applies to users with the same access. Review again if the data changes. · Internal note · Save review · Review saved · Reviewed by <name> on <date> · Edit review |
| Admin masked | Hidden · Commercial answer. Review by an account manager. |
| Admin empty | No questions yet. |

Words not used anywhere: AI-powered, smart, magic, copilot, genius, insights, "Hi", "Hello", "I'm", "Oops", "Sorry".

---

## 7. Data and API contract

Base `/api/v1/assistant`. Authenticated; camelCase JSON; standard error shape. Scope and permission checks happen on the server for every lookup; the client sends context only as a hint.

Storage (new migration `061_assistant.sql`): `assistant_conversations`, `assistant_messages` (question and answer rows, answer JSON, outcome, engine, lookups, duration), `assistant_feedback`, `assistant_reviews`, `assistant_approved_answers`. Enquiries gain `assistant_conversation_id`.

### 7.1 Config and suggestions

`GET /assistant/config`
```json
{ "enabled": true, "maxChars": 1000, "canHandoff": true, "canReview": false,
  "rateLimit": { "perHour": 30 }, "privacyNoteSeen": false }
```
`POST /assistant/privacy-note/seen` → 204.

`GET /assistant/suggestions?route=/catalogue/CK-CUP-12&entity=product&ref=CK-CUP-12&market=IE`
```json
{ "prompts": [ { "text": "Is this product PPWR compliant?" }, { "text": "What is the stock cover by market?" } ],
  "context": { "entity": "product", "id": 41, "ref": "CK-CUP-12", "label": "Circle K Hot Cup 12oz", "to": "/catalogue/CK-CUP-12" } }
```
`context` is null when the route has no record or the user cannot open it.

### 7.2 Ask (streaming)

`POST /assistant/ask`, `Accept: text/event-stream`. Sent with `fetch` and read from the response body (the `Authorization` header rules out `EventSource`). Aborting the request is the stop action; the server saves what was produced with outcome `stopped`.

```json
{ "conversationId": null,
  "text": "Which certificates expire in the next 90 days?",
  "context": { "entity": "product", "ref": "CK-CUP-12" },
  "page": { "route": "/documents", "filters": { "market": "IE", "range": "ytd" } } }
```
`conversationId` null creates a conversation. Entities: `product`, `document`, `order`, `shipment`, `batch`, `regulation`, `report`, `kpi`, `complaint`.

Events, in order. Each is `event: <name>` with one JSON `data:` line.

| Event | Data | UI effect |
|---|---|---|
| `start` | `{ "conversationId": "c_8fk2", "questionId": "m_101", "answerId": "m_102", "title": "Which certificates expire in the next 90 days?" }` | Stores IDs, adds the conversation to history |
| `status` | `{ "key": "documents", "text": "Checking certificates and expiry dates…" }` | Status line; may repeat |
| `text` | `{ "block": 0, "delta": "Four certificates expire " }` | Appends to text block `block`, creating it if new |
| `block` | `{ "block": 1, "value": { "type": "table", … } }` | Inserts a whole `figures`, `table` or `notice` block at that index |
| `done` | The complete answer object below | Replaces the streamed state with the final answer; shows sources, actions, follow-ups |
| `error` | `{ "code": "engine_unavailable", "requestId": "req_7Qd…", "retryable": true }` | Error state AST-207; `rate_limited` adds `retryAt` |

The stream always ends with exactly one `done` or `error`. Non-answers (`no_answer`, `restricted` …) arrive as `done`, not `error`.

Answer object (`done`, and each answer in a loaded conversation):
```json
{
  "id": "m_102", "conversationId": "c_8fk2", "role": "answer",
  "outcome": "answered",
  "restriction": null,
  "createdAt": "2026-12-15T10:42:07Z", "asAt": "2026-12-15",
  "blocks": [
    { "type": "text", "markdown": "Four certificates covering your products expire before 15 Mar 2027. [1][2][3]" },
    { "type": "table", "caption": "Certificates expiring in the next 90 days",
      "columns": [ { "key": "name", "label": "Certificate", "priority": 1 },
                   { "key": "site", "label": "Site", "priority": 3 },
                   { "key": "expires", "label": "Expires", "format": "date", "priority": 1 },
                   { "key": "days", "label": "Days left", "format": "number", "align": "right", "priority": 2 } ],
      "rows": [ { "name": { "text": "BRCGS Packaging", "to": "/documents/212" }, "site": "Dublin",
                  "expires": "2027-01-09", "days": 25 } ],
      "total": 4, "shown": 4,
      "more": null },
    { "type": "notice", "text": "Includes documents for Ireland and Poland only." }
  ],
  "sources": [
    { "n": 1, "entity": "document", "id": 212, "ref": "DOC-0212", "title": "BRCGS Packaging certificate, Dublin",
      "typeLabel": "Document", "meta": "v4 · Expires 9 Jan 2027",
      "status": { "key": "expiring", "label": "Expiring", "tone": "warning" },
      "to": "/documents/212", "available": true }
  ],
  "followUps": [ "Which products do these certificates cover?", "Has renewal started for BRCGS Dublin?" ],
  "handoffDraft": { "subject": "Which certificates expire in the next 90 days?", "category": "compliance",
                    "related": { "entity": "product", "ref": "CK-CUP-12", "label": "Circle K Hot Cup 12oz" } },
  "feedback": null,
  "correction": null,
  "enquiry": null
}
```
- `outcome`: `answered | no_answer | restricted | sensitive | out_of_scope | clarify | error | stopped`. `restriction`: `commercial | market` with `markets: ["IE","PL"]` for the copy in AST-203.
- For non-answers `blocks` holds nothing or only server-chosen related `sources`; the client supplies the fixed copy from section 6 by outcome. For `clarify`, `blocks[0]` is the engine's question and `followUps` its options.
- The server guarantees `outcome = "answered"` implies `sources.length ≥ 1`. The client still downgrades an answered message with no sources to the `no_answer` state (AST-002).
- `figures` block: `{ "type": "figures", "items": [ { "label": "OTIF, 2026 to date", "value": "94.6%", "sub": "Target 95.0%", "status": null } ] }`. Values arrive formatted by the server so both engines print the same thing.
- `table.more`: `{ "label": "Open all 14 in Document centre", "to": "/documents/browse?expiresWithin=90" }` when `total > shown`.
- `correction`: `{ "text": "…", "sources": [ … ], "by": "Aoife Byrne", "at": "2026-12-16T09:10:00Z" }`.
- `enquiry`: `{ "ref": "ENQ-2026-0131", "status": "awaiting_zeus", "unreadReply": false, "to": "/enquiries/ENQ-2026-0131" }`.
- The engine name is never part of this object.

### 7.3 Conversations

| Call | Response |
|---|---|
| `GET /assistant/conversations?q=&page=&pageSize=30` | `{ "items": [ { "id": "c_8fk2", "title": "Which certificates expire…", "context": { "entity": "product", "ref": "CK-CUP-12" }, "lastActivityAt": "…", "turns": 3, "enquiryRef": null } ], "total": 12, "page": 1, "pageSize": 30 }` |
| `GET /assistant/conversations/:id` | `{ "id", "title", "context", "createdAt", "enquiry", "messages": [ { "id": "m_101", "role": "question", "text": "…", "createdAt": "…" }, { …answer object… } ] }` |
| `DELETE /assistant/conversations/:id` | 204. Removes it from the user's history; the log keeps it. |
| `PATCH /assistant/conversations/:id` `{ "context": null }` | The conversation; used to remove the context chip. |

### 7.4 Feedback

`PUT /assistant/messages/:answerId/feedback`
```json
{ "rating": "down", "reason": "wrong_fact", "comment": "OTIF target is 96% for Ireland" }
```
`rating`: `up | down | null` (null clears). `reason`: `wrong_fact | out_of_date | not_answered | wrong_source | other`, required for `down`. Returns the stored feedback. Zeus flag: `POST /assistant/messages/:answerId/flag` → 204.

### 7.5 Handoff

`POST /assistant/conversations/:id/handoff`
```json
{ "subject": "Which certificates expire in the next 90 days?", "category": "compliance",
  "related": { "entity": "product", "ref": "CK-CUP-12" }, "note": "Need this for the January audit.",
  "priority": "normal", "shareWithColleagues": true, "upToMessageId": "m_102" }
```
Response `201`: `{ "enquiry": { "ref": "ENQ-2026-0131", "status": "awaiting_zeus", "firstResponseDueAt": "…", "to": "/enquiries/ENQ-2026-0131" } }`. Validation errors use the standard field-error shape and map to the form fields. If the conversation already has an enquiry, the same call with only `note` and `upToMessageId` appends the new turns to it and returns the same enquiry. `GET /enquiries/:ref` gains `assistantConversation: { id, turns, messages }` for the thread block (AST-034). `/enquiries/new?fromAssistant=<id>` reads `GET /assistant/conversations/:id` for its pre-fill and submits with `assistantConversationId`.

### 7.6 Admin log (`assistant.review`)

| Call | Notes |
|---|---|
| `GET /admin/assistant-log?from=&to=&outcome=&feedback=&review=&org=&market=&engine=&q=&sort=&page=&pageSize=&format=` | Standard list. Item: `{ "id": "m_102", "at", "user": { "name", "role", "org" }, "markets": ["IE","PL"], "question", "context", "outcome", "sourceCount", "feedback": { "rating", "reason" }, "enquiryRef", "review": { "status", "verdict" }, "engine": "claude" }`. `meta.summary`: `{ "questions": 412, "answered": 356, "handedOff": 38, "thumbsDown": 21, "needsReview": 14 }`. |
| `GET /admin/assistant-log/:answerId` | `{ "question", "answer": { …answer object, commercial values masked if the reviewer lacks commercial.view… }, "askedAs": { "user", "role", "org", "markets", "commercial": true, "route", "filters", "context" }, "trace": { "engine": "claude", "durationMs": 2410, "lookups": [ { "name": "documents.expiring", "params": { "days": 90, "markets": ["IE","PL"] }, "rows": 4 } ], "matchedPattern": null }, "feedback", "enquiry", "conversation": { "id", "turn": 2, "turns": 4, "prevId", "nextId" }, "review", "canCorrect": true, "canReuse": false }` |
| `PUT /admin/assistant-log/:answerId/review` | `{ "verdict": "incorrect", "cause": "wrong_record", "correctedText": "…", "sources": [ { "entity": "document", "id": 212 } ], "tellUser": true, "reuse": false, "note": "…" }` → the review with `reviewedBy`, `reviewedAt`. Verdicts: `correct | partly_correct | incorrect`. Causes: `data_wrong | wrong_record | misunderstood | out_of_date | should_handoff | overshared | other`. |

---

## 8. Accessibility

| ID | Requirement |
|---|---|
| AST-500 | The docked panel is a landmark (`role="complementary"`, `aria-label="Ask Zeus"`), not a modal: focus is not trapped and the page stays reachable. The mobile sheet is a modal dialog with a focus trap and scroll lock. |
| AST-501 | Opening moves focus to the composer. Closing returns focus to the control that opened it (launcher, top-bar button or contextual button); if that control is gone, to the top-bar button. |
| AST-502 | `Ctrl + .` toggles the panel; when the panel is open but focus is elsewhere, the first press moves focus into the composer, the second closes. `Esc` closes only when focus is inside the panel and no menu or the handoff form is open (those close first; the form asks nothing and keeps its text). |
| AST-503 | The message list is `role="log"` with `aria-live="off"`. Streaming text is not announced token by token. A separate visually hidden `role="status"` (`aria-live="polite"`) region announces: the status line when it changes, then once on completion "Answer ready, <n> sources." or the outcome copy for non-answers. Errors use `role="alert"`. |
| AST-504 | When an answer completes, focus stays in the composer. The answer block has `tabindex="-1"` and a heading (`<h3 class="sr-only">Answer to: <question></h3>`) so screen-reader users can jump between turns by heading. Questions get `<h3 class="sr-only">You asked</h3>`. |
| AST-505 | Tab order inside the panel: header buttons, context chip, messages (links, source rows, action row, follow-ups in reading order), composer, send, disclaimer link. Suggested prompts and follow-up chips are real `<button>`s. Menus follow DS-124 (arrow keys, `Esc`). |
| AST-506 | Thumbs are toggle buttons with `aria-pressed`. The feedback menu is `role="menu"`; choosing a reason announces "Feedback sent" through the status region. |
| AST-507 | Tables are semantic with a caption and `scope="col"` headers. Figures expose label and value as one sentence to assistive technology (`aria-label="OTIF, 2026 to date: 94.6%, target 95.0%"`). Citation links carry the source title. |
| AST-508 | Contrast: all text at least 4.5:1 (`ink-500` on `surface` and on `canvas` passes; `ink-400` is used for disabled glyphs only). Focus is always visible (`shadow-focus`). Targets 32 px on desktop with 4 px gaps, 44 px at tablet and mobile. |
| AST-509 | Reduced motion: no slide-in, no smooth scrolling, the spinner is a static dot. Nothing in the assistant moves unless the user acts or text arrives. |
| AST-510 | The launcher dot has a text equivalent: the launcher's accessible name becomes "Ask Zeus, new answer". The composer counter is announced at 900 and at the limit. Zoom to 200% keeps the panel usable: below an effective 768 px it becomes the sheet. |

---

## 9. Wireframes

### 9.1 Closed launcher (desktop, 1440)

```
┌────────┬────────────────────────────────────────────────────────────────────────────┐
│ ZEUS   │ [ Search products, documents, orders…        ]      Ask Zeus   (bell) (?) AJ │ 56
│ 360    ├────────────────────────────────────────────────────────────────────────────┤
│        │  Supply chain                                                                │
│ Home   │  Overview   Orders   Shipments   Stock                                       │
│ Exec   │                                                                              │
│ Supply │  ┌──────────────────────────────┐  ┌──────────────────────────────┐          │
│ Catal. │  │ OTIF, 2026 to date           │  │ Delayed shipments            │          │
│ …      │  │ 94.6%                        │  │ 3                            │          │
│ Enquir.│  └──────────────────────────────┘  └──────────────────────────────┘          │
│        │                                                                              │
│        │                                                         ╭──────────╮         │
│        │                                                         │ Ask Zeus │  40 px  │
│        │                                                         ╰──────────╯  navy   │
└────────┴────────────────────────────────────────────────────── 24 px from right/bottom┘
```

### 9.2 Greeting state (panel 400 px, on a product page)

```
┌──────────────────────────────────────────┐
│ Ask Zeus                    [✎] [↺] [⤢] [×]│ 48   new chat · history · full page · close
├──────────────────────────────────────────┤
│ About  ( Product · CK-CUP-12  × )          │ 36   bg-canvas
├──────────────────────────────────────────┤
│                                            │
│ Ask about your packaging programme         │ text-section
│ Answers come from portal data you have     │ text-small ink-500
│ access to, with links to the records used. │
│                                            │
│ TRY ASKING                                 │ overline
│ Is this product PPWR compliant?            │ 40 px rows, hover canvas-alt
│ ────────────────────────────────────────── │
│ What is the stock cover by market?         │
│ ────────────────────────────────────────── │
│ Which documents expire soon for this       │
│ product?                                   │
│ ────────────────────────────────────────── │
│ When was it last tested?                   │
│                                            │
│                                            │
├──────────────────────────────────────────┤
│ ┌────────────────────────────────────┬───┐ │
│ │ Ask a question                     │ ↑ │ │ field, send disabled
│ └────────────────────────────────────┴───┘ │
│ Automated answers from portal data. They   │ caption ink-500
│ can be wrong. Check the sources or talk to │
│ a person.                                  │
└──────────────────────────────────────────┘
```

### 9.3 Answer with a table, three sources and follow-ups

```
┌──────────────────────────────────────────┐
│ Ask Zeus                    [✎] [↺] [⤢] [×]│
├──────────────────────────────────────────┤
│              ┌───────────────────────────┐ │
│              │ Which certificates expire │ │ user bubble, bg-canvas-alt,
│              │ in the next 90 days?      │ │ right-aligned, max 85%
│              └───────────────────────────┘ │
│                                            │
│ Four certificates covering your products   │ answer: no bubble, no avatar
│ expire before 15 Mar 2027. [1][2][3]       │
│                                            │
│ Certificate          Expires    Days left  │ caption ink-500, border-b line
│ ────────────────────────────────────────── │
│ BRCGS Packaging      9 Jan 2027        25  │ 36 px rows, numbers right
│ FSC chain of custody 22 Jan 2027       38  │
│ ISO 9001             14 Feb 2027       61  │
│ DoC, CK-CUP-12       11 Mar 2027       86  │
│                                            │
│ ┌────────────────────────────────────────┐ │
│ │ Includes documents for Ireland and     │ │ notice, bg-canvas
│ │ Poland only. Data as at 15 Dec 2026.   │ │
│ └────────────────────────────────────────┘ │
│                                            │
│ SOURCES                                    │
│ ┌────────────────────────────────────────┐ │
│ │ 1  BRCGS Packaging certificate, Dublin │ │
│ │    Document · v4 · Expires 9 Jan 2027  │ │ 48 px rows, whole row is a link
│ ├────────────────────────────────────────┤ │
│ │ 2  FSC chain of custody certificate    │ │
│ │    Document · v2 · Expires 22 Jan 2027 │ │
│ ├────────────────────────────────────────┤ │
│ │ 3  ISO 9001 certificate, Łódź          │ │
│ │    Document · v3 · Expires 14 Feb 2027 │ │
│ ├────────────────────────────────────────┤ │
│ │ Show 1 more                            │ │
│ └────────────────────────────────────────┘ │
│ [up] [down] [copy]         Talk to a person │ icon buttons: ThumbsUp, ThumbsDown, Copy
│                                            │
│ (Which products do these cover?)           │ follow-up chips, h-8, pill,
│ (Has renewal started for BRCGS Dublin?)    │ border line
├──────────────────────────────────────────┤
│ ┌────────────────────────────────────┬───┐ │
│ │ Ask a question                     │ ↑ │ │
│ └────────────────────────────────────┴───┘ │
│ Automated answers from portal data. They   │
│ can be wrong. Check the sources or talk to │
│ a person.                                  │
└──────────────────────────────────────────┘
```

Key-figure variant of the answer body ("What's our OTIF this year?"):

```
│ OTIF for 2026 to date is 94.6%, just under │
│ the 95.0% target. [1]                      │
│ ┌────────────┬────────────┬──────────────┐ │
│ │ OTIF       │ On time    │ In full      │ │ caption ink-500
│ │ 94.6%      │ 96.1%      │ 98.2%        │ │ text-kpi-sm, tabular
│ │ Target 95% │ Target 96% │ Target 98%   │ │ caption ink-500
│ └────────────┴────────────┴──────────────┘ │
```

### 9.4 Handoff: form, then confirmation in chat

```
│ I could not find this in the portal data   │  no_answer state
│ you have access to. The Zeus team can      │
│ answer it.                                 │
│ [ Send to the Zeus team ]   Rephrase       │
├──────────────────────────────────────────┤
│ Send to the Zeus team                      │ form replaces the composer
│ The Zeus team will reply in Enquiries.     │
│ This conversation is attached.             │
│                                            │
│ Subject *                                  │
│ [ When is the next price change for lids? ]│
│ Category *                                 │
│ [ Pricing & commercial                   ▾]│
│ Related to                                 │
│ ( Product · CK-LID-12  × )                 │
│ Add a note                                 │
│ [ Anything the team should know          ] │
│ [ ] Urgent                                 │
│ [x] Visible to my Circle K colleagues      │
│ Attached: 2 questions and answers from     │
│ this conversation.                         │
│                          Cancel   [ Send ] │
└──────────────────────────────────────────┘

After "Send":

│                                            │
│   Sent to the Zeus team as ENQ-2026-0131.  │ centred system block, caption,
│   First response target: 1 working day.    │ reference is a link
│                                            │
├──────────────────────────────────────────┤
│ ┌────────────────────────────────────┬───┐ │ composer returns
│ │ Ask a question                     │ ↑ │ │
│ └────────────────────────────────────┴───┘ │
│ Automated answers from portal data. …      │
└──────────────────────────────────────────┘
                         ┌───────────────────────────────┐
                         │ Enquiry ENQ-2026-0131 sent  View│ toast
                         └───────────────────────────────┘
```

### 9.5 Admin: Assistant log with drawer

```
Administration  ›  Assistant log
Assistant log                                                              [ Export ]
412 questions · 356 answered · 38 sent to the Zeus team · 21 thumbs down · 14 need review

[1 Dec – 15 Dec 2026 ▾] [Outcome ▾] [Feedback ▾] (Needs review | Reviewed | All) [Organisation ▾] [Market ▾] [Engine ▾] [Search questions and answers]

┌────────────────┬──────────────────┬──────┬────────────────────────────────┬───────────┬─────┬───────────────────────┬───────────────┬──────────────┬─────────┐
│ Time           │ User             │Market│ Question                       │ Outcome   │ Src │ Feedback              │ Enquiry       │ Review       │ Engine  │
├────────────────┼──────────────────┼──────┼────────────────────────────────┼───────────┼─────┼───────────────────────┼───────────────┼──────────────┼─────────┤
│ 15 Dec, 10:42  │ Marta Nowak      │ PL   │ What did we spend on cups last │ Answered  │   2 │ Down · Wrong figure   │ –             │ Needs review │ Claude  │
│                │ Category mgr · CK│      │ quarter?                       │           │     │ or fact               │               │              │         │
│ 15 Dec, 10:17  │ Liam Doyle       │ IE   │ Where did batch B26-1165 go?   │ Answered  │   4 │ Up                    │ –             │              │ Built-in│
│                │ Market ops · CK  │      │ Batch · B26-1165               │           │     │                       │               │              │         │
│ 15 Dec, 09:58  │ Ingrid Berg      │ NO SE│ Can we claim for the damaged   │ Sensitive │   0 │ –                     │ ENQ-2026-0131 │ Needs review │ Claude  │
│                │ Compliance · CK  │      │ pallets on SHP-2026-0388?      │           │     │                       │               │              │         │
│ 15 Dec, 09:31  │ Liam Doyle       │ IE   │ Stock cover for CK-CUP-12 in   │ Answered  │   2 │ –                     │ –             │ Correct      │ Built-in│
│                │ Market ops · CK  │      │ Ireland                        │           │     │                       │               │              │         │
└────────────────┴──────────────────┴──────┴────────────────────────────────┴───────────┴─────┴───────────────────────┴───────────────┴──────────────┴─────────┘
                                                                                             1–50 of 412   ‹ ›

Drawer (640 px), first row opened:
┌──────────────────────────────────────────────────────────────┐
│ What did we spend on cups last quarter?                   [×] │
│ Marta Nowak · Category manager · 15 Dec 2026, 10:42           │
├──────────────────────────────────────────────────────────────┤
│ ASKED AS                                                      │
│ Organisation   Circle K          Markets          PL          │
│ Commercial data  Yes             Page             /commercial │
│ Context        None              Filters          Q3 2026     │
│                                                               │
│ ANSWER                                            ( Answered )│
│ Spend on cups in Q3 2026 was €412,300 across Poland. [1]      │
│ Sources                                                       │
│  1  Spend by category · Report · Q3 2026                      │
│  2  Price list PL 2026 · Document · v3                        │
│                                                               │
│ HOW IT WAS ANSWERED                                           │
│ Engine  Claude    Duration  2.4 s                             │
│ Lookup             Parameters                    Rows         │
│ spend.by_category  category=cups, range=2026-Q3     1         │
│ documents.search   type=price_list, market=PL       1         │
│                                                               │
│ FEEDBACK                                                      │
│ Down · Wrong figure or fact · "Q3 total on the report is      │
│ €398,900" · 15 Dec 2026, 10:44                                │
│                                                               │
│ CONVERSATION      Turn 2 of 4   ‹ Previous   Next ›   Open    │
│                                                               │
│ REVIEW                                                        │
│ Verdict *   ( Correct | Partly correct | Incorrect )          │
│ Cause *     [ Wrong record used                           ▾]  │
│ Corrected answer *                              Insert link   │
│ [ Spend on cups in Q3 2026 was €398,900 (Poland). The       ] │
│ [ earlier figure included lids. /reports/88                 ] │
│ [x] Show the correction to Marta in their chat and notify     │
│     them                                                      │
│ [ ] Use this answer when the same question is asked again     │
│ Internal note                                                 │
│ [                                                           ] │
├──────────────────────────────────────────────────────────────┤
│                                     Cancel   [ Save review ]  │
└──────────────────────────────────────────────────────────────┘
```

---

## 10. Changes to shared files (for the build plan)

- `components/layout/AppShell.jsx`: render launcher and panel; top-bar "Ask Zeus" button; `xl:pr-[400px]` on main when docked; rename nav item "Ask Zeus" to "Enquiries"; add "Assistant log" under Administration; avatar menu item "Ask Zeus history".
- `components/ui/Overlay.jsx`: toast stack offset while the launcher is visible (AST-014).
- `routes.js`: `/assistant`, `/assistant/:id`, `/admin/assistant-log` (`perm: 'assistant.review'`).
- `server/src/auth/permissions.js`: add `assistant.review`.
- New module components in `client/src/components/assistant/`: `AssistantProvider` (state, stream reader), `AssistantPanel`, `AnswerBlock`, `SourceList`, `HandoffForm`, `ConversationList`. The answer block is shared by the panel, the full page, the Enquiries ask box and the admin drawer.
- Spec follow-ups: ENQ-021 and acceptance test "Nothing in the interface states or implies an AI answer" (line 3184) are superseded by this document when the phase ships. The model provider, region and data-processing terms must be agreed with Circle K first (roadmap row 3); the privacy note copy in 3.14 depends on that agreement.
