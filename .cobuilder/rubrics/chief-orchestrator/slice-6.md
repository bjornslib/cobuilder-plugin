# Rubric: Slice 6 — You stop a co-orchestrator

Feature: chief-orchestrator
Epic: chief-orchestrator/C1
Slice goal: Stop, then its confirm row, stops its turn and its team leads, closes its items, and frees its place. No later press, steer, or start of the studio runs them again.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`
Paths: under `priority-dev/hosts/durable`, unless they start with `priority-dev/` or `docs/`.

## Criteria

### C1 — One press stops the turn and each team lead [CRITICAL]
**Must be true:** `POST /api/orchestrator/stop` aborts its running turn, ends each marked process of its leads, closes its items as `withdrawn`, and marks `stopped by engineer`.
**Evidence to check:**
- Run `cd priority-dev && npm test --workspace=priority-dev-durable-host -- stop_orchestrator`.
- Stop one during a run, with a real marked process for each lead. Then search `/proc` for `PRIORITY_TEAM_LEAD`.
- Read its items, lead records, and the record.
**Scoring:**
- 1.0 — the turn stops, no process stays, each item is closed, each lead has `noRestart`, and no exit item opens
- 0.5 — it stops, but a process, an item, or a mark is left
- 0.0 — the turn or a team lead keeps running

### C2 — Nothing runs it again [CRITICAL]
**Must be true:** No later press, steer, restart tool, board wake, Board post, host restart, or studio start runs its turns or leads.
**Evidence to check:**
- After the stop, try each of those paths, and count route starts and model calls.
- Kill the host and restart it, then count again.
**Scoring:**
- 1.0 — each path starts nothing, before and after the restart
- 0.5 — press and steer are blocked, but a wake, a held post, or the restart is not tested
- 0.0 — any path runs it again

### C3 — Only you stop, and only that one [CRITICAL]
**Must be true:** The route needs the page token. It refuses the chief and an unknown id. Other orchestrators and their leads keep running.
**Evidence to check:**
- Post with no token, with the chief id, and with an unknown id. Then stop one of two co-orchestrators.
**Scoring:**
- 1.0 — the three bad posts change nothing, and the other goal is untouched
- 0.5 — the token check holds, but the chief or the neighbour case is not tested
- 0.0 — a post with no token stops one, or a stop harms another goal

### C4 — The place is free
**Must be true:** After a stop, a confirm succeeds that the full number refused before.
**Evidence to check:**
- Set the number to 1, start one, stop it, and confirm a second card.
**Scoring:**
- 1.0 — the second starts, and the stopped one stays listed as closed or leaves the list
- 0.5 — the place is free only after a host restart
- 0.0 — the place stays used

### C5 — The page stops one after a second press
**Must be true:** The row of each open co-orchestrator has a `Stop <name>` button, with no selection. The chief row has none. A confirm row names the number of team leads.
**Evidence to check:**
- Serve the real web page from a fake host with two co-orchestrators.
- Browser check with the ChromeDevTools MCP tools: press Stop once, check that nothing stopped, press again, and read the console messages.
- Compare the states with `interaction-design.md`, section 3.2 (StopButton).
**Scoring:**
- 1.0 — the confirm row, `Stopping…`, the error text, and the host-down state match
- 0.5 — the stop works, but the confirm row or a state is wrong
- 0.0 — one press stops it, or the button does not work

## Regression check

- All tests that passed before this slice must still pass.
- Files outside this scope remain unchanged, unless the slice report gives the reason: `orchestrator_start/stop_orchestrator.ts`, `stop_delivery/`, `engineer_channels/web_gateway.ts`, `engineer_channels/web_page/`. Tests, test support, and `DDD-VOCABULARY.md` can also change.

## Out of scope — do not penalise

- The orchestrator list and its selection (slice 11)
- The `stop_orchestrator` tool of the chief and stop rules (slice 23)
- The stop at a cost target (slice 21)
