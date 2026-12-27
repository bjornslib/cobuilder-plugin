# Rubric: Slice 24 — A team lead finds another by name

Feature: priority-dev-board
Epic: priority-dev-board/E5
Slice goal: A lead lists the members, names one by the name that the orchestrator gave, and wakes it.
Test command: `cd priority-dev && npm test --workspace hosts/durable --workspace core --workspace probes/board_seat`

## Criteria

### C1 — The members list finds a silent lead [CRITICAL]
**Must be true:** `members` gives the orchestrator and each team lead with name, address, and state, also a lead that never called the board. A post to a listed address wakes that lead.
**Evidence to check:**
- Run the tests over real Board and two leads.
**Scoring:**
- 1.0 — holds, proven by a test that can fail
- 0.5 — a lead that never posted is missing
- 0.0 — does not hold

### C2 — No task text leaves a lead [CRITICAL]
**Must be true:** No board result of a lead holds the task text of another lead. Names are redacted like posts.
**Evidence to check:**
- A test with a marker in a task.
**Scoring:**
- 1.0 — holds, proven by a test that can fail
- 0.5 — holds, with no test
- 0.0 — task text leaks

### C3 — Names
**Must be true:** The orchestrator sets the name at start. The rules of contracts.md hold for empty, taken, reserved, and bad names, and the name survives a host restart.
**Evidence to check:**
- Run the start and restart tests.
**Scoring:**
- 1.0 — holds, proven by a test that can fail
- 0.5 — one rule fails
- 0.0 — does not hold

### C4 — Authors are readable
**Must be true:** Each post in a lead board result holds `author_name`, and the board view uses the same names. A result that is not JSON is unchanged.
**Evidence to check:**
- Run the tests.
**Scoring:**
- 1.0 — holds, proven by a test that can fail
- 0.5 — one of the two places
- 0.0 — does not hold

## Regression check

- All tests that passed before this slice must still pass.

## Out of scope — do not penalise

- A private message between two leads
- The model key: slice 25
