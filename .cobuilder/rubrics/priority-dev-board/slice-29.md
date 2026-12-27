# Rubric: Slice 29 — The answer reaches the lead that asked

Feature: priority-dev-board
Epic: priority-dev-board/E8
Slice goal: A reply in a blocker thread wakes the lead that raised it, also when it is not named. A lead that waits on you is held.
Test command: `cd priority-dev && npm test --workspace hosts/durable --workspace core --workspace probes/board_seat`

## Criteria

### C1 — A reply wakes the raiser [CRITICAL]
**Must be true:** A reply of another member in a blocker thread sends the fixed steer to the lead that raised it, also when the reply does not name it, once for each new message. Its own reply wakes nobody.
**Evidence to check:**
- Run the wake tests.
**Scoring:**
- 1.0 — each case tested, for a reply of a lead and of the orchestrator
- 0.5 — one kind of replier
- 0.0 — the raiser is not woken

### C2 — A held lead stays held [CRITICAL]
**Must be true:** A raiser that waits on the engineer gets an attention item, not a steer. The hourly cap counts these wakes.
**Evidence to check:**
- Run the tests.
**Scoring:**
- 1.0 — both tested
- 0.5 — one
- 0.0 — a held lead is woken

### C3 — It survives a restart
**Must be true:** After a host restart, a reply in an old blocker thread still wakes its raiser.
**Evidence to check:**
- Run the restart test.
**Scoring:**
- 1.0 — tested
- 0.5 — holds untested
- 0.0 — lost

### C4 — The live run shows it [CRITICAL]
**Must be true:** A live lead raises a blocker, another member replies without naming it, and the raiser wakes and reads the reply.
**Evidence to check:**
- Read docs/plans/priority-dev-board/live-e8/slice-29-record.md: the command, the output, and the times of the run.
- Check that no key, token, or secret value is in the record.
**Scoring:**
- 1.0 — the record holds output of a real run that shows each part
- 0.5 — the record shows part of it, or states it with no output
- 0.0 — no record, or a run with a stand-in model

## Regression check

- All tests that passed before this slice must still pass.

## Out of scope — do not penalise

- A live proof with no process in the task (slice 30)
