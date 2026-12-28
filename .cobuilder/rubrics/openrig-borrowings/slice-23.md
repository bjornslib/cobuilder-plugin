# Rubric: Slice 23 — A day report on the web page

Feature: openrig-borrowings
Epic: openrig-borrowings/E6
Slice goal: The page shows what ran, what was sent without you, what waits, and each source that could not be read. No model runs.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`

All paths start at `priority-dev/hosts/durable/`. The section table is in `docs/plans/openrig-borrowings/epic-E6-design.md`.

## Criteria

### C1 — Each section holds its records and no others
**Must be true:** Each of the seven sections follows its row of the table, inside the time span of the report. Each count matches its lines. A claimed done reads "not checked".
**Evidence to check:**
- `cd priority-dev && npm test --workspace=priority-dev-durable-host -- day_report report_sources`
- Seeded records sit inside and outside the span, for each section.
**Scoring:**
- 1.0 — all seven sections have both cases
- 0.5 — a section has no case
- 0.0 — a wrong or missing record

### C2 — No send without you is missing [CRITICAL]
**Must be true:** Each unpressed steer, Board steer, and Board post shows, also the fixed steer after a blocker reply. A lost steer says "lost". A pressed send does not show there.
**Evidence to check:**
- Run a test that makes each kind of send through its real function, then builds the report.
**Scoring:**
- 1.0 — each kind shows, with the lost and pressed cases
- 0.5 — proven from seeded records only
- 0.0 — a send is missing

### C3 — A failed source is never quiet [CRITICAL]
**Must be true:** A source that throws goes to the unread list with a redacted cause. The tone is `partial`, also when each section is empty.
**Evidence to check:**
- Run the failing source case, one time for each source.
**Scoring:**
- 1.0 — each source gives `partial`
- 0.5 — only one source is tried
- 0.0 — the report reads quiet or fails in full

### C4 — The report only reads, and is guarded [CRITICAL]
**Must be true:** The request calls no model, reads no session file, calls no team lead machine, and writes nothing. No page token gives 401. No vault value shows.
**Evidence to check:**
- `cd priority-dev && npm test --workspace=priority-dev-durable-host -- web_gateway_day`
- The test fails on any model or machine call, and compares the store before and after.
**Scoring:**
- 1.0 — each part holds, tested
- 0.5 — one part has no test
- 0.0 — a model call, a write, or an open route

### C5 — Today is built, and an empty past day says so
**Must be true:** Today is built at the request. Its span starts at the end of the newest stored report, else 24 hours before the build. It ends at the build. A past date with no stored report gives 404. The page lists today and six days before it.
**Evidence to check:**
- Run the gateway and view tests. One case has a stored report, and one has none.
**Scoring:**
- 1.0 — each part holds, also both span cases
- 0.5 — one part has no test
- 0.0 — a past date builds a new report, or the span is wrong

### C6 — The tab works in a browser
**Must be true:** Day report is the fourth tab, opens on today, and does not poll. It shows the headings in order, the unread block first in red, and record links that open their targets.
**Evidence to check:**
- Run `priority-dev/hosts/durable/test_support/web_page_preview.ts`. Use the ChromeDevTools MCP tools.
- Watch the network list for a minute. Open one past day and one record link.
- Check the quiet text, the partial block, and a failed request with Retry.
- Run `cd priority-dev && npm test --workspace=priority-dev-durable-host -- day_report_view`.
**Scoring:**
- 1.0 — each state shows with no console error
- 0.5 — only the component test shows them
- 0.0 — no tab

## Regression check

- All tests that passed before this slice still pass. A Board send still works when its record write is added.
- A new module or edge is in `docs/architecture/contexts/cobuilder-priority/boundary.yaml`.
- Files outside this scope stay unchanged, apart from tests and test support: `day_report/`, `board_wake/lead_steers/`, `orchestrator_board/`, `engineer_channels/`.

## Out of scope — do not penalise

- Stored reports, the Telegram send, and `--report-at` (slice 24)
- A link to an own session entry (slice 25)
- A check that a claimed done is true (slice 27)
- A team lead that said done and then ran again
