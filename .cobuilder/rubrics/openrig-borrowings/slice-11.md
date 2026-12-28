# Rubric: Slice 11 — An old record starts with no secret

Feature: openrig-borrowings
Epic: openrig-borrowings/E2
Slice goal: A team lead saved before the grant rule starts with no secret and no token, also after a press. The page names what was dropped. An old repo job does not start, and the reply says why.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`

All paths start at `priority-dev/hosts/durable/`. An old record has no grant mark.

## Criteria

### C1 — An old record gets no secret and no token, on each restart path [CRITICAL]
**Must be true:** A seeded old record names a secret and the GitHub token, also in its task. `restart_team_lead` and an Allow press each start it with no name.
**Evidence to check:**
- `cd priority-dev && npm test --workspace=priority-dev-durable-host -- old_records`
- Read the launch names of the new process, and `GH_TOKEN` in its environment.
- The press case uses the press of board slice 36.
**Scoring:**
- 1.0 — both paths give no name, and the task text adds none
- 0.5 — only one path is tested
- 0.0 — a dropped name reaches a process

### C2 — An old repo job never starts [CRITICAL]
**Must be true:** An old record with a writable folder starts no process on any path. The reply states the reason, and after a press the page shows it.
**Evidence to check:**
- Run the `old_records` tests. Count the started processes.
**Scoring:**
- 1.0 — no start, and the reason shows on both paths
- 0.5 — no start, with no stated reason
- 0.0 — the job starts

### C3 — The drop is saved and said once
**Must be true:** The host saves the changed record. The orchestrator gets one input `grant-reset:<childId>` that names what was dropped. A second restart adds no input.
**Evidence to check:**
- Run the `old_records` tests. Read the stored record and the inputs after two host opens.
**Scoring:**
- 1.0 — each part holds
- 0.5 — the input repeats, or the record is not saved
- 0.0 — no message

### C4 — The page names what was dropped
**Must be true:** The conversation on the Work view shows the dropped names, and no secret value.
**Evidence to check:**
- Serve the page of a test host that opened a seeded store. Take a snapshot with the ChromeDevTools MCP tools.
**Scoring:**
- 1.0 — the browser shows the names
- 0.5 — only `GET /api/state` shows them
- 0.0 — nothing shows, or a value shows

### C5 — A new record keeps its names
**Must be true:** A record saved after this slice has the grant mark. A restart gives it its secrets, and a new repo job starts again.
**Evidence to check:**
- Run the restart tests for a marked record with a secret and a repo.
**Scoring:**
- 1.0 — holds for both kinds
- 0.5 — the repo job case is missing
- 0.0 — a new record loses its names

## Regression check

- All tests that passed before this slice still pass.
- Files outside this scope stay unchanged, apart from tests and test support: `stop_delivery/`, `team_lead_registry/team_lead_records.ts`, `team_lead_oversight/oversight_host.ts`, `engineer_channels/`.

## Out of scope — do not penalise

- A start on a steer of the orchestrator (slice 13)
- The saved model (slice 12)
- A record saved between slice 6 and this slice loses its names (accepted)
- Removal of old worktrees
