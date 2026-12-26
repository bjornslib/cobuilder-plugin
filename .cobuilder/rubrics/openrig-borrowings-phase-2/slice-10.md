# Rubric: Slice 10: Each team lead shows a true state with its age, context, and cost

Feature: openrig-borrowings-phase-2
Epic: openrig-borrowings/E4
Slice goal: Each row shows working, stopped since a time, done, lost link, or unknown, with one line. Context use and cost show a figure or unknown.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`
Platform: Run the full test command on Linux. Some tests of the first plan need `/proc`. The new tests of this slice use fake ports.

## Criteria

### C1: The status is true [CRITICAL]
**Must be true:** A team lead in a run shows working. An idle live one shows stopped since its stop, or done when its newest Reading says done. One with no process that is not done shows lost link. A failed stop read, or no stop yet, shows unknown. A new run never shows the done of an older stop. Each status has its start time.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- team_lead_state/team_lead_status team_lead_oversight/oversight_host` in `priority-dev/`.
- Read the status cases, and the host case that plays start, stop, steer, run, stop, process end, and a failed stop read.
**Scoring:**
- 1.0: all five states and the stale done case hold, with times
- 0.5: one state is wrong or untested
- 0.0: a lead with no process shows working, or a running one shows done

### C2: A Pi without stats does no harm [CRITICAL]
**Must be true:** When Pi refuses the stats command, or never answers, context and cost show as unknown. The stop still reaches the orchestrator. The host does not ask that process again, and nothing waits longer than 10 seconds.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- stop_delivery/session_stats stop_delivery/rpc_team_lead_route` in `priority-dev/`. Read the case that answers `success: false`, and the fake clock case with no answer.
**Scoring:**
- 1.0: both cases hold, and the stop arrives in both
- 0.5: only the refusal is handled
- 0.0: a stop is lost or blocked, or a false figure shows

### C3: The one line is safe [CRITICAL]
**Must be true:** The line is the first line of the newest text of the team lead. Vault values show as marks, also when the value would cross the cut at 160 characters. The page shows it as plain text. No model writes it.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- team_lead_oversight/oversight_host engineer_channels/web_page/page_view` in `priority-dev/`. Read the case with a secret value across the cut, and the case with markup.
**Scoring:**
- 1.0: both hold
- 0.5: the cut case has no test
- 0.0: a value or running markup shows, or a model writes the line

### C4: A page poll costs no remote command
**Must be true:** `GET /api/state` starts no command and writes no line to any team lead.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- engineer_channels/web_gateway` in `priority-dev/`. Read the case that counts process port calls and stdin lines across two state requests.
**Scoring:**
- 1.0: the count is zero and tested
- 0.5: true by reading the code, with no test
- 0.0: a command runs at a poll

### C5: Figures are checked data
**Must be true:** Only finite numbers show. A missing or null context, and a zero cost with used tokens, show as unknown. No figure or line changes a gate decision.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- stop_delivery/session_stats` in `priority-dev/`. Read the cases with bad and partial data.
- Run `grep -rn "session_stats\|team_lead_status" priority-dev/hosts/durable/steer_gate priority-dev/hosts/durable/steer_delivery`. The command prints nothing.
**Scoring:**
- 1.0: all cases hold
- 0.5: one bad input shows as a number
- 0.0: bad data breaks the row, or the gate reads it

### C6: A restart keeps the row and loses no record
**Must be true:** After a host kill and a new start, each row keeps its saved line, context, and cost. Its status is lost link or done. A stats save never removes a sent steer that another step added.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- team_lead_oversight/oversight_host` in `priority-dev/`. Read the host restart case, and the case that saves stats and a steer together.
**Scoring:**
- 1.0: both hold
- 0.5: one has no test
- 0.0: figures or steers are lost

### C7: A real browser shows the rows
**Must be true:** Each row shows the need-you badge, the status with its age, the line, the context, and the cost. Rows with open items come first, then stopped, working, lost link, unknown, and done.
**Evidence to check:**
- Run `node hosts/durable/test_support/web_page_preview.ts` in `priority-dev/` with the team lead scene, and open its link in a real browser.
- Take a screenshot of the list with all five states. Read the console messages.
- Compare with `docs/plans/openrig-borrowings-phase-2/mockups/team-lead.html`, without its check lines.
**Scoring:**
- 1.0: all fields and states show, with no console error
- 0.5: a field is missing or cut off, or only fake page tests were run
- 0.0: the rows do not show the new status

## Regression check
- All tests that passed before this slice still pass. Assertions on the old status `needs you` may change to the badge and the new status.
- Changes stay in `team_lead_state/`, `stop_delivery/`, `team_lead_oversight/`, `engineer_channels/`, `test_support/`, `DDD-VOCABULARY.md`, and the tests.

## Out of scope: do not penalise
- The check line and met (slice 11).
- An item for a silent team lead (slice 13).
- An item for an ended team lead (slice 6).
- Figures for a restored team lead that has had no stop since the upgrade.
- Cost of sub agents that Pi does not report.
