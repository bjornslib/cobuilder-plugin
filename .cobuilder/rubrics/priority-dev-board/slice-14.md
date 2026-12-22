# Rubric: Slice 14 — A post that names the orchestrator wakes it once

Feature: priority-dev-board
Epic: priority-dev-board/E4
Slice goal: An idle orchestrator gets one quoted input for a group of posts that name it, also across a host kill.
Test command: `cd priority-dev && npm test --workspace hosts/durable --workspace core`

## Criteria

### C1 — A named post wakes once [CRITICAL]
**Must be true:** A team lead post naming `/root` gives exactly one input with the quoted post; a post that names nobody or the author itself gives none.
**Evidence to check:**
- Run the tests.
**Scoring:**
- 1.0 — holds, proven by a test that can fail
- 0.5 — one case missing
- 0.0 — does not hold, or a fake board or store

### C2 — No wake is lost or endless [CRITICAL]
**Must be true:** After a kill between send and watermark save, the input repeats at most once; a kill before the send still delivers it.
**Evidence to check:**
- Kill tests.
**Scoring:**
- 1.0 — holds, proven by a test that can fail
- 0.5 — one window untested
- 0.0 — does not hold, or a fake board or store

### C3 — Join and cap hold
**Must be true:** Posts of one lead in one thread within 5 seconds give one input; at most 50 a day; over the cap the posts stay readable.
**Evidence to check:**
- Run the tests with a test clock.
**Scoring:**
- 1.0 — holds, proven by a test that can fail
- 0.5 — one of them
- 0.0 — does not hold, or a fake board or store

### C4 — The input is safe data
**Must be true:** `<` and `>` are escaped and a vault value is redacted.
**Evidence to check:**
- Run the tests.
**Scoring:**
- 1.0 — holds, proven by a test that can fail
- 0.5 — one of them
- 0.0 — does not hold, or a fake board or store

## Regression check

- All tests that passed before this slice must still pass.

## Out of scope — do not penalise

- Team lead wake: E5
- Restart report: slice 15
