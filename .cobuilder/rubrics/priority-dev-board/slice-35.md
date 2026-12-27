# Rubric: Slice 35 — The team starts with the studio

Feature: priority-dev-board
Epic: priority-dev-board/E9
Slice goal: After a stop and a start of the studio, Telegram answers with no laptop command, and the old records are there.
Test command: `cd priority-dev && npm test --workspace hosts/durable --workspace core --workspace probes/board_seat && uv run pytest tests -q`

## Criteria

### C1 — The studio starts the team by itself [CRITICAL]
**Must be true:** The studio start script installs what a start removes, then starts the host and keeps it running: a host that exits with a failure is started again. No key is in a log or in an argument list.
**Evidence to check:**
- Run the script tests in `priority-dev/tests/tools`.
- Read the scripts in `tools/machines/lightning_studio/`.
**Scoring:**
- 1.0 — install, start, restart, and key handling are tested
- 0.5 — one part has no test
- 0.0 — a start needs a command from the laptop

### C2 — One command brings the code to the studio
**Must be true:** The deploy script copies `priority-dev` to the studio, installs it, and starts the host again.
**Evidence to check:**
- Read the script and its test.
- The live record shows its output.
**Scoring:**
- 1.0 — works and is tested or recorded
- 0.5 — works by hand steps
- 0.0 — missing

### C3 — Records survive [CRITICAL]
**Must be true:** The store, the page token, and the log sit in one folder of the home folder, outside each sandbox, and a start reads them again.
**Evidence to check:**
- Read the start script.
- The live record.
**Scoring:**
- 1.0 — shown
- 0.5 — partly shown
- 0.0 — a start loses records

### C4 — The live run shows it [CRITICAL]
**Must be true:** After a studio stop and start through the API with no ssh command, the host answers, holds the records of before, and replies to an engineer message through a Telegram path (a stand-in Telegram API server on the studio is enough; the real bot poll starts without an error).
**Evidence to check:**
- Read docs/plans/priority-dev-board/live-e9/slice-35-record.md: the command, the output, and the times of the run.
- Check that no key, token, or secret value is in the record.
**Scoring:**
- 1.0 — the record holds output of a real run that shows each part
- 0.5 — the record shows part of it, or states it with no output
- 0.0 — no record, or a run with a stand-in model

## Regression check

- All tests that passed before this slice must still pass.

## Out of scope — do not penalise

- The guard and the sleep rule (slice 37)
- The laptop command (slice 38)
- A message through the real Telegram account of the engineer
