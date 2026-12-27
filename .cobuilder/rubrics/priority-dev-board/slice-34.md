# Rubric: Slice 34 — A second harness needs no change to the route

Feature: priority-dev-board
Epic: priority-dev-board/E9
Slice goal: The route tests pass with a scripted harness that differs from Pi, no Pi word is left in the route, and a live Pi lead still meets a goal.
Test command: `cd priority-dev && npm test --workspace hosts/durable --workspace core --workspace probes/board_seat`

## Criteria

### C1 — The route and the launch name no harness [CRITICAL]
**Must be true:** No Pi flag, event name, or session file layout is in the team lead route or in the launch outside the Pi adapter folder, and a test fails when one comes back.
**Evidence to check:**
- Run the source test.
- Add a Pi event name to the route in a scratch copy and see it fail.
**Scoring:**
- 1.0 — a test fails on the added name
- 0.5 — holds, with no such test
- 0.0 — Pi facts remain in the route

### C2 — A scripted harness that differs works [CRITICAL]
**Must be true:** The route behaviour (start, stop, steer and its answer, board call, restart, last response) passes with Pi and with a scripted adapter that has other line names, another session format, and another steer reply.
**Evidence to check:**
- Read the route tests and run them.
**Scoring:**
- 1.0 — the same behaviours run on both
- 0.5 — a few behaviours run on the scripted one
- 0.0 — Pi only

### C3 — The harness values of the launch come from the adapter
**Must be true:** The launch script gets the agent folder variable name and the command from the adapter.
**Evidence to check:**
- Read the launch and run its tests.
**Scoring:**
- 1.0 — both come from the adapter
- 0.5 — one is still fixed
- 0.0 — both are fixed

### C4 — No unused member
**Must be true:** Each member of the adapter has a production caller.
**Evidence to check:**
- For each member, find the caller.
**Scoring:**
- 1.0 — each has one
- 0.5 — one has none
- 0.0 — several have none

### C5 — The live run shows it [CRITICAL]
**Must be true:** A live Pi team lead still meets a goal, takes a steer, and uses the board through the adapter.
**Evidence to check:**
- Read docs/plans/priority-dev-board/live-e9/slice-34-record.md: the command, the output, and the times of the run.
- Check that no key, token, or secret value is in the record.
**Scoring:**
- 1.0 — the record holds output of a real run that shows each part
- 0.5 — the record shows part of it, or states it with no output
- 0.0 — no record, or a run with a stand-in model

## Regression check

- All tests that passed before this slice must still pass.

## Out of scope — do not penalise

- A second product adapter
- The role prompt (E8)
