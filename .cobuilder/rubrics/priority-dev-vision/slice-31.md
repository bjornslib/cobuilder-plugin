# Rubric: Slice 31 — The first five scenarios

Feature: priority-dev-vision
Epic: priority-dev-vision/E11
Slice goal: Five scenario files pass live, and the sandbox scenario fails on the code before the slice 26 fix
Test command: `cd priority-dev && npm test --workspace hosts/durable`

## Criteria

### C1 — Five scenarios [CRITICAL]
**Must be true:** `priority-dev/scenarios/` holds five scenarios in the `Scenario` shape: a calculator goal, a secret by name, the sandbox (a sub agent's file, a failed `.env` read, a failed write outside, the orchestrator's check sees the file), a Telegram job, and two jobs that never see each other's folders. Each has checks of outcomes, a cost cap, and a time limit. A test loads all five and validates their shape.
**Evidence to check:**
- The loader test, and the five files.
**Scoring:**
- 1.0 — five, valid
- 0.5 — three or four
- 0.0 — fewer

### C2 — Each passes live once [CRITICAL]
**Must be true:** Each scenario passes on the real host in a live run, and the report of each is in the evidence.
**Evidence to check:**
- The evidence file with five reports.
**Scoring:**
- 1.0 — five pass
- 0.5 — three or four
- 0.0 — fewer

### C3 — The sandbox scenario can fail [CRITICAL]
**Must be true:** Run against a sandbox that leaks (the leak switch `PRIORITY_LEAK_RO`, which adds a studio folder as a read-only bind of every team-lead sandbox), the sandbox scenario fails on its named checks. The evidence shows that run. (Changed 2026-12-19 by the engineer: a run on the code before the slice 26 inspector-folder fix passes live, because with one job the older inspector found the right folder too, so no live scenario can detect that fix. The record shows that run as well.)
**Evidence to check:**
- The evidence file with the failing report of the leaking sandbox, and the report of the run on the older commit.
**Scoring:**
- 1.0 — shown
- 0.0 — not shown

### C4 — No secret in the record
**Must be true:** No key, token, or vault value appears in a scenario file, a report, or the evidence.
**Evidence to check:**
- `grep -c` of the values.
**Scoring:**
- 1.0 — none
- 0.0 — one found

## Regression check

- All tests that passed before this slice must still pass.
- Files outside the slice scope must remain unchanged. Scope: priority-dev/scenarios/ (new), a small loader in scenario_run/, and the evidence file of this slice.

## Out of scope — do not penalise

- Anything that the slice description does not name.
