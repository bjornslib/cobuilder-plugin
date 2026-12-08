# Rubric: Slice 11 — evaluate decides the steer

Feature: priority-dev-vision
Epic: priority-dev-vision/E5
Slice goal: `core/policy_execution` evaluates a steer against `priority-policy.json`. The ADR-0053 table tests pass over the golden readings, and the steer gate calls evaluate with no change to the steer tool
Test command: `cd priority-dev && npm test --workspace core && npm test --workspace hosts/durable`

## Criteria

### C1 — evaluate passes the ADR-0053 tables [CRITICAL]
**Must be true:** `evaluate` over `priority-policy.json`: the first DENY wins, then ASK, then ALLOW, no match gives ASK, and an ALLOW needs the newest Reading with `score_holds`, no `needs_human`, and no abstain. Each decision holds the rule id, the policy hash, the action hash, and the state digest.
**Evidence to check:**
- Run the test command. Read the table tests over the golden readings.
**Scoring:**
- 1.0 — all tested
- 0.5 — the order only
- 0.0 — no test, or a test fails

### C2 — The steer tool does not change [CRITICAL]
**Must be true:** The steer gate calls `evaluate` in place of the rule list. `steer_team_lead_tool.ts` has no change in this slice, and its tests still pass.
**Evidence to check:**
- `git diff <slice-base> -- priority-dev/hosts/durable/steers_reach_team_lead_once/steer_team_lead_tool.ts` is empty.
**Scoring:**
- 1.0 — empty diff and tests pass
- 0.5 — a small change
- 0.0 — the tool is rewritten

## Regression check

- All tests that passed before this slice must still pass.
- Files outside the slice scope must remain unchanged. Scope: priority-dev/core/policy_execution/ and priority-dev/hosts/durable/only_allowed_steers_send/steer_gate.ts, and the evidence file of this slice.

## Out of scope — do not penalise

- Attention and notifications: E6
