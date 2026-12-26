# Rubric: Slice 11: A job with a check shows met only after the host ran it

Feature: openrig-borrowings-phase-2
Epic: openrig-borrowings/E5
Slice goal: With a `Check:` line in your `Goal:` message, a sandbox host runs the command with no secrets and shows met only when it passed.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`
Platform: Linux only, with `bwrap`, user namespaces, and `/proc`. Run the test command on the team lead machine or in a Linux container. A test that skips counts as not run.

## Criteria

### C1: Only the engineer sets a check [CRITICAL]
**Must be true:** A `Check:` line in a `Goal:` message that you typed, on the web page or Telegram, sets the check. A follow-up team lead for the same job keeps the check. A `Check:` line from any other source runs nothing. Other sources are the orchestrator task, team lead text, a session file, an item answer, a forwarded Telegram message, and a model-written team lead id.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- done_check/goal_input team_lead_oversight/oversight_host_done_check engineer_channels/telegram_item_answer` in `priority-dev/`. Read one case for each of these sources.
- Read the case where the model leaves the line out of the task, and the check still runs.
**Scoring:**
- 1.0: each source behaves as stated, and the follow-up case holds
- 0.5: one refused source has no test
- 0.0: model text or team lead text can set or remove a check

### C2: The check gets no secret and no model key [CRITICAL]
**Must be true:** The command, and every step that reads the work folder or writes the copy, gets no secret. It sees no vault value, model key, token, or host variable, also in `/proc/1/environ`. It cannot read the vault, the `.env`, or another job folder.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- done_check/check_sandbox` in `priority-dev/`. Read the case with a marker variable in the parent and a marker in the vault and `.env`. It reads `/proc/1/environ`.
- A file assertion: `done_check/check_sandbox.sh` starts bubblewrap with `env -i`.
- Run `bwrap --version`. It shows that the test ran with real bubblewrap.
**Scoring:**
- 1.0: all places are checked in a real sandbox, for each step
- 0.5: checked with a fake bubblewrap only
- 0.0: any marker is visible

### C3: Met means that the host ran it and it passed [CRITICAL]
**Must be true:** The page shows met only when the host ran the command for the newest stop and it ended with 0. A stop that says done, a failed run, a time limit, a sandbox that fails, a new run, or a newer stop never shows met.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- team_lead_oversight/oversight_host_done_check` in `priority-dev/`. Read the cases for pass, fail, time limit, launch failure, and a newer stop, with the state answer of each.
**Scoring:**
- 1.0: each case gives the right check state, and a fail states its cause
- 0.5: one case is wrong or untested
- 0.0: met shows with no passed run

### C4: Test and script files come from the base branch
**Must be true:** For a repo job, the commit of the team lead cannot change what the check runs. This covers a changed test, an added test config, a changed `scripts` field, and a linked test folder. The page flags each change. A change to the shared mirror refs does not change the base copy. The team lead sandbox cannot write the base copy.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- done_check/done_check done_check/check_sandbox` in `priority-dev/`. Read the cases on a real git repo, and the case that compares the team lead bind list with the check folder.
**Scoring:**
- 1.0: all cases hold and the flag shows
- 0.5: one case is missing
- 0.0: the team lead can replace a test that the check runs

### C5: The check runs the commit of the team lead
**Must be true:** For a repo job, the run uses a clean copy of the commit. Changes that are not committed give not met with that cause. The work folder is not changed by the check.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- done_check/done_check` in `priority-dev/`. Read the cases for a dirty work folder, a new file, and a command that writes a file.
**Scoring:**
- 1.0: both hold
- 0.5: the dirty case passes silently in one form, such as a new file
- 0.0: the check runs in the work folder

### C6: A host that cannot check refuses
**Must be true:** Without `--sandbox`, a goal with a check starts no team lead, and the result states why. A retry by the model does not start it without the check.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- team_lead_oversight/oversight_host_done_check` in `priority-dev/`. Read the case with no sandbox setting, and its retry.
**Scoring:**
- 1.0: both hold
- 0.5: refused once, and a retry starts
- 0.0: the team lead starts, or the check runs outside a sandbox

### C7: A host restart loses no stop
**Must be true:** When the host is killed while a check runs, the next start runs the check again. The orchestrator gets the stop once. The second run uses the check that the host saved, and reads no check from a session file.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- team_lead_oversight/oversight_host_done_check` in `priority-dev/`. Read the case that kills a real host process during a slow check.
**Scoring:**
- 1.0: one run result, one stop input, the right state
- 0.5: the state is right but the orchestrator gets no stop
- 0.0: the row stays on running for ever

### C8: The result is safe to show and to read
**Must be true:** Check output is redacted before the host stores it, sends it, or shows it. The orchestrator gets the result as a host row, and the goal instructions tell it that only met is met.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- team_lead_oversight/oversight_host_done_check` in `priority-dev/`. Read the case with a secret value in the check output. It searches the store file, the model input, and the state answer.
- A file assertion: the slice evidence holds a blind pass transcript. In it, a failed check leads to a steer and not to a met report.
**Scoring:**
- 1.0: no value anywhere, and the blind pass steers
- 0.5: no blind pass transcript
- 0.0: a value leaks, or the orchestrator gets no result

### C9: A real browser shows the check
**Must be true:** The row shows met, not met, running, or not run yet, and the flag for changed test files.
**Evidence to check:**
- Run `node hosts/durable/test_support/web_page_preview.ts` in `priority-dev/` with the team lead scene, and open its link in a real browser.
- Take a screenshot. Read the console messages.
- Compare with `docs/plans/openrig-borrowings-phase-2/mockups/team-lead.html`.
**Scoring:**
- 1.0: all three states and the flag show, with no console error
- 0.5: one state is missing, or only fake page tests were run
- 0.0: the browser shows no check

## Regression check
- All tests that passed before this slice still pass.
- A goal with no `Check:` line behaves as before.
- `secret_sharing/team_lead_launch.sh` keeps its behaviour.
- Changes stay in `done_check/`, `team_lead_oversight/`, `team_lead_state/`, `stop_delivery/`, `engineer_channels/`, `orchestrator_judgement/goal_instructions.md`, `DDD-VOCABULARY.md`, and tests.

## Out of scope: do not penalise
- The goal text in each stop (slice 12).
- An item for a silent team lead (slice 13).
- A check in a team file (slices 14 and 15).
- A team lead that games the check through its own product code.
- Base copies of tests for a job with no repo.
- Network limits for the check.
