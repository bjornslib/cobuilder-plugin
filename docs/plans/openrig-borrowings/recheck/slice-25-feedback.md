## Validation Result — FAIL
Slice: 25  |  Attempt: 1  |  Score: 0.75

Six criteria score 1.0. C7 fails on a measurement over real ssh. C8 has no live record (no model call is possible: OpenRouter has no credit).
With a good live record and no code change, the score is 0.875 and the slice still fails. C7 needs a code change. With both, the score is 1.0.

### Per-criterion results

- [PASS] C1 no vault value reaches the page [CRITICAL]  score: 1.0
  Evidence: `own_session_route.test.ts` "redacts each vault value in messages, tool arguments, tool results, and tool names" passes. Removing the redaction of the text fails 2 tests, and of the tool name fails 1. A probe cut a 24-character value in the middle of a line between two polls, for a message, a tool argument, and a tool result after 70,000 characters: no 8-character part showed, and the last answer held 3 markers. Over real ssh, with the vault on the studio, an appended value read back as `APPENDED [secret:API_KEY]`. The slice cuts no text: the only cuts are whole lines and whole entries, and `conversation_route.ts` redacts at each poll.
- [PASS] C2 only a normal file, for you only [CRITICAL]  score: 1.0
  Evidence: the link and pipe cases of `own_session_entries.test.ts` and `own_session_route.test.ts` pass, also on the studio (103 of 103). Removing `nofollow` fails 5 tests. Over real ssh, a link gave `dd: failed to open ...: Too many levels of symbolic links` and a pipe gave `The session file gave no text`, both with 0 entries, in about 0.3 s. No `Authorization` header gave 401. The test "needs the page token" sends a wrong token only, and the probe covered the missing header.
- [PASS] C3 team lead text is data [CRITICAL]  score: 1.0
  Evidence: headless Chromium against a real host on port 62817, with script, `img onerror`, `b`, and `javascript:` link text in a message, a tool argument, a result, and a tool name. All show as text. No `script`, `img`, or `b` element in `#conv-entries`, `window.__pwned` stays unset, and the console is empty. The rubric names `web_page_preview.ts` and ChromeDevTools MCP: neither exists here, so a scratch host and the browser tool took their place.
- [PASS] C4 entries right and cheap to read  score: 1.0
  Evidence: thinking did not show in the browser. A poll with no change moved 38 characters over ssh, and one appended line moved 206, against 10,487,693 for the first read. A rewrite of the same size was read again whole. 700 entries showed 201 to 700 with "Only the newest 500 entries show." Breaks of the limit, the increment, the changed-file check, the half-line rule, and the thinking rule each fail tests. The reader keeps a byte mark and a checksum, not a line count. The lead machine still copies and checksums the whole file at each poll, but only new bytes leave it.
- [PASS] C5 only the adapter parses  score: 1.0
  Evidence: `harness_contract` (new case for both adapters) and `no_harness_facts` pass on the Mac and the studio. A route that takes `piSession` in place of the adapter of the host fails 1 test.
- [PASS] C6 you can open the session  score: 1.0
  Evidence: real clicks. "Open the session of team-lead-1" shows under the selected row only and opens "Own session". "Orchestrator entries" shows the post of the lead thread (redacted, markup as text), and the kind filter changes with it. A click on `#3` and a load of `#conv=...&src=own&entry=4` mark that entry. `entry=650` is marked and in view. Back returns to Work, and Forward opens the session again. An empty session says "No entries to show.", and a linked one says "The session file could not be read." with the cause. An appended line showed by the poll.
- [FAIL] C7 one poll is fast enough  score: 0.0
  Evidence: host on the Mac (darwin arm64), team lead machine `ssh lightning` (Linux x86_64, 4 vCPU), pi-env connection already open, synthetic Pi session of 10,487,662 bytes and 1,652 lines. Times are of `GET /api/conversation/<id>?src=own` unless stated.

  |Poll|Time|
  |---|---|
  |first poll, 2 runs|3311 ms, 3293 ms|
  |first read, reader alone, 8 runs|2181 to 3223 ms, all over 2 s|
  |rewritten file, read whole|2469 ms|
  |two polls at once on a changed file|3904 ms, 2 ssh runs, 20,975,386 characters|
  |no change or one new line, web route and reader|970 to 1974 ms|

  Gap: the first poll of an open session, and each read of a changed file, take more than 2 s. GREEN gave no measurement. The design says that over this limit the slice does not pass and the engineer decides.
- [FAIL] C8 the live run shows it  score: 0.0
  Evidence: `docs/plans/openrig-borrowings/live/slice-25-record.md` does not exist.
  Gap: the live record. No model call was made.

### Regression check
Scored on these runs, not on the whole suite (Main runs it on the merged branch).
Mac: 33 test files, 416 tests passed (slice folders and callers: own session, conversation route and tab, page panes, harness, session read, steer, child reading, web gateway, board view).
Studio, real Linux `sh` and `dd`: `own_session harness_contract no_harness_facts session_read`, 8 files, 103 tests passed.
False pass check: the GREEN commit da3292ab changes no test file. With the source of the base, 60 of 104 tests in the slice files fail. Two new cases pass there: "is not there with no team lead" (a negative control beside a positive one) and the scripted-adapter contract case (its fake is test support, which was not reverted). Neither is counted as a false pass. The changes to `conversation_pane.test.ts` and `lead_thread_pane.test.ts` only press "Orchestrator entries" first, because a team lead now opens on its own session.
`boundary.yaml` holds the new module and both new edges.

Test gaps, not scored:
- `own_session_pane.test.ts` "shows markup ... as text only" cannot fail: `row.innerHTML = entry.text` in `entryRow` passes 15 of 15, because the fake document parses no HTML. The browser check is the proof for C3.
- Removing the `read !== reads` guard of `refresh()` passes 15 of 15: no test has a late poll answer.

Minor: after a press on "Orchestrator entries" the fragment still says `src=own`, so a reload opens "Own session".

### Structure

Script: 0 findings, 1 not analysed.

Contract drift: `SessionReader` gets the required member `entries` (both adapters have it); `#conv=<id>` chosen from the list now opens the own session in place of the lead thread; a link with no `src` keeps its meaning; no caller at risk.
Cohesion: `own_session_entries.ts` changes when the page holds a different part of a session (limit, incremental read), fits `conversation_view`; the test and test support files fit. `entries(text, fromLine)` returns `lines`, and production always passes 0 and drops `lines`: that half of the contract has no user.
Dependencies: `durable_conversation_route` to `durable_own_session_entries`, and `durable_own_session_entries` to `durable_session_read` and `host_ports`, all recorded in `boundary.yaml`. The type import of `coding_harness.ts` has no module entry there (the file has none for it).

### Actionable guidance for the next attempt

1. **First read and changed file (C7, required).** `readSessionFrom` in `stop_delivery/session_read.ts` sends the whole 10 MB over the link; a plain `ssh lightning cat` of the file takes 4.8 s with the connect. Send less. One way: compress the new text on the lead machine (`gzip -1 | base64`, because `ProcessPort.stdout` is decoded as UTF-8) and expand it in the host. `gzip -1` gave 2,256,161 bytes for this file; real sessions were not measured. Another way: send only the tail that 500 entries need, which needs a way to keep `n` from the start. Measure the first poll over real ssh after the change. If neither gets under 2 s, the engineer decides (abort rule).
2. **One read in flight (C7).** `page_view.js` `poll()` calls `conversations.refresh()` every 2 s and does not wait for the read that `choose()` started, so a slow first read runs twice. In `createOwnSessionReader`, share the pending promise of one `childId` and file. Test it with a slow port that counts the runs of two reads at once.
3. **Each later poll (margin, max 1974 ms of 2000).** `safeReadArgv` runs `dd` with 512-byte blocks: 506 to 708 ms for this file on the studio, against 44 to 61 ms with `bs=1M`. Add the block size, keep `iflag=nofollow,nonblock`, and run the link and pipe cases again. The other callers of the safe read use the same argv.
4. **Record (C7, C8).** Put the time, the size, and the machine of the first and a later poll in the evidence, and write `live/slice-25-record.md` when a model is available.
