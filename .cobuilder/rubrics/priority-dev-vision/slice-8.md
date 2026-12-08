# Rubric: Slice 8 — A stop reaches the orchestrator

Feature: priority-dev-vision
Epic: priority-dev-vision/E4
Slice goal: An R2a stop gives one `ChildReading` with the Reading, the full last response, and `transcriptRef`, inside the quoted data block. A repeat stop gives the same request id and no second input. `session_transcript` returns raw lines of the session file
Test command: `cd priority-dev && npm test --workspace hosts/durable`

## Criteria

### C1 — One stop, one input [CRITICAL]
**Must be true:** An R2a `agent_settled` gives one `ChildReading` with `reading`, `readingHash`, the full `lastResponse`, and `transcriptRef` with route R2a. A repeat stop with the same leaf id gives the same request id and no second input.
**Evidence to check:**
- Run `cd priority-dev && npm test --workspace hosts/durable`. Read `team_lead_stops_reach_orchestrator/child_reading.test.ts` and `team_lead_stops_reach_orchestrator/rpc_team_lead_route.test.ts`.
**Scoring:**
- 1.0 — both tested
- 0.5 — the message only
- 0.0 — no test, or a test fails

### C2 — The text is quoted data [CRITICAL]
**Must be true:** `reading`, `lastResponse`, and each transcript line sit inside a `<team-lead-data childId="...">` block. A test feeds a last response that holds an instruction and checks that it stays inside the block.
**Evidence to check:**
- Read `team_lead_stops_reach_orchestrator/child_reading.test.ts` for the block assertion.
**Scoring:**
- 1.0 — tested with an instruction in the text
- 0.5 — the block is tested, but not with an instruction
- 0.0 — no block

### C3 — The transcript tool reads only
**Must be true:** `session_transcript` returns raw lines of the session file with `from`, `to`, `search`, and `maxBytes`, and sets `truncated`. It calls no write on pi-env, and it runs no Python adapter.
**Evidence to check:**
- Read `orchestrator_reads_team_lead_transcript/session_transcript_tool.test.ts`, and `grep -n 'writeFile\|priority read' priority-dev/hosts/durable/orchestrator_reads_team_lead_transcript/session_transcript_tool.ts` finds none.
**Scoring:**
- 1.0 — all tested and the grep is clean
- 0.5 — the reads tested, no truncation test
- 0.0 — no test

### C4 — The boundary record covers the host
**Must be true:** `docs/architecture/contexts/cobuilder-priority/boundary.yaml` names `priority-dev/hosts/durable`, and `uv run shared/boundary_check.py --paths priority-dev/hosts/durable --require` exits 0.
**Evidence to check:**
- Run the command.
**Scoring:**
- 1.0 — exit 0
- 0.5 — covered but stale
- 0.0 — not covered

## Regression check

- All tests that passed before this slice must still pass.
- Files outside the slice scope must remain unchanged. Scope: priority-dev/hosts/durable/ and docs/architecture/contexts/cobuilder-priority/, and the evidence file of this slice.

## Out of scope — do not penalise

- The steer gate and the steer tool: slice 9
- The live probe record: slice 10
