# Rubric: Slice 3 — The evidence packet says whether each finding is in the scope of the epic

Feature: structure-tidy-step
Epic: E1
Slice goal: see row 3 of docs/plans/structure-tidy-step/04-slices.md
Test command: uv run pytest tests -q

## Criteria

### C1 — Changed and created files are in scope [CRITICAL]
**Must be true:** In a scratch git repo, with `--epic-base` at the first commit, a finding in a file that a later commit created or changed has `in_epic_scope: true`.
**Evidence to check:**
- Run the new scope tests.
**Scoring:**
- 1.0 — true for both cases
- 0.0 — wrong for either

### C2 — Direct imports count, one direction only [CRITICAL]
**Must be true:** A finding in a file that an epic file imports directly has `in_epic_scope: true`. A finding in a file that imports an epic file, or that an imported file imports in turn, has false.
**Evidence to check:**
- Run the new scope tests and read the three cases.
**Scoring:**
- 1.0 — all three are right
- 0.0 — any case is wrong

### C3 — No option, no change
**Must be true:** Without `--epic-base`, the packet holds no `in_epic_scope` fact, and the earlier evidence tests pass.
**Evidence to check:**
- Run `uv run pytest tests -q -k evidence`.
**Scoring:**
- 1.0 — holds
- 0.0 — the packet changes without the option

## Regression check
- `uv run pytest tests -q` passes, with no test removed or skipped.
- `uv run shared/habit_smells.py` shows no new file over about 200 lines or function over about 50 lines in the slice diff.
