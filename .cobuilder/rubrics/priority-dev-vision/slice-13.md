# Rubric: Slice 13 — The orchestrator answers

Feature: priority-dev-vision
Epic: priority-dev-vision/E6
Slice goal: On a fixed set of stops, the orchestrator sends its own chosen steer through the gate, and the authorization record holds `followsD1`. A run log counts the stops that it closed and the stops that it sent to the engineer
Test command: `cd priority-dev && npm test --workspace hosts/durable`

## Criteria

### C1 — The orchestrator chooses [CRITICAL]
**Must be true:** On the fixed stops in `fixtures/stops/`, the run sends at least one steer that differs from the D1 step and at least one that follows it, each through the gate. The record holds `followsD1` for each.
**Evidence to check:**
- Run the replay test and read its assertions on `followsD1`.
**Scoring:**
- 1.0 — both kinds sent and recorded
- 0.5 — one kind
- 0.0 — no replay

### C2 — The run log counts
**Must be true:** `runLog()` reports the stops that the orchestrator closed, the stops sent to the engineer, and the steers that followed D1, and the counts match the replay.
**Evidence to check:**
- Read `orchestrator_decides_for_engineer/decision_run_log.test.ts`.
**Scoring:**
- 1.0 — all three counts match
- 0.5 — two
- 0.0 — none

## Regression check

- All tests that passed before this slice must still pass.
- Files outside the slice scope must remain unchanged. Scope: priority-dev/hosts/durable/, and the evidence file of this slice.

## Out of scope — do not penalise

- The human channel: E8
