# Rubric: Slice 37 — An idle studio stops itself

Feature: priority-dev-board
Epic: priority-dev-board/E9
Slice goal: The studio stays awake through work, 2 hours after it, and up to 8 hours of waiting, then stops. It stays up while you use it.
Test command: `cd priority-dev && npm test --workspace hosts/durable --workspace core --workspace probes/board_seat && uv run pytest tests -q`

## Criteria

### C1 — The beat follows the sleep rule [CRITICAL]
**Must be true:** The host writes the beat while a lead has a turn in progress, or the orchestrator has work, or a lead has waited on the engineer for less than 8 hours, or the last work or engineer message is less than 2 hours old. Otherwise it writes nothing. The limits are settings with those defaults.
**Evidence to check:**
- Run the rule tests at each boundary.
- Run the test that a turn in progress comes from the harness signals and ends at a process exit.
**Scoring:**
- 1.0 — each condition and each boundary tested
- 0.5 — the pure rule only, with no wiring test
- 0.0 — a condition is wrong

### C2 — The guard stops only an idle machine [CRITICAL]
**Must be true:** The guard stops the machine when the beat is older than 5 minutes, the machine is up more than 15 minutes, and the machine file says it is not in use. It runs in its own restart loop, retries a failed stop, and a dead host leads to a stop.
**Evidence to check:**
- Run the guard tests with a stand-in machine file.
**Scoring:**
- 1.0 — each case tested
- 0.5 — some cases
- 0.0 — it stops a used machine or never stops

### C3 — Use of the studio is detected
**Must be true:** The studio file reports use for an ssh session that runs a program, a terminal session active in the last 30 minutes, an editor heartbeat of the last 10 minutes, or a running container. A bare tunnel is not use.
**Evidence to check:**
- Run its tests with stand-in commands.
**Scoring:**
- 1.0 — each case tested
- 0.5 — some cases
- 0.0 — a tunnel holds the studio, or work is missed

### C4 — Only the studio folder names Lightning
**Must be true:** No Lightning name is in the Durable host outside the scenario runner, or in the general guard.
**Evidence to check:**
- grep and the source test.
**Scoring:**
- 1.0 — holds with a test
- 0.5 — holds with no test
- 0.0 — a name leaks

### C5 — The live run shows it [CRITICAL]
**Must be true:** On the studio, with short limits: the studio stays up while a lead works, stays up while an ssh program runs, then stops by itself after the idle limit, with the stop reason of a user request.
**Evidence to check:**
- Read docs/plans/priority-dev-board/live-e9/slice-37-record.md: the command, the output, and the times of the run.
- Check that no key, token, or secret value is in the record.
**Scoring:**
- 1.0 — the record holds output of a real run that shows each part
- 0.5 — the record shows part of it, or states it with no output
- 0.0 — no record, or a run with a stand-in model

## Regression check

- All tests that passed before this slice must still pass.

## Out of scope — do not penalise

- A live run of the full 8 hours
- A notice on Telegram before the stop
