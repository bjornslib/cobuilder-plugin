# Rubric: Slice 9 — The steer gate decides each steer

Feature: priority-dev-vision
Epic: priority-dev-vision/E4
Slice goal: `steer_team_lead` sends a steer only on ALLOW, after it writes the authorization record and checks `readingHash`. ASK or DENY sends nothing. After a restart the same steer is not sent twice
Test command: `cd priority-dev && npm test --workspace hosts/durable`

## Criteria

### C1 — Only ALLOW sends [CRITICAL]
**Must be true:** The steer gate runs the fixed rule list of `epic-E4-design.md`: the first DENY wins, and no match gives ASK. A steer that sends a D1 `continue` step unchanged gives ALLOW, also with `score_holds` false. ASK or DENY makes zero sends.
**Evidence to check:**
- Run `cd priority-dev && npm test --workspace hosts/durable`. Read `steer_gate/steer_gate.test.ts` for each rule and `steer_delivery/steer_team_lead_tool.test.ts` for the zero-send count.
**Scoring:**
- 1.0 — every rule and the zero-send count
- 0.5 — some rules
- 0.0 — no test, or a test fails

### C2 — Record first, then a fresh Reading [CRITICAL]
**Must be true:** On ALLOW the tool writes the authorization record with `followsD1` before the send. When `readingHash` is not the newest Reading, it returns `stale` and sends nothing.
**Evidence to check:**
- Read `steer_delivery/steer_team_lead_tool.test.ts` for the call order and the stale case.
**Scoring:**
- 1.0 — both tested
- 0.5 — one
- 0.0 — neither

### C3 — Once after a restart [CRITICAL]
**Must be true:** After a simulated restart, a second call with the same text finds the steer in the session file and returns `duplicate` with no send.
**Evidence to check:**
- Read the restart case in `steer_delivery/steer_team_lead_tool.test.ts`.
**Scoring:**
- 1.0 — tested
- 0.5 — the check exists with no test
- 0.0 — no check

## Regression check

- All tests that passed before this slice must still pass.
- Files outside the slice scope must remain unchanged. Scope: priority-dev/hosts/durable/, and the evidence file of this slice.

## Out of scope — do not penalise

- evaluate: slice 11
- Attention items and the notifier: slice 12
