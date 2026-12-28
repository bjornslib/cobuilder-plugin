# Rubric: Slice 24 — The day report reaches Telegram once a day

Feature: openrig-borrowings
Epic: openrig-borrowings/E6
Slice goal: At the set time, or at the next host start, the host sends one report to Telegram. A host restart sends none twice. A studio stop during a send can send one again.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host && uv run pytest tests/tools -q`

All paths start at `priority-dev/hosts/durable/`, unless they start with `priority-dev/`.

## Criteria

### C1 — One send for each date [CRITICAL]
**Must be true:** With a fake clock, the set time gives one send. Later ticks give none. A host restart after the send, or during it, gives none.
**Evidence to check:**
- `cd priority-dev && npm test --workspace=priority-dev-durable-host -- report_delivery web_page_host_report`
- One case kills the host while the stored state is `sending`.
**Scoring:**
- 1.0 — all cases hold and are tested
- 0.5 — the kill case is missing
- 0.0 — two sends for one date

### C2 — The report goes only to your chats, redacted [CRITICAL]
**Must be true:** With `--telegram-all-jobs` it goes to that user, else to each allowed sender. No other chat gets it. No vault value or token shows.
**Evidence to check:**
- Run the delivery tests with the fake Telegram and a seeded vault value.
**Scoring:**
- 1.0 — both routings and the redaction hold
- 0.5 — one routing has no test
- 0.0 — a wrong chat or a value

### C3 — A late host start sends, and the report never holds the studio awake
**Must be true:** A start after the set time sends on the first tick. A start before it sends nothing. The report and its timer add no work to the sleep rule.
**Evidence to check:**
- Run the late start case, and the sleep signs before and after a tick.
**Scoring:**
- 1.0 — all three hold
- 0.5 — the sleep signs are not tested
- 0.0 — no late send, or the timer keeps the studio awake

### C4 — A sent report is kept
**Must be true:** A past date returns its stored report with its delivery record. A report starts where the last one ended. A host with no `--report-at` sends none.
**Evidence to check:**
- Run the delivery and gateway tests over three fake days.
**Scoring:**
- 1.0 — all three hold
- 0.5 — a gap or an overlap between two reports
- 0.0 — a stored report changes or is lost

### C5 — The studio passes the flag
**Must be true:** The studio host script passes `--report-at` to the host.
**Evidence to check:**
- `cd priority-dev && uv run pytest tests/tools/test_studio_host.py -q`
**Scoring:**
- 1.0 — tested
- 0.5 — the script passes it, untested
- 0.0 — no flag

### C6 — The page shows the delivery
**Must be true:** Today reads "so far today". A past day reads `sent HH:MM` or `not sent`, and the report shows its delivery line. The day list reads each past day one time.
**Evidence to check:**
- Run `priority-dev/hosts/durable/test_support/web_page_preview.ts` with stored reports. Use the ChromeDevTools MCP tools.
**Scoring:**
- 1.0 — the three texts show
- 0.5 — only the delivery line shows
- 0.0 — nothing shows

### C7 — The live run shows it
**Must be true:** On the studio, one report reaches real Telegram at the set time. A host restart sends no second one. The record states the time zone that `--report-at` used.
**Evidence to check:**
- Read `docs/plans/openrig-borrowings/live/slice-24-record.md`: the command, the output, and the times.
- `grep -nE 'sk-[A-Za-z0-9_-]{16,}|nvapi-|gh[pousr]_[A-Za-z0-9]{16,}|github_pat_|[0-9]{8,}:[A-Za-z0-9_-]{30,}|token=[0-9a-f]{16,}' docs/plans/openrig-borrowings/live/slice-24-record.md` prints nothing.
- The record holds no key, token, or secret value.
**Scoring:**
- 1.0 — real output shows each part
- 0.5 — the time zone or the restart is missing
- 0.0 — no record, a stand-in Telegram or model, or a secret value in the record

## Regression check

- All tests that passed before this slice still pass, also each Telegram test.
- Files outside this scope stay unchanged, apart from tests and test support: `day_report/`, `engineer_channels/`, `priority-dev/tools/machines/lightning_studio/host.sh`.

## Out of scope — do not penalise

- A second send after a studio stop that lost the last writes
- A send time on the Settings tab
- A report for a day on which the studio never ran
