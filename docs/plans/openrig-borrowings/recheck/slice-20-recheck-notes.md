# Slice 20, attempt 2: recheck notes (VALIDATE)

This is not the attempt file. No attempt file and no feedback entry were written, because C7 has no live record.

## Score

| Case | Score | Verdict at 0.90 |
|---|---|---|
| Now, no live record | 0.86 (6 of 7) | FAIL |
| Good live record | 1.00 | PASS |
| Live record shows the page part only | 0.93 | PASS |

C1 to C6 score 1.0. C7 scores 0. No CRITICAL criterion is below 1.0.

## Checks done

- Folder tests on the studio (attention_notification, engineer_channels, telegram_delivery, steer_delivery, team_lead_oversight, board_wake, goal_delivery, secret_sharing, scenario_run): 1124 of 1125 pass. The one failure is `web_page_host_socket` (`lsof` is not on the studio). That file passes 12 of 12 on the Mac.
- Deliberate breaks in a scratch copy. The tests caught the breaks for C1 to C5: restart between answer and item, word later in the answer, no source dedupe, blocker lead lost, escalation steer sent, inert item text (page and Telegram), forwarded answer, no close, GitHub link in item text, Dismiss input, resend, send at gateway start, older store, item time, question card buttons, other team leads, press reason.
- Real browser after the merges (throwaway host, real clicks): the question card, Escape, a failed send that keeps the text, Enter, Dismiss with one host input, a press that the host refuses with its reason (the reason stays over two polls), and a grant item (failed start with its cause, then Allow starts one team lead). The console is empty. Screenshots: `/tmp/e2e/s20b-*.png`.
- `evidence/slice-20-structure.json`: 4 boundary-edge findings, 1 file not analysed. All 4 are test imports of the shared fake process from `probes/`, so all are dismissed.

## Gaps with no test (not scored)

- No page test holds that a failed send keeps the typed text (all 92 `web_page` tests pass with the box dropped). The browser check shows that the product is right.
- The queued Telegram answer (`reply:<request id>`) is stored raw and redacted only at send. All 292 `secret_sharing` and `telegram_` tests pass with that redaction removed.
- No test holds that an escalation steer by team lead name keeps the team lead on the item.

## Checks open

- C7: the live record `docs/plans/openrig-borrowings/live/slice-20-record.md`, then its secret grep.
- The whole suite on the merged branch.

## Seen on slice 21 (from reading the code, not tested, no score)

- C1 row "Deny of a gate item whose Reading is old" has no test. `closingOf` in `engineer_press.ts` reads `newestReadings`, which is in memory and is cleared at each stop. So after a host restart, or while a new stop is unread, such a Deny probably records `denied`, not `overtaken`.
- C1 has no kill test and no test that holds "one commit". By the code, each close writes the record and retires the item in one commit.
- `answerWords` in `engineer_input.ts` cuts at the first `"): `. A question text that holds `"): ` probably puts part of the question into the recorded answer.
- C4 names a "stale Allow". ADR-0065 removed the stale state, so an Allow on an old Reading sends and records `allowed`. The interaction design still describes the stale Allow.
- Not run: folder tests, breaks, and the browser check of the closed list.
