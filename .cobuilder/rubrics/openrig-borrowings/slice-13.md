# Rubric: Slice 13 — The repo list limits which repos a task may name

Feature: openrig-borrowings
Epic: openrig-borrowings/E7
Slice goal: With a list in the config file, saved from the page or by hand, a task that names another repo starts nothing and says why. A listed repo still needs your message or your press.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`

All paths start at `priority-dev/hosts/durable/`.

## Criteria

### C1 — An unlisted repo starts nothing [CRITICAL]
**Must be true:** A task with an unlisted repo starts no team lead, opens no grant item, and reads no secret. The reply says why. This holds when the message names the repo. It also holds for a press after the list changed.
**Evidence to check:**
- `cd priority-dev && npm test --workspace=priority-dev-durable-host -- repo_list`
- Count the starts, the items, and the vault reads.
**Scoring:**
- 1.0 — each case holds and is tested
- 0.5 — the press case is missing
- 0.0 — a process or an item appears

### C2 — A listed repo never grants [CRITICAL]
**Must be true:** A listed repo that the starting message does not name gets no token without a press. A turn that the engineer did not start gets no token.
**Evidence to check:**
- Run the `oversight_host_repo_list` and `engineer_grant` tests with a listed repo and a hostile task.
**Scoring:**
- 1.0 — both cases hold
- 0.5 — one has no test
- 0.0 — the list grants a repo

### C3 — A bad file refuses each repo task [CRITICAL]
**Must be true:** A file with an unknown field or a wrong type refuses each task that names a repo, with the cause.
**Evidence to check:**
- Run the bad file case. Write `repos` as a text in place of a list.
**Scoring:**
- 1.0 — each repo task is refused with the cause
- 0.5 — refused with no cause
- 0.0 — the bad file limits nothing

### C4 — The list is read as written
**Must be true:** An empty list and no file limit nothing. A repo that differs only in letter case is the same repo. A save or a hand edit applies with no host restart.
**Evidence to check:**
- Run the `repo_list` tests for the three cases.
**Scoring:**
- 1.0 — all three hold
- 0.5 — one has no test
- 0.0 — one case is wrong

### C5 — The page edits the list
**Must be true:** The tab shows a source line, a row with Remove for each repo, and an "owner/name" field. A wrong form reads "Write the repo as owner/name". An empty list says that it limits nothing.
**Evidence to check:**
- Run `priority-dev/hosts/durable/test_support/web_page_preview.ts`. Add, save, remove, and save with the ChromeDevTools MCP tools.
- Read the config file after each save.
**Scoring:**
- 1.0 — the browser shows each state and the file follows
- 0.5 — only the component test shows it
- 0.0 — the list cannot be saved

## Regression check

- All tests that passed before this slice still pass. A host with no list starts repo jobs as before.
- Files outside this scope stay unchanged, apart from tests and test support: `host_config/`, `team_lead_oversight/oversight_host.ts`, `goal_delivery/`, `engineer_channels/web_page/`, `engineer_channels/web_gateway.ts`.

## Out of scope — do not penalise

- The refusal of a team file card (slice 26)
- The reach of the GitHub token to repos outside the list (accepted)
- A running team lead whose repo leaves the list
