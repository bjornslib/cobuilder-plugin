# Rubric: Slice 25 — A bad team file fails with the exact reason

Feature: openrig-borrowings
Epic: openrig-borrowings/E6
Slice goal: A file with an unknown field or a policy field loads nothing and names the fault. So does a goal with a `secret:` or `repo:` word, or a line that starts with `Check:`.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`

All paths start at `priority-dev/hosts/durable/`.

## Criteria

### C1 — A file outside the closed format loads nothing [CRITICAL]
**Must be true:** An unknown field at any level, a policy field, and a missing `version`, `name`, or `goal` fail. So do a wrong version, a control or format character, a file over 65 536 bytes, and a bad name.
**Evidence to check:**
- `cd priority-dev && npm test --workspace=priority-dev-durable-host -- team_file.test web_gateway_team_file`
- One unknown field sits inside `teamLead`.
**Scoring:**
- 1.0 — each fault has a case, and each fails
- 0.5 — some faults have no case
- 0.0 — one bad file loads

### C2 — A goal carries no word that the host acts on [CRITICAL]
**Must be true:** A `secret:` or `repo:` word anywhere in the goal fails, also in bold or quotes. A line that starts with `Check:` fails.
**Evidence to check:**
- Run the goal cases of `team_file.test`, with a word in mid sentence and with marks around it.
**Scoring:**
- 1.0 — each form fails
- 0.5 — only a whole line form fails
- 0.0 — a word gets through

### C3 — The fault leaks no value and the route is guarded [CRITICAL]
**Must be true:** The message names the field and the line, and quotes no value of the file. No page token gives 401. No Telegram message and no model tool loads a file.
**Evidence to check:**
- Run the gateway tests with a marker as the bad value. The marker is not in the answer or the log.
**Scoring:**
- 1.0 — all parts hold and are tested
- 0.5 — one part has no test
- 0.0 — the value is quoted, or the route is open

### C4 — Loading starts nothing
**Must be true:** A good file starts no team lead, opens no item, and reads no secret.
**Evidence to check:**
- Run the good file case. Count starts, items, and vault reads.
**Scoring:**
- 1.0 — all three are zero
- 0.5 — only the start count is checked
- 0.0 — something starts

### C5 — The page shows the fault
**Must be true:** "Start from a team file…" sits at the top of the team lead column. A bad file shows "The file did not load." with the exact reason as text. The same file can be picked again.
**Evidence to check:**
- Run `priority-dev/hosts/durable/test_support/web_page_preview.ts`. Pick a bad file with the ChromeDevTools MCP tools, two times.
- Run `cd priority-dev && npm test --workspace=priority-dev-durable-host -- team_file_dialog`.
**Scoring:**
- 1.0 — button, reason, and second pick work in the browser
- 0.5 — only the component test shows them
- 0.0 — no dialog

## Regression check

- All tests that passed before this slice still pass.
- A new module or edge is in `docs/architecture/contexts/cobuilder-priority/boundary.yaml`.
- Files outside this scope stay unchanged, apart from tests and test support: `team_file/`, `engineer_channels/`, `DDD-VOCABULARY.md`.

## Out of scope — do not penalise

- The card, the hash, the confirm, and the start (slice 26)
- A judgement of the free text of a goal
- A file registry, or a Telegram form
