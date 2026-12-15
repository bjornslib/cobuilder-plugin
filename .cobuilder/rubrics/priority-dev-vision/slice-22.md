# Rubric: Slice 22 — A goal reaches success

Feature: priority-dev-vision
Epic: priority-dev-vision/E6
Slice goal: The engineer gives the orchestrator a goal on the web page. The orchestrator starts a team lead with `start_team_lead`, steers it, and the team lead finishes. A live run log shows each steer, the rule that allowed it, and the number of presses and answers that the engineer gave
Test command: `cd priority-dev && npm test --workspace hosts/durable`

## Criteria

### C1 — The orchestrator starts a team lead [CRITICAL]
**Must be true:** The oversight host offers `start_team_lead` with a task. A call starts one team lead through the team-lead route, the host keeps its transcript ref and its task, and the web page lists it. The tool result is a quoted data block with the team lead id. The orchestrator instructions tell it to start a team lead for a goal from the engineer, and to steer it to the goal.
**Evidence to check:**
- A host test with a scripted model: one goal input gives one route start with the task, and `/api/state` lists the team lead.
**Scoring:**
- 1.0 — the start, the ref, and the listing are tested
- 0.5 — the start works, but the page does not list it
- 0.0 — no tool

### C2 — A live goal reaches success with little help [CRITICAL]
**Must be true:** On a live run, the engineer types one goal on the web page. The host runs with no `--team-lead-task`, and the team lead runs on the studio. The orchestrator starts the team lead, at least one reply of the orchestrator passes the gate under `orchestrator-reply`, and the team lead reports the goal done. The run log lists each steer with its time, its rule id, and `followsD1`, and it counts the presses and the answers that the engineer gave after the goal. The record quotes the log and the team lead's last report.
**Evidence to check:**
- The run log and the record in the slice folder, and the session file of the team lead on the studio.
**Scoring:**
- 1.0 — the goal is done, one or more replies passed under `orchestrator-reply`, and the counts are in the log
- 0.5 — the run steered, but the goal is not done or the counts are missing
- 0.0 — no live run

### C3 — The record keeps secrets out
**Must be true:** No API key, bot token, page token, or `.env` value appears in a committed file or in the run log.
**Evidence to check:**
- `grep -inE 'sk-|api[_-]?key|token|bearer|BEGIN .*PRIVATE'` over the committed files of the slice and the log.
**Scoring:**
- 1.0 — no secret, and the scan is quoted in the attempt file
- 0.5 — —
- 0.0 — a secret appears

## Regression check

- All tests that passed before this slice must still pass.
- Files outside the slice scope must remain unchanged. Scope: priority-dev/hosts/durable/ (the oversight host, its instructions, a new outcome package for the goal, and `engineer_channels/`), and the evidence file of this slice.
