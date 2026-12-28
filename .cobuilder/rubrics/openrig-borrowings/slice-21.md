# Rubric: Slice 21 — Every item closes with one reason and keeps a record

Feature: openrig-borrowings
Epic: openrig-borrowings/E5
Slice goal: You see each closed item with its reason, time, and answer. This covers gate, question, board post, and grant items.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`

All paths start at `priority-dev/hosts/durable/`. The reason table is in `docs/plans/openrig-borrowings/epic-E5-design.md`.

## Criteria

### C1 — Each close writes one record with the right reason [CRITICAL]
**Must be true:** Each row of the reason table for these four kinds gives that reason and that author. The record holds the item, the time, and the answer. One commit writes the record and retires the item.
**Evidence to check:**
- `cd priority-dev && npm test --workspace=priority-dev-durable-host -- closed_item later_facts`
- Each table row has a case. A kill test never leaves an item both open and closed, or neither.
**Scoring:**
- 1.0 — each row holds and is tested
- 0.5 — a row has no case, or the commit is not tested
- 0.0 — a close leaves no record

### C2 — One item gives one record and one act [CRITICAL]
**Must be true:** Two presses, or a press with `/allow` or with a steer, give one record and one act.
**Evidence to check:**
- Run the concurrent cases in `closed_item` and `grant_press`.
**Scoring:**
- 1.0 — one of each in every case
- 0.5 — only two page presses are tried
- 0.0 — two records or two acts

### C3 — The closed route is guarded and redacted [CRITICAL]
**Must be true:** `GET /api/items/closed` with no page token gives 401. A vault value in the text or the answer shows as `[secret:NAME]`.
**Evidence to check:**
- `cd priority-dev && npm test --workspace=priority-dev-durable-host -- web_gateway_closed`
**Scoring:**
- 1.0 — both hold, tested
- 0.5 — one has no test
- 0.0 — open route or a value shows

### C4 — An item that still waits stays open
**Must be true:** A stale Allow, a failed Allow of a grant item, and a new stop with no earlier steer close no item. A held Board steer still closes at the first stop after a steer reached the lead, and it now writes a record. Records come newest first and survive a host restart.
**Evidence to check:**
- Run the `later_facts` and `web_gateway_closed` tests.
**Scoring:**
- 1.0 — each part holds
- 0.5 — the restart case is missing
- 0.0 — a waiting item closes

### C5 — The page shows the closed list
**Must be true:** "Closed items (n)" is closed by default. It shows reason, number, text, answer, and time for every team lead. An empty list says "No item is closed yet.". A failed load offers Retry.
**Evidence to check:**
- Run `priority-dev/hosts/durable/test_support/web_page_preview.ts` with closed items. Use the ChromeDevTools MCP tools.
- Run `cd priority-dev && npm test --workspace=priority-dev-durable-host -- closed_items`.
**Scoring:**
- 1.0 — each state shows in the browser with no console error
- 0.5 — only the component test shows them
- 0.0 — no list

## Regression check

- All tests that passed before this slice still pass, also each press test.
- Files outside this scope stay unchanged, apart from tests and test support: `attention_notification/`, `engineer_channels/`, `orchestrator_board/`, `waiting_lead/`.

## Out of scope — do not penalise

- The reasons of a process exit item (slice 22) and of a silent stop (slice 29)
- The day report (slice 23)
- Items that closed before this epic
