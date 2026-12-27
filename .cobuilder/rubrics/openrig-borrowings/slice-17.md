# Rubric: Slice 17 — A team lead that ends asks you

Feature: openrig-borrowings
Epic: openrig-borrowings/E2
Slice goal: A team lead whose process ends by itself with work open gives one item that names it. A host stop or a studio stop gives none.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`

All paths start at `priority-dev/hosts/durable/`.

## Criteria

### C1 — An exit with work open gives one item [CRITICAL]
**Must be true:** A process ends by itself, and the newest Reading does not say done. After 30 seconds, one process exit item names that team lead. A done team lead gives none.
**Evidence to check:**
- `cd priority-dev && npm test --workspace=priority-dev-durable-host -- rpc_team_lead_route_exit oversight_host_exit`
- The test kills a real child process, and uses a fake clock for the wait.
**Scoring:**
- 1.0 — one item, the done case, and the wait are tested
- 0.5 — the wait or the done case is missing
- 0.0 — no item, or two

### C2 — A stop by the host gives no item [CRITICAL]
**Must be true:** A host stop, also inside the 30 second wait, gives none. A restart of a team lead by the host gives none. A late exit of an old process gives none.
**Evidence to check:**
- Run the exit tests for the three cases. Open the store again after the host stop.
**Scoring:**
- 1.0 — all three give no item
- 0.5 — one case has no test
- 0.0 — a deliberate stop gives an item

### C3 — The item closes with the right reason
**Must be true:** A stop or a steer of that team lead closes it as `withdrawn`. An answer gives `answered`. Dismiss closes each open item of that team lead as `team lead ended`.
**Evidence to check:**
- `cd priority-dev && npm test --workspace=priority-dev-durable-host -- later_facts closed_item`
**Scoring:**
- 1.0 — all three hold
- 0.5 — one has no test
- 0.0 — the item cannot close

### C4 — The page shows the ended team lead
**Must be true:** The card reads "Process ended" with the team lead, uses the error colour, and offers Answer and Dismiss.
**Evidence to check:**
- Run `priority-dev/hosts/durable/test_support/web_page_preview.ts` with such an item. Take a snapshot with the ChromeDevTools MCP tools.
**Scoring:**
- 1.0 — shown as stated
- 0.5 — only the component test shows it
- 0.0 — no card

### C5 — The live run shows it
**Must be true:** On the studio, a killed real team lead gives one item. A studio stop with a working team lead gives none after the start.
**Evidence to check:**
- Read `docs/plans/openrig-borrowings/live/slice-17-record.md`: the command, the output, and the times.
- `grep -nE 'sk-[A-Za-z0-9_-]{16,}|nvapi-|gh[pousr]_[A-Za-z0-9]{16,}|github_pat_|[0-9]{8,}:[A-Za-z0-9_-]{30,}|token=[0-9a-f]{16,}' docs/plans/openrig-borrowings/live/slice-17-record.md` prints nothing.
- The record holds no key, token, or secret value.
**Scoring:**
- 1.0 — real output shows both cases
- 0.5 — only one case
- 0.0 — no record, a run with a stand-in model, or a secret value in the record

## Regression check

- All tests that passed before this slice still pass.
- Files outside this scope stay unchanged, apart from tests and test support: `stop_delivery/`, `attention_notification/`, `team_lead_oversight/`, `engineer_channels/web_page/`.

## Out of scope — do not penalise

- A host that stops with `SIGKILL` and so sees no exit
- A silent stop (slice 24)
- An automatic restart of an ended team lead
