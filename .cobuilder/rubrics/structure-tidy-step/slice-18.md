# Rubric: Slice 18 — The gate tests cover the two untested rules

Slice goal: see row 18 of docs/plans/structure-tidy-step/04-slices.md
Feature: structure-tidy-step
Epic: E1
Test command: uv run pytest tests -q

## Criteria

### C1 — Escalated or skipped tidy does not fix [CRITICAL]
**Must be true:** A test shows that a closed tidy slice that holds the key but ended escalated or skipped does not route an outside key that no slice records.
**Evidence to check:**
- Read and run the new tests. Check that each would fail if the rule were removed.
**Scoring:**
- 1.0 — present and real
- 0.0 — missing or passes without the rule

### C2 — No Key line fails [CRITICAL]
**Must be true:** A test shows that a confirmed item with no Key line fails the gate with a reason.
**Evidence to check:**
- Read and run the new test.
**Scoring:**
- 1.0 — present and real
- 0.0 — missing

## Regression check
- `uv run pytest tests -q` passes, with no test removed or skipped, except a test change that the rubric names.
