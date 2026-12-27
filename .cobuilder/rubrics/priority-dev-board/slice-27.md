# Rubric: Slice 27 — The orchestrator starts knowing its role

Feature: priority-dev-board
Epic: priority-dev-board/E8
Slice goal: Given only a goal, it names one lead, gives it the done criteria, and judges each stop. A host with an old store gets the new prompt. The five scenarios pass.
Test command: `cd priority-dev && npm test --workspace hosts/durable --workspace core --workspace probes/board_seat`

## Criteria

### C1 — One authored prompt for the orchestrator [CRITICAL]
**Must be true:** `priority-dev/agents/orchestrator.md` gives role, goals, process, and tools. It names each tool of the orchestrator and no other one. The reply rules stay in their file, are part of the instructions, and the tuning probe still reads them. The old instruction string and `goal_instructions.md` are gone.
**Evidence to check:**
- Read the files.
- Run the tool-name test.
- grep for the old names.
**Scoring:**
- 1.0 — all hold
- 0.5 — one part fails
- 0.0 — the old string remains the instructions

### C2 — A store that exists gets the new prompt [CRITICAL]
**Must be true:** A host that opens an existing store sets the instructions of the file.
**Evidence to check:**
- Run the test that opens a store twice with different instructions.
**Scoring:**
- 1.0 — tested
- 0.5 — holds untested
- 0.0 — old instructions remain

### C3 — The scenarios pass [CRITICAL]
**Must be true:** The five scenarios of the scenario runner pass with the new prompt, live.
**Evidence to check:**
- Read docs/plans/priority-dev-board/live-e8/slice-27-record.md.
**Scoring:**
- 1.0 — five of five
- 0.5 — four of five with the cause stated
- 0.0 — three or fewer, or not run

### C4 — The live run shows it [CRITICAL]
**Must be true:** Given only a goal, the orchestrator starts one named lead, gives it the goal with how to show it is met, and judges each stop.
**Evidence to check:**
- Read docs/plans/priority-dev-board/live-e8/slice-27-record.md: the command, the output, and the times of the run.
- Check that no key, token, or secret value is in the record.
**Scoring:**
- 1.0 — the record holds output of a real run that shows each part
- 0.5 — the record shows part of it, or states it with no output
- 0.0 — no record, or a run with a stand-in model

## Regression check

- All tests that passed before this slice must still pass.

## Out of scope — do not penalise

- raise_blocker (slice 28)
