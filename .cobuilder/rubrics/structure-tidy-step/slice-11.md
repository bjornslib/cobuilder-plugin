# Rubric: Slice 11 — The evidence packet carries the coach signals of added files

Feature: structure-tidy-step
Epic: E1
Slice goal: see row 11 of docs/plans/structure-tidy-step/04-slices.md
Test command: uv run pytest tests -q

## Criteria

### C1 — Coach signals in the packet [CRITICAL]
**Must be true:** On a scratch repo where a slice adds a file to a folder over the folder limit, `structure_evidence.py --base <slice base>` reports a `crowded-folder` finding for that folder. A slice that adds a file with a generic name, or a third member of a name family, reports `generic-name` or `name-stem-cluster`. Each finding uses the same finding key as the coach.
**Evidence to check:**
- Run the new tests.
- Run the script on a scratch repo.
**Scoring:**
- 1.0 — all three signals appear with the coach keys
- 0.5 — one or two signals appear
- 0.0 — none appears

### C2 — Scope and the new-code rule [CRITICAL]
**Must be true:** With `--epic-base`, each coach finding gets `in_epic_scope` like any other finding. A file that the slice did not add gives no coach finding.
**Evidence to check:**
- Run the new tests.
**Scoring:**
- 1.0 — both hold
- 0.0 — either fails

### C3 — Nothing else changes
**Must be true:** The existing evidence and coach tests pass, the coach output is unchanged, and `structure_evidence.py` stays within 200 lines.
**Evidence to check:**
- Run `uv run pytest tests -q`.
**Scoring:**
- 1.0 — holds
- 0.0 — a test fails or the size test fails

## Regression check
- `uv run pytest tests -q` passes, with no test removed or skipped.
