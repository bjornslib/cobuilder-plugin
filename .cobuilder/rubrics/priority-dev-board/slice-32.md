# Rubric: Slice 32 — The beat file keeps the studio awake

Feature: priority-dev-board
Epic: priority-dev-board/E9
Slice goal: A record of a clean start with no connection shows if a beat holds the studio awake past its auto-sleep time, and if the store survives a stop.
Test command: `cd priority-dev && npm test --workspace hosts/durable --workspace core --workspace probes/board_seat`

## Criteria

### C1 — The record answers if a beat holds the studio awake [CRITICAL]
**Must be true:** After a start of the studio with no connection, with a beat file written each minute, the record states if the studio was still running at least 20 minutes later.
**Evidence to check:**
- Read docs/plans/priority-dev-board/live-e9/slice-32-record.md: start time, check time, `lightning studio get` output.
- Compare with the control of ADR-0057: with nothing running, a clean start slept after about 15 minutes.
**Scoring:**
- 1.0 — a measured answer with times and command output
- 0.5 — an answer with no output, or a run with a connection open
- 0.0 — no answer

### C2 — The record answers if the store survives a stop [CRITICAL]
**Must be true:** After a studio stop during writes and a start, the record states the integrity check and the row count of the SQLite store.
**Evidence to check:**
- Read docs/plans/priority-dev-board/live-e9/slice-32-record.md: the start lines of the writer log before and after the stop.
**Scoring:**
- 1.0 — integrity and row count after the stop, from the log
- 0.5 — integrity only, or a stop with no write in progress
- 0.0 — not measured

### C3 — The probe can run again and leaves the studio clean
**Must be true:** The probe files and a README with install and remove steps are in `priority-dev/probes/keep_awake_beat/`. The record states that the studio start script was restored.
**Evidence to check:**
- Read the folder and the README.
- Read the record.
**Scoring:**
- 1.0 — files, steps, and the restore are all there
- 0.5 — one part is missing
- 0.0 — nothing to run again

### C4 — The record states the consequence
**Must be true:** The record states what the answer means for ADR-0057: the beat stays the way to hold the studio awake, or the design goes back to the engineer.
**Evidence to check:**
- Read the record.
**Scoring:**
- 1.0 — the consequence follows from the measured result
- 0.5 — a consequence that goes beyond the result
- 0.0 — no consequence

## Regression check

- All tests that passed before this slice must still pass.

## Out of scope — do not penalise

- The sleep rule and the guard (slice 37)
- An idle Durable host alone as a way to hold the studio
