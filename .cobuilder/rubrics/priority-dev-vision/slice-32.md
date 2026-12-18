# Rubric: Slice 32 — A replay tests the orchestrator alone

Feature: priority-dev-vision
Epic: priority-dev-vision/E11
Slice goal: A run records the team-lead stops, and a replay feeds them to a fresh host with the real orchestrator model and checks its tool calls and messages, with no team lead and no machine
Test command: `cd priority-dev && npm test --workspace hosts/durable`

## Criteria

### C1 — Stops are recorded [CRITICAL]
**Must be true:** Each scenario run writes the team-lead stops (the child readings and their order) next to its report, in a JSON file that holds no secret value.
**Evidence to check:**
- A test: a scripted run writes a recording that parses and holds each stop.
**Scoring:**
- 1.0 — tested
- 0.0 — no recording

### C2 — The replay gives the same tool calls [CRITICAL]
**Must be true:** `replay(recording, {orchestrator})` starts a fresh host with no team lead and no machine, delivers each recorded stop in order, and checks the orchestrator's tool calls and messages against the checks of the scenario. For a scripted model the tool calls equal those of the recorded run.
**Evidence to check:**
- A test with a scripted model: record, replay, compare the tool calls.
**Scoring:**
- 1.0 — equal
- 0.5 — the same names, other arguments
- 0.0 — differ

### C3 — One live replay
**Must be true:** One live replay with the real orchestrator model passes its checks, with the report in the evidence, and it starts no team lead.
**Evidence to check:**
- The evidence file, and the store showing no child start.
**Scoring:**
- 1.0 — shown
- 0.0 — not shown

## Regression check

- All tests that passed before this slice must still pass.
- Files outside the slice scope must remain unchanged. Scope: priority-dev/hosts/durable/scenario_replay/ (new), the recording in scenario_run/, and the evidence file of this slice.

## Out of scope — do not penalise

- Anything that the slice description does not name.
