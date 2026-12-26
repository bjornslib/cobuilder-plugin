# Rubric: Slice 6: The live restart report

Feature: openrig-borrowings
Epic: openrig-borrowings/E1
Slice goal: A report from the real machine shows a restarted host restoring a team lead in the middle of a run.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`

## Criteria

### C1: A real run, quoted [CRITICAL]
**Must be true:** The report quotes the output of a run with real Pi over pi-env on the team lead machine, the commit, and the pinned versions. The host was stopped with `SIGKILL` while the team lead ran a command.
**Evidence to check:**
- Read the report. Check that the output shows the kill, the restart, and the next run.
**Scoring:**
- 1.0: the run, the commit, and the versions are quoted
- 0.5: the output is summarised, not quoted
- 0.0: no live run

### C2: The four open facts are answered
**Must be true:** The report states what Pi did with the cut off tool call, which model the restored run used, and how many Pi processes held the session file after the restart. It also shows that a file that the team lead wrote under `/tmp` before the kill is there after the restart.
**Evidence to check:**
- Read the report and match each statement to quoted output.
**Scoring:**
- 1.0: four facts, each with output
- 0.5: three facts
- 0.0: two or fewer

### C3: Failures are stated
**Must be true:** The report names everything that failed or was not tried.
**Evidence to check:**
- Read the report.
**Scoring:**
- 1.0: the failures and skips are listed, or it states that none happened
- 0.0: a failure in the output is not named

## Regression check

- All tests that passed before this slice still pass.

## Out of scope: do not penalise

- The size of any measured time.
