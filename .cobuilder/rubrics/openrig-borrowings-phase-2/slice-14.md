# Rubric: Slice 14: A bad team file fails with the exact reason

Feature: openrig-borrowings-phase-2
Epic: openrig-borrowings/E6
Slice goal: A file with an unknown field, a policy field, or a `secret:`, `repo:`, or `Check:` line in its goal loads nothing and names the fault.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`
Platform: Run the full test command on Linux. Some tests of the first plan need `/proc`. The new tests of this slice use fake ports.

## Criteria

### C1: Each fault is refused and named [CRITICAL]
**Must be true:** Each of these fails with a message that names the fault:

- an unknown field at the top or in `teamLead`
- a policy, decider, or instructions field
- `secret:` or `repo:` in the goal, in any case
- a goal line that starts with `Check:`
- another version, or a wrong type
- a bad secret name, or a bad repo name
- text that is not JSON

The message for an unknown field gives its line.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- team_file/team_file`.
- Read the test. Each fault of the list must have its own case with an assertion on the message.
**Scoring:**
- 1.0: each fault has a case and a specific message
- 0.5: all are refused, but some messages are generic or a case is missing
- 0.0: any fault of the list loads

### C2: A bad file loads nothing [CRITICAL]
**Must be true:** After a refused file, no team lead starts and the orchestrator gets no input. No secret is read. No settings or policy file changes. No good part of the file is kept.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- engineer_channels/web_gateway_team_file`.
- Read the test. It must assert on the fake route, the fake process port, and the conversation.
**Scoring:**
- 1.0: all four effects are asserted absent
- 0.5: only the team lead is checked
- 0.0: any of the four happens

### C3: A message never repeats a value of the file [CRITICAL]
**Must be true:** No response, log line, or page text quotes a value from the file. An example is a token in an unknown field or in broken JSON. A message may name the field.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- team_file/team_file engineer_channels/web_gateway_team_file` in `priority-dev/`. Read the tests that put a marker value in an unknown field, a goal, and broken JSON. Each must search the response and the host output.
**Scoring:**
- 1.0: the marker appears nowhere in all three cases
- 0.5: one case is not tested
- 0.0: a response or a log holds the marker

### C4: The card cannot hide text, and a large file is refused
**Must be true:** Control and format characters in the name, description, or goal are refused, such as a direction override or a zero width space. Line feeds and tabs pass, and Windows line ends pass. A body above the size limit is refused before it is parsed.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- team_file/team_file engineer_channels/web_gateway_team_file`.
**Scoring:**
- 1.0: the hidden characters, the line ends, and the limit are each tested
- 0.5: one of the three is missing
- 0.0: a hidden character or an unlimited body is accepted

### C5: The route needs the page token, and only the web page loads files
**Must be true:** A request with no token or a wrong token gets 401. No orchestrator tool and no Telegram message loads a team file.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- engineer_channels/web_gateway_team_file` in `priority-dev/`. Read the token case.
- Run `grep -rn "parseTeamFile" priority-dev/hosts/durable --include=*.ts`. Only the web gateway path and the team file folder may use it.
**Scoring:**
- 1.0: the token is tested, and no other caller exists
- 0.5: the token is checked but not tested
- 0.0: an open route, or a model tool that loads a file

### C6: A good file passes and starts nothing
**Must be true:** A file of version 1 with all fields passes. A file with only `version`, `name`, and `goal` passes. Neither starts a team lead in this slice.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- team_file/team_file engineer_channels/web_gateway_team_file` in `priority-dev/`. Read the good file cases.
**Scoring:**
- 1.0: both files pass, and the fake route has no start
- 0.5: only the full file is tested
- 0.0: a good file is refused, or it starts a job

### C7: The fault shows in a real browser
**Must be true:** You choose a file on the page. A bad file shows its fault in a dialog, with the field and the line, and says that nothing started. Markup in a file shows as plain text. You can choose another file.
**Evidence to check:**
- Run `node hosts/durable/test_support/web_page_preview.ts` in `priority-dev/` and open the URL with the ChromeDevTools tools.
- Load a file with a `policy` field, then one with an HTML tag as a field name, then a good one. Take snapshots and read the console messages.
- Close the dialog with the keyboard. Resize to 390 pixels wide and take a screenshot of the dialog. The page has no phone layout.
**Scoring:**
- 1.0: all behaviours show, with no console error
- 0.5: the fault shows, but the dialog fails with the keyboard or does not wrap at the narrow width
- 0.0: no fault shows, or markup from the file renders

## Regression check
- All tests that passed before this slice must still pass. Run the test command.
- Changes stay in `priority-dev/hosts/durable/` and `DDD-VOCABULARY.md`.

## Out of scope: do not penalise
- The card, the hash, and the start of the job (slice 15)
- Faults that depend on the host, such as a missing vault name, an unlisted repo, or an unlisted model (slice 15)
- A team file over Telegram, a public registry, or a bundle
- Writing a team file from a job
