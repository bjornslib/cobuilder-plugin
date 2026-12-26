# Rubric: Slice 3: A steer wakes a restored team lead

Feature: openrig-borrowings
Epic: openrig-borrowings/E1
Slice goal: A press or a reply after a restart starts the same team lead again, and the text arrives once.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`

## Criteria

### C1: The same team lead starts [CRITICAL]
**Must be true:** One process opens, with the saved session file, work folder, secret names, repo mirror, and model (`--provider` and `--model`). This holds with and without a vault folder. No model flag of `--pi-arg` overrides them. It sends no task again. The steer text is written once.
**Evidence to check:**
- Read the test that compares the argv of the restored process with the argv of the first start.
- Run the test command.
**Scoring:**
- 1.0: the argv and the written lines are compared exactly, in both launch paths
- 0.5: only the session file is compared
- 0.0: a new session, a task sent again, or two sends

### C2: A press works after a restart [CRITICAL]
**Must be true:** An attention item that was open before the restart can be allowed after it, with no `stale` outcome when nothing new happened.
**Evidence to check:**
- Read and run the press test across a restart.
**Scoring:**
- 1.0: the press sends once and closes the item
- 0.5: the press works only after a new stop
- 0.0: the press gives `stale` or `unknown`

### C3: No process of the old run survives
**Must be true:** Each team lead starts with the environment entry `PRIORITY_TEAM_LEAD=<childId>`. At a restore and before each start, the route stops each process whose environment holds that exact entry, and no other.
**Evidence to check:**
- Read the test that runs real processes: a marked parent, a marked child that outlives it, and an unmarked process. Run the test command on Linux, for example the team lead machine, because the stop reads `/proc`. Quote the output in the attempt.
**Scoring:**
- 1.0: the marked processes end, the child included, and the unmarked one stays
- 0.5: only recorded port calls are checked, and no real process
- 0.0: no stop, or a match on the command line

### C4: A restore that cannot work says why
**Must be true:** A missing session file, a saved model that `pi --list-models` does not list with its exact id, or a model from `get_state` that differs, sends nothing. The error names the cause, and the team lead shows `lost link`. A retry after the cause is fixed works.
**Evidence to check:**
- Read and run the failure tests.
**Scoring:**
- 1.0: all three causes, the message, and the retry hold
- 0.5: one cause is missing
- 0.0: the text is sent anyway

### C5: A host stop ends each Pi cleanly
**Must be true:** At SIGINT and SIGTERM the host closes the input of each Pi and waits for it to end before it exits. A Pi that does not end in the wait is killed.
**Evidence to check:**
- Read and run the test of the route `close`.
**Scoring:**
- 1.0: close, wait, and kill are each tested
- 0.5: the wait has no limit, or no test covers the kill
- 0.0: the host exits with no close

## Regression check

- All tests that passed before this slice still pass.
- The route tests that call `restart` still pass.

## Out of scope: do not penalise

- Finding work that happened while the host was down (slice 4).
- Restarting a Pi at host open.
