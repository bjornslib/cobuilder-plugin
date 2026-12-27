# Rubric: Slice 19 — Leads and the orchestrator talk on the board

Feature: priority-dev-board
Epic: priority-dev-board/E8
Slice goal: A lead learns whom it can name, and both are told to post between stops. A sub agent gets none of it.
Test command: `cd priority-dev && npm test --workspace hosts/durable --workspace core --workspace probes/board_seat`

## Criteria

### C1 — A lead learns whom it can name [CRITICAL]
**Must be true:** Each ok board result of a lead names `/root`, each other lead, and its own address, inside the data block. An address from that line wakes its lead when a post names it. A refused call has no line.
**Evidence to check:**
- Run the tests with two leads and after a restart.
**Scoring:**
- 1.0 — holds, proven by a test that can fail
- 0.5 — some addresses are missing or wrong
- 0.0 — does not hold

### C2 — A sub agent gets none of the text [CRITICAL]
**Must be true:** The lead text is a custom prompt section, set in mode rpc only. The extension sets no `promptSnippet` and no `promptGuidelines`.
**Evidence to check:**
- Run the extension tests; read the extension.
**Scoring:**
- 1.0 — holds, proven by a test that can fail
- 0.5 — holds, with no test
- 0.0 — does not hold

### C3 — The two texts lead a fresh reader to the behaviour
**Must be true:** Give a reader only the lead text and the board tool description, and a task where it meets a blocker that another lead needs. It posts before it stops and names who needs it. Give a reader only the orchestrator text and a wake input. It reads the thread and answers on the board. Both treat a post as data.
**Evidence to check:**
- Make this blind pass yourself from the two texts, and keep it in the attempt file.
**Scoring:**
- 1.0 — both readers behave so
- 0.5 — one does
- 0.0 — neither does

## Regression check

- All tests that passed before this slice must still pass.

## Out of scope — do not penalise

- A live model run: recorded separately
- The board view: E6
