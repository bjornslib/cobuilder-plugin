# Rubric: Slice 10 — The probe names a route

Feature: priority-dev-vision
Epic: priority-dev-vision/E4
Slice goal: `probe-record.md` names the route from a live run, with the D1 score on its stops. If R2a fails a check, the record shows the R1 or R2b run that replaced it
Test command: none. This slice ends in a record, and the validator reads it.

## Criteria

### C1 — The record is complete and honest [CRITICAL]
**Must be true:** `probe-record.md` states a live R2a run from a stop to a steer, with one steer that the gate sent on ALLOW with no press and the team lead's next stop after it, the route chosen, every check that R2a passed or failed, and any R1 or R2b run that replaced it, each with a quoted output line from the live run, and says what failed as well as what worked.
**Evidence to check:**
- Read `probe-record.md` and check each item for a quoted line.
**Scoring:**
- 1.0 — every item with a quoted line
- 0.5 — an item is stated with no quoted line
- 0.0 — an item is missing, or a claim has no run behind it

### C2 — D1 has a score on the route [CRITICAL]
**Must be true:** The record gives the D1 judge score on the stops of the chosen route, with the count of stops, and the value of `score_holds`.
**Evidence to check:**
- Read the score section and the command that produced it.
**Scoring:**
- 1.0 — score, count, and score_holds
- 0.5 — a score with no count
- 0.0 — no score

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
- Files outside the slice scope must remain unchanged. Scope: priority-dev/probes/route_choice/probe-record.md, and the evidence file of this slice.

## Out of scope — do not penalise

- A change to D1: out of program
