# Rubric: Slice 13 — The structure gate takes an open tidy slice as a route

Feature: structure-tidy-step
Epic: E1
Slice goal: see row 13 of docs/plans/structure-tidy-step/04-slices.md
Test command: uv run pytest tests -q

## Criteria

### C1 — An open tidy slice routes the key [CRITICAL]
**Must be true:** `structure_gate.check` passes a confirmed key when an open tidy slice holds it in `finding_keys`, and when a closed tidy slice that passed holds it. An escalated or skipped tidy slice still does not fix the key.
**Evidence to check:**
- Run the structure gate tests.
**Scoring:**
- 1.0 — all three hold
- 0.0 — any fails

### C2 — No deadlock on a real tracker [CRITICAL]
**Must be true:** In this repo, `verify_gate.py --plan docs/plans/structure-tidy-step --slice 11` exits 0 while tidy slice 12 is open, so slice 11 can close and then slice 12 can close.
**Evidence to check:**
- Run the command and read the tracker state of slices 11 and 12.
**Scoring:**
- 1.0 — the gate passes and both slices close
- 0.0 — the gate fails, or a slice cannot close

### C3 — The other gate rules hold
**Must be true:** The route rule, the cap, and the rule on labels other than confirmed keep their tests and pass.
**Evidence to check:**
- Run `uv run pytest tests -q`.
**Scoring:**
- 1.0 — holds
- 0.0 — a rule test fails or is removed

## Regression check
- `uv run pytest tests -q` passes, with no test removed or skipped.
