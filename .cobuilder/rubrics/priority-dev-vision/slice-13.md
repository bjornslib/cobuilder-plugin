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
- Read `orchestrator_judgement/decision_run_log.test.ts`.
**Scoring:**
- 1.0 — all three counts match
- 0.5 — two
- 0.0 — none

### C3 — The policy file turns orchestrator replies on and off [CRITICAL]
**Must be true:** Added on 2026-12-15 by the engineer's decision. `priority-policy.json` holds the rule `orchestrator-reply` (kinds `reply`, verdict `ALLOW`, scope `steer`). With it, a reply of the orchestrator gets ALLOW from `evaluate`, also on a question stop whose Reading has `needs_human` true and `score_holds` false. With its verdict set to `ASK`, or with the rule removed, the same reply gets ASK, and an attention item opens. `unknown-team-lead`, `stale-reading`, and `steer-too-long` still give DENY to a reply. `needs-human-or-abstain` still gives DENY to a `continue`. A file rule with no scope still never applies to a steer. The Pi and Claude Code hosts decide each of their actions as before.
**Evidence to check:**
- The tests of `evaluate` and of `steerGate` for each case, with the policy built from a file that holds each verdict.
- Every test of `hosts/pi` and `hosts/claude-code` passes, and their vendored `core/` copies match `core/`.
**Scoring:**
- 1.0 — every case is tested and passes, and the other hosts are unchanged
- 0.5 — the switch works, but a DENY case or the host check is missing
- 0.0 — a reply still needs a press with the rule on, or still passes with it off

## Regression check

- All tests that passed before this slice must still pass.
- Files outside the slice scope must remain unchanged. Scope: priority-dev/hosts/durable/, priority-dev/core/policy_execution/ (the file rule and the guards), the vendored copies of it in priority-dev/hosts/pi/core/ and priority-dev/hosts/claude-code/core/, and the evidence file of this slice.

## Out of scope — do not penalise

- The human channel: E8
