# Rubric: Slice 4 — Validation drift: a removed or weakened input check is a finding

Feature: structure-tidy-step
Epic: E1
Slice goal: see row 4 of docs/plans/structure-tidy-step/04-slices.md
Test command: uv run pytest tests -q

## Criteria

### C1 — A lost guard gives a finding [CRITICAL]
**Must be true:** A public function whose `if x is None: raise ValueError` guard, `assert` on a parameter, or `isinstance` check disappears or changes gives a `validation-drift` finding in the packet with the symbol.
**Evidence to check:**
- Run the new validation-drift tests with before and after sources.
**Scoring:**
- 1.0 — each of the three guard kinds is found
- 0.0 — a kind is missed

### C2 — No false finding [CRITICAL]
**Must be true:** An unchanged guard, a guard added, or a private function gives no `validation-drift` finding.
**Evidence to check:**
- Run the negative cases.
**Scoring:**
- 1.0 — no finding
- 0.0 — a false finding appears

### C3 — Contract drift unchanged
**Must be true:** The existing contract-drift tests pass, and a raise change still gives its old event.
**Evidence to check:**
- Run `uv run pytest tests -q -k drift`.
**Scoring:**
- 1.0 — pass
- 0.0 — an old test fails

## Regression check
- `uv run pytest tests -q` passes, with no test removed or skipped.
- `uv run shared/habit_smells.py` shows no new file over about 200 lines or function over about 50 lines in the slice diff.
