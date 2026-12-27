# Rubric: Slice 20 — The page shows the own session of a team lead

Feature: openrig-borrowings
Epic: openrig-borrowings/E4
Slice goal: The conversation of a team lead shows its own messages, tool calls, and results, with vault values redacted. Only the coding harness adapter parses the file.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`

All paths start at `priority-dev/hosts/durable/`.

## Criteria

### C1 — No vault value reaches the page [CRITICAL]
**Must be true:** A value in a message, a tool argument, or a tool result shows as `[secret:NAME]`. Redaction comes before each cut.
**Evidence to check:**
- `cd priority-dev && npm test --workspace=priority-dev-durable-host -- own_session_entries conversation_route`
- One value sits across a cut point. Search the route answer for any part of 8 characters.
**Scoring:**
- 1.0 — all three places and the cut hold
- 0.5 — the cut is not tried
- 0.0 — a value or a part of it shows

### C2 — The view reads only a normal file, for you only [CRITICAL]
**Must be true:** A session file that is a link or a pipe gives an error with the cause and no target text. No page token gives 401.
**Evidence to check:**
- Run the two test files with a link to a marker file and with a pipe.
**Scoring:**
- 1.0 — all three hold, tested
- 0.5 — one has no test
- 0.0 — the marker shows, or the route is open

### C3 — Team lead text is data [CRITICAL]
**Must be true:** Markup and script text in an entry shows as text and runs nothing.
**Evidence to check:**
- Run `priority-dev/hosts/durable/test_support/web_page_preview.ts` with hostile entries. Use the ChromeDevTools MCP tools.
- Read the console and the page snapshot.
**Scoring:**
- 1.0 — shown as text in the browser
- 0.5 — proven by the component test only
- 0.0 — markup is rendered or runs

### C4 — The entries are right and cheap to read
**Must be true:** Messages, tool calls, and results show, and thinking blocks do not. A later poll reads only new lines. A changed file is read again. At most the newest 500 entries show, with a note.
**Evidence to check:**
- Run the `own_session_entries` tests. Read the line range of the second read.
**Scoring:**
- 1.0 — each part holds
- 0.5 — the changed file or the limit has no test
- 0.0 — wrong entries, or each poll reads all lines

### C5 — Only the adapter parses the file
**Must be true:** The scripted adapter passes the contract test for `session.entries`.
**Evidence to check:**
- `cd priority-dev && npm test --workspace=priority-dev-durable-host -- harness_contract no_harness_facts`
**Scoring:**
- 1.0 — both pass
- 0.5 — the member is not in the contract test
- 0.0 — a Pi fact is outside the adapter

### C6 — You can open the session
**Must be true:** "Open the session of <id>" shows under the selected row and opens "Own session". The switch gives the orchestrator entries. `#conv=<id>&src=own&entry=<n>` marks that entry. A failed read and an empty session say so.
**Evidence to check:**
- Use the preview page and the ChromeDevTools MCP tools for each step.
- Run `cd priority-dev && npm test --workspace=priority-dev-durable-host -- conversation_pane`.
**Scoring:**
- 1.0 — each step works in the browser
- 0.5 — only the component test shows them
- 0.0 — the session cannot be opened

### C7 — One poll is fast enough
**Must be true:** One poll on a session file of 10 MB ends within 2 seconds, with team leads over ssh. The evidence states the time, the size, and the machine.
**Evidence to check:**
- Read the files in `.cobuilder/rubrics/openrig-borrowings/evidence/`, or the live record of C8.
**Scoring:**
- 1.0 — 2 seconds or less, with the command, size, and machine
- 0.5 — within the limit, but not over ssh
- 0.0 — over 2 seconds, or no measurement

### C8 — The live run shows it
**Must be true:** On the studio, the page shows the session of a real team lead with its tool calls.
**Evidence to check:**
- Read `docs/plans/openrig-borrowings/live/slice-20-record.md`: the command, the output, and the times.
- `grep -nE 'sk-[A-Za-z0-9_-]{16,}|nvapi-|gh[pousr]_[A-Za-z0-9]{16,}|github_pat_|[0-9]{8,}:[A-Za-z0-9_-]{30,}|token=[0-9a-f]{16,}' docs/plans/openrig-borrowings/live/slice-20-record.md` prints nothing.
- The record holds no key, token, or secret value.
**Scoring:**
- 1.0 — real output shows the entries
- 0.5 — stated with no output
- 0.0 — no record, a run with a stand-in model, or a secret value in the record

## Regression check

- All tests that passed before this slice still pass, also the orchestrator conversation view.
- A new edge is in `docs/architecture/contexts/cobuilder-priority/boundary.yaml`.
- Files outside this scope stay unchanged, apart from tests and test support: `conversation_view/`, `stop_delivery/session_read.ts`, `coding_harness/`, `engineer_channels/`.

## Out of scope — do not penalise

- Status, line, context, and cost on the rows (slice 21)
- An encoded form of a vault value (the redactor matches exact text)
- A control that changes a team lead
