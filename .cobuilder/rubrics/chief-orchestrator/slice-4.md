# Rubric: Slice 4 — After a studio start, every orchestrator comes back

Feature: chief-orchestrator
Epic: chief-orchestrator/C1
Slice goal: In a live stop and start, each open co-orchestrator returns with its prompt, tools, and team leads. A steer wakes its own lead, which keeps its Pi packages.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`
Paths: under `priority-dev/hosts/durable`, unless they start with `priority-dev/` or `docs/`.

## Criteria

### C1 — A restart widens nothing [CRITICAL]
**Must be true:** Before any turn or input, the host knows each orchestrator id, so none can write on its board. A restart sends no new grant.
**Evidence to check:**
- Run `cd priority-dev && npm test --workspace=priority-dev-durable-host -- restore_orchestrators`.
- Queue an input for a co-orchestrator, kill the host, and make its first turn call `board` with a post.
- Count the start messages. Then start a lead with a name that its starting message lacks.
- Kill the host between the card close and the start message, and restart it.
**Scoring:**
- 1.0 — no write is possible, each co-orchestrator has one start message, and a new name still waits
- 0.5 — the write block holds, but the start message cases are not all tested
- 0.0 — a restored orchestrator writes on a board, or gets a grant again

### C2 — Each open co-orchestrator comes back once with its own parts [CRITICAL]
**Must be true:** After a host kill, each open one has its prompt, tools, record model, team leads, reports, and wakes. A closed one does not return.
**Evidence to check:**
- Kill a host with two open co-orchestrators, one closed one, a lead each, a waiting wake, and an interrupted board call.
- After the restart, read each instruction set, tool list, model, lead owner, and input.
**Scoring:**
- 1.0 — each open one is complete, each report and wake arrives once, and the closed one stays closed
- 0.5 — the roles return, but leads, wakes, or reports are wrong or repeated
- 0.0 — an open co-orchestrator does not come back, or comes back as another role

### C3 — A studio stop is not an exit, a silent stop, or a stuck goal
**Must be true:** The team lead processes that ended with the studio open no item.
**Evidence to check:**
- Run the restore test with each process dead, and list the open items after one clock step past the silent stop time.
**Scoring:**
- 1.0 — no new item exists
- 0.5 — no exit item, but a silent stop item appears
- 0.0 — the restart opens an item for each dead lead

### C4 — A steer of the owner wakes its own lead
**Must be true:** A steer of an orchestrator starts its stopped lead on the same session, then arrives once. Other leads stay stopped.
**Evidence to check:**
- After the restart, steer one lead and count the starts and sends of the fake route.
**Scoring:**
- 1.0 — one start on the same session, one send, and no other start
- 0.5 — the lead wakes, but the session or the count is not checked
- 0.0 — the lead does not wake, or another lead wakes

### C5 — The live run shows it [CRITICAL]
**Must be true:** A studio stop and start with the chief and two co-orchestrators. It shows each one back, a steer that wakes its own lead, the Pi packages of that lead, and what was lost.
**Evidence to check:**
- Read `docs/plans/chief-orchestrator/live/slice-4-record.md`: the commands, the commit, the output, and the times of the run.
- Run `grep -nE '(ghp_|github_pat_|sk-|nvapi-|Bearer |[0-9]{8,10}:[A-Za-z0-9_-]{35})'` on the record. It finds nothing.
**Scoring:**
- 1.0 — real output shows each part, and no key, token, or secret value is in the record
- 0.5 — the record shows part of it, or states it with no output
- 0.0 — no record, a run with a stand-in model, or a secret value in the record

## Regression check

- All tests that passed before this slice must still pass.
- Files outside this scope remain unchanged, unless the slice report gives the reason: `orchestrator_start/restore_orchestrators.ts`, `team_lead_oversight/oversight_host.ts`, `team_lead_board/`, `board_wake/`. Tests, test support, and `DDD-VOCABULARY.md` can also change.

## Out of scope — do not penalise

- The wake of a stopped lead by a steer itself and the restart report (openrig-borrowings)
- Board targets to other orchestrators (slice 8)
- The stop of a co-orchestrator and the load figures (slices 6 and 5)
