# Rubric: Slice 17 — Two goals, one report

Feature: priority-dev-vision
Epic: priority-dev-vision/E9
Slice goal: The uber orchestrator gives a goal to each of two orchestrators, both finish, and it reports both to the engineer
Test command: `cd priority-dev && npm test --workspace hosts/durable`

## Criteria

### C1 — Two goals, one report [CRITICAL]
**Must be true:** The uber orchestrator gives a goal to each of two orchestrators in one host. Both finish, and the uber orchestrator sends one report with both results.
**Evidence to check:**
- Read the record of a live run and `goals_spread_over_orchestrators/uber_orchestrator.test.ts`.
**Scoring:**
- 1.0 — live run and test
- 0.5 — the test only
- 0.0 — neither

## Regression check

- All tests that passed before this slice must still pass.
- Files outside the slice scope must remain unchanged. Scope: priority-dev/hosts/durable/, and the evidence file of this slice.

## Out of scope — do not penalise

- Sandboxes: E10
