# Rubric: Slice 18 — Tools in a sandbox

Feature: priority-dev-vision
Epic: priority-dev-vision/E10
Slice goal: A team lead's tools run in a Lightning sandbox that the host starts and stops, and the record states the start time and the cost
Test command: none. This slice ends in a record, and the validator reads it.

## Criteria

### C1 — The record is complete and honest [CRITICAL]
**Must be true:** `sandbox-record.md` states the sandbox start, a team-lead tool run inside it, the stop, the start time, and the cost, each with a quoted output line from the live run, and says what failed as well as what worked.
**Evidence to check:**
- Read `sandbox-record.md` and check each item for a quoted line.
**Scoring:**
- 1.0 — every item with a quoted line
- 0.5 — an item is stated with no quoted line
- 0.0 — an item is missing, or a claim has no run behind it

### C2 — The record keeps secrets out
**Must be true:** No API key, bot token, SSH key, or `.env` value appears in the record or a capture.
**Evidence to check:**
- `grep -inE 'sk-|api[_-]?key|token|bearer|BEGIN .*PRIVATE' <record> <captures>` finds no secret value.
**Scoring:**
- 1.0 — no secret, and the grep is quoted in the attempt file
- 0.5 — —
- 0.0 — a secret appears

## Regression check

- All tests that passed before this slice must still pass.
- Files outside the slice scope must remain unchanged. Scope: priority-dev/hosts/durable/team_leads_run_in_sandboxes/lightning_sandbox_env.ts and its record, and the evidence file of this slice.

## Out of scope — do not penalise

- A second sandbox provider
