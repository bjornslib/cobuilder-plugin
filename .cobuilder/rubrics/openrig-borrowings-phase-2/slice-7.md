# Rubric: Slice 7: A day report on the web page

Feature: openrig-borrowings-phase-2
Epic: openrig-borrowings/E3
Slice goal: The page shows what ran, what was sent without you, what waits, and each source that could not be read. No model runs.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`
Platform: Run the full test command on Linux. Some tests of the first plan need `/proc`. The new tests of this slice use fake ports.

## Criteria

### C1: The counts match the records
**Must be true:** For a seeded store, the report has seven sections: Waits for you, Sent without you, Held back, Reported done (not checked), Your decisions, Still open, and What ran. It counts the escalations and blocked steers of the window. A steer that you allowed is not "without you". A lost steer is listed as lost. Records before the window are left out.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- day_report/day_report day_report/report_sources` in `priority-dev/`. Read the seed of the report test and count each section by hand.
- Read the case for `GET /api/day/<today>` in `engineer_channels/web_gateway_day.test.ts`.
**Scoring:**
- 1.0: every section and count matches
- 0.5: one section is missing or one count differs
- 0.0: two or more sections are wrong

### C2: A failed read never reads as quiet [CRITICAL]
**Must be true:** When one source cannot be read, the report names it with a cause, still shows the other sources, and is marked partial. A store with nothing in the window and no failed source says that the day was quiet.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- day_report/day_report` in `priority-dev/`. Read one case for each source name that throws, and the empty store case.
**Scoring:**
- 1.0: each source can fail alone, and the three states differ
- 0.5: one failed source empties the whole report, or the request fails with no source named
- 0.0: a failed source shows as quiet

### C3: No model runs and no team lead machine is touched [CRITICAL]
**Must be true:** Building the report calls no model, runs no command on the team lead machine, and writes nothing to the store. The report is not an input of the orchestrator.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- engineer_channels/web_gateway_day` in `priority-dev/`. Read the case that counts model calls and process port calls, and compares the store.
- Run `grep -rn "^import" priority-dev/hosts/durable/day_report`. No import gives a model or a process port.
**Scoring:**
- 1.0: no call, no command, and no write
- 0.5: holds, but with no test
- 0.0: a model call, a command, or a write

### C4: Secrets, access, and text [CRITICAL]
**Must be true:** A vault value in a task, a steer, an item, an answer, or a failure cause shows as its marker. The route refuses a request with no page token. The page shows record text as text, never as markup.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- day_report/day_report engineer_channels/web_gateway_day` in `priority-dev/`. Read the cases with a marker value, no token, and a bad date.
**Scoring:**
- 1.0: all redacted, 401 with no token, 400 for a bad date
- 0.5: one field is not tested but reads redacted, or a bad date gives 500
- 0.0: a value shows, or no token is needed

### C5: The page shows the report
**Must be true:** The page has a day report view with its sections and counts. The unread sources stand apart at a place that you see without scrolling. Each line links to its record, and the link opens it. A quiet, a busy, and a partial report look different.
**Evidence to check:**
- Run `node hosts/durable/test_support/web_page_preview.ts` in `priority-dev/` with the quiet, busy, and partial report scenes, and open each link in a real browser.
- Take a screenshot of each state, follow one link of each kind, and read the console messages.
**Scoring:**
- 1.0: all three states and all links work, with no console error
- 0.5: a link is dead, two states look alike, or only component tests were run
- 0.0: no view

## Regression check

- All tests that passed before this slice still pass.
- The Work and Conversations views, and the Settings tab, work as before.
- A steer is sent and recorded as before.

## Out of scope: do not penalise

- Telegram delivery and the daily time (slice 8).
- A stored report of a past date.
- A check result (slice 11), context and cost (slice 10).
- Sessions of the engineer outside this host, and board records.
- Steer text of records written before this slice.
