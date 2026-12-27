# Rubric: Slice 16 — The policy decides a board steer

Feature: priority-dev-board
Epic: priority-dev-board/E5
Slice goal: `board-steer` is ALLOW for a known lead that does not wait, ASK for one that waits, and DENY for an unknown lead.
Test command: `cd priority-dev && npm test --workspace hosts/durable --workspace core`

## Criteria

### C1 — Verdicts are right [CRITICAL]
**Must be true:** Through the real policy file: ALLOW for a known lead not waiting; ASK when the newest Reading has `needs_human` not false, `stop_kind` question, or state failed; DENY for an unknown lead.
**Evidence to check:**
- Run core and policy tests.
**Scoring:**
- 1.0 — holds, proven by a test that can fail
- 0.5 — one branch untested or built from raw rule objects
- 0.0 — does not hold

### C2 — Other kinds are unchanged [CRITICAL]
**Must be true:** `continue`, `reply`, `board-post` and others decide as before.
**Evidence to check:**
- Run the tests.
**Scoring:**
- 1.0 — holds, proven by a test that can fail
- 0.5 — one kind unchecked
- 0.0 — does not hold

### C3 — An old policy file gets the rule
**Must be true:** A file without a board-steer rule gets it on open; a file that has one, or a broken file, is left as it is.
**Evidence to check:**
- Run the tests.
**Scoring:**
- 1.0 — holds, proven by a test that can fail
- 0.5 — one case
- 0.0 — does not hold

## Regression check

- All tests that passed before this slice must still pass, and the vendored copies of the core match.

## Out of scope — do not penalise

- Sending: slice 17
- The press: slice 18
