## Validation Result — FAIL
Slice: 4  |  Attempt: 1  |  Score: 0.83

FAIL for two reasons: the score is under 0.90, and three tests that passed at the slice base now fail.

### Per-criterion results
- [PASS] C1 Waiting messages join and none is lost  score: 1.0
  Evidence:
  - `MANY_MESSAGES=500 … many_messages`: 9 of 9 pass. 500 posts of one held orchestrator turn arrive in one input, in post order, in one next turn. A SIGKILL while they wait, or after the send, loses and repeats none.
  - Probe, lead: 500 posts to a busy lead, in 5 threads and in 500 threads. No steer during the run, then one line that names every thread (207 and 19,017 characters). A SIGKILL with pending steers, then a restart, gives one line with all threads.
  - Probe, restart between inputs: 15 posts of 30,000 characters, a SIGKILL at each of the 22 store commits after the release, then a restart. Each run gives inputs of 6, 6, 3, every post once and in order, and 3 request ids.
  - Probe, cap edges: blocks of exactly 200,000 characters make one input, and one more character makes two. A post longer than the cap, also two in a row, is an input of its own, in order. Posts of the same millisecond keep post order across a restart (120 posts). Posts that arrive while the backlog drains go after it. Each input gets its own turn (user and assistant alternate).
  Gap (not scored): more than 200,000 characters take more than one turn. The epic design requires this.
  Gap (not scored): `lead_steers.ts` `take` deletes the steers before the send, so a kill between the two loses the joined line. This rule is older than the slice, and slice 14 covers lost steers. With the join, one such kill now loses the news of every thread.

- [PASS] C2 10,000 messages in an hour  score: 1.0
  Evidence:
  - `live/slice-4-record.md` states posts, losses (0 lost, 0 repeated), longest wait, page time (max 214 ms in 947 samples), store size, load, and machine. The model is scripted.
  - A shorter run of `load_many.ts 2500`: lost 0, repeated 0, inOrder true, inputs of 1,280 and 1,220 posts (199,849 and 191,539 characters), 2 turns, 0 other model requests, `GET /api/state` median 2 ms and max 33 ms (175 samples), no sample over 2 s, store 29,363,928 bytes. These figures agree with the record.
  Gap (not scored): `load_many.ts` does not check the page reader process. A failed `GET /api/state` stops the reader, and the script reports no failure.

- [PARTIAL] C3 A queued call does not time out  score: 0.5
  Evidence:
  - `seat_call_queue_time.test.ts` and `seat_call_restart.test.ts` pass, and fail on the base code.
  - Probe: 5 queued calls, each with a seat turn of 0.7 of the budget, all succeed (7.1 s with a budget of 2 s), in order.
  - Probe: the first call's SEAT TURN lasts 7 s with a budget of 2 s. All three calls answer `outcome unknown`. The two queued posts `b` and `c` land later. Their time started while they waited in Durable's seat queue, so they failed for their wait.
  Gap: the tests hold a call at `harness.conversation`, before the submit, so the seat conversation is never busy. A call that overruns inside its turn still blocks the calls behind it, and their budgets run.
  Gap: an overrun call stays `in-flight` while the next one starts. See the second regression below.

### Regression check
Whole suite on the Mac: Test Files 1 failed, 193 passed, 1 skipped (195). Tests 3 failed, 2121 passed, 2 skipped (2126). The failed file fails alone too.

1. `secret_sharing/engineer_grant.test.ts`, describe `a Board notice inside a turn of the engineer`, all 3 tests:
   `the orchestrator got the result of the start that follows the Board notice: expected false to be true`.
   - At the slice base the file passes 71 of 71.
   - The cause is `forBoard` in `board_wake/wake_outbox.ts`. Board gets no `/root`, so no notice enters the running turn. With `forBoard` removed, the file passes.
   - `forBoard` is correct for C1: without it, `many_messages` gets 2 turns and not 1. So these tests pin the old rule, and nobody rewrote them. The test reached the branch by the merge `1ff328ab`, after the GREEN commit `7850092b`.
   - The security rule holds for the new path: in a scratch copy, the "no name of an earlier turn" cases for a post and a blocker pass when the start follows the `<board-data` input.
2. New fault, shown by a probe (no test covers it): `raise_blocker` after a call that overran its budget and still runs does not record its raiser (`blockerRaiser` is `undefined`; the control gives the lead). `keepRaiser` (`team_lead_board/blocker_threads.ts:36`) reads `inFlightAction`, which returns the FIRST in-flight call of the lead, and that is now the old one. The answer to that blocker then steers nobody. The reverse case marks a plain post as a blocker thread.

No count of messages comes back. The 200,000-character cap splits and drops nothing. The loop limit of 5 identical refused calls is not in the diff.

Test integrity: no test is skipped and no assertion is removed. The GREEN commit `7850092b` changed two test files (`many_messages.test.ts`: the stop handler's rejection is now swallowed; `telegram_board_notice.test.ts`: the same wait moved into `delivered`). GREEN may not edit tests. Neither change relaxes an assertion, so no score is voided. `does not split a post that alone is longer than an input holds` also passes on the base code. It is a control for the new cap, and the other cap tests fail on the base code, so it voids nothing.

The slice touches no front-end code, so no browser check.

### Structure

Script: 0 findings, 1 not analysed.

Contract drift:
- `seatCallQueue.call` (`seat_call_queue.ts`): the calls of one lead can now run at the same time after an overrun. Caller at risk: `keepRaiser` (`blocker_threads.ts:36`), and the comments "run one at a time" at `blocker_threads.ts:33` and `team_lead_board.ts`.
- `outboxTool` (`wake_outbox.ts`): Board no longer gets `/root`, so no in-turn notice. Caller at risk: `engineer_grant.test.ts`.
- `seatCallStore.expire` removed. Its one caller is changed.
- `board-steer` text: `Read board threads a, b` for several threads. `isFixedLine` accepts it.
- `LeadSteerDeps.route` takes `turnRunning`; `boardWake` returns `leadStopped`. `oversight_host.ts` wires both.
Cohesion:
- `board_wake/busy_orchestrator.ts`: the scene with a held turn changes. Fits.
- `board_wake/killable_many_host.ts`: the kill scene changes. Fits.
- `board_wake/load_many.ts`: the load measurement changes. Fits weakly: a tool script in a source folder that imports `test_support` and a test scene.
- `board_wake/many_messages.test.ts`: the join rule changes. Fits.
- `team_lead_board/seat_call_queue_time.test.ts`: the budget rule changes. Fits.
Dependencies: `load_many.ts` adds edges to `engineer_channels/web_gateway.ts` and `test_support/`. No forbidden rule breaks. `boundary.yaml` does not list `load_many.ts`, which is neither a test nor a test scene.

### Actionable guidance for the next attempt
1. RED rewrites `secret_sharing/engineer_grant.test.ts`, describe `a Board notice inside a turn of the engineer`, for the new rule. In the two "no name of an earlier turn" cases, answer `<board-data` (not `Board post `) with `COPIED_TASK`, and advance the test clock inside the `expectSoon` check. The case `keeps the names of the starting message` has no in-turn notice from a post any more: rewrite it or delete it, and say so. Do NOT remove `forBoard`.
2. `seat_calls/seat_call_queue.ts`: a call behind an overrun call must not spend its budget while the seat turn of the old call is still busy. Either end the old seat turn at the budget (abort it), or start the next budget when its own seat turn starts.
3. `team_lead_board/blocker_threads.ts` `keepRaiser`: take the action of the call that made this post, not the first `in-flight` call of the lead.
4. RED adds two tests for 2 and 3, with the hold INSIDE the seat turn or after `store.start`: (a) a queued call behind an overrun turn succeeds, and (b) `raise_blocker` after an overrun call records its raiser.
