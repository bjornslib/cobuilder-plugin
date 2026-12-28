# Spike record: priority-dev-board

Epic priority-dev-board/E1, four slices. The verdict for each question of the epic, and the changes that E2 to E7 need, are at the end: "Verdict for epic E1".

## Slice 1 — A seat posts with no model call

Date: 2026-12-22. Epic: priority-dev-board/E1. Slice 1 of 4.

Machine: `Bjorn` (`hostname`), Node v22.22.3. Probe: committed as `861a75df`.

## Result

PASS. The abort gate holds: an idle seat runs the real Board 0.13 `board` tool on Durable 1.8 with no provider model call. The bridge model (faux provider, no network) makes one `board` tool call per input and ends the turn. The orchestrator reads and replies with its own `board` tool call. The offline test traps global `fetch` and unsets the API keys. At the time of this slice, all 19 tests passed, in 6 files.

## Run output

`node board_runs/seat_post_run.ts`, with a fresh store in `/tmp`:

```json
{
  "threadIds": [
    "dd7e0f3a-2f1e-44a4-8836-ba91a8163d3d"
  ],
  "unreadCount": 1,
  "seatAddresses": {
    "alpha": "/root/agent-7-ef4f2798-f80d-4917-bec7-c65e43672e6e",
    "beta": "/root/agent-15-120788e3-4ae4-416c-a132-62785169918f"
  },
  "callTimesMs": {
    "min": 3.9912500000000364,
    "median": 4.804708500000004,
    "max": 14.827541999999994
  },
  "callCount": 20,
  "authors": {
    "alpha": "/root/agent-7-ef4f2798-f80d-4917-bec7-c65e43672e6e",
    "beta": "/root/agent-15-120788e3-4ae4-416c-a132-62785169918f",
    "orchestrator": "/root"
  },
  "idleSeatCall": {
    "modelRequests": 2,
    "boardSectionInSystemPrompt": true
  }
}
```

## The facts

1. **Thread id characters.** The thread id `dd7e0f3a-2f1e-44a4-8836-ba91a8163d3d` is a UUID of 36 characters. It matches the steer pattern `^[A-Za-z0-9_-]{1,64}$`.
2. **Unread count, and how the host got it.** `unreadCount: 1`. The host keeps a `last_read_message_id` for each thread of each seat. After a `read_thread` call, it takes that one thread. After a `list_threads` call, it takes the threads on the returned page. `readSavedThreads` returns the posts of a thread in saved order. The host counts the posts newer than the marker of each of those threads, and it counts all posts of a thread with no marker. It puts the sum as `unread="N"` on the bridge result block, and then moves each marker to the newest post of its thread.
3. **Authors and Board hooks of an idle seat call.** The run printed:

   ```json
   "authors": {
     "alpha": "/root/agent-7-ef4f2798-f80d-4917-bec7-c65e43672e6e",
     "beta": "/root/agent-15-120788e3-4ae4-416c-a132-62785169918f",
     "orchestrator": "/root"
   },
   "idleSeatCall": {
     "modelRequests": 2,
     "boardSectionInSystemPrompt": true
   }
   ```

   The Board extension was active on both model requests of the seat call. The `beforeRequest` hook leaves no transcript trace when there is no notice, so the Board section in the system prompt is the observed evidence.
4. **Seat address form.** `/root/agent-<conversationId>-<uuid>`. Board assigns the address at enrolment, and `help` names it. The orchestrator is `/root`.
5. **Call times of 20 seat calls.** min 3.99 ms, median 4.80 ms, max 14.83 ms. Each seat call is: submit, two bridge model steps, the real board tool, and the saved thread write.
6. **Model steps per seat call.** Two. Step 1 returns the `board` tool call. Step 2 answers after the tool result and ends the turn.
7. **Board errors.** A Board error is a tool result with `isError`, and the host returns `ok: false` with its text. `list_threads` needs a `channel_name`.

## Failures

None in the last run. Failures found and fixed during the slice:

- `harness.close()` with no context threw `Cannot read properties of undefined (reading 'abortSignal')`. The close now passes the background context.
- The bridge model held a fixed number of responses, and a later seat call returned an earlier result. Each request now queues the next step, and a call reads only the result of its own submission.
- A Board error returned `ok: true`. It now returns `ok: false`.
- One `last_read_message_id` per seat gave `unread="1"` for a read of thread A after a read of thread B, and `list_threads` counted the posts of other channels. The marker is now per thread, and only the shown threads count.

## Slice 2 — A sandboxed team lead posts from Pi

Date: 2026-12-22. The Durable host ran on this Mac. The team lead was one Pi 1.8.0 `--mode rpc` process in bubblewrap on the second machine `agencheck-voice`, started with `teamLeadArgv` through pi-env `openProcess`. The log is `sandboxed-lead-run.log` (`<` stdout, `>` stdin, `#` notes of the run; `message_update` lines are left out). Two claims have no saved evidence. The Pi version 1.8.0 comes from the setup of the second machine; the output of a version command was not captured. No check of the log against the values of the second machine's `.env` was captured, so this record does not claim that the log holds none of them.

## Result

The pipe works: a team lead posts and reads through the dialog and the real board. One limit: a sub agent sees `board`, but its call was observed to fail (see (d); the error text was not saved).

The team lead model was `openrouter/nvidia/nemotron-3-ultra-550b-a55b:free`. Two earlier runs failed at the first turn, before any tool call. Their logs were overwritten by the next run. The errors were:

- `ollama/glm-5.4`: `429: ... you (quizzical_nash_140) have reached your monthly usage limit`
- `openrouter/deepseek/deepseek-v4-pro-0813`: `402: ... You requested up to 393216 tokens, but can only afford 3870`

The run folder also held a probe-only extension, `zz-probe.ts`. It replaced the text `FILL8000` of a `board` call with 8000 characters, and it wrote the active tools of each agent to `tools-seen.jsonl`.

The agent folder of the lead also held a copy of the `models.json` of the second machine (`~/.pi/agent/models.json`), because the run put it in the agent template.

### (a) Post, reply, read: PASS

Request id of the post dialog `8b7a0505-0c95-4edc-827e-4df335c0bc12`, request id of the reply `beta-reply-1`, request id of the read dialog `2f18d92e-15be-4cb6-b855-a79aeac926e9`.

```text
# a board post: thread=f95ec704-5b3a-4719-a2a0-edb1fbe07fb7 author=/root/agent-7-e6354500-360d-4cd5-b157-134ec2010981 chars=29 text="Parser rejects the new format"
# a beta reply: request id beta-reply-1 thread=f95ec704-5b3a-4719-a2a0-edb1fbe07fb7 ok=true
# a board post: thread=f95ec704-5b3a-4719-a2a0-edb1fbe07fb7 author=/root/agent-15-0cf1396c-0144-4032-8b53-29b2378cbbc4 chars=36 text="Confirmed on my repo too: build 7731"
```

The lead answered: `The reply reads: \"Confirmed on my repo too: build 7731\".` The read result named the author `/root/agent-15-0cf1396c-0144-4032-8b53-29b2378cbbc4`.

### (b) A post of 8000 characters: PASS, with a substituted text

Dialog `6ad6b8dc-5bdb-421f-991a-34a953b5b0b0`. The model sent `FILL8000`, and the probe extension put 8000 `x` characters in its place before the tool ran. The dialog, the pipe, and the board were real.

```text
# b board post: thread=f95ec704-5b3a-4719-a2a0-edb1fbe07fb7 author=/root/agent-7-e6354500-360d-4cd5-b157-134ec2010981 chars=8000 text="xxxx..."
```

### (c) A steer while a dialog is open: PASS

```text
# c dialog 0221d1d8-e09f-4eda-9b21-37bd1aee684f is open: sending a steer, then holding the answer 8 s
> {"type":"prompt","message":"Also end your answer with the word PINEAPPLE.","streamingBehavior":"steer"}
< {"type":"response","command":"prompt","success":true,"data":{"disposition":"queued"}}
> {"type":"extension_ui_response","id":"0221d1d8-e09f-4eda-9b21-37bd1aee684f",...}
< {"type":"agent_settled","aborted":false}
```

The tool call ended with `"isError":false`, and the lead answered `3 posts total (1 root + 2 replies) PINEAPPLE`.

### (d) A sub agent of the lead: it sees `board`, and the call FAILS

The sub agent listed `8. **board** - Message board for agent communication` and `tools-seen.jsonl` holds `board` in its tools.

The log shows that the sub agent made one tool use (`Agent completed in 2.4s (1 tool uses, 9.7k token)`), and that stdout had no dialog request in that turn. The log does not name the tool of that use, and it does not hold its result.

In the run, the sub agent session was observed to hold this `board` result. It is in no saved file:

```text
"toolName":"board","content":[{"type":"text","text":"the board dialog was cancelled. Read the thread before you post again."}],"details":{},"isError":true,"durationMs":0
```

The likely cause is that a sub agent has no dialog channel, so `editor()` gave no answer at once (inferred, not tested). E3 must decide whether to hide `board` from sub agents.

### (e) The host side dies during an open dialog: Pi exits

The host process (Node, with its ssh connection) got `SIGKILL` while dialog `df1450a5-0abd-41db-a49d-a0fe1879c4ea` was open.

```text
# e dialog df1450a5-0abd-41db-a49d-a0fe1879c4ea is open; processes of this lead: 2; killing the host process (SIGKILL)
# e Pi after the host death: gone after 7.6 s
```

The last entry of the session file is the assistant `toolCall` of `board`. The file holds no tool result for it.

### (f) Time of a call

| Call | Host time, Mac (dialog read to answer queued) | Pi `durationMs`, second machine |
|---|---|---|
| post | 47.1 ms | 692 |
| read_thread | 29.8 ms | 586 |
| reply of 8000 characters | 24.3 ms | 1253 |
| read_thread, answer held 8 s | 32.6 ms | 8980 |

The Pi time holds the link between the second machine and this Mac.

The `write` of pi-env returns `void`. So the host marks an outcome as reported when the answer is queued, not when it is delivered. E3 must handle this.

### (g) The bwrap argv: PASS

```text
# g argv of prepareSandboxedLead equals teamLeadArgv: true
# g bwrap argv equal after the lead name is replaced: true
```

The second line compares `/proc/<pid>/cmdline` of the `bwrap` of this lead with that of a second lead that `teamLeadArgv` started without this slice. Both argument lists are in the log. The slice adds one file to the agent folder and changes no argument.

### Limits

- The team lead ran on a free OpenRouter model.
- The live runner was split into `board_runs/lead_run_*.ts` before the commit `c7cb9844`. The split runner was not run live again (not tested).

## Slice 3 — A host kill runs no board call twice

Date: 2026-12-22. Machine: `Bjorn`, Node v22.22.3. Probe: committed as `7e80feb4`. Real Durable 1.8.0 and Board 0.13.0, bridge model, no provider call.

### Result

PASS at the three kill points `queued`, `before-commit`, and `after-commit`. At the time of this slice, all 43 tests passed, in 12 files. No interrupted call ran again, and each has one pending outcome after two restarts.

### Run output

`node board_runs/host_kill_run.ts`, with fresh stores in a temp folder:

```json
{
  "kills": [
    {
      "point": "queued",
      "calls": [
        {
          "requestId": "first",
          "stateAfterRestart": "unknown",
          "postsAfterSecondRestart": 0,
          "outcomes": [
            "outcome unknown: the host restarted during the call"
          ]
        },
        {
          "requestId": "second",
          "stateAfterRestart": "unknown",
          "postsAfterSecondRestart": 0,
          "outcomes": [
            "not run: the host restarted"
          ]
        }
      ]
    },
    {
      "point": "before-commit",
      "calls": [
        {
          "requestId": "first",
          "stateAfterRestart": "unknown",
          "postsAfterSecondRestart": 0,
          "outcomes": [
            "outcome unknown: the host restarted during the call"
          ]
        }
      ]
    },
    {
      "point": "after-commit",
      "calls": [
        {
          "requestId": "first",
          "stateAfterRestart": "unknown",
          "postsAfterSecondRestart": 1,
          "outcomes": [
            "outcome unknown: the host restarted during the call"
          ]
        }
      ]
    }
  ],
  "durableResumesOpenTurn": true,
  "openTurnHandling": "Without the restart write, the killed call had 0 post(s) 1 s after harness.conversation(id), and 1 after conversation.waitForIdle. The host marks each open seat task with harness.abortTask before scheduling starts, then calls conversation.abort and waits for the abort handlers."
}
```

### The facts

1. **Durable resumes an open seat turn.** On a copy of the store killed at `before-commit`, Durable alone (no restart write) posted the call after `conversation.waitForIdle`, which starts scheduling. One second after `harness.conversation(id)`, with scheduling not started, there was no post. So in this run, loading the handle did not run the turn; the start of scheduling did.
2. **What the host does.** At open, before scheduling starts: the restart write (one commit: each `queued` or `in-flight` call becomes `unknown` and gets one pending outcome), then `harness.abortTask` on each open task of a seat conversation, then `conversation.abort`. Only then `harness.resume()`.
3. **Seats persist.** The document `board.seats` holds the conversation of each lead id, so a restarted lead posts with the same author.
4. **The `after-commit` call.** The post is on the board once. The call is `unknown`, and its outcome says `outcome unknown`, because the `done` write did not happen.
5. **Bridge input.** The input line is now `BOARD_CALL {"id": <request id>, "args": ...}`, so the bridge model can name the call at the `before-commit` point. The slice 1 and slice 2 run output above was not captured again after this change.

### Failures and limits

- A first version of the restart write lost the first pending outcome of each lead: `(outcomes[lead] ??= []).push(...)` pushed to the plain array, not to the stored draft. The run showed empty `outcomes`. Fixed, and the output above is from after the fix.
- The cancel covers seat conversations only. An open turn of the orchestrator conversation still runs again after a restart. Not tested.
- The `last_read` markers of a seat are still in memory, so a restart counts every post as unread again.
- A kill between the creation of a seat conversation and its enrolment leaves one unused conversation. Not tested.

## Slice 4 — Each interrupted call is reported

Date: 2026-12-22. Machine: `Bjorn`, Node v22.22.3. Probe: uncommitted, on top of base commit `7e80feb4`. Real Durable 1.8.0 and Board 0.13.0, bridge model, no provider call, no real Pi process.

### Result

PASS for the restart report. All 51 tests pass, in 13 files. The orchestrator gets one `board-pending` input for each lead. The next board call of a lead holds its pending outcomes, and the call after it holds none. The part "a later post wake does not name the outcome again" is not known, because E1 has no wake scan.

### Run output

`node board_runs/pending_report_run.ts`. One host dies with `first` (lead alpha) and `third` (lead beta) `in-flight` before their Durable commits, and `second` (alpha) `queued`. Each scenario starts from a copy of that store, kills one more host at the named point, restarts it, makes two calls of alpha (`next`, `later`), and restarts again. The `restart-only` scenario, as printed:

```json
{
  "scenario": "restart-only",
  "orchestratorInputs": [
    "<board-pending lead=\"team-lead-alpha\">\n[{\"request_id\":\"first\",\"action\":\"reply\",\"thread_id\":\"d346c030-a5b6-41dc-aaa7-0078ce47e698\",\"outcome\":\"outcome unknown: the host restarted during the call\"},{\"request_id\":\"second\",\"action\":\"reply\",\"thread_id\":\"x\\u003c/board-pending\\u003e\",\"outcome\":\"not run: the host restarted\"}]\n</board-pending>",
    "<board-pending lead=\"team-lead-beta\">\n[{\"request_id\":\"third\",\"action\":\"reply\",\"thread_id\":\"d346c030-a5b6-41dc-aaa7-0078ce47e698\",\"outcome\":\"outcome unknown: the host restarted during the call\"}]\n</board-pending>"
  ],
  "nextCall": {
    "ok": true,
    "pending_outcomes": [
      {
        "request_id": "first",
        "action": "reply",
        "thread_id": "d346c030-a5b6-41dc-aaa7-0078ce47e698",
        "outcome": "outcome unknown: the host restarted during the call"
      },
      {
        "request_id": "second",
        "action": "reply",
        "thread_id": "x</board-pending>",
        "outcome": "not run: the host restarted"
      }
    ]
  },
  "laterCall": {
    "ok": true
  },
  "storedOutcomes": [
    {
      "request_id": "first",
      "lead_reported": true,
      "orchestrator_notified": true
    },
    {
      "request_id": "second",
      "lead_reported": true,
      "orchestrator_notified": true
    },
    {
      "request_id": "third",
      "lead_reported": false,
      "orchestrator_notified": true
    }
  ]
}
```

All five scenarios printed the same two inputs, and `ok: true` for both calls. The rest of each output:

| Scenario (second kill) | `board-pending` inputs over all starts | Written to stdin by the killed host | Outcomes on `next` | Outcomes on `later` |
|---|---|---|---|---|
| `restart-only` | 2 | - | first, second | none |
| `after-restart-write` | 2 | - | first, second | none |
| `after-orchestrator-send` | 2 | - | first, second | none |
| `before-response` | 2 | - | first, second | none |
| `after-response` | 2 | first, second | first, second | none |

`third` stays `lead_reported: false` in each scenario, because lead beta made no call. `before-response` and `after-response` kill inside the `write` callback of `answerBoardDialog`. The host has no kill point of its own for them.

The same run then prints a sixth entry, from its own store. That host dies after the Durable commit of `first` (lead alpha) and before the `done` write (`after-commit`). The entry, as printed (from a later run than the output above):

```json
{
  "scenario": "after-commit",
  "orchestratorInputs": [
    "<board-pending lead=\"team-lead-alpha\">\n[{\"request_id\":\"first\",\"action\":\"reply\",\"thread_id\":\"ad88cbb0-5e7d-456b-82cf-b4b9b569b015\",\"outcome\":\"outcome unknown: the host restarted during the call\"}]\n</board-pending>"
  ],
  "firstPosts": 1,
  "nextCall": {
    "ok": true,
    "text": "<board-data lead=\"alpha\" thread=\"\" unread=\"2\">\n\"{\\\"results\\\":[{\\\"thread_id\\\":\\\"ad88cbb0-5e7d-456b-82cf-b4b9b569b015\\\",\\\"status\\\":\\\"open\\\",\\\"status_message_id\\\":null,\\\"summary_task\\\":null,\\\"root_post\\\":{\\\"message_id\\\":\\\"ad88cbb0-5e7d-456b-82cf-b4b9b569b015\\\",\\\"channel_name\\\":\\\"blockers\\\",\\\"author\\\":\\\"/root/agent-8-ebe1a396-b393-4ffc-ab7e-4ad029df0b5f\\\",\\\"thread_id\\\":\\\"ad88cbb0-5e7d-456b-82cf-b4b9b569b015\\\",\\\"created_at\\\":\\\"2026-12-22T02:04:11.368Z\\\",\\\"text_preview\\\":\\\"seed\\\",\\\"n_chars\\\":4,\\\"truncated\\\":false},\\\"reply_count\\\":1,\\\"last_activity_at\\\":\\\"2026-12-22T02:04:11.377Z\\\",\\\"latest_reply\\\":{\\\"message_id\\\":\\\"3e65e83d-56bb-4a6f-b1c2-97fed501abbe\\\",\\\"channel_name\\\":\\\"blockers\\\",\\\"author\\\":\\\"/root/agent-8-ebe1a396-b393-4ffc-ab7e-4ad029df0b5f\\\",\\\"thread_id\\\":\\\"ad88cbb0-5e7d-456b-82cf-b4b9b569b015\\\",\\\"created_at\\\":\\\"2026-12-22T02:04:11.377Z\\\",\\\"text_preview\\\":\\\"first\\\",\\\"n_chars\\\":5,\\\"truncated\\\":false}}],\\\"n_returned\\\":1,\\\"has_more\\\":false,\\\"next_cursor\\\":null}\"\n</board-data>",
    "pending_outcomes": [
      {
        "request_id": "first",
        "action": "reply",
        "thread_id": "ad88cbb0-5e7d-456b-82cf-b4b9b569b015",
        "outcome": "outcome unknown: the host restarted during the call"
      }
    ]
  },
  "laterCall": {
    "ok": true
  },
  "storedOutcomes": [
    {
      "request_id": "first",
      "lead_reported": true,
      "orchestrator_notified": true
    }
  ]
}
```

`interrupted_call_report.test.ts` checks the same case: one `board-pending` input names `first`, the next call of alpha keeps its own result and holds that outcome, and `first` is on the board once.

### The facts

1. **The input.** `<board-pending lead="team-lead-<id>">`, one line with the JSON list of `PendingNotice`, then the end tag. The host writes `<` and `>` as `\u003c` and `\u003e`. The `thread_id` `x</board-pending>` of the run did not close the block.
2. **Send and mark.** The host sends the inputs before `openBoardFamilyHost` resolves, then sets `orchestrator_notified` in one store write for each input. The request id is `pending:team-lead-<id>:<sorted request ids>`.
3. **At most one repeat.** The bound of the contract is one repeat after a kill between the send and the mark. This run showed none: the second host sent the same request id, and the orchestrator conversation holds the input once.
4. **The lead.** `callBoard` adds `pending_outcomes` to each result of a known seat, also to a refusal, while `lead_reported` is false. `answerBoardDialog` sets the mark after `write` ends.
5. **`list_threads` needs `channel_name`.** Some calls in the tests named no channel, so Board refused them. They now call `get_channels`.

### Limits

- The orchestrator is the scripted bridge model. No real model read a `board-pending` input.
- No real Pi lead was started again. The second start is a host restart with the same lead id.
- An open turn of the orchestrator conversation runs again after a restart (inferred from the seat fact of slice 3; not tested for the orchestrator).
- `orchestratorInputs()` reads the context of the conversation. A compaction would remove old inputs from it (inferred, not tested).
- Two calls of one lead that end before the first mark can both hold the notice (inferred from the code, not tested).

## Verdict for epic E1

The questions are those of the E1 `outcome` in `docs/architecture/designs/priority-dev-board/goal.json`. "Test" names a file in this folder.

| Question | Verdict | Evidence |
|---|---|---|
| Sandboxed dialog round trip | pass | Slice 2 (a), (b), (g); `sandboxed-lead-run.log`. Free OpenRouter model; the split runner was not run again |
| Template loading (the lead loads the extension from its agent folder) | pass | Slice 2 (a); `board_runs/sandboxed_lead_run.test.ts` |
| Dialog interleaving (a steer while a dialog is open) | pass | Slice 2 (c). Two dialogs open at the same time: not tested |
| Address discovery | pass | Slice 1, facts 3 and 4 |
| Seat-before-first-prompt hook | not known | The probe creates and enrols each seat when the host opens. No hook on the start of a team lead was built or tested |
| Latency is stated | pass | Slice 1, fact 5; slice 2 (f) |
| Limits are stated | pass | The "Limits" and "Failures" parts of each slice |
| Sub agents of a lead get no board tool | **fail** | Slice 2 (d): a sub agent sees `board`. Its call failed; the error text is in no saved file |
| Thread ids match the steer pattern | pass | Slice 1, fact 1 (one id observed, a UUID) |
| Whether Durable resumes an open seat turn (answer: yes) | pass | Slice 3, fact 1; the host cancels the turn (fact 2) |
| Stale boundary records are refreshed, `boundary_check` passes | pass | After slice 4: each of the nine records was checked again against the code, and `uv run shared/boundary_check.py` lists none as stale |
| Kill after the commit, before `done`: the post is on the board once | pass | Slice 3, `after-commit`; `host_kill.test.ts` |
| One `board-pending` input names the first request id, with no new post | pass | Slice 4, `after-commit` entry (`firstPosts: 1`); `interrupted_call_report.test.ts` |
| A restart with no post gives no second copy | pass | Slice 4, test 1 |
| Kill after the restart write, before the send: the input arrives once | pass | Slice 4, `after-restart-write` |
| Kill after the send, before the mark: at most one repeat, then none | pass | Slice 4, `after-orchestrator-send` |
| The next call of the restarted lead runs, keeps its result, and holds the outcome; the call after it does not | pass | Slice 4, `restart-only` (kill before the commit) and `after-commit` (kill after it). No real Pi process |
| A later post wake does not name the outcome again | not known | E1 has no wake scan |
| Kill before the response reaches stdin: the outcome is still delivered once | pass | Slice 4, `before-response` |
| The store holds one pending outcome after two restarts | pass | Slice 3 run output; `interrupted_call_report.test.ts` |
| Kill after the response, before `lead_reported`: the notice shows once more, then not again | pass | Slice 4, `after-response` |
| Kill with a queued call: `not run`, never posted, named in the input | pass | Slice 3, `queued`; slice 4 input of alpha |
| Kill after `in-flight`, before the commit: never posted, `outcome unknown` on both paths | pass | Slice 3, `before-commit`; slice 4 |
| A queued call past its budget: `ok: false`, `unknown`, never posted, no pending outcome | pass | `seat_call_states.test.ts`, with a budget of 1 s. A real 90 s wait: not tested |

Also not tested or not built: an open orchestrator turn at a restart; a kill between the creation of a seat and its enrolment; two real team leads. The `last_read` markers are in memory only.

### Changes that E2 to E7 need

- **Before E2:** run `boundary_check` again, and refresh any record that a later commit made stale.
- **E2 (orchestrator board):** deny the writes of the native board tool (`callAsOrchestrator` of the probe denies nothing). Decide what an open orchestrator turn does after a restart, so that it cannot run a post a second time.
- **E3 (team lead board tool):** hide `board` from sub agents, or accept the failed call and change the ADR. Create the seat in the transaction of the first start of the lead, and test that. Cancel open seat turns before scheduling starts (`abortTask`, then `abort`). pi-env `write` returns `void`, so `lead_reported` means queued, not delivered. Tell the lead that `list_threads` needs `channel_name`. Store the `last_read` markers. Build the rate cap and the redaction. Run the split live runner again.
- **E4 (wake orchestrator):** build the wake scan, and test that a wake does not name a pending outcome again. The `board-pending` send of the probe can move to the host.
- **E5 (wake lead):** no change from the spike for the thread id pattern. No steer was tested.
- **E6 (board view):** no change. `readSavedThreads` gave the host its read of the board.
- **E7 (peer thread proof):** run two real team leads. Choose the model: the only live lead ran on a free OpenRouter model.
