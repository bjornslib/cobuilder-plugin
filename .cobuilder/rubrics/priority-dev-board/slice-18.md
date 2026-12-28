# Rubric: Slice 18 — A lead that waits on you needs your press

Feature: priority-dev-board
Epic: priority-dev-board/E5
Slice goal: A lead that asked you something gets no steer without your Allow, also after a restart.
Test command: `cd priority-dev && npm test --workspace hosts/durable --workspace core`

## Criteria

### C1 — A waiting lead is never woken without a press [CRITICAL]
**Must be true:** A lead whose newest Reading asks the engineer, or failed, or is being read, gets no steer; an attention item opens.
**Evidence to check:**
- Run the tests; include a failed read and a read in progress.
**Scoring:**
- 1.0 — holds, proven by a test that can fail
- 0.5 — one of the states
- 0.0 — does not hold

### C2 — The hold survives a restart [CRITICAL]
**Must be true:** After a host restart the lead still waits.
**Evidence to check:**
- Restart test.
**Scoring:**
- 1.0 — holds, proven by a test that can fail
- 0.5 — in memory only
- 0.0 — does not hold

### C3 — The press sends the same line [CRITICAL]
**Must be true:** Allow sends the fixed line once, also after an earlier steer for the thread, and is exempt from the cap; Deny sends nothing.
**Evidence to check:**
- Run the press tests.
**Scoring:**
- 1.0 — holds, proven by a test that can fail
- 0.5 — one path
- 0.0 — does not hold

### C4 — The hold ends
**Must be true:** After a steer reaches the lead after that stop, the next post wakes it with no press.
**Evidence to check:**
- Run the test.
**Scoring:**
- 1.0 — holds, proven by a test that can fail
- 0.5 — -
- 0.0 — does not hold

## Regression check

- All tests that passed before this slice must still pass, and the vendored copies of the core match.

## Out of scope — do not penalise

- The board view: E6
- Prompts: E8
