# Rubric: Slice 36 — An answer wakes a stopped lead

Feature: priority-dev-board
Epic: priority-dev-board/E9
Slice goal: An Allow press for a stopped lead starts it on its session, then sends once.
Test command: `cd priority-dev && npm test --workspace hosts/durable --workspace core --workspace probes/board_seat`

## Criteria

### C1 — An Allow press restarts a stopped lead, then sends once [CRITICAL]
**Must be true:** For an attention item of a team lead with no process, Allow starts the lead on its session and then sends the steer exactly once. A second press sends nothing.
**Evidence to check:**
- Run the press tests.
**Scoring:**
- 1.0 — proven for a held board steer and for an orchestrator steer
- 0.5 — proven for one of the two
- 0.0 — the press fails or sends twice

### C2 — The checks stay [CRITICAL]
**Must be true:** A running lead is not started again. The stale-reading and sent-once checks still stop a press. A Deny starts nothing.
**Evidence to check:**
- Run the press tests.
**Scoring:**
- 1.0 — each case has a test
- 0.5 — one case has none
- 0.0 — a check is lost

### C3 — A failed restart loses nothing
**Must be true:** When the restart fails, the item stays open and the press reports an error.
**Evidence to check:**
- Run the test.
**Scoring:**
- 1.0 — holds, tested
- 0.5 — holds, untested
- 0.0 — the item closes

### C4 — The live run shows it [CRITICAL]
**Must be true:** With a real Pi team lead: after a host restart, an Allow press delivers the steer to the restarted lead.
**Evidence to check:**
- Read docs/plans/priority-dev-board/live-e9/slice-36-record.md: the command, the output, and the times of the run.
- Check that no key, token, or secret value is in the record.
**Scoring:**
- 1.0 — the record holds output of a real run that shows each part
- 0.5 — the record shows part of it, or states it with no output
- 0.0 — no record, or a run with a stand-in model

### C5 — A restarted lead has its packages [CRITICAL]
**Must be true:** A lead that starts again has the packages of the agent template in its agent folder, also when the folder lost its `node_modules`. The restore runs no install script from the lead copy, and a complete copy is left as it is.
**Evidence to check:**
- Run the launch tests that start a lead twice with the real launch script.
- The live record: after a studio stop and start, the restarted lead has the packages.
**Scoring:**
- 1.0 — removed, linked, and complete copies are tested, and the live record shows it
- 0.5 — tested, with no live evidence, or live only
- 0.0 — a restarted lead can lack a package

## Regression check

- All tests that passed before this slice must still pass.

## Out of scope — do not penalise

- A board wake of a stopped lead with no press
