# Rubric: Slice 9: The page shows the own session of a team lead

Feature: openrig-borrowings-phase-2
Epic: openrig-borrowings/E4
Slice goal: The conversation of a team lead shows its own messages, tool calls, and results, with vault values redacted.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`
Platform: Run the full test command on Linux. Some tests of the first plan need `/proc`. The link and pipe tests need GNU `dd` and `mkfifo`, so they fail on macOS.

## Criteria

### C1: The own session shows [CRITICAL]
**Must be true:** For a team lead, the page route returns its own input messages, assistant texts, tool calls with arguments, and tool results. They come in the order of the session file. Thinking text never shows. The orchestrator entries stay as before.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- conversation_view/own_session_entries conversation_view/conversation_route` in `priority-dev/`.
- Read the case with all four kinds and a thinking block. Check the exact kinds, order, and texts.
**Scoring:**
- 1.0: all four kinds in order, no thinking, and the old entries unchanged
- 0.5: one kind is missing, or only the count is checked
- 0.0: no own session, or thinking text shows

### C2: No secret value leaves the host [CRITICAL]
**Must be true:** A vault value or a host key value in any own entry shows as its mark. This covers tool call arguments, tool names, and a value inside a JSON string.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- conversation_view/conversation_route` in `priority-dev/`. Read the cases with a value in a message, in arguments, and in a result.
- Read the case with a value that holds a quote and a new line, inside tool arguments.
**Scoring:**
- 1.0: all places show the mark, in both forms
- 0.5: only message text is tested
- 0.0: any value, or part of one, is returned

### C3: The host reads only the session file [CRITICAL]
**Must be true:** Each read of a session file goes through `stop_delivery/session_read.ts` of the first plan. A link or a pipe at the session file path gives no content of another file, and the request still ends. Reading writes nothing on the team lead machine or in the store.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- conversation_view/own_session_entries stop_delivery/session_read` in `priority-dev/`. Read the cases with a real link to a marker file and with a real pipe. They need Linux.
- Run `grep -rn "iflag=\|\"cat\"\|\"tail\"" priority-dev/hosts/durable --include=*.ts`. Read each hit. Only `session_read.ts` reads a session file.
**Scoring:**
- 1.0: link and pipe give no content, and the only open of a session file is in `session_read.ts`
- 0.5: only the link case is tested, or a second open of a session file exists
- 0.0: the marker is returned, or the request hangs

### C4: Team lead text is data
**Must be true:** No own session text goes into an input of the orchestrator. The page shows markup from a team lead as plain text. The route needs the page token.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- engineer_channels/web_page/conversation_pane conversation_view/conversation_route` in `priority-dev/`. Read the case with `<img src=x onerror=alert(1)>` and the case with no token, which gives 401.
- A file assertion: `engineer_channels/web_page/conversation_pane.js` puts no entry text in as HTML.
**Scoring:**
- 1.0: all three hold
- 0.5: the token or the markup case has no test
- 0.0: markup runs, or own text reaches the orchestrator

### C5: A later read takes only new lines
**Must be true:** A second request after the file grew reads only the new lines, and the numbers of the known entries do not change. A rewritten file is read again. A part line at the end shows once, when it is whole.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- conversation_view/own_session_entries` in `priority-dev/`. Read the recorded command of the second read.
- A file assertion: the slice evidence holds the measured time of a poll on a session file of 5 MB or more.
**Scoring:**
- 1.0: all three cases and the recorded time
- 0.5: no time is recorded, or one case has no test
- 0.0: each poll reads the whole file into the host, or entries repeat

### C6: A file that cannot be read says so
**Must be true:** With a missing or unreadable session file, the page shows that the own session could not be read. The orchestrator entries still show.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- conversation_view/own_session_entries` in `priority-dev/`. Read the case with a missing session file.
**Scoring:**
- 1.0: a stated note and the other entries
- 0.5: an empty list with no note
- 0.0: an error page, or a 500 answer

### C7: A real browser shows it
**Must be true:** The engineer can open the session of a team lead from its row. The page switches between the two sources, filters by kind, and follows an entry link.
**Evidence to check:**
- Run `node hosts/durable/test_support/web_page_preview.ts` in `priority-dev/` with the team lead scene, and open its link in a real browser.
- Press the row button, both source buttons, one kind filter, and one `#n` link. Take a screenshot of each state. Read the console messages.
- Compare with `docs/plans/openrig-borrowings-phase-2/mockups/team-lead.html`.
**Scoring:**
- 1.0: each action works, no console error, and the values show as marks
- 0.5: one action fails, or only fake page tests were run
- 0.0: the own session does not show in the browser

## Regression check
- All tests that passed before this slice still pass. A changed assertion on the old conversation tab is allowed only for the new source switch.
- Changes stay in `conversation_view/`, `stop_delivery/session_read.ts`, `team_lead_oversight/`, `engineer_channels/web_page/`, `test_support/`, and the tests.

## Out of scope: do not penalise
- Status, age, one line, context, and cost on the rows (slice 10).
- The check line (slice 11).
- The other readers of a session file, which slice 7 of `openrig-borrowings` covers.
- A secret that a team lead encodes or splits.
- Sub agent session files.
