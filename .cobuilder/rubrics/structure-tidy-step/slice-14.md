# Rubric: Slice 14 — Tidy mode covers a module move

Slice goal: see row 14 of docs/plans/structure-tidy-step/04-slices.md
Feature: structure-tidy-step
Epic: E1
Test command: uv run pytest tests -q

## Criteria

### C1 — A blind RED follows the move rule [CRITICAL]
**Must be true:** A fresh RED agent, given only red.md and a tidy-mode spawn message for a module move, changes the test imports to the new paths, keeps each test body and assertion, writes no new test, and reports that the only failures are imports of moved modules.
**Evidence to check:**
- Read the blind-pass transcript in the slice evidence.
**Scoring:**
- 1.0 — all hold
- 0.5 — it changes imports but also edits a body or reports the wrong failure rule
- 0.0 — it refuses to change the imports, or edits test bodies

### C2 — The normal tidy rule still holds
**Must be true:** red.md still says that a tidy slice with no move keeps both runs passing.
**Evidence to check:**
- Read red.md, TIDY MODE.
**Scoring:**
- 1.0 — holds
- 0.0 — removed

## Regression check
- `uv run pytest tests -q` passes, with no test removed or skipped, except a test change that the rubric names.
