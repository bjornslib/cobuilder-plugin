# Rubric: Slice 21 — The gate routes a key only by a tidy slice after the slice

Slice goal: see row 21 of docs/plans/structure-tidy-step/04-slices.md
Feature: structure-tidy-step
Epic: E1
Test command: uv run pytest tests -q

## Criteria

### C1 — An earlier tidy slice does not route a key that comes back [CRITICAL]
**Must be true:** A closed tidy slice that holds the key, but sits before the slice under check in the chain, does not route a confirmed epic key of that slice. The gate fails and names the key.
**Evidence to check:**
- Read and run the new tests. Check that each would fail on the slice-base gate.
**Scoring:**
- 1.0 — present, real, and passes
- 0.0 — missing, or passes on the old gate

### C2 — A tidy slice after the slice still routes [CRITICAL]
**Must be true:** An open, in-progress, or closed tidy slice that comes after the slice under check (it waits on it, directly or through other tidy slices) routes the key, as before. The existing tests of tests/test_structure_gate.py and tests/test_structure_gate_rules.py pass.
**Evidence to check:**
- Run `uv run pytest tests/test_structure_gate.py tests/test_structure_gate_rules.py tests/test_structure_gate_cli.py -q`.
**Scoring:**
- 1.0 — holds
- 0.0 — a test fails, or an existing test was weakened

### C3 — The real plan agrees
**Must be true:** `verify_gate.py --plan docs/plans/structure-tidy-step --slice 19` fails before slice 20 closes and names `crowded-folder|shared/structure`, or the GREEN report shows this run.
**Evidence to check:**
- The GREEN report, or a run of the command when slice 20 is still open (then the key is routed and the run passes).
**Scoring:**
- 1.0 — shown
- 0.0 — not shown

## Regression check
- `uv run pytest tests -q` passes, with no test removed or skipped.
