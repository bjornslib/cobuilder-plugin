# Rubric: Slice 20 — A restarted host keeps each lead's newest Reading

Feature: priority-dev-board
Epic: priority-dev-board/E4
Slice goal: After a host restart, the orchestrator can steer a restarted lead on its last stop, and the page does not call a finished lead "working".
Test command: `cd priority-dev && npm test --workspace hosts/durable --workspace core`

Found by the live run: after a restart every steer was `stale`, and an Allow on that item stayed `stale`.

## Criteria

### C1 — A steer on the last stop is sent after a restart [CRITICAL]
**Must be true:** After a host restart and `restart_team_lead`, `steer_team_lead` with the readingHash of the last stop is sent, not stale. A hash of an older stop is still stale.
**Evidence to check:**
- Run a restart test with a real store and a new host.
**Scoring:**
- 1.0 — holds, proven by a test that can fail
- 0.5 — holds, with no test of the older hash
- 0.0 — does not hold

### C2 — An unfinished read restores nothing [CRITICAL]
**Must be true:** When the host dies while it reads a stop, the next host has no Reading for that lead, so a steer on the earlier hash is stale.
**Evidence to check:**
- Run the test.
**Scoring:**
- 1.0 — holds, proven by a test that can fail
- 0.5 — holds by reading the code only
- 0.0 — does not hold

### C3 — The store holds no secret value
**Must be true:** The saved Reading passes the same redaction as the input that the orchestrator gets.
**Evidence to check:**
- A test with a secret value in the Reading, or the existing secret store tests.
**Scoring:**
- 1.0 — holds, proven by a test that can fail
- 0.5 — holds, with no test
- 0.0 — does not hold

### C4 — The page shows the restored state
**Must be true:** After a restart, a lead whose last Reading is `done` shows `done`.
**Evidence to check:**
- Run the test.
**Scoring:**
- 1.0 — holds, proven by a test that can fail
- 0.5 — holds, with no test
- 0.0 — does not hold

## Regression check

- All tests that passed before this slice must still pass.

## Out of scope — do not penalise

- The page status of a lead that asked a question and has no attention item
- Reading a stop again after a restart
