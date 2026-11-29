# Rubric: Slice 7 — The boundary coach message carries a typed rule line

Feature: structure-tidy-step
Epic: E1
Slice goal: see row 7 of docs/plans/structure-tidy-step/04-slices.md
Test command: uv run pytest tests -q

## Criteria

### C1 — Typed line present [CRITICAL]
**Must be true:** A GREEN write with a boundary edge gives a coach message with one line of the fields `context`, `kind`, `target`, and `why`, taken from the matched boundary.yaml rule, beside the prose message.
**Evidence to check:**
- Run the new structure runner test.
**Scoring:**
- 1.0 — the line has all four fields with the right values
- 0.0 — the line is missing or a field is wrong

### C2 — Other messages unchanged
**Must be true:** Messages of the other signals are unchanged, and the earlier coach tests pass.
**Evidence to check:**
- Run `uv run pytest tests -q -k 'coach or structure_runner'`.
**Scoring:**
- 1.0 — pass
- 0.0 — an old test fails

## Regression check
- `uv run pytest tests -q` passes, with no test removed or skipped.
- `uv run shared/habit_smells.py` shows no new file over about 200 lines or function over about 50 lines in the slice diff.
