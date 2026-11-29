# Rubric: Slice 9 — Architect review mode sends its debt to the standing program

Feature: structure-tidy-step
Epic: E1
Slice goal: see row 9 of docs/plans/structure-tidy-step/04-slices.md
Test command: uv run pytest tests -q

## Criteria

### C1 — Debt set becomes one epic [CRITICAL]
**Must be true:** A blind review agent, given only the changed reference and a fixture structure findings record with confirmed debt findings, proposes one epic of those findings, and after confirmation writes the epic and slice rows in `docs/plans/codebase-quality-and-cohesion/04-slices.md` and runs `tracker.py add-findings-epic`.
**Evidence to check:**
- Read the blind-pass transcript.
**Scoring:**
- 1.0 — all steps
- 0.5 — rows written but the call missing
- 0.0 — no add-findings-epic call or no confirmation

### C2 — Old route removed
**Must be true:** The reference no longer tells the agent to write a separate backlog design for debt findings.
**Evidence to check:**
- Read `structure-review.md`.
**Scoring:**
- 1.0 — removed
- 0.0 — still present

## Regression check
- `uv run pytest tests -q` passes, with no test removed or skipped.
- `uv run shared/habit_smells.py` shows no new file over about 200 lines or function over about 50 lines in the slice diff.
