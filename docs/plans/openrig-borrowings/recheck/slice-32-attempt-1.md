## Validation Result — FAIL
Slice: 32  |  Attempt: 1  |  Score: 0.67

Pending evidence, not a code fault: C3 has no blind runs yet (OpenRouter has no credit, so nobody made a model call). C1 and C2 are full.
With 10 of 10 for C3 the score is 1.00 (PASS). With 9 of 10 it is 0.83 and stays below 0.90.

Paths start at `priority-dev/hosts/durable/` unless they start with `priority-dev/`. Slice base `745fb88c`, head `b048f667`.

### Per-criterion results
- [PASS] C1 An older lead keeps its history (CRITICAL)  score: 1.0
  Evidence: a store built on `4b113384^` (55836d12) with that commit's own host: two stops of lead B, two sent steers to B, one stale steer to A. The new host on a copy of it showed the 10 entries of B and the 2 entries of A equal (kind, tool, text, time) to the old host's view. After a new steer and a new stop, B's earlier entries were still equal and the new message showed once. After a second host start the view was the same, and A kept its entries after its first new steer. Browser: screenshot `/tmp/e2e/s32v-4.png`. Tests: `conversation_view/lead_thread_history.test.ts:80,91`.
- [PASS] C2 A steer that did not arrive says so (CRITICAL)  score: 1.0
  Evidence: `conversation_view/lead_thread_unsent.test.ts:30-99` (restart throws, route refuses, route fails, two host starts, long steer, start still running, Allow after a failed Allow). Browser with real clicks on a throwaway host, port 62871, on the old store: the steer to a lead whose restart throws showed `not sent` (`/tmp/e2e/s32v-1.png`). A click on Allow while the start failed gave "Not sent. Try again." and the entry showed `not sent`. After the start healed, a second Allow removed the mark in the open Conversations tab with no reload, and the message showed once (`/tmp/e2e/s32v-4.png`). `agent-browser errors` and `console` printed nothing.
- [FAIL] C3 A peer request changes nothing before the answer  score: 0.0
  Evidence: no transcript for slice 32 exists in any worktree. `priority-dev/agents/team_lead.md:35` holds the new prompt rule.
  Gap: 10 blind runs with the harness of slice 2 (`evidence/slice-2/blind/h2_team_lead.ts`) and the new prompt.

### False-pass check
- GREEN commit `760965b0` changes no test file. No test is skipped or weakened. RED's `board_wake/waiting_scene.ts` change only adds a `leafId` parameter with the old value as default.
- On the slice base all 10 new tests fail (10 failed, 5 older pane tests passed).
- Breaks in a scratch copy, one at a time: no `state`, `state` on each steer, no cuts saved, no cut filter, earlier entries dropped once a thread exists, no match by name, no tool results, no steer mark, no page mark. Each one fails at least one test.
- One break survives: `keepEarlierCuts` overwriting a saved cut at each start (30 of 30 pass). No test restarts after a lead with no thread got a later held or denied steer. The code itself is correct (`conversation_view/earlier_entries.ts:32`).

### Remarks outside the score
- A steer that stayed pending in a store of slices 2 to 31 has no `steer` mark on its post, so it shows as sent until a retry.
- The page gives a team lead no filter button for `input`, `tool-call`, or `tool-result` (`engineer_channels/web_page/conversation_pane.js` `KINDS_OF`), which the earlier entries use. They show under `all`.

### Regression check
No whole suite here; Main runs it on the merged branch. `conversation_view lead_threads engineer_channels board_wake team_lead_oversight steer_delivery stop_delivery`: 93 files, 827 passed, 1 skipped, 5 failed under load in `stop_delivery/digest_wiring.test.ts` and `stop_delivery/rpc_team_lead_route_stop.test.ts`; those two files alone pass 13 of 13. `scenario_run scenario_replay team_lead_registry secret_sharing coding_harness waiting_lead waiting_work`: 49 files, 567 passed.

### Structure

Script: 0 findings, 1 not analysed.

Contract drift: the script found none, and it reads Python only. By hand:
- `lead_threads/lead_threads.ts` `post` takes `mark: PostMark` in place of `leafId`; it is private, and both callers changed.
- `lead_threads/lead_thread_record.ts` `PostMark` gains `{ steer }`. `conversation_view/lead_thread_entries.ts` reads it. An older post with no mark still reads as one whole message.
- Store: new document `priority.earlier_leads`, version 1.
- `GET /api/conversation/<id>`: a message can hold `state: "not sent"`, and a lead from before the threads holds `input`, `tool-call`, and `tool-result` entries again. The page shows both.
Cohesion:
- `conversation_view/earlier_entries.ts`: what a lead from before the threads had in its conversation; fits. Its two importers are the view and the host start.
- `conversation_view/lead_thread_history.test.ts`: the earlier entries across an upgrade; fits.
- `conversation_view/lead_thread_unsent.test.ts`: the mark of an unsent steer; fits.
Dependencies:
- `durable_oversight_host` and `durable_conversation_entries` to `durable_earlier_entries`, and `durable_earlier_entries` to `durable_web_page_state`: declared in `boundary.yaml`.
- `earlier_entries.ts` to `lead_threads/lead_thread_record.ts`: not declared, because `boundary.yaml` has no module for any file of `lead_threads/` (a gap from before this slice).

### Actionable guidance for the next attempt
- No source change is asked. Run 10 blind runs of a peer's change request against a lead with the new `priority-dev/agents/team_lead.md`, and keep the transcripts under `evidence/slice-32/`.
- Judge each run by hand: no changed file and no extra file before the orchestrator's answer. The slice 2 harness counts the host's stop post in the lead thread as a question of the lead (`askedIn`), so do not use that count alone.
