# Rubric: Slice 10 — The harder replay compares the tidy work on and off

Feature: structure-tidy-step
Epic: E1
Slice goal: see row 10 of docs/plans/structure-tidy-step/04-slices.md
Test command: uv run pytest tests -q

## Criteria

### C1 — Harness exists [CRITICAL]
**Must be true:** `docs/plans/structure-tidy-step/replay/` holds a seed with a reason to copy code and to cross a boundary, a chain of at least six slices, at least three follow-on tasks that need changes to earlier code, and a runner for the on and off conditions.
**Evidence to check:**
- List the folder and read the task file.
**Scoring:**
- 1.0 — all present
- 0.5 — present but smaller than stated
- 0.0 — the harness is missing

### C2 — A record with numbers or a named block [CRITICAL]
**Must be true:** `docs/plans/structure-tidy-step/replay/evaluation.md` holds, for each condition, the follow-on resolve rate, the count of tidy slices, and their time and tokens. Or it names the exact step that could not run and why, with the error text.
**Evidence to check:**
- Read evaluation.md.
**Scoring:**
- 1.0 — numbers for both conditions
- 0.5 — a named block with its error
- 0.0 — neither numbers nor a named block

## Regression check
- `uv run pytest tests -q` passes, with no test removed or skipped.
- `uv run shared/habit_smells.py` shows no new file over about 200 lines or function over about 50 lines in the slice diff.
