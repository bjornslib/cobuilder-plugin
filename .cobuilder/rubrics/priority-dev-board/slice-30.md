# Rubric: Slice 30 — A team works a blocker with no process in the task

Feature: priority-dev-board
Epic: priority-dev-board/E8
Slice goal: In three live runs, a lead raises a blocker, the right member answers, and the lead finishes. No task names the board.
Test command: `cd priority-dev && npm test --workspace hosts/durable --workspace core --workspace probes/board_seat`

## Criteria

### C1 — Three live runs pass [CRITICAL]
**Must be true:** In each of three runs, with no prompt change between them, a lead meets a blocker, raises it to the member who can help, gets the answer, and finishes. No task text names the board, a blocker, or another lead's role in the process.
**Evidence to check:**
- Read docs/plans/priority-dev-board/live-e8/slice-30-record.md: the three task texts, board threads, and end states.
**Scoring:**
- 1.0 — three of three
- 0.5 — two of three
- 0.0 — one or none

### C2 — The scenario repeats the run [CRITICAL]
**Must be true:** The scenario runner holds this case and checks the board thread, the answer, and the finished work by effect.
**Evidence to check:**
- Read the scenario and its test.
**Scoring:**
- 1.0 — checks effects
- 0.5 — checks text only
- 0.0 — no scenario

### C3 — No press was needed
**Must be true:** The answer reached the raiser with no press of the engineer in each run.
**Evidence to check:**
- Read the record.
**Scoring:**
- 1.0 — no press in three runs
- 0.5 — one press
- 0.0 — more

## Regression check

- All tests that passed before this slice must still pass.

## Out of scope — do not penalise

- A blocker that only the engineer can answer
