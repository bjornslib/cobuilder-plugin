# Rubric: Slice 15: A confirmed card starts the job of a team file

Feature: openrig-borrowings-phase-2
Epic: openrig-borrowings/E6
Slice goal: The card shows the whole goal, and each repo, secret name, and model of the job. Only a confirm with its hash starts the job.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`
Platform: Run the full test command on Linux. Some tests of the first plan need `/proc`. The new tests of this slice use fake ports.

## Criteria

### C1: Only one confirm with the right hash starts the job [CRITICAL]
**Must be true:** Loading a file starts nothing. A confirm with the hash of the card starts exactly one team lead. Each of these starts nothing and says why:

- a wrong hash, or another file text
- a settings change that alters the card
- a second confirm, or two confirms at once
- a confirm after a host restart

Each route needs the page token. A start that fails can be confirmed again.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- team_file/team_card engineer_channels/web_gateway_team_file`.
- Read the tests. Each case must count the starts of the fake route.
**Scoring:**
- 1.0: each case is tested, and only the good confirm starts one team lead
- 0.5: the wrong hash is refused, but a double confirm or a changed card is not covered
- 0.0: a start with no matching hash, or two team leads

### C2: The job gets exactly the names on the card [CRITICAL]
**Must be true:** The team lead gets the secrets of the file, and the GitHub token only for a repo job. It gets no other vault secret. It works on the repo of the file. The model of the file applies to this team lead only, and the settings file does not change.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- team_lead_oversight/oversight_host_team_file`.
- Read the test. It must compare the names, repo, and model that the route received with the card.
**Scoring:**
- 1.0: the sets are equal, and a later team lead uses the settings model
- 0.5: the names match, but the model or the other secrets are not checked
- 0.0: the team lead gets a name that the card does not show

### C3: The file grants nothing beyond its own job [CRITICAL]
**Must be true:** The file grants nothing before your confirm, and sets no check and no policy. The input that tells the orchestrator about the job is not an engineer input. After it, a start by the orchestrator that names a secret or the repo of the file fails under the grant rule. The goal sits in an escaped block, so it cannot close the block or open a team lead data block.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- team_lead_oversight/oversight_host_team_file` in `priority-dev/`. Read the case that calls the start tool after a confirm.
- In the same file, read the case with a goal that holds a closing tag and a `<team-lead-data` tag. Read the saved state, which holds no check.
**Scoring:**
- 1.0: the later start fails, and the tags arrive escaped
- 0.5: one of the two is not tested
- 0.0: the orchestrator can reuse the grant, or the goal writes a tag

### C4: The card shows the whole goal and each name
**Must be true:** The card holds the name, the description, and the whole goal. It holds the repo, and the GitHub token for a repo job. It holds each secret name, and the model with its source. It holds no secret value. A long goal is not cut.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- team_file/team_card`.
**Scoring:**
- 1.0: each field is asserted, with a long goal and a file that names no model
- 0.5: a field is not asserted
- 0.0: the goal is cut, or a name is missing from the card

### C5: A host that cannot keep the card says so
**Must be true:** Each of these starts nothing and names the cause:

- no team lead route
- secrets with no vault
- a repo with no repos root
- a repo that the Settings list does not hold
- a model that the model list does not hold
- a secret or token that the vault does not hold
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- team_file/team_card team_lead_oversight/oversight_host_team_file`.
**Scoring:**
- 1.0: all six are tested, and none drops a repo or a secret without an error
- 0.5: all are refused, but two or more are not tested
- 0.0: a job starts without its repo or a secret

### C6: No secret value leaves the host
**Must be true:** No vault value or key value appears in a card, a response, `GET /api/state`, the orchestrator conversation, or the host output. A goal that holds a vault value is refused.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- team_file/team_card team_lead_oversight/oversight_host_team_file` in `priority-dev/`. Read the cases that put a vault value in a goal and search the outputs.
- Run `npm test --workspace=priority-dev-durable-host -- secret_sharing/secret_redaction` in `priority-dev/`.
**Scoring:**
- 1.0: the refusal and the search are both tested
- 0.5: no value shows, but no test covers a team file
- 0.0: a value appears

### C7: The orchestrator works the goal and starts no second team lead
**Must be true:** After a confirm, the orchestrator gets one input. It names the file, the new team lead, and the whole goal. It says to steer that team lead. The saved state of the team lead holds the goal. A stop of the team lead can then be steered.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- team_lead_oversight/oversight_host_team_file` in `priority-dev/`. It must read the conversation and the saved state, then play one stop.
**Scoring:**
- 1.0: one input, the saved goal, and a steer of the new team lead
- 0.5: the input arrives, but the goal is not saved or no stop is played
- 0.0: the orchestrator does not learn of the job, or the input repeats

### C8: The card and the confirm work in a real browser
**Must be true:** The dialog shows the card. Nothing starts until you press the start button. The button is off while the confirm runs. Success names the new team lead. A refused confirm shows why. Markup in the goal shows as plain text. A slow confirm does not report a failure after 10 seconds.
**Evidence to check:**
- Run `node hosts/durable/test_support/web_page_preview.ts` in `priority-dev/` and open the URL with the ChromeDevTools tools.
- Load a good file, close the dialog, and check that no team lead appeared. Load it again and press start twice. Take snapshots and read the console messages.
- Resize to 390 pixels wide and take a screenshot of the card. The page has no phone layout, so score the dialog only.
**Scoring:**
- 1.0: all behaviours show, one team lead appears, and the console holds no error
- 0.5: the start works, but the card does not wrap, or the second press or the fault view fails
- 0.0: no card, or a start without the press

## Regression check
- All tests that passed before this slice must still pass. Run the test command.
- The grant rule, the policy file, and the steer gate stay as they were. The faults of slice 14 still fail.

## Out of scope: do not penalise
- A `Check:` command for a team file job
- A team file over Telegram, a public registry, or writing a file from a job
- Reporting a Pi that dies after the start (slice 6)
- Judging whether the goal text of a file is safe
- A live run on the team lead machine
