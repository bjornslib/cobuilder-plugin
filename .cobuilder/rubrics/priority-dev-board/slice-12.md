# Rubric: Slice 12 — A host restart runs no call twice and reports it

Feature: priority-dev-board
Epic: priority-dev-board/E3
Slice goal: After `SIGKILL`, no call runs twice. The next call of the lead shows what was interrupted.
Test command: `cd priority-dev && npm test --workspace hosts/durable --workspace core --workspace probes/board_seat`

## Criteria

### C1 — No call runs twice or late [CRITICAL]
**Must be true:** After `SIGKILL` while queued, in flight, or after the commit, the post is on the board once or never, also after the seat loads again.
**Evidence to check:**
- Kill tests with real processes on the host.
**Scoring:**
- 1.0 — holds, proven by a test that can fail
- 0.5 — one kill point missing
- 0.0 — does not hold, or a fake board or store

### C2 — The lead learns of it once [CRITICAL]
**Must be true:** The next call of the same lead keeps its own result and holds `pending_outcomes` with the right text; the call after does not, once the response was written.
**Evidence to check:**
- Run the tests.
**Scoring:**
- 1.0 — holds, proven by a test that can fail
- 0.5 — text or repeat unchecked
- 0.0 — does not hold, or a fake board or store

### C3 — The budget holds
**Must be true:** A call over 90 seconds (a short value in tests) answers `outcome unknown`; a queued one never runs.
**Evidence to check:**
- Run the test.
**Scoring:**
- 1.0 — holds, proven by a test that can fail
- 0.5 — only one case
- 0.0 — does not hold, or a fake board or store

### C4 — Unread counts survive
**Must be true:** The last read ids are in the store and count right after a restart, per thread.
**Evidence to check:**
- Run the test.
**Scoring:**
- 1.0 — holds, proven by a test that can fail
- 0.5 — in memory
- 0.0 — does not hold, or a fake board or store

## Regression check

- All tests that passed before this slice must still pass.
- The probe under `priority-dev/probes/` is not imported by product code.

## Out of scope — do not penalise

- The `board-pending` input to the orchestrator: E4
- Wake rules
