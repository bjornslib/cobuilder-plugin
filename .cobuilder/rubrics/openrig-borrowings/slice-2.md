# Rubric: Slice 2: After a restart the team leads are still there

Feature: openrig-borrowings
Epic: openrig-borrowings/E1
Slice goal: A killed and reopened host lists each team lead, and the steer gate knows it.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`

## Criteria

### C1: A real kill loses no team lead [CRITICAL]
**Must be true:** After `SIGKILL` of the host process and a new open of the same store, `teamLeads()` holds each started team lead with its task, its start time, and its newest Reading.
**Evidence to check:**
- Read the restart test. It must kill a child process, not only close the harness.
- Run the test command.
**Scoring:**
- 1.0: a real kill, and every field is checked
- 0.5: a close instead of a kill, or a missing field
- 0.0: the list is empty, or the test fails

### C2: The gate and the page know it [CRITICAL]
**Must be true:** After the restart, the gate does not deny a steer as `unknown-team-lead`, and an open attention item still shows its team lead. The page status is `lost link` when no process runs, `needs you` with an open item, and `done` when the newest Reading says done.
**Evidence to check:**
- Read and run the gate test and the page state tests.
**Scoring:**
- 1.0: the gate and all three statuses hold
- 0.5: one status is missing
- 0.0: the gate denies an existing team lead

### C3: The store holds no secret
**Must be true:** The saved document holds names and paths only. A vault value that appears in the task or the Reading is redacted before the write.
**Evidence to check:**
- Find the test that puts a vault value in the task, and searches the store bytes for it.
**Scoring:**
- 1.0: a search of the store bytes finds no value
- 0.5: only the task field is checked
- 0.0: a value is in the store

### C4: The saved model comes from the start [CRITICAL]
**Must be true:** The saved model is the one that the host passed at the start, or the one that `get_state` gave before the first prompt. A session file that names another model changes nothing. A team lead with no stop yet still has a saved model.
**Evidence to check:**
- Read and run the test that writes another model into the session file, and the test that restores before the first stop.
**Scoring:**
- 1.0: both hold
- 0.5: only one is tested
- 0.0: the model is read from the session file

### C5: The same task starts nothing twice
**Must be true:** After a restart, `start_team_lead` with the same task, and the CLI flag `--team-lead-task` with a saved task, start no second process.
**Evidence to check:**
- Read and run both tests.
**Scoring:**
- 1.0: both paths are covered
- 0.5: one path is covered
- 0.0: a second team lead starts

## Regression check

- All tests that passed before this slice still pass, with the change of the two grant tests from slice 1.

## Out of scope: do not penalise

- Starting a Pi for a restored team lead (slice 3).
- Reading stops that happened while the host was down (slice 4).
- An "End team lead" control.
