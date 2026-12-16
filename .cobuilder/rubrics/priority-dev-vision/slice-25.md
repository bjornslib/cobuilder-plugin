# Rubric: Slice 25 — The conversation view

Feature: priority-dev-vision
Epic: priority-dev-vision/E8
Slice goal: A read-only tab on the web page lists each Durable conversation of the store and shows its entries in order, with tool calls and results, gate decisions, authorization records, and attention items, a filter by kind, and a link for each entry. A live check shows the orchestrator's tool calls of a real job
Test command: `cd priority-dev && npm test --workspace hosts/durable`

## Criteria

### C1 — The routes give every conversation and entry [CRITICAL]
**Must be true:** `GET /api/conversations` lists the orchestrator and each team lead of the store. `GET /api/conversation/<id>` gives its entries in order with `n`, `kind`, and text: inputs, assistant text, tool calls with their arguments, tool results, gate decisions, authorization records, and attention items. `?after=<n>` gives only later entries. Both routes need the page token, and neither writes to the store.
**Evidence to check:**
- Host tests with a scripted model that starts a team lead and steers it: the lists, the kinds, the order, `after`, a request with no token, and the store unchanged.
**Scoring:**
- 1.0 — all tested
- 0.5 — the list and the entries, but `after`, the token, or read-only untested
- 0.0 — no routes

### C2 — Every text goes through redact [CRITICAL]
**Must be true:** The routes take a redact function. A test with a fake redactor shows that each text the routes return is the redactor's output, including tool arguments and results. With no function, text passes as it is.
**Evidence to check:**
- A route test with a fake redactor.
**Scoring:**
- 1.0 — tested over every kind
- 0.5 — tested over some kinds
- 0.0 — no redact function

### C3 — The tab works on the page
**Must be true:** The web page has a tab that lists the conversations and shows the entries of the chosen one, with a filter by kind and a link `#conv=<id>&entry=<n>` that opens that entry at load. The existing page tests still pass.
**Evidence to check:**
- Page tests (the style of `page_view.test.ts`), and a screenshot of the live page in the evidence file.
**Scoring:**
- 1.0 — list, entries, filter, and link tested, and the screenshot shows a real job
- 0.5 — the tab shows entries, but the filter or the link is untested
- 0.0 — no tab

## Regression check

- All tests that passed before this slice must still pass.
- Files outside the slice scope must remain unchanged. Scope: priority-dev/hosts/durable/conversation_view/ (new), the route wiring in engineer_channels/web_gateway.ts, the tab in engineer_channels/web_page/, and the evidence file of this slice.

## Out of scope — do not penalise

- The redactor itself (slice 24).
- Editing or deleting an entry.
