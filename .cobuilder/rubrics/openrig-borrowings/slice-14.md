# Rubric: Slice 14 — After a restart, missed work and lost steers are found

Feature: openrig-borrowings
Epic: openrig-borrowings/E3
Slice goal: After a host restart or a studio stop, a stop that the host never read is admitted once. A run that was cut off gives one message. A lost steer is reported and can be sent again.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`

All paths start at `priority-dev/hosts/durable/`.

## Criteria

### C1 — A missed stop is admitted once, and a cut run is said once
**Must be true:** A settled answer after the saved stop gives one stop input. A cut run gives one input `restore:<childId>:<messageId>`. A stop that was read gives none. A second restart adds nothing.
**Evidence to check:**
- `cd priority-dev && npm test --workspace=priority-dev-durable-host -- missed_work`
- The test kills a real child host with `SIGKILL` and opens the same store twice.
**Scoring:**
- 1.0 — all three resume states hold over two restarts
- 0.5 — the second restart is not tried
- 0.0 — a stop is lost or admitted twice

### C2 — A lost steer is reported once and kept [CRITICAL]
**Must be true:** A sent record after the saved stop, with no matching user message, gets `lostAt`. The record stays. The orchestrator gets one input `restore-steer:<actionHash>`. A steer that the session holds is not lost.
**Evidence to check:**
- Run the `missed_work` tests. Read the stored record and the inputs after two restarts.
**Scoring:**
- 1.0 — each part holds and is tested
- 0.5 — the held steer case is missing
- 0.0 — the record is retired, or the report repeats

### C3 — A new send still passes the gate [CRITICAL]
**Must be true:** Only a record with `lostAt` can be sent again, and the steer gate decides it anew. A sent record with no `lostAt` stays a duplicate.
**Evidence to check:**
- `cd priority-dev && npm test --workspace=priority-dev-durable-host -- steer_team_lead_tool missed_work`
- One case sends again with a gate that denies. Nothing is sent.
**Scoring:**
- 1.0 — all three cases hold
- 0.5 — the denied case is missing
- 0.0 — a resend skips the gate, or a duplicate goes out

### C4 — The catch-up reads safely and starts nothing [CRITICAL]
**Must be true:** Host open starts no team lead process. A session file that is a link gives no text, marks no steer lost, and does not stop the other team leads.
**Evidence to check:**
- Run a test with two team leads, one with a link to a marker file. Search the store for the marker.
**Scoring:**
- 1.0 — no start, no marker, and the other lead is caught up
- 0.5 — the link case is not tried
- 0.0 — a process starts, or the marker is read

### C5 — The adapter holds the session facts
**Must be true:** `resumeStateOf` passes the contract test with the scripted adapter.
**Evidence to check:**
- `cd priority-dev && npm test --workspace=priority-dev-durable-host -- harness_contract no_harness_facts`
**Scoring:**
- 1.0 — both pass
- 0.5 — the contract test skips the member
- 0.0 — the host parses a Pi line outside the adapter

## Regression check

- All tests that passed before this slice still pass.
- Files outside this scope stay unchanged, apart from tests and test support: `team_lead_registry/`, `team_lead_oversight/oversight_host.ts`, `steer_delivery/`, `coding_harness/`, `waiting_lead/`.

## Out of scope — do not penalise

- The live proof on the studio (slice 16)
- A lost Board steer. It stays on the board and is not reported
- A steer that Pi only queued, when the session holds its text
- The day report line for a lost steer (slice 23)
