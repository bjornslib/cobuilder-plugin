# Rubric: Slice 8 — The detector check finds missing habit-sensors tools

Feature: structure-tidy-step
Epic: E1
Slice goal: see row 8 of docs/plans/structure-tidy-step/04-slices.md
Test command: uv run pytest tests -q

## Criteria

### C1 — Missing detectors reported [CRITICAL]
**Must be true:** With a stub `habit-sensors` that prints the `needs the 'eslint' command, which is not installed` and `ts-morph is not installed in this project` lines, `habit_coach.py --check` prints `coaching check failed`, names each missing detector, and names the fix (`npm ci` at the repo root for node tools).
**Evidence to check:**
- Run the new detector-check tests.
**Scoring:**
- 1.0 — all named
- 0.0 — a detector or the fix is not named

### C2 — Clean run unchanged [CRITICAL]
**Must be true:** With no such lines, the check still prints `coaching works`.
**Evidence to check:**
- Run the existing coach-check tests.
**Scoring:**
- 1.0 — pass
- 0.0 — an old test fails

### C3 — Install step
**Must be true:** `cobuilder-setup/SKILL.md` tells the agent to run the fix only after the engineer confirms, and to rerun the check.
**Evidence to check:**
- Read the habit-hooks setup part.
**Scoring:**
- 1.0 — present
- 0.0 — missing

## Regression check
- `uv run pytest tests -q` passes, with no test removed or skipped.
- `uv run shared/habit_smells.py` shows no new file over about 200 lines or function over about 50 lines in the slice diff.
