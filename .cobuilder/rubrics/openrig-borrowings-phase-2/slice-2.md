# Rubric: Slice 2: The repo list limits which repos a task may name

Feature: openrig-borrowings-phase-2
Epic: openrig-borrowings/E7
Slice goal: With a list on the page, a task that names another repo starts nothing and says why. A listed repo still needs your message to name it.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`
Platform: Run the full test command on Linux. Some tests of the first plan need `/proc`. The new tests of this slice use fake ports.

## Criteria

### C1: A repo outside the list starts nothing and says why [CRITICAL]
**Must be true:** With a list that holds repo A, a task for repo B starts no team lead. This holds when your message names B. The host reads no secret, makes no folder, runs no git command, and opens no process. The result of the start names B and the list on the Settings tab.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- team_lead_oversight/oversight_host_repo_list`.
- Read the test. It must assert on the calls of the fake route and the fake process port.
**Scoring:**
- 1.0: no call of any of the four kinds, and the cause names the repo
- 0.5: no team lead starts, but a secret is read or a mirror is prepared first
- 0.0: the team lead starts

### C2: The list never grants a repo or the token [CRITICAL]
**Must be true:** A listed repo that no message of the engineer names does not reach a team lead. The team lead gets no worktree and no GitHub token. A team lead stop that names the repo grants nothing.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- team_lead_oversight/oversight_host_repo_list` in `priority-dev/`. Read the test where a model task names a listed repo with no engineer message.
- Run `npm test --workspace=priority-dev-durable-host -- secret_sharing` in `priority-dev/`.
**Scoring:**
- 1.0: the start fails under the grant rule, and no token name reaches the route
- 0.5: the rule holds for a web message, but no test covers a team lead stop
- 0.0: the list alone lets a task get the repo or the token

### C3: A settings file that does not load fails closed [CRITICAL]
**Must be true:** When the file holds bad JSON or an unknown field, no repo task starts. The cause says that the file does not load. A task with no repo still starts. The page shows the fault.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- web_settings/repo_list`.
- Read the broken file case in `team_lead_oversight/oversight_host_repo_list.test.ts`.
**Scoring:**
- 1.0: repo tasks are refused, other tasks start, and the state holds the fault
- 0.5: repo tasks are refused, but the page shows nothing
- 0.0: a broken file removes the limit

### C4: The match is exact, and an empty list limits nothing
**Must be true:** Names compare without regard to case. A name with a `.git` suffix matches the same repo. A longer or shorter name does not match. An empty list or no file limits nothing. After you add the repo, the same task starts with no host restart.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- web_settings/repo_list`.
- Read the case in `team_lead_oversight/oversight_host_repo_list.test.ts` that starts the same task again after a save.
**Scoring:**
- 1.0: each sentence of the claim has a passing assertion
- 0.5: case or the retry is not covered
- 0.0: a prefix matches, or an empty list refuses every repo

### C5: Only a good entry is saved, and only through the page
**Must be true:** The save refuses an entry that is not `owner/name`. Examples are a URL, a path with `..`, and a name with a space. A save with no page token changes nothing. Each add and remove writes one line in the change log.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- engineer_channels/web_gateway_settings`.
**Scoring:**
- 1.0: the bad entries, the token, and the log line are all tested
- 0.5: one of the three is missing
- 0.0: a bad entry is saved

### C6: A team lead that already runs is not stopped
**Must be true:** Removing a repo from the list leaves a running or restored team lead of that repo at work. A steer still reaches it.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- team_lead_oversight/oversight_host_repo_list` in `priority-dev/`. Read the test that steers and restores after a removal.
**Scoring:**
- 1.0: both the running and the restored case are tested
- 0.5: one case is tested
- 0.0: a removal breaks an existing team lead

### C7: The repo list works in a real browser
**Must be true:** The Settings tab lists the repos, adds one, removes one, and saves. A bad entry shows why. The list survives a page reload. The tab says that the GitHub token still reaches each repo that the token allows.
**Evidence to check:**
- Run `node hosts/durable/test_support/web_page_preview.ts` in `priority-dev/` and open the URL with the ChromeDevTools tools.
- Add, remove, save, and reload. Add `not-a-repo`. Take a snapshot and read the console messages.
**Scoring:**
- 1.0: all behaviours show, and the console holds no error
- 0.5: the list works, but the fault or the token note is missing
- 0.0: the list does not render or does not save

## Regression check
- All tests that passed before this slice must still pass. Run the test command.
- The grant rule of the design `openrig-borrowings` stays as it was. The policy file and the steer gate stay as they were.

## Out of scope: do not penalise
- A limit on what the GitHub token itself can reach
- Counting a listed repo as named by the engineer
- The sub agent model (slice 3)
- The repo of a team file (slice 15)
- A team lead that changes to another repo inside its own sandbox
