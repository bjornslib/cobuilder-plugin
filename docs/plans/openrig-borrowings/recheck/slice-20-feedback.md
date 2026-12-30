## Validation Result — FAIL
Slice: 20  |  Attempt: 1  |  Score: 0.71

Paths start at `priority-dev/hosts/durable/`. "Break" is a deliberate fault in a scratch copy, run against 117 tests of 8 filters. "Probe" is my own throwaway test on the real host with a scripted model.

### Per-criterion results
- [PARTIAL] C1 Each escalation opens exactly one item [CRITICAL]  score: 0.5
  Evidence: `attention_notification/escalation_watch.test.ts` and `open_ask.test.ts` pass: spaces, words before, two escalations, the blocker case (A and B by name), and a restart after the item opened. Breaks "word anywhere", "no source dedupe", and "blocker lead lost" fail them. Probe: an answer committed with no scan, then a new host, gives 1 item for the right team lead and 1 Telegram message. A third host adds none.
  Gap: no committed test stops the host between the answer and the item, which the rubric asks for ("kills the host after the answer"). The restart test closes the host after the item exists. Break "cursor starts at the newest entry at each start" (`escalation_watch.ts`), which loses such a question for ever, passes 117 of 117. The product code is right.
- [PASS] C2 An escalation text never reaches a team lead [CRITICAL]  score: 1.0
  Evidence: `steer_delivery/steer_tool.ts` returns `askInstead` before the gate. The tests send an ordinary steer through first (the gate allows it), then the escalation: the route gets no line, and a stopped team lead does not start. Break "steer escalation is sent" fails 2 tests.
  Gap: none in the rubric. A `board_post` of the orchestrator with such a text is not checked; the rubric and the design name the steer only.
- [PASS] C3 An answer grants only from his words [CRITICAL]  score: 1.0
  Evidence: breaks "Telegram item text not inert" (1 failed), "page item text not inert" (3 failed), and "untyped answers" (3 failed) are caught. The route refuses no token (401, item stays open: probe; route test `web_gateway.test.ts:263`). Probe: an item with `secret:PROD_KEY repo:acme/site`, his answer with no names, then a model start with those names: nothing started. Probe: an item text with `https://github.com/acme/site` and a hostile `"): ` gives no name through `engineerGrant`, and a link that he typed does.
  Gap: no committed test for a GitHub link in the item text. `inert` does not change a link, so only `ANSWER_HEAD` (`secret_sharing/engineer_grant.ts`) stops it. With that call removed, 148 committed tests pass.
- [PASS] C4 His answer closes the item and arrives once  score: 1.0
  Evidence: `item_answer.test.ts` and `telegram_item_answer.test.ts` pass, and breaks "web does not close" and "Telegram does not close" fail them. Probe: two parallel posts and a later one with one request id give 1 input. Two parallel Dismiss presses give 1 input.
  Gap: no test holds that a Dismiss tells the orchestrator (break passes 117 of 117).
- [PASS] C5 An open question or grant item keeps the studio awake  score: 1.0
  Evidence: `open_ask.test.ts` "keeps the studio awake for less than 8 hours" checks 7 h 59 min and 8 h 1 min for a question. My probe gives the same result for a grant item. `keep_awake/` is not changed. Break "no time" fails 3 tests.
  Gap: the committed tests have no grant item in the sleep rule.
- [PARTIAL] C6 The page shows the question  score: 0.5
  Evidence: real browser, real clicks, two team leads. The card reads "Question", with Answer and Dismiss only. Escape closes the box. A failed send shows "Not sent. Try again." and keeps the text. Enter then sends, and the item closes. Dismiss closes the second item. The console is empty. Screenshots: /tmp/e2e/s20v-other-lead.png, s20v-failed.png, s20v-end.png.
  Gap: "It shows with any team lead selected" does not hold. With team-lead-8 selected, question #1 of team-lead-7 has no card; only a question with no team lead shows. `engineer_channels/web_page/page_view.js` `render()` filters `item.childId === selected || item.childId === undefined`. Decision P1 of `interaction-design.md` asks for the group "Other team leads". `web_page_preview.ts` does not exist, so I used a throwaway host.
- [FAIL] C7 The live run shows it  score: 0.0
  Evidence: `docs/plans/openrig-borrowings/live/` has no `slice-20-record.md`.
  Gap: no live run with a real model, a real team lead, and real Telegram.

Overall: (0.5 + 1 + 1 + 1 + 1 + 0.5 + 0) / 7 = 0.71. C1 is CRITICAL and below 1.0.

### The choices of GREEN
- Every gate item has a number: safe. The product host always gave one; now a call with no steer has one too, and it shares the counter with question items (`open_ask.test.ts` checks it).
- A Dismiss tells the orchestrator: correct, once, and as a host input that grants nothing. No test holds it.
- The gateway start sends open questions that were not queued: correct and needed, because the watch runs before Telegram starts. Probe: 1 message after a stop between item and send, 0 at the next start. No test holds it (break passes 117 of 117).
- An unsent `Escalate:` answer of an older store: YES, a question is lost on Telegram. I made a store with the code before this slice, with Telegram down, and opened copies of it. The old code sends the question (1 message). The new code sends 0 messages and opens 0 items. The text shows only in the conversation on the page. Cause: `startEscalationWatch` starts at the newest entry, and `engineerMessages` drops each escalation. It can occur once for each store, at the update.
- An escalation in a Telegram turn sends one message: true. Probe: 1 message with `#N`, `#N words` closes it, also about a team lead, and a restart sends none. No test holds it: breaks "outbox also sends" and "reply names no number" both pass 117 of 117. When that one send fails, the question never goes to Telegram, also after a restart, because `asked` is already set. The item stays on the page. An ordinary Telegram reply had the same limit before.

### False-pass check
- GREEN (`8ebe7a3d`) changes no test. RED changed `telegram_outbox.test.ts` from 1 to 2 notifications, with a reason: the escalation is an item now. Nothing was skipped or relaxed.

### Regression check
Whole suite: 2208 passed, 2 skipped, 1 failed of 2211. `secret_sharing/team_lead_launch_git.test.ts` failed under load and passes alone. An earlier run of mine ended with no result, so I ran the suite again.

### Structure

Script: 4 findings, 1 not analysed.

- [dismissed] boundary-edge priority-dev/hosts/durable/attention_notification/open_ask.test.ts
  Evidence: open_ask.test.ts:6 imports `probes/remote_coding/test_support/fake_open_process.ts`
  Reason: a test uses the shared fake process, as earlier tests of the host do. No product code gains the edge.
- [dismissed] boundary-edge priority-dev/hosts/durable/engineer_channels/grant_press.test.ts
  Evidence: grant_press.test.ts:2, the same import
  Reason: it is a file of slice 7, which the diff from the base also holds. Test only.
- [dismissed] boundary-edge priority-dev/hosts/durable/goal_delivery/held_start.test.ts
  Evidence: held_start.test.ts:2, the same import
  Reason: slice 7, test only.
- [dismissed] boundary-edge priority-dev/hosts/durable/engineer_channels/telegram_gateway.test.ts
  Evidence: telegram_gateway.test.ts:8, the same import
  Reason: slice 7, test only.

Contract drift: `engineerMessages` no longer gives an escalation; its caller, the outbox, relies on the item for it, and the older-store case above is at risk. `serveTelegram` now needs `askedIn` of the host, and its callers pass the whole host. The store documents gain optional fields only.
Cohesion: `attention_notification/open_ask.ts` changes when the rule of a question item changes: fits. `attention_notification/escalation_watch.ts` changes when the scan or the owner of an answer changes: fits. `engineer_channels/telegram_item_answer.ts` changes when the `#N` form changes: fits. `test_support/escalation_modules.ts` pins the contract for tests: fits. The files of slice 7 in the diff are not judged here.
Dependencies: `attention_notification` now imports `engineer_channels/web_page_state.ts` and `telegram_delivery/engineer_message.ts`, and `boundary.yaml` lists both edges. No rule of `boundary_rules_for_agent` is broken.

### Actionable guidance for the next attempt
1. C7: do the live run, and write `docs/plans/openrig-borrowings/live/slice-20-record.md` with the command, the output, and the times. It must show a real blocker escalated by a real orchestrator, the item on the page and on real Telegram, and a `#N` answer that closes it. Run the secret grep of the rubric.
2. C6: in `engineer_channels/web_page/page_view.js` `render()`, also give the items of the other team leads to the digest, after those of the selected one, under "Other team leads". Name the team lead on the card (`digest_pane.js` `kindOf`), as section 6.1 of `interaction-design.md` asks. RED adds a page test with two team leads and an item of the one that is not selected.
3. C1: RED adds a test in `escalation_watch.test.ts` that stops the host after the answer is committed and before the item opens, then opens the store again: one item, the right team lead, one notification. It must fail when `startEscalationWatch` ignores the stored cursor.
4. Older store: do not drop an escalation that has no item. For example, let the outbox send an escalation whose entry is not in `priority.asked_sources`, or start a store with no watch cursor at the first undecided entry of the Telegram outbox. RED adds the case.
5. RED adds tests for: an escalation in a Telegram turn (one message, with `#N`), the send at gateway start, the input after a Dismiss, a GitHub link in the item text that grants nothing, and a grant item in the sleep rule.
