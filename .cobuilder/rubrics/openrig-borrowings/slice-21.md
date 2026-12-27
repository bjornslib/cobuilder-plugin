# Rubric: Slice 21 — Each team lead shows a true state with its age, context, and cost

Feature: openrig-borrowings
Epic: openrig-borrowings/E4
Slice goal: Each row shows working, stopped since a time, done, lost link, or unknown, with one line. Context use and cost show a figure or unknown.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`

All paths start at `priority-dev/hosts/durable/`. The eight status rules are in `docs/plans/openrig-borrowings/epic-E4-design.md`.

## Criteria

### C1 — The status follows the eight rules in order
**Must be true:** Each rule gives its status, and an earlier rule wins over a later one. After a host restart, a team lead that is not done shows `lost link` until something starts it. A done one shows `done`.
**Evidence to check:**
- `cd priority-dev && npm test --workspace=priority-dev-durable-host -- team_lead_status`
- Each rule has a case where a later rule also matches.
- A restart case holds one done team lead and one that is not done.
**Scoring:**
- 1.0 — all eight rules and the order hold
- 0.5 — the order is not tested
- 0.0 — a wrong status

### C2 — The one line leaks nothing [CRITICAL]
**Must be true:** The line is the first line of the newest text, redacted, then cut at 160 characters. Markup shows as text.
**Evidence to check:**
- Run a case with a vault value across character 160.
**Scoring:**
- 1.0 — no part of the value shows, tested
- 0.5 — holds, untested
- 0.0 — a value or a part of it shows

### C3 — A figure of a team lead never steers the gate [CRITICAL]
**Must be true:** Forged context, cost, or line values change no steer gate decision.
**Evidence to check:**
- Run a test that compares the gate decision with and without forged values.
- `grep -rn "percent\|cost" priority-dev/hosts/durable/steer_gate` shows no input from the figures.
**Scoring:**
- 1.0 — same decision, tested
- 0.5 — holds by the code, with no test
- 0.0 — a figure changes a decision

### C4 — An unknown figure reads unknown, and a state read runs no command
**Must be true:** A refused or absent figure reads "unknown", never zero. The host asks at each stop. `GET /api/state` starts no command on the team lead machine.
**Evidence to check:**
- `cd priority-dev && npm test --workspace=priority-dev-durable-host -- session_stats web_gateway`
**Scoring:**
- 1.0 — all three hold
- 0.5 — the state read is not checked
- 0.0 — zero for unknown, or a command at a state read

### C5 — The rows work in a browser
**Must be true:** Rows order by open items, stopped, working, lost link, unknown, done, then newest. Each shows name, "n need you", state with age, line, context, and cost. An unknown state is italic.
**Evidence to check:**
- Run `priority-dev/hosts/durable/test_support/web_page_preview.ts` with one team lead in each state. Use the ChromeDevTools MCP tools.
- Run `cd priority-dev && npm test --workspace=priority-dev-durable-host -- page_view`.
**Scoring:**
- 1.0 — order and each part show
- 0.5 — only the component test shows them
- 0.0 — a state or the order is wrong

### C6 — The live run shows it
**Must be true:** On the studio, a real team lead reads `working`, then `stopped` or `done`, with real figures or `unknown`.
**Evidence to check:**
- Read `docs/plans/openrig-borrowings/live/slice-21-record.md`: the command, the output, and the times.
- `grep -nE 'sk-[A-Za-z0-9_-]{16,}|nvapi-|gh[pousr]_[A-Za-z0-9]{16,}|github_pat_|[0-9]{8,}:[A-Za-z0-9_-]{30,}|token=[0-9a-f]{16,}' docs/plans/openrig-borrowings/live/slice-21-record.md` prints nothing.
- The record holds no key, token, or secret value.
**Scoring:**
- 1.0 — real output shows both states and the figures
- 0.5 — one state only
- 0.0 — no record, a run with a stand-in model, or a secret value in the record

## Regression check

- All tests that passed before this slice still pass, also the badge for open items.
- Files outside this scope stay unchanged, apart from tests and test support: `team_lead_registry/`, `stop_delivery/`, `coding_harness/`, `engineer_channels/`.

## Out of scope — do not penalise

- The check line (slice 22) and the silent stop (slice 24)
- Cost of sub agents that Pi does not report
- A team lead that forges its own figures
