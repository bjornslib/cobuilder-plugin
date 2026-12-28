# Rubric: Slice 13 — A steer wakes a stopped team lead

Feature: openrig-borrowings
Epic: openrig-borrowings/E3
Slice goal: A steer of the orchestrator starts a stopped team lead on its session, then arrives once. A press and a steer use one restart. A dropped Board steer, also a blocker wake, gives the orchestrator one message that names the team lead. No process of the old run survives. A host stop ends each process cleanly.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`

All paths start at `priority-dev/hosts/durable/`. The process tests need Linux and `/proc`.

## Criteria

### C1 — One start and one send [CRITICAL]
**Must be true:** A steer to a stopped team lead starts it on its session, then arrives once. A steer, a press, and `restart_team_lead` at the same time give one process and one delivery.
**Evidence to check:**
- `cd priority-dev && npm test --workspace=priority-dev-durable-host -- steer_wake`
- Count the started processes and the steer lines that each one received.
- A steer that the steer gate asks or denies starts no process and sends no line. The reply gives the rule.
**Scoring:**
- 1.0 — one of each in the concurrent case, and the gate still holds
- 0.5 — only the steer alone is tested
- 0.0 — two processes, two lines, or a blocked steer is sent

### C2 — No process of the old run survives [CRITICAL]
**Must be true:** Before a restart, the host kills each process with the mark of that team lead. This covers a renamed process and a running command. Processes of other team leads stay.
**Evidence to check:**
- `cd priority-dev && npm test --workspace=priority-dev-durable-host -- rpc_team_lead_route_stop`
- The test uses real processes with `PRIORITY_TEAM_LEAD=<childId>`, and one with another id.
**Scoring:**
- 1.0 — the marked ones die and the other one lives
- 0.5 — only the main process is tried
- 0.0 — a marked process survives, or another lead dies

### C3 — A Board steer starts nothing and says so once [CRITICAL]
**Must be true:** A Board steer or a blocker wake to a stopped team lead starts no process. The orchestrator gets one input that names the team lead and the thread. A host restart does not repeat it.
**Evidence to check:**
- Run the `lead_steer` and `steer_wake` tests. Read the request id `board-steer-dropped:<childId>:<threadId>:<messageId>`.
- A steer of the orchestrator then starts that team lead.
**Scoring:**
- 1.0 — each part holds and is tested
- 0.5 — the restart case or the blocker case is missing
- 0.0 — the team lead starts, or no message

### C4 — A host stop ends each process cleanly
**Must be true:** The host closes each input, waits at most 10 seconds, and then kills what is left. No marked process stays after the host ends.
**Evidence to check:**
- Run the stop test with one process that ends on a closed input and one that ignores it.
**Scoring:**
- 1.0 — both are gone in the time limit, and the first ended by itself
- 0.5 — the host kills each process at once
- 0.0 — a process survives, or the stop hangs

### C5 — A start that cannot happen says why
**Must be true:** A saved model that is not listed, or a record that never starts again, gives no process. The reply states the cause, and the steer does not count as sent.
**Evidence to check:**
- Run the tests for both records.
**Scoring:**
- 1.0 — both cases hold
- 0.5 — one case has no test
- 0.0 — a process starts, or the steer reads as sent

## Regression check

- All tests that passed before this slice still pass, also the press tests and `restart_team_lead`.
- Files outside this scope stay unchanged, apart from tests and test support: `stop_delivery/`, `steer_delivery/`, `team_lead_registry/`, `waiting_lead/`, `secret_sharing/team_lead_launch.ts` and `.sh`, `board_wake/lead_steers/`, `board_wake/board_wake.ts`, `engineer_channels/web_page_host.ts`.

## Out of scope — do not penalise

- Missed stops and lost steers (slice 14)
- An item for a team lead that ends (slice 22)
- A command that clears its environment and so escapes the mark (accepted)
- The live proof on the studio (slice 16)
