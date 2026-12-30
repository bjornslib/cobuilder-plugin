## Validation Result — FAIL
Slice: 28  |  Attempt: 2  |  Score: 0.10

All paths start at `priority-dev/hosts/durable/`. HEAD is `3a6efd27`.

At HEAD, all 21 tests of `team_lead_oversight/oversight_host_goal_row.test.ts` fail. The merge `3a6efd27` brought the safe read of slice 10 (`dd if=…`) into the branch. The fake machine in `test_support/goal_row_scene.ts:50` answers only `cat <file>`, so each stop fails with `priority read: No such file or directory`.

The source is correct. In a scratch copy with the fix of point 1 below, the goal row tests pass 21 of 21. The defect of attempt 1 is fixed. The scores below follow HEAD, where a failing test scores 0.0.

| State | Score |
|---|---|
| HEAD now | 0.10 |
| Scene fixed, no blind pass | 0.80 |
| Scene fixed, good blind pass | 1.00 |

### Per-criterion results
- [FAIL] C1 Team lead text cannot forge a row (CRITICAL)  score: 0.0
  Evidence: `-- team_lead_data_quote` passes, and `team_lead_data_quote.test.ts:46` tries the closing tag. The only cases for `engineerGoal:` and `doneCheck: met` lines are in the goal row file, which fails at HEAD.
  Gap: the failing tests only. With the scene fixed, all three forms are tried and stay data (1.0). Without `.map(oneLine)`, 3 tests fail.
- [FAIL] C2 Each stop of the job carries your words  score: 0.0
  Evidence: the goal row tests fail at HEAD.
  Gap: the failing tests only. With the scene fixed, each part holds (1.0): escaped one-line JSON before `reading:`, many lines, restart, and no row for a job with no goal.
  Browser check on the scratch copy, port 62833, real typing and Enter: `Goal: Make the reader…`, then `Goal: Speed up the queue.` with "about team-lead-1" selected. `team-lead-1` got the first words and `team-lead-2` got "Speed up the queue.". No console message and no page error. Screenshot: `/tmp/e2e/s28-v2-two-goals.png`.
- [PARTIAL] C3 The row grants nothing (CRITICAL)  score: 0.5
  Evidence: `-- engineer_grant team_lead_data_quote` passes. The case for the row (`oversight_host_goal_row.test.ts`, "gets the words of the job of that stop, and no grant from them") fails at HEAD.
  Gap: at HEAD the property holds by the rule of slice 6 only. With the scene fixed, the case passes (1.0).
- [FAIL] C4 Only a typed goal counts  score: 0.0
  Evidence: the cases for a forwarded message, an item answer, and a message with no `Goal:` start fail at HEAD.
  Gap: the failing tests only. With the scene fixed, all three hold (1.0). Breaks that count a forwarded message, accept `Goal:` in the middle, or trust a host input each fail a test.
- [FAIL] C5 The orchestrator reads the goal row  score: 0.0
  Evidence: `priority-dev/agents/orchestrator.md:31` holds the row, and `orchestrator_prompt` passes. No blind-pass transcript is in `evidence/`.
  Gap: OPEN. OpenRouter has no credit. Main sends the transcript.

### Regression check
No whole suite ran. Folders run at HEAD: `done_check secret_sharing stop_delivery team_lead_oversight conversation_host goal_delivery repo_workspace team_lead_registry orchestrator_prompt engineer_channels`. Result: 1001 passed, 28 failed, 2 skipped, in 98 files.

- 21 failures: `oversight_host_goal_row.test.ts`. They are real and repeatable.
- 7 failures: `digest_wiring`, `rpc_team_lead_route_stop`, and `team_lead_launch_git`. Each file passes when it runs alone (busy machine).

False-pass check, in the scratch copy with the scene fixed:
- Against the source at the slice base `745fb88c`, all 21 tests fail.
- Against the `goal_input.ts` rule of attempt 1, the 2 new "keeps its own Goal: words" tests fail.
- Commit `ebc9c6ab` changed the test file and the source together. It replaced "an answer about a team lead gives no goal row", which pinned the defect of attempt 1, with the real item-answer text, and it added 4 cases. No assertion is weaker.

Other breaks that a test catches: no goal saved on the record (21 fail), no redaction (2), no goal on an unread session (3), goal row after the reading (1).
Not scored: a break from `goals.size === 1` to `>= 1` leaves all tests green. The refusal of two goals is slice 27.

### Structure

Script: 0 findings, 1 not analysed.

Contract drift: `quoteTeamLeadData`, `quoteUnreadStop`, and `quoteUnreadSession` take an optional `goal`; `conversation_host/orchestrator_host.ts:73` passes none and stays safe. A stop input has a new row `engineerGoal:`, and host rows write a line break as its JSON escape. `TeamLeadRecord` has an optional `goal`, so an older record still loads. `turnEntries` and `entryText` are new exports. The merged safe read changed the command that a fake machine must answer, and `test_support/goal_row_scene.ts:50` was not changed with it.
Cohesion: `done_check/goal_input.ts` changes when the rule for the engineer's goal words changes, fits. `test_support/goal_row_scene.ts` changes with the goal-row host scene, fits (244 lines). `team_lead_oversight/oversight_host_goal_row.test.ts` pins the goal row, fits.
Dependencies: `durable_goal_input` to `durable_engineer_input` and `durable_engineer_grant`, and `durable_oversight_host` to `durable_goal_input`. `boundary.yaml` lists each one.

### Actionable guidance for the next attempt
1. `test_support/goal_row_scene.ts`, `leadMachine` (RED owns this file). Import `sessionReadOf` from `./session_read_argv.ts`. Replace the `if (argv[0] === "cat")` branch with:
   ```ts
   const file = sessionReadOf(argv);
   if (file !== undefined) {
   	const text = files.get(file);
   	return text === undefined ? missing("cat") : done(text);
   }
   ```
   It still answers the vault reads, and a removed session file still fails the read. No source change is needed.
2. Run one blind pass of the changed prompt with a real model when credit returns, and put its transcript in `evidence/`.
