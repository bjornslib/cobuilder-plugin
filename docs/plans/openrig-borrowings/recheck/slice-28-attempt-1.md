## Validation Result — FAIL
Slice: 28  |  Attempt: 1  |  Score: 0.70

All paths start at `priority-dev/hosts/durable/`.

On the real web page, each `Goal:` message after the first team lead exists gives the new job the words of the first job. The page always selects a team lead once one exists (`engineer_channels/web_page/page_view.js:229`), and the chat posts that id as `childId` (`chat_pane.js:92` and `:78`). `done_check/goal_input.ts:12` and `:27` then treat the message as an answer about that team lead, so its own words are dropped.

### Per-criterion results
- [PASS] C1 Team lead text cannot forge a row (CRITICAL)  score: 1.0
  Evidence: `lastResponse` goes after the `lastResponse:` row, escaped. `.map(oneLine)` keeps each host row on one line. Tests: `team_lead_data_quote.test.ts:46` and `:58` (closing and opening tags), `oversight_host_goal_row.test.ts:90-104` (`engineerGoal:` lines through the response, the session id, and the leaf id). Removing `.map(oneLine)` fails 3 tests. No committed test tries a `doneCheck: met` line. A validator probe on the real host tried it in the response, the session id, and the leaf id, with a closing tag and U+2028: no host row, one closing tag.
  Gap: add the `doneCheck: met` form to a committed test.
- [FAIL] C2 Each stop of the job carries your words  score: 0.0
  Evidence: a real browser against a throwaway host (port 62831), with real typing and Enter. First message `Goal: Make the reader keep its marks after a restart.`, then `Goal: Speed up the queue.`. The placeholder read "Message the orchestrator about team-lead-1". The stop of `team-lead-2` (task "Speed up the queue") held `engineerGoal` "Make the reader keep its marks after a restart.". The host input of the second message was `The engineer writes on the web page about team lead team-lead-1: Goal: Speed up the queue.`. Screenshot: `/tmp/e2e/s28-validate-two-goals.png`. When the selected team lead has no goal, the new job gets no row at all.
  The other parts hold: escaped JSON on one line, many lines as one line, the Telegram path, the two unread paths, the restart, secret markers, and no row for a job with no goal. These are pinned by `oversight_host_goal_row.test.ts`.
  Gap: the words differ from the words of the message that started the job.
- [PASS] C3 The row grants nothing (CRITICAL)  score: 1.0
  Evidence: `oversight_host_goal_row.test.ts:107` repeats a goal with `secret:API_TOKEN` in a stop, and a task in that turn starts nothing. A mutation that counts the names of all turn inputs fails 20 tests, this one among them. `engineer_grant.ts` reads names only from engineer entries (`typedText`, `typedTurn`).
- [PASS] C4 Only a typed goal counts  score: 1.0
  Evidence: `oversight_host_goal_row.test.ts:67-77`: a forwarded Telegram message, an about-lead message, a `Goal:` in the middle, and a host input with the text of a web goal. A mutation that counts forwarded messages fails 1 test. A real item answer starts `About attention item #N (` (`digest_pane.js:14`), so it has no `Goal:` start. A probe confirmed that such an answer passes on the goal of its team lead and changes none. An Allow or Deny press passes no goal. That matches "your answer on its item", because `interaction-design.md:112` separates an answer from a press.
  Note: the case "an answer about a team lead" sends `Goal: ...` with a `childId`. That is what the chat field sends for a new goal, not what an item answer sends. It pins the C2 defect.
- [PARTIAL] C5 The orchestrator reads the goal row  score: 0.5
  Evidence: `priority-dev/agents/orchestrator.md:31` holds the new line, and `orchestrator_prompt.test.ts` passes. There is no blind-pass transcript in `evidence/`.
  Gap: OPEN. The main agent runs the blind pass with a real model. This criterion alone does not fail the slice.

### Regression check
Whole suite (`/tmp/e2e/suite.sh`): 2127 passed, 3 failed, 2 skipped. The 2 failed files, `secret_sharing/team_lead_launch_git.test.ts` and `team_lead_launch_github.test.ts`, pass alone.
False-pass check: the GREEN commit 176944e8 changed no test file. Against the pre-change source, 17 tests fail, which is the count of new tests.
The changed files are inside the scope of the rubric, apart from `secret_sharing/engineer_grant.ts` (`entryText`, `turnEntries`: a refactor with the same behaviour), `stop_delivery/{deliver_stop,unread_stop,team_lead_route}.ts` (the wiring of the row), and `boundary.yaml`.

Not scored: GREEN returns no goal when one turn points to two goals (`goal_input.ts:38`). A mutation to `>= 1` leaves all tests green. The refusal is slice 27.

### Structure

Script: 0 findings, 1 not analysed.

(The one path not analysed is under `docs/`: `boundary.yaml`.)

Contract drift: `quoteTeamLeadData`, `quoteUnreadStop`, and `quoteUnreadSession` take a new optional `goal`; `conversation_host/orchestrator_host.ts:73` passes none and stays safe. A stop input has a new row `engineerGoal:`, and host rows now write a line break as its JSON escape. `TeamLeadRecord` has a new optional `goal`, so an older record still loads. `turnEntries` and `entryText` are new exports.
Cohesion: `done_check/goal_input.ts` changes when the rule for the engineer's goal words changes, fits. `test_support/goal_row_scene.ts` changes with the goal-row host scene, fits (244 lines). `team_lead_oversight/oversight_host_goal_row.test.ts` pins the goal row, fits.
Dependencies: `durable_goal_input` to `durable_engineer_input` and `durable_engineer_grant`, and `durable_oversight_host` to `durable_goal_input`. All are listed in `boundary.yaml`.

### Actionable guidance for the next attempt
1. `done_check/goal_input.ts`: a message that the engineer typed with a `Goal:` start must give its own words, also when it is "about" a team lead. In `goalOfInput`, do not return early on `about`. In `goalOfEntry`, use the words of the message first, and the goal of the team lead only when the message has no `Goal:` start: `goalOfInput(text)?.goal ?? (about === undefined ? undefined : goalOfLead(about))`. An item answer starts `About attention item #`, so it still sets no goal. The same rule covers a `Goal:` reply to a job message on Telegram.
2. `team_lead_oversight/oversight_host_goal_row.test.ts` (RED): change the case at line 70 to send the real item-answer text, `About attention item #1 (the steer "x"): Goal: ...`, with a `childId`. It is the only test that fails with the fix of point 1. Add two cases: a job with goal A, then `Goal: B` with the `childId` of that team lead, gives the new job B; the same with a team lead that has no goal.
3. Add a `doneCheck: met` line to the forged last response in the case at line 91.
4. Open for the main agent: one blind pass of the changed prompt with a real model, with its transcript in `evidence/`.
