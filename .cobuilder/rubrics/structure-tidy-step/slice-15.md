# Rubric: Slice 15 — Regenerate updates a slice row that holds a pipe

Slice goal: see row 15 of docs/plans/structure-tidy-step/04-slices.md
Feature: structure-tidy-step
Epic: E1
Test command: uv run pytest tests -q

## Criteria

### C1 — A row with a pipe updates [CRITICAL]
**Must be true:** On the fake adapter, regenerate-status-files writes the score and state of a closed slice whose row text holds a pipe inside a code span, and of one whose text holds an escaped pipe.
**Evidence to check:**
- Run the new tests.
**Scoring:**
- 1.0 — both rows update
- 0.0 — either stays

### C2 — Other rows unchanged [CRITICAL]
**Must be true:** Rows with no pipe update as before, and the existing regenerate tests pass.
**Evidence to check:**
- Run `uv run pytest tests -q -k regenerate`.
**Scoring:**
- 1.0 — holds
- 0.0 — a test fails

## Regression check
- `uv run pytest tests -q` passes, with no test removed or skipped, except a test change that the rubric names.
