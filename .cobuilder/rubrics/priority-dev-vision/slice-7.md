# Rubric: Slice 7 — The orchestrator score

Feature: priority-dev-vision
Epic: priority-dev-vision/E3
Slice goal: `score-report.md` gives the judge score of the orchestrator on every question, with an interval, and says whether it reaches 0.60. Under 0.60 the report names abort gate 2
Test command: none. This slice ends in a record, and the validator reads it.

## Criteria

### C1 — The score report states the bar [CRITICAL]
**Must be true:** `score-report.md` gives a score for each question, the mean, an interval, and a plain sentence on whether the mean reaches 0.60. Under 0.60 it names abort gate 2.
**Evidence to check:**
- Run `answer_quality_score.ts` on its saved outputs, and compare the mean with the report.
**Scoring:**
- 1.0 — all items, and the mean matches
- 0.5 — the mean with no interval
- 0.0 — no report, or the mean does not match

### C2 — The failures are read
**Must be true:** The report quotes at least five of the lowest-scored answers with the judge note, and says what they have in common.
**Evidence to check:**
- Read the failure section.
**Scoring:**
- 1.0 — five or more, with a pattern
- 0.5 — fewer than five
- 0.0 — none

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
- Files outside the slice scope must remain unchanged. Scope: priority-dev/probes/orchestrator_answer_quality/, and the evidence file of this slice.

## Out of scope — do not penalise

- A change to the orchestrator prompt: E6
