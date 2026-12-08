# Rubric: Slice 2 — A host kill keeps every report

Feature: priority-dev-vision
Epic: priority-dev-vision/E1
Slice goal: After `kill -9` during a team-lead task and a restart, the record shows the orchestrator and the team lead resume, and each report arrives once
Test command: none. This slice ends in a record, and the validator reads it.

## Criteria

### C1 — The record is complete and honest [CRITICAL]
**Must be true:** `spike-record.md` states the moment of `kill -9`, the restart command, and the count of `[Agent result]` inputs for each report after the restart, each with a quoted output line from the live run, and says what failed as well as what worked.
**Evidence to check:**
- Read `spike-record.md` and check each item for a quoted line.
**Scoring:**
- 1.0 — every item with a quoted line
- 0.5 — an item is stated with no quoted line
- 0.0 — an item is missing, or a claim has no run behind it

### C2 — Each report arrives once [CRITICAL]
**Must be true:** The count after the restart is exactly one for each report, or the record states abort gate 1 and the count that broke it.
**Evidence to check:**
- Read the count table in the record and the quoted store query that produced it.
**Scoring:**
- 1.0 — one for each report, or abort gate 1 named with the count
- 0.5 — a count with no store query
- 0.0 — no count

### C3 — The record keeps secrets out
**Must be true:** No API key, bot token, SSH key, or `.env` value appears in the record or a capture.
**Evidence to check:**
- `grep -inE 'sk-|api[_-]?key|token|bearer|BEGIN .*PRIVATE' <record> <captures>` finds no secret value.
**Scoring:**
- 1.0 — no secret, and the grep is quoted in the attempt file
- 0.5 — —
- 0.0 — a secret appears

## Regression check

- All tests that passed before this slice must still pass.
- Files outside the slice scope must remain unchanged. Scope: priority-dev/probes/orchestrator_wakes_and_survives_restart/, and the evidence file of this slice.

## Out of scope — do not penalise

- The waiting-work report: slice 3
- pi-env and a second machine: E2
