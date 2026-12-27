# Rubric: Slice 38 — One command opens the page from the laptop

Feature: priority-dev-board
Epic: priority-dev-board/E9
Slice goal: The command starts the studio and opens the page. A job with the laptop closed for one hour reports on Telegram. The old keepalive is gone.
Test command: `cd priority-dev && npm test --workspace hosts/durable --workspace core --workspace probes/board_seat && uv run pytest tests -q`

## Criteria

### C1 — One command opens the page [CRITICAL]
**Must be true:** One command on the laptop starts the studio if it is stopped, waits for the host, opens a tunnel, and prints the page address with its token. It starts no host and no Telegram poll on the laptop.
**Evidence to check:**
- Read the script and run its test.
- The live record shows the page answering through the tunnel.
**Scoring:**
- 1.0 — works and is tested
- 0.5 — works by hand steps
- 0.0 — missing

### C2 — The old keepalive is gone
**Must be true:** `studio_keepalive.sh` and its test are deleted, and no file refers to them. `priority-dev/CLAUDE.md` describes the studio host and the command.
**Evidence to check:**
- `grep -rn studio_keepalive priority-dev docs/plans/priority-dev-board/manual-tests.md`
- Read the doc.
**Scoring:**
- 1.0 — gone and documented
- 0.5 — a reference remains
- 0.0 — still there

### C3 — The live run shows it [CRITICAL]
**Must be true:** A goal is given, then every connection from the laptop is closed for at least 60 minutes. The record shows that the work was done while no connection was open, and that the report of it is in the store.
**Evidence to check:**
- Read docs/plans/priority-dev-board/live-e9/slice-38-record.md: the command, the output, and the times of the run.
- Check that no key, token, or secret value is in the record.
**Scoring:**
- 1.0 — the record holds output of a real run that shows each part
- 0.5 — the record shows part of it, or states it with no output
- 0.0 — no record, or a run with a stand-in model

## Regression check

- All tests that passed before this slice must still pass.

## Out of scope — do not penalise

- A message to the real Telegram account of the engineer
