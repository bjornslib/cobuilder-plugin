# Rubric: Slice 5 — A Pi session over pi-env

Feature: priority-dev-vision
Epic: priority-dev-vision/E2
Slice goal: The record shows the host start `pi --mode rpc` on the second machine through `openProcess`, send a prompt, read `agent_settled`, and send one `steer`. It states what a dropped link and a restart on the session file do
Test command: none. This slice ends in a record, and the validator reads it.

## Criteria

### C1 — The record is complete and honest [CRITICAL]
**Must be true:** `spike-record.md` states the `openProcess` start of `pi --mode rpc`, the `agent_settled` line, the `steer` response with its disposition, the result of a link drop, and a restart on the same session file, each with a quoted output line from the live run, and says what failed as well as what worked.
**Evidence to check:**
- Read `spike-record.md` and check each item for a quoted line.
**Scoring:**
- 1.0 — every item with a quoted line
- 0.5 — an item is stated with no quoted line
- 0.0 — an item is missing, or a claim has no run behind it

### C2 — The steer count is stated [CRITICAL]
**Must be true:** The record states how many times the steer text appears in the session file after the steer, and after the restart.
**Evidence to check:**
- Read the count lines and the quoted grep of the session file.
**Scoring:**
- 1.0 — both counts with the grep
- 0.5 — one count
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
- Files outside the slice scope must remain unchanged. Scope: priority-dev/probes/coding_runs_on_second_machine/, and the evidence file of this slice.

## Out of scope — do not penalise

- The ChildReading path: slice 8
- The steer gate: slice 9
