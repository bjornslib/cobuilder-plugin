# Rubric: Slice 5 — The structure gate in verify_gate.py --slice

Feature: structure-tidy-step
Epic: E1
Slice goal: see row 5 of docs/plans/structure-tidy-step/04-slices.md
Test command: uv run pytest tests -q

## Criteria

### C1 — Unrouted confirmed key fails [CRITICAL]
**Must be true:** With an attempt file whose Structure block holds a `confirmed` item with `Key:` and `Scope:` lines, and no tracker record for the key, `verify_gate.py --slice <N>` exits 1 and names the key.
**Evidence to check:**
- Run the new structure gate tests.
**Scoring:**
- 1.0 — fails and names the key
- 0.0 — passes

### C2 — Fixed or recorded passes [CRITICAL]
**Must be true:** A closed tidy slice whose `finding_keys` hold the key, or an `outside` key held as `finding_key` by a standing-program slice, lets the gate pass.
**Evidence to check:**
- Run the passing cases.
**Scoring:**
- 1.0 — both pass
- 0.0 — either fails

### C3 — Route and cap [CRITICAL]
**Must be true:** An `epic` key held only in the standing program fails unless a tidy slice with that key ended escalated. A third tidy slice in a row fails.
**Evidence to check:**
- Run the route and cap cases.
**Scoring:**
- 1.0 — both rules hold
- 0.0 — either rule is missing

### C4 — Labels other than confirmed are ignored
**Must be true:** `accepted` and `dismissed` items never fail the gate, and an attempt file with no Structure block passes the structure gate.
**Evidence to check:**
- Run those cases.
**Scoring:**
- 1.0 — holds
- 0.0 — a false failure

## Regression check
- `uv run pytest tests -q` passes, with no test removed or skipped.
- `uv run shared/habit_smells.py` shows no new file over about 200 lines or function over about 50 lines in the slice diff.
