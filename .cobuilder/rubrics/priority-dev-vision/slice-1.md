# Rubric: Slice 1 — The orchestrator wakes

Feature: priority-dev-vision
Epic: priority-dev-vision/E1
Slice goal: `spike-record.md` shows, from a live run on the Lightning box, that an Agents report and an admitted host input each wake the idle orchestrator. The record names the pinned versions and the npm names
Test command: none. This slice ends in a record, and the validator reads it.

## Criteria

### C1 — The record is complete and honest [CRITICAL]
**Must be true:** `spike-record.md` states the machine type, the exact versions and npm names, the wake by an Agents report, and the wake by an admitted host input, each with a quoted output line from the live run, and says what failed as well as what worked.
**Evidence to check:**
- Read `spike-record.md` and check each item for a quoted line.
**Scoring:**
- 1.0 — every item with a quoted line
- 0.5 — an item is stated with no quoted line
- 0.0 — an item is missing, or a claim has no run behind it

### C2 — The run is repeatable
**Must be true:** `run.md` holds the commands that a person runs to repeat the spike, and `package.json` pins each Durable and component version exactly.
**Evidence to check:**
- Read `run.md`, and `grep -E '"[~^]' priority-dev/probes/orchestrator_wakes_and_survives_restart/package.json` finds no range.
**Scoring:**
- 1.0 — both true
- 0.5 — the run line is missing or a version has a range
- 0.0 — neither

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

- The kill test: slice 2
- The waiting-work report: slice 3
- Any route, gate, or channel: E4 and later
