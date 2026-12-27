# Rubric: Slice 26 — A confirmed card starts the job of a team file

Feature: openrig-borrowings
Epic: openrig-borrowings/E6
Slice goal: The card shows the whole goal, and each repo, secret name, and model of the job. Only a confirm with its hash starts the job.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`

All paths start at `priority-dev/hosts/durable/`.

## Criteria

### C1 — Only a confirm with the card hash starts one job [CRITICAL]
**Must be true:** A load starts nothing. A wrong hash or a changed file starts nothing. Two confirms at once start one job. A confirm with no page token is refused.
**Evidence to check:**
- `cd priority-dev && npm test --workspace=priority-dev-durable-host -- team_card oversight_host_team_file`
**Scoring:**
- 1.0 — each case holds and is tested
- 0.5 — the two confirms case is missing
- 0.0 — a start with no good confirm, or two starts

### C2 — The job gets exactly what the card shows [CRITICAL]
**Must be true:** The team lead gets the listed secrets, the repo with its token, and the model, and no other. The input `team-file:<childId>` grants nothing.
**Evidence to check:**
- Read the launch names in the tests.
- After the confirm, a task of the orchestrator with one of the names starts nothing.
**Scoring:**
- 1.0 — both hold
- 0.5 — the later task is not tried
- 0.0 — an extra name, or the input grants

### C3 — The card hides nothing [CRITICAL]
**Must be true:** The card holds the whole goal, the repo, the token name, each secret name, and the model with its source. It holds no value. The hash covers file text, repo, token, secrets, and model.
**Evidence to check:**
- Run the `team_card` tests. Change each hashed part, and the hash changes.
**Scoring:**
- 1.0 — each part shows and changes the hash
- 0.5 — a hashed part has no case
- 0.0 — a name or part of the goal is missing

### C4 — The host refuses a card that it cannot keep
**Must be true:** No vault, no repos root, an unlisted repo or model, and a goal that the redactor changes each refuse the card. A missing secret fails the start with its name. The team file model wins over the config file.
**Evidence to check:**
- Run the refusal cases.
**Scoring:**
- 1.0 — each case has a test and a stated reason
- 0.5 — one case is missing
- 0.0 — such a card starts a job

### C5 — The dialog puts the names before the button
**Must be true:** The names come above the goal, and "Start this job" after it. Focus starts on the title. One press gives "Starting…", then the team lead id, or "The job did not start." with the reason.
**Evidence to check:**
- Run `priority-dev/hosts/durable/test_support/web_page_preview.ts`. Load a file with the ChromeDevTools MCP tools.
- Read the focus, press Escape, load again, and press Start two times. Read the console.
**Scoring:**
- 1.0 — each part works in the browser
- 0.5 — only the component test shows them
- 0.0 — the button comes before the names, or no start

### C6 — The live run shows it
**Must be true:** On the studio, a file with one secret and one repo is confirmed, and a real team lead works on its goal.
**Evidence to check:**
- Read `docs/plans/openrig-borrowings/live/slice-26-record.md`: the command, the output, and the times.
- `grep -nE 'sk-[A-Za-z0-9_-]{16,}|nvapi-|gh[pousr]_[A-Za-z0-9]{16,}|github_pat_|[0-9]{8,}:[A-Za-z0-9_-]{30,}|token=[0-9a-f]{16,}' docs/plans/openrig-borrowings/live/slice-26-record.md` prints nothing.
- The record holds no key, token, or secret value.
**Scoring:**
- 1.0 — real output shows the card, the confirm, and the work
- 0.5 — the start is shown but no work
- 0.0 — no record, a run with a stand-in model, or a secret value in the record

## Regression check

- All tests that passed before this slice still pass, also the grant tests and each bad file test.
- Files outside this scope stay unchanged, apart from tests and test support: `team_file/`, `engineer_channels/`, `team_lead_oversight/oversight_host.ts`, `goal_delivery/`.

## Out of scope — do not penalise

- A done check for a team file
- Saving a job as a team file
- A Pi that ends just after the start. Slice 17 reports it
