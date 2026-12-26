# Rubric: Slice 3: A steer wakes a restored team lead

Feature: openrig-borrowings
Epic: openrig-borrowings/E1
Slice goal: A press or a reply after a restart starts the same team lead again, and the text arrives once.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`

## Criteria

### C1: The same team lead starts [CRITICAL]
**Must be true:** One process opens, with the saved session file, work folder, secret names, and repo mirror. It sends no task again. The steer text is written once.
**Evidence to check:**
- Read the test that compares the argv of the restored process with the argv of the first start.
- Run the test command.
**Scoring:**
- 1.0: the argv and the written lines are compared exactly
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

### C3: No second Pi on one session
**Must be true:** Before the start, the route stops any process whose command line holds this session file, and only that.
**Evidence to check:**
- Read the test that records the port calls. Check that the pattern holds the full path.
**Scoring:**
- 1.0: the stop runs before every restore start, with the full path
- 0.5: the pattern is broader than the session file
- 0.0: no stop

### C4: A restore that cannot work says why
**Must be true:** A missing session file, or a model that differs from the saved one with no `--pi-arg` model, sends nothing. The error names the cause, and the team lead shows `lost link`. A retry after the cause is fixed works.
**Evidence to check:**
- Read and run the failure tests.
**Scoring:**
- 1.0: both causes, the message, and the retry hold
- 0.5: one cause is missing
- 0.0: the text is sent anyway

## Regression check

- All tests that passed before this slice still pass.
- The route tests that call `restart` still pass.

## Out of scope: do not penalise

- Finding work that happened while the host was down (slice 4).
- Restarting a Pi at host open.
