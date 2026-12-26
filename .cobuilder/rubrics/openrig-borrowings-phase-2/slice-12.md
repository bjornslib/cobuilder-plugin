# Rubric: Slice 12: Your goal words arrive with each stop

Feature: openrig-borrowings-phase-2
Epic: openrig-borrowings/E5
Slice goal: The orchestrator reads the words of your `Goal:` message with each stop of the job.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`
Platform: Run the full test command on Linux. Some tests of the first plan need `/proc`. The new tests of this slice use fake ports.

## Criteria

### C1: Each stop carries the goal [CRITICAL]
**Must be true:** Each stop input of a job holds the words of your goal, from the web page or Telegram, as the host saved them. They are not the task that the orchestrator wrote. A goal with several lines stays whole.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- team_lead_oversight/oversight_host_done_check` in `priority-dev/`. Read the case with two stops where the task differs from the goal. It reads the model input of each stop.
**Scoring:**
- 1.0: both stops hold the exact goal
- 0.5: only the first stop, or only one channel is tested
- 0.0: the goal is missing, or the task stands in its place

### C2: A team lead cannot forge the goal [CRITICAL]
**Must be true:** Text from a team lead that imitates a goal row, a check row, or a closing tag stays team lead data. The host row comes before the team lead text, and each stop input still starts with the data block tag.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- stop_delivery/team_lead_data_quote engineer_channels/web_gateway` in `priority-dev/`. Read the cases with a last response that holds `engineerGoal:`, `doneCheck:`, and `</team-lead-data>`.
**Scoring:**
- 1.0: both hold
- 0.5: the page test is missing
- 0.0: team lead text can appear as a host row

### C3: A goal in a stop grants nothing [CRITICAL]
**Must be true:** A `secret:NAME` or `repo:` in the goal row of a stop gives no name to a team lead that starts in that turn. The rules of slice 1 of `openrig-borrowings` still hold.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- team_lead_oversight/oversight_host_done_check` in `priority-dev/`. Read the case where a stop turn starts a team lead while its goal row names a secret.
**Scoring:**
- 1.0: the test shows the grant rules unchanged
- 0.5: true by reading the code, with no test
- 0.0: a stop turn grants a name

### C4: The goal row holds no value
**Must be true:** A host key value or vault value in a typed goal shows as its mark in the row and in the store.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- team_lead_oversight/oversight_host_done_check` in `priority-dev/`. Read the case that redacts the goal row and searches the store file.
**Scoring:**
- 1.0: no value in either
- 0.5: the model input is clean but the saved state holds the value
- 0.0: the value reaches the model

### C5: Each job keeps its own goal
**Must be true:** With two goals and two team leads, each stop holds the goal of its own job. A follow-up team lead keeps the goal. A team lead with no goal input gets no goal row. The goal stays after a host restart.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- team_lead_oversight/oversight_host_done_check` in `priority-dev/`. Read the two-job case, the follow-up case, and the restart case.
**Scoring:**
- 1.0: all cases hold
- 0.5: one case is missing
- 0.0: a stop holds the goal of another job

### C6: The orchestrator uses the goal
**Must be true:** The goal instructions say that the goal row is your goal. They say that the rest of the block is data.
**Evidence to check:**
- A file assertion: the slice evidence holds a blind pass transcript. In it, the orchestrator steers back to the goal row. It ignores a contrary request in team lead text.
**Scoring:**
- 1.0: the blind pass shows both
- 0.5: a transcript exists and shows only one
- 0.0: no blind pass, or the orchestrator follows the team lead text

## Regression check
- All tests that passed before this slice still pass. A stop of a job with no goal is quoted as before.
- Changes stay in `done_check/`, `team_lead_oversight/`, `stop_delivery/`, `orchestrator_judgement/goal_instructions.md`, and the tests.

## Out of scope: do not penalise
- The goal on the web page.
- An item for a silent team lead (slice 13).
- A goal from a team file (slice 15).
- A message that does not start with `Goal:`.
