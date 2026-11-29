# Rubric: Slice 16 — A standing-program epic has no blocker

Slice goal: see row 16 of docs/plans/structure-tidy-step/04-slices.md
Feature: structure-tidy-step
Epic: E1
Test command: uv run pytest tests -q

## Criteria

### C1 — No blocker on a standing epic [CRITICAL]
**Must be true:** On the fake adapter and on a real bd, add-findings-epic for E2 of a standing plan that holds E1 creates E2 with an empty blocked_by, and works when E1 has no tracker record.
**Evidence to check:**
- Run the new tests, including the slow test.
**Scoring:**
- 1.0 — holds on both
- 0.5 — holds on fake only
- 0.0 — E2 is blocked by E1

### C2 — Slices chained, feature plans unchanged [CRITICAL]
**Must be true:** The slices of one standing epic stay chained in row order, and a seeded feature plan epic is still blocked by the epic header above it.
**Evidence to check:**
- Run the tests for add-findings-epic and the seed.
**Scoring:**
- 1.0 — both hold
- 0.0 — either fails

## Regression check
- `uv run pytest tests -q` passes, with no test removed or skipped, except a test change that the rubric names.
