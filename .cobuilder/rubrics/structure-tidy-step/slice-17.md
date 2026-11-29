# Rubric: Slice 17 — add-findings-epic refuses a key given twice

Slice goal: see row 17 of docs/plans/structure-tidy-step/04-slices.md
Feature: structure-tidy-step
Epic: E1
Test command: uv run pytest tests -q

## Criteria

### C1 — Duplicate key refused [CRITICAL]
**Must be true:** On the fake adapter and through the CLI, two --finding values with one key refuse with exit 4, the error names the key, and no record is written.
**Evidence to check:**
- Run the new tests.
**Scoring:**
- 1.0 — all hold
- 0.0 — a record is written, or no refusal

### C2 — Distinct keys still work
**Must be true:** The existing add-findings-epic tests pass.
**Evidence to check:**
- Run `uv run pytest tests -q -k findings`.
**Scoring:**
- 1.0 — pass
- 0.0 — a test fails

## Regression check
- `uv run pytest tests -q` passes, with no test removed or skipped, except a test change that the rubric names.
