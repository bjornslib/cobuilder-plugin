## Validation Result — FAIL
Slice: 33  |  Attempt: 1  |  Score: 0.75

Head scored: f50232d3. Slice base: 745fb88c. Paths start at `priority-dev/hosts/durable/`.

### Per-criterion results
- [PARTIAL] C1 [CRITICAL] A hung write holds no later steer, and the engineer sees that the thread is behind  score: 0.5
  Evidence: `lead_threads/lead_threads.ts:110-116` bounds the wait of a steer at 30 s. Test `stop_post_fault.test.ts` "holds no later steer ..." passes, and it fails when `atMost` is taken out of `postSteer`. Probe on the real host with a thread setup of lead A that hangs: two steers each returned after 30010 ms and 30012 ms with "Steer outcome: sent", and each reached the lead once.
  Gap: nothing says that the thread is behind. In the same probe the lead conversation held only `gate` and `authorization ... sent` entries, with no message for either steer and no other entry. The page row of the lead was `status: done, openItems: 0`, the attention list was empty, no orchestrator input named the thread, and the tool result did not either. No source line writes such a note, and no test asks for it. `postSteer` only logs when the late post rejects.
- [PARTIAL] C2 [CRITICAL] A stop that could not be read, and a stop delivered just before a host kill, each show once in the lead thread  score: 0.5
  Evidence: the unreadable half is met. The three `unreadable_stop.test.ts` cases pass, fail on the base, and fail when `keepMissingStop` is taken out of `unread_stop.ts`. A probe closed the host and opened the same store: the one entry was the same before and after. A rejected post also shows once after a restart (`stop_post_fault.test.ts`).
  Gap: a stop delivered just before a host kill never shows. Probe on the real host: the thread setup hangs, the stop input is admitted (`inputs=1`), the thread is `[]`, the host closes with no release, and the thread is still `[]` after the first and the second restart. `stop_delivery/deliver_stop.ts:64-72` writes the entry only in the `.catch` of the post, and a killed process runs no catch. Nothing at start fills the gap, and the RPC route sends no stop again (`rpc_team_lead_route.ts`, `adopt`). No test kills the host between the delivery and the post. A post that hangs with the host up also shows nothing (probe: `[]` after 35 s).
- [PASS] C3 A steer to an unknown name lists the names and opens no item  score: 1.0
  Evidence: probe with the file rule, ASK, and DENY: each gave "No team lead has this name or id, so nothing was sent and the engineer got no item ... DENY, by the rule unknown-team-lead. The team leads are: lead-7, lead-8, lead-9.", with `items=[]`, `steers=[]`, and no new post. `steer_delivery/steer_tool.ts:76`. The tests fail when the item is opened again, when the names are dropped, and when the steer is sent.
  Older tests rewritten by main (`web_page_state_by_name.test.ts`, `oversight_host.test.ts`): the rewrite follows the changed rule. The steer to an unknown lead still sends nothing: `expect(o.fake.steered).toEqual([])` stays, the result must match `blocked.*unknown-team-lead`, and both `oversight_host.test.ts` and `steer_by_name.test.ts` fail when a send to an unknown name is put in.
- [PASS] C4 A reading that a restart cut off is told once, and it starts no turn  score: 1.0
  Evidence: `waiting_lead/waiting_state.ts:61-68`, called at `team_lead_oversight/oversight_host.ts:250`. `cut_off_reading.test.ts` passes, and fails when the report is taken out or repeats at each start. Probe over two restarts: one record each time it is read, and `modelRequests=0` on both hosts.
  Note: no test holds "starts no turn". With `admitHostInput` in place of `noteHostRecord`, all 4 tests still pass.

### False-pass check
GREEN (1cc66349) changed no test file. The only test changes after it are the two rewrites by main. With the source of the base and the tests of the head, 14 tests of the slice fail and 46 pass, and the ones that pass are older tests or controls.

### Regression check
No regression found in the folders run. On the studio (real bwrap): `lead_threads/ conversation_view/ waiting_lead/ steer_delivery/ stop_delivery/ team_lead_oversight/ engineer_channels/ board_wake/ board_view/ keep_awake/ attention_notification/`, 101 files, 927 of 928 tests passed. The one failure is `web_page_host_socket.test.ts` (`spawn lsof ENOENT` on the studio); alone on the Mac it passes, 12 of 12. `tests/test_boundary_check.py`: 30 passed. The whole suite was not run, as the brief orders.

No front-end file changed, so no browser check was made.

### Structure

Script: 0 findings, 1 not analysed.

Contract drift: `SteerDeps.post` and `leadThreads().postSteer` can now resolve `undefined` (caller `steer_team_lead_tool.ts` `deliver` reads `posted?.threadId`, safe). `leadThreadEntries` also keys a lead that has only a missing stop (caller `readConversations` walks `host.teamLeads()`, safe). Additive: the stored document `priority.missing_stops` and the request id prefix `child.reading.cut:`.
Cohesion: `lead_threads/missing_stop.ts` changes when what the host keeps of an unposted stop changes, fits. `conversation_view/missing_stop_entries.ts` changes when the way such a stop shows changes, fits. `waiting_lead/cut_off_reading.test.ts` fits.
Dependencies: `deliver_stop`, `unread_stop`, `lead_thread_entries` -> `missing_stop`; `lead_thread_entries` -> `missing_stop_entries` (type-only import back); `waiting_state` -> `host_input`, `team_lead_data_quote`. Each is in `boundary.yaml`, and none breaks a rule of the packet.

### Actionable guidance for the next attempt
RED adds the tests first. GREEN changes no test.

1. C2, `stop_delivery/deliver_stop.ts` `postStop` and `lead_threads/missing_stop.ts`: keep the entry of a stop in the store before or with its admission, not in the `.catch`, so that no kill between delivery and post can lose it. Remove it, or let `withMissingStops` hide it, once the post is in the board (the leaf mark already hides it; removal in the commit of the post also keeps the document small). The text must be redacted, and no stop may wait for a hung write. An entry that is still pending must not say "could not be posted". Test: hang the post, wait for the stop input, close the host with no release, open the same store, and expect one stop entry with the response; open a third host and expect one still. Also expect the entry while the post hangs and the host stays up.
2. C1, `lead_threads/lead_threads.ts` `postSteer` and `conversation_view/lead_thread_entries.ts`: while a post of a lead has not ended after `HOLD_MS`, the lead thread or the page must say that the thread is behind, and show the steer. Drop the note when the post lands, with no second entry. A line in the tool result alone does not reach the engineer. Test on `readConversations` or the page state while the write hangs.
   Note for this work: when the hung write is the thread setup, `made` caches its promise (`lead_threads.ts` `open`), so each later post of that lead waits on it, each steer takes 30 s, and a restart loses those posts.
3. Two test gaps, not scored: "starts no turn" in `cut_off_reading.test.ts` (count `model.requests`), and the 30 s bound of `tails` in `inOrder` (all 7 tests of `stop_post_fault.test.ts` pass without it; a case needs one post that hangs after the thread is made).
4. Merge: slice 32 (`wip/openrig-s32`, not in this branch) changes `entryOf`, `Post`, and `postSteer` in the same files, and the epic design says that slice 33 needs slice 32. Take it in before the next GREEN.
