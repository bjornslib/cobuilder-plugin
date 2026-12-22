# Rubric: Slice 15 — A restart reports each interrupted call to the orchestrator

Feature: priority-dev-board
Epic: priority-dev-board/E4
Slice goal: After a restart, one `board-pending` input for each lead names the interrupted calls.
Test command: `cd priority-dev && npm test --workspace hosts/durable --workspace core`

## Criteria

### C1 — The orchestrator learns of each interrupted call [CRITICAL]
**Must be true:** After a restart, one `board-pending` input for each lead names every interrupted call, with no new post.
**Evidence to check:**
- Run the kill tests.
**Scoring:**
- 1.0 — holds, proven by a test that can fail
- 0.5 — one call type
- 0.0 — does not hold, or a fake board or store

### C2 — At most one repeat [CRITICAL]
**Must be true:** A kill after send and before the mark repeats once; a further restart sends no copy.
**Evidence to check:**
- Kill tests.
**Scoring:**
- 1.0 — holds, proven by a test that can fail
- 0.5 — not tested at the window
- 0.0 — does not hold, or a fake board or store

### C3 — The mark is its own
**Must be true:** `orchestrator_notified` is separate from `lead_reported`, and the input does not count against the cap.
**Evidence to check:**
- Read the store in the test.
**Scoring:**
- 1.0 — holds, proven by a test that can fail
- 0.5 — one of them
- 0.0 — does not hold, or a fake board or store

## Regression check

- All tests that passed before this slice must still pass.

## Out of scope — do not penalise

- Lead wake: E5
