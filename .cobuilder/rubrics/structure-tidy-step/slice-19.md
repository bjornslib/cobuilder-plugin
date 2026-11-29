# Rubric: Slice 19 — Split boundary.py, and fix one stale word

Slice goal: see row 19 of docs/plans/structure-tidy-step/04-slices.md
Feature: structure-tidy-step
Epic: E1
Test command: uv run pytest tests -q

## Criteria

### C1 — boundary.py split with no behaviour change [CRITICAL]
**Must be true:** shared/structure/boundary.py holds 150 lines or fewer, the moved code sits in a module with one reason to change, every public name of boundary.py stays importable from it, and the full suite passes with the same count.
**Evidence to check:**
- wc -l, the evidence packet of the slice (no contract-drift), and the test run.
**Scoring:**
- 1.0 — all hold
- 0.5 — split, but over 150 lines
- 0.0 — a test fails or a public name is gone

### C2 — Stale word fixed
**Must be true:** Review Mode step 12 of plugins/architect/skills/architecture/SKILL.md no longer says the engineer confirms groups, and it says the engineer confirms the epic.
**Evidence to check:**
- Read step 12.
**Scoring:**
- 1.0 — fixed
- 0.0 — still says groups

## Regression check
- `uv run pytest tests -q` passes, with no test removed or skipped, except a test change that the rubric names.
