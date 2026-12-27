# Rubric: Slice 10 — The wake cap opens an item

Feature: chief-orchestrator
Epic: chief-orchestrator/C2
Slice goal: At the cap of one orchestrator, an item names the threads. The other orchestrators still wake.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`
Paths: under `priority-dev/hosts/durable`, unless they start with `priority-dev/` or `docs/`.

## Criteria

### C1 — The count of one orchestrator never blocks another [CRITICAL]
**Must be true:** Each orchestrator has its own count of 50 wake inputs for each UTC day. At the cap of one, the others still wake.
**Evidence to check:**
- Run `cd priority-dev && npm test --workspace=priority-dev-durable-host -- wake_restart`.
- Send 51 wakes to one orchestrator, then one to each other one.
**Scoring:**
- 1.0 — the 51st gives no input, and each other one gets its input
- 0.5 — the counts are apart, but the chief and a co-orchestrator are not both tested
- 0.0 — one count stops another orchestrator

### C2 — The cap opens one item and drops no post [CRITICAL]
**Must be true:** At the cap, one item of kind `wake-cap` names the threads and the orchestrator. Each post stays on its board.
**Evidence to check:**
- Send ten posts over the cap. List the open items and read the boards.
- Kill the host at the cap, restart it, and send one more.
**Scoring:**
- 1.0 — one item that names each held thread, all posts on the boards, and no new allowance after a restart
- 0.5 — one item opens, but it misses threads, or the restart is not tested
- 0.0 — a post is lost, no item opens, or an item opens for each post

### C3 — The count starts again each UTC day
**Must be true:** After the UTC day changes, the orchestrator wakes again. A store of the old outbox form still loads.
**Evidence to check:**
- Run the test with a fake clock over midnight UTC, and with a saved outbox that has no `sentBy` field.
**Scoring:**
- 1.0 — both cases hold
- 0.5 — the new day is tested, but not the old store
- 0.0 — the count never resets, or the host fails on the old store

### C4 — The page shows the cap item
**Must be true:** The item shows on the page with the name of its orchestrator and the threads.
**Evidence to check:**
- Serve the real web page from a fake host that is at the cap of a co-orchestrator.
- Browser check with the ChromeDevTools MCP tools: take a snapshot and read the console messages.
**Scoring:**
- 1.0 — the item names its owner and threads as text
- 0.5 — the item shows with no owner or no thread
- 0.0 — the page shows no item

## Regression check

- All tests that passed before this slice must still pass.
- Files outside this scope remain unchanged, unless the slice report gives the reason: `board_wake/board_wake.ts`, `board_wake/wake_outbox.ts`, `attention_notification/attention_item.ts`, `engineer_channels/web_page/`. Tests, test support, and `DDD-VOCABULARY.md` can also change.

## Out of scope — do not penalise

- The value `limits.wake_cap` from the config file (slice 19)
- The decide list and its order (slice 12)
