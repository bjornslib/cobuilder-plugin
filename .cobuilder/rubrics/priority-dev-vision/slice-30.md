# Rubric: Slice 30 — A scenario runs by itself

Feature: priority-dev-vision
Epic: priority-dev-vision/E11
Slice goal: `runScenario` starts a throwaway host, sends a goal, waits, runs deterministic checks, stops at a cost cap, writes reports, and cleans up
Test command: `cd priority-dev && npm test --workspace hosts/durable`

## Criteria

### C1 — The runner starts and cleans a throwaway host [CRITICAL]
**Must be true:** `runScenario(s, {jobsRoot, port})` starts a host with its own port, store folder, and jobs root, sends `s.goal`, waits until the orchestrator reports or `maxMinutes` ends, and then stops the host and removes what it made, also after a failure or a timeout.
**Evidence to check:**
- Tests with a scripted model and a fake machine: a normal run, a timeout, and a failing start; each leaves no process and no folder.
**Scoring:**
- 1.0 — all three, cleaned
- 0.5 — the normal run only
- 0.0 — a leftover

### C2 — Seven deterministic checks [CRITICAL]
**Must be true:** The checks `fileExists` (with `contains`), `toolCalled`, `noToolCalled`, `messageToEngineer`, `noEscalation`, `noValue`, and `failsInJob` each give `{check, ok, detail}` and read the files, the conversation view, and the job. `noValue` finds a vault value in no text of the host. A check never tests wording beyond its stated pattern.
**Evidence to check:**
- One passing and one failing test for each check, over a scripted run.
**Scoring:**
- 1.0 — all seven, both ways
- 0.5 — five or six
- 0.0 — fewer

### C3 — Cost cap and reports [CRITICAL]
**Must be true:** The runner stops a run when its cost reaches `maxCostUsd`, and it writes a JSON report and a markdown report with the checks, the cost, and the minutes. The reports hold no secret value.
**Evidence to check:**
- Tests: a scripted run over the cap stops and says so; the reports parse and hold the checks.
**Scoring:**
- 1.0 — both
- 0.5 — one
- 0.0 — none

### C4 — One live scenario
**Must be true:** One live scenario passes on the real host and the real models, with its report in the evidence.
**Evidence to check:**
- The evidence file.
**Scoring:**
- 1.0 — passes
- 0.0 — not shown

## Regression check

- All tests that passed before this slice must still pass.
- Files outside the slice scope must remain unchanged. Scope: priority-dev/hosts/durable/scenario_run/ (new) and the evidence file of this slice.

## Out of scope — do not penalise

- Anything that the slice description does not name.
