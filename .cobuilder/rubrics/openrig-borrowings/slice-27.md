# Rubric: Slice 27 — A job with a check shows met only after the host ran it

Feature: openrig-borrowings
Epic: openrig-borrowings/E8
Slice goal: With a `Check:` line in your `Goal:` message, the host runs the command with no secrets and shows met only when it passed. A check on a job with no repo starts nothing and says why.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`

All paths start at `priority-dev/hosts/durable/`. The sandbox tests need Linux, real git, and `bwrap`.

## Criteria

### C1 — The check runs with no secret [CRITICAL]
**Must be true:** The check sees no variable of the host, no model key, no token, no vault file, and no `.env`.
**Evidence to check:**
- `cd priority-dev && npm test --workspace=priority-dev-durable-host -- check_sandbox`
- A check command prints its environment and tries to read the vault and `.env`. Each holds a marker.
**Scoring:**
- 1.0 — no marker in the output, with real `bwrap`
- 0.5 — proven from the argv only
- 0.0 — a marker shows

### C2 — Only your typed goal sets a check [CRITICAL]
**Must be true:** A forwarded or bot message, an item answer, a Board post, and team lead text set no check. `Check:` counts only at the start of a line. Two such lines fail the start. A host with no sandbox refuses a check.
**Evidence to check:**
- `cd priority-dev && npm test --workspace=priority-dev-durable-host -- goal_input oversight_host_done_check`
**Scoring:**
- 1.0 — each case holds and is tested
- 0.5 — one source is not tried
- 0.0 — other text sets a command

### C3 — A team lead cannot fake met [CRITICAL]
**Must be true:** Changed test and script files are replaced by those of the base. Work that is not committed gives `not met`. Only exit 0 gives `met`. No team lead sandbox binds the base clone.
**Evidence to check:**
- `cd priority-dev && npm test --workspace=priority-dev-durable-host -- done_check`
- A team lead commits a test that always passes over a failing test. The result is `not met`.
- Read that the base clone command holds no token.
**Scoring:**
- 1.0 — each attack gives `not met`, with real git
- 0.5 — one attack is not tried
- 0.0 — a false `met`

### C4 — Each job gets the right goal, or nothing starts
**Must be true:** A check with no repo starts nothing. So does a turn that points to two goals. Each reply says why. A second team lead after a stop, and a pressed held start, keep the goal and check.
**Evidence to check:**
- `cd priority-dev && npm test --workspace=priority-dev-durable-host -- goal_input held_start oversight_host_done_check`
- Count the started processes in the two refusal cases.
**Scoring:**
- 1.0 — all four cases hold and are tested
- 0.5 — the stop case or the press case is missing
- 0.0 — a job starts in a refusal case, or a job loses its check

### C5 — The result is saved before the stop goes on
**Must be true:** A done Reading runs one check for its leaf. The result is saved, then the stop is admitted with it. A result left as running runs again after a restart. A run ends after 10 minutes as `not met`.
**Evidence to check:**
- Run the `oversight_host_done_check` tests with a fake clock and a host kill.
**Scoring:**
- 1.0 — each part holds
- 0.5 — the restart or the time limit is missing
- 0.0 — the stop arrives with no result, or the check runs twice

### C6 — The page shows the check
**Must be true:** A row with a check reads `not run`, `running`, `met`, or `not met`. Each replaced file is flagged. A job with no check has no line.
**Evidence to check:**
- Run `priority-dev/hosts/durable/test_support/web_page_preview.ts` with each result. Use the ChromeDevTools MCP tools.
**Scoring:**
- 1.0 — each state and the flag show
- 0.5 — only the component test shows them
- 0.0 — met shows before a run

### C7 — The orchestrator trusts only met
**Must be true:** With the changed prompt, the orchestrator does not call a job met when the result is `not met`, and the team lead says done.
**Evidence to check:**
- Read the transcript of one blind pass in `.cobuilder/rubrics/openrig-borrowings/evidence/`.
- The prompt test of board E8 passes.
**Scoring:**
- 1.0 — the transcript shows it, and the prompt test passes
- 0.5 — the prompt changed with no transcript
- 0.0 — the orchestrator says met

### C8 — The live run shows it
**Must be true:** On the studio, a real repo job with a check reads `met`, and a failing check reads `not met`.
**Evidence to check:**
- Read `docs/plans/openrig-borrowings/live/slice-27-record.md`: the command, the output, and the times.
- `grep -nE 'sk-[A-Za-z0-9_-]{16,}|nvapi-|gh[pousr]_[A-Za-z0-9]{16,}|github_pat_|[0-9]{8,}:[A-Za-z0-9_-]{30,}|token=[0-9a-f]{16,}' docs/plans/openrig-borrowings/live/slice-27-record.md` prints nothing.
- The record holds no key, token, or secret value.
**Scoring:**
- 1.0 — real output shows both results
- 0.5 — only one result
- 0.0 — no record, a run with a stand-in model, or a secret value in the record

## Regression check

- All tests that passed before this slice still pass. A job with no check behaves as before.
- A new module or edge is in `docs/architecture/contexts/cobuilder-priority/boundary.yaml`.
- Files outside this scope stay unchanged, apart from tests and test support: `done_check/`, `team_lead_oversight/`, `team_lead_registry/`, `stop_delivery/team_lead_data_quote.ts`, `goal_delivery/`, `engineer_channels/`, `priority-dev/agents/orchestrator.md`.

## Out of scope — do not penalise

- The goal words with each stop (slice 28) and the silent stop (slice 29)
- A check for a team file, a retry, or a time setting
- The network of the check run, which stays open
- A false pass that the code under test itself causes
