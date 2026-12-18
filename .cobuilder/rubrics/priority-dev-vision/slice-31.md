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
**Must be true:** Run against the code before the inspector-folder fix of slice 26, the sandbox scenario fails on the named check. The evidence shows that run.
**Evidence to check:**
- The evidence file with the failing report and the commit that it used.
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
