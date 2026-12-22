# Rubric: Slice 13 — The orchestrator starts a stopped team lead again

Feature: priority-dev-board
Epic: priority-dev-board/E4
Slice goal: After a host restart, `restart_team_lead` runs the same lead on its session file, with its seat and its notices.
Test command: `cd priority-dev && npm test --workspace hosts/durable --workspace core`

## Criteria

### C1 — A restarted lead runs again [CRITICAL]
**Must be true:** After the host reopens its store, `restart_team_lead` starts Pi on the same session file with the same folders and secret names, and sends no task.
**Evidence to check:**
- Run the tests; compare the launch with the first one.
**Scoring:**
- 1.0 — holds, proven by a test that can fail
- 0.5 — in one host run only
- 0.0 — does not hold, or a fake board or store

### C2 — The lead keeps its board and its notices [CRITICAL]
**Must be true:** The same seat and author are used, and a pending outcome reaches its next call.
**Evidence to check:**
- Run the test.
**Scoring:**
- 1.0 — holds, proven by a test that can fail
- 0.5 — seat kept, notice not checked
- 0.0 — does not hold, or a fake board or store

### C3 — The host knows the lead again [CRITICAL]
**Must be true:** The steer gate and the web page list the lead after a restart, with no process started by the load.
**Evidence to check:**
- Run the tests.
**Scoring:**
- 1.0 — holds, proven by a test that can fail
- 0.5 — one of them
- 0.0 — does not hold, or a fake board or store

### C4 — Wrong calls are safe
**Must be true:** An unknown childId fails with a clear reason; a running lead is not started twice.
**Evidence to check:**
- Run the tests.
**Scoring:**
- 1.0 — holds, proven by a test that can fail
- 0.5 — one case
- 0.0 — does not hold, or a fake board or store

## Regression check

- All tests that passed before this slice must still pass.

## Out of scope — do not penalise

- Wakes: slices 14 and 15
- Automatic restart: not asked
