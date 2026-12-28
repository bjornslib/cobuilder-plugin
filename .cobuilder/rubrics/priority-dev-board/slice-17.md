# Rubric: Slice 17 — A post that names a team lead wakes it

Feature: priority-dev-board
Epic: priority-dev-board/E5
Slice goal: A named idle lead gets the fixed line once, at most 10 an hour, with no post text.
Test command: `cd priority-dev && npm test --workspace hosts/durable --workspace core`

## Criteria

### C1 — The named lead gets the fixed line only [CRITICAL]
**Must be true:** Exactly `Read board thread <id>`, no post text, through the steer gate; the author and unnamed leads get nothing.
**Evidence to check:**
- Run the tests.
**Scoring:**
- 1.0 — holds, proven by a test that can fail
- 0.5 — text or gate unchecked
- 0.0 — does not hold

### C2 — Once, within the cap [CRITICAL]
**Must be true:** One steer for one dedupe key, also across a restart; at most 10 an hour for a lead.
**Evidence to check:**
- Run the tests.
**Scoring:**
- 1.0 — holds, proven by a test that can fail
- 0.5 — one of them
- 0.0 — does not hold

### C3 — No wake is dropped by the orchestrator path
**Must be true:** An entry that names the orchestrator and a lead gives both; old entries from before E5 send nothing.
**Evidence to check:**
- Run the tests.
**Scoring:**
- 1.0 — holds, proven by a test that can fail
- 0.5 — one case
- 0.0 — does not hold

### C4 — A dead lead is safe
**Must be true:** A steer to a lead with no process is not lost silently in a loop and crashes nothing.
**Evidence to check:**
- Run the test.
**Scoring:**
- 1.0 — holds, proven by a test that can fail
- 0.5 — crash or retry loop
- 0.0 — does not hold

## Regression check

- All tests that passed before this slice must still pass, and the vendored copies of the core match.

## Out of scope — do not penalise

- The waiting hold: slice 18
