# Spike record: host survival, slice 1 (the orchestrator wakes)

Date: 2026-12-12. Epic: priority-dev-vision/E1. Slice 1 of 3. Slice 2 (a host kill keeps every report) is not part of this record.

## Result

Both wakes work on a live run, on the Lightning box, with a real model.

| Wake | Result | Evidence |
|---|---|---|
| An Agents report from a `team_lead` child wakes the idle orchestrator | Yes. The orchestrator ran no turn for about 15 seconds. The `[Agent result]` input then started a new run, and the orchestrator answered it once. | Run 1 below. Exit code 0. |
| An admitted host input wakes the idle orchestrator | Yes. The orchestrator sat idle for 5 seconds with no input. `admitHostInput` then started a run, and the orchestrator answered `pong`. A repeat `requestId` admitted nothing. | Run 2 below. Exit code 0. |

## What ran

| Item | Value |
|---|---|
| Probe code | commit `85804585` on branch `design/priority-dev-pi-extension`. The git blob hashes of `orchestrator_host.ts`, `host_input.ts`, `wake_on_agents_report.ts`, and `wake_on_host_input.ts` on the box match the ones in that commit. |
| Machine | Lightning studio, `cloudspace`, gcp, `us-central1`. `Linux cs-01m9mgkw7cksamc9nwa1q1pv71 6.8.0-1071-gcp #79-Ubuntu SMP Wed Sep 30 13:21:49 UTC 2026 x86_64`. Ubuntu 24.04.5 LTS. |
| CPU and memory | 4 CPU (AMD EPYC 7B13), 15 GiB |
| Node and npm | Node v22.24.0 (nvm), npm 10.9.9 |
| Terminal | `tmux` session `slice1` on the box. The key was read from `~/priority-dev-vision/.env` (mode 600) into the shell environment. No log holds a key. |
| Store | a fresh SQLite file in `/tmp` for each run (`node:sqlite`, through `openNodeSqliteStorage`) |

Pinned npm names and versions, from `npm ls --workspaces=false --depth=0` in `hosts/durable/` on the box:

```
├── @earendil-works/chord@1.8.0
├── @earendil-works/pi-ai@1.8.0
├── @earendil-works/pi-durable@1.8.0
├── @howaboua/pi-durable-agents@0.13.0
└── @howaboua/pi-durable-components@0.13.0
```

The npm name of the Agents component is `@howaboua/pi-durable-agents`. It depends on `@howaboua/pi-durable-components` 0.13.0, and it uses `createAgents` from its root export. The epic design listed this name as an open question. It is now confirmed. Newer versions of these packages exist. The pins stay at these values, because 0.13.0 pins Durable, pi-ai, and Chord to exactly 1.8.0.

## The model

The first plan used `openrouter/anthropic/claude-sonnet-4.5`. The key for OpenRouter in `~/priority-dev-vision/.env` is expired. OpenRouter answers `401 {"error":{"message":"API key expired.","code":401}}` on `/api/v1/auth/key` and on a chat request. The host showed it as `pi.live.runFailure` with reason `model_error`, and the first probe run printed `run failed: model_error: 401 ... API key expired.`

The engineer chose NVIDIA instead. pi-ai 1.8.0 has the provider `nvidia` (`@earendil-works/pi-ai/providers/nvidia`, base URL `https://integrate.api.nvidia.com/v1`, key `NVIDIA_API_KEY`). `startHost` now picks the provider from the first part of the model string: `nvidia/<id>` or `openrouter/<id>`.

One small tool-call request went to each of six NVIDIA models, with a copy of the `agents` tool, on the box. All six returned `finish_reason: tool_calls` with the right arguments.

| Model | Answer time |
|---|---|
| `nvidia/nemotron-3.5-lightning-30b-a3b` | 0.7 s |
| `minimaxai/minimax-m3.1-flash` | 0.9 s |
| `nvidia/nemotron-3-ultra-550b-a55b` | 1.9 s |
| `mistralai/mistral-large-4-1t-a52b` | 2.3 s |
| `moonshotai/kimi-k3.1-pro` | 8.0 s |
| `z-ai/glm-5.3-flash` | 44.2 s |

The probes use `nvidia/mistralai/mistral-large-4-1t-a52b` (provider `nvidia`, model id `mistralai/mistral-large-4-1t-a52b`).

## Run 1: an Agents report wakes the idle orchestrator

Command, in tmux on the box (`probes/host_survival/`): `node wake_on_agents_report.ts`. Output, trimmed:

```
2026-12-12T07:55:58.914Z host started: store=/tmp/wake-report-29nIEm/store.sqlite model=nvidia/mistralai/mistral-large-4-1t-a52b orchestrator=1
2026-12-12T07:55:58.922Z host input admitted: Spawn one team_lead with the agents tool (blocking false) and this message: "TASK: Write three plain sentences ...
2026-12-12T07:56:07.817Z poll sees the orchestrator answer to the input: Delegated.
2026-12-12T07:56:07.817Z poll sees the orchestrator IDLE (no run) and no report yet
2026-12-12T07:56:21.852Z poll sees the report in the orchestrator: [Agent result] {"target":"15","answer":34,"status":"done","reply":"A durable queue keeps build jobs safe even if a worker crashes, so no work is ever lost. It l...
2026-12-12T07:56:23.571Z poll sees the orchestrator answer to the report, and idle again
2026-12-12T07:56:23.571Z slowest poll: 6 ms
2026-12-12T07:56:26.574Z orchestrator transcript:
  2026-12-12T07:55:58.915Z user: Spawn one team_lead with the agents tool (blocking false) and this message: "TASK: Write three plain sentences ...
  2026-12-12T07:55:59.089Z assistant: [toolCall agents]
  2026-12-12T07:56:06.375Z toolResult: {"spawned":true,"name":"queue-writer","dispatch":23,"reporter":24,"status":"working","target":"15"}
  2026-12-12T07:56:06.397Z assistant: Delegated.
  2026-12-12T07:56:21.767Z user: [Agent result] {"target":"15","answer":34,"status":"done","reply":"A durable queue keeps build jobs safe even if a worker crashes, so no work is ever lost. ... DONE","submission":27,"taskId":23}
  2026-12-12T07:56:21.772Z assistant: The queue-writer agent completed the task and ended with DONE.
2026-12-12T07:56:26.574Z verdict: {"idleBeforeReport":true,"reportCount":1,"answeredAfterReport":true,"finalAnswer":"The queue-writer agent completed the task and ended with DONE."}
```

How to read the evidence:

- The message times come from Durable, and the `poll sees` lines come from the probe. A `poll sees` time can be late, because the probe polls. The slowest poll took 6 ms, so the gap before the first poll is time that the event loop spent on other work.
- The orchestrator's last turn ended with `Delegated.` at 07:56:06.397. The team lead was still working. The orchestrator had no run, which the probe read as `live.run === undefined`.
- The report entered the orchestrator at 07:56:21.767. It is the user input `[Agent result] {...}`. It came 15.4 seconds after the orchestrator went idle, and nothing else was submitted in between. The orchestrator answered at 07:56:21.772, 5 ms later, so the report started a new run.
- The report is a single user input in the orchestrator transcript (`reportCount: 1`). The probe waited 3 more seconds and counted again.
- The team lead is its own conversation, number 15. Its first input was `[Task from conversation 1]\nTASK: ...`, written at 07:56:06.376, and it answered at 07:56:06.393. The report carries its answer.
- An earlier run of this probe, before it logged each event when a poll first saw it, gave the same result.

## Run 2: an admitted host input wakes the idle orchestrator

Command: `node wake_on_host_input.ts`. Output:

```
2026-12-12T07:56:27.335Z host started: store=/tmp/wake-input-HGBWkx/store.sqlite model=nvidia/mistralai/mistral-large-4-1t-a52b orchestrator=1
2026-12-12T07:56:32.342Z orchestrator idle after 5 s with no input: true; assistant answers so far: 0
2026-12-12T07:56:32.355Z host input admitted: Host status check: reply with the single word pong.
2026-12-12T07:56:34.312Z orchestrator answered: pong
2026-12-12T07:56:37.315Z after a repeat requestId: user inputs=1, assistant answers=1
2026-12-12T07:56:37.315Z orchestrator transcript:
  2026-12-12T07:56:32.343Z user: "Host status check: reply with the single word pong."
  2026-12-12T07:56:32.578Z assistant: pong
2026-12-12T07:56:37.316Z verdict: {"idleBefore":true,"userInputs":1,"answers":1,"finalAnswer":"pong"}
```

- The orchestrator had no run for 5 seconds and no answer before the input.
- `admitHostInput` made one user input with `requestId: "wake-input-1"` and `whenBusy: "followUp"`. The orchestrator answered 235 ms after the input entered the transcript.
- A second `admitHostInput` call with the same `requestId` added no input and no answer.

## Surprises

- **Expired key.** The OpenRouter key was expired. See the section The model.
- **A failed model call is silent.** Durable ends the run with `pi.live.runFailure` (reason `model_error`, the HTTP text in `detail`), and nothing throws. A caller that waits for an answer waits for ever. Both probes now read `runFailure` and exit with code 2 and the reason.
- **The `agents` tool needs help from the instructions.** Its schema is a union. `spawn` needs `agent_type`, `label`, and `message`. Without a hint, the first real model sent `target: "{}"` and no `label`, and it retried about ten times with the error `Invalid agents request; call agents with {} for action fields`. The orchestrator instructions now name the exact fields (`action`, `agent_type`, `label`, `message`, `blocking`). After that the first call worked.
- **No Node flags.** Node 22.24.0 runs the `.ts` probes directly (type stripping), and `node:sqlite` prints `ExperimentalWarning: SQLite is an experimental feature and might change at any time`. Durable and Agents need Node 22.19.0 or later.
- **`npm install` at the workspace root fails on the box** (npm 10.9.9): `Cannot read properties of null (reading 'edgesOut')`, in the peer resolution of `vitest`. The probes run after `npm install --workspaces=false --no-package-lock` in `hosts/durable/`, and a symlink from `probes/host_survival/node_modules` to that folder. `run.md` shows the steps.
- **The box has no `rsync`.** The code went over with `tar` through `ssh`.
- **Idle stop of the box.** No stop of the machine or the process happened during the runs. Each run lasted less than 40 seconds, so this record does not answer whether the Lightning box stops a long idle host. Slice 2 and later epics must check it with a longer idle time.
- **The first poll lines are late.** The `poll sees` line for `Delegated.` came 1.4 seconds after the Durable timestamp of the answer, while the slowest poll took 6 ms. Use the transcript times, not the `poll sees` times.

## What this does not show

- A host kill. `host_kill_and_restart.ts` is slice 2.
- Cost. Run 1 made 4 model requests (3 by the orchestrator, 1 by the team lead), and run 2 made 1, with short prompts. The record holds no token count.
- A model other than `mistralai/mistral-large-4-1t-a52b`. The faux model of the unit tests covers the wake logic only.

# Spike record: host survival, slice 2 (a host kill keeps every report)

Date: 2026-12-12. Epic: priority-dev-vision/E1. Slice 2 of 3. The slice 1 sections above stay as they were. They record what was known then.

## Result

A `kill -9` of the host process during a team lead task loses nothing. After a restart on the same SQLite store file, the orchestrator and the team lead resume, and the orchestrator gets the report once.

| Question | Answer | Evidence |
|---|---|---|
| Does the store keep the orchestrator and the team lead? | Yes. The restarted host opens conversation 1 (orchestrator) and conversation 15 (team lead) with the transcripts from before the kill. | Run below |
| Does the team lead resume? | Yes. Its task is in its transcript once (`teamLeadTaskInputs: 1`). The restarted host sent the interrupted request to the model again, and the team lead answered. | Run below |
| Does the orchestrator resume and answer? | Yes. It got the report, and it answered. | Run below |
| How many `[Agent result]` inputs does the orchestrator hold? | 1 (`reportCount: 1`), counted 3 seconds after the answer. | Run below |
| Did a model call go out again after the restart? | Yes, one: the interrupted `glm-5.4` request with the task. The orchestrator did not delegate again. | Request lines below |

## What ran

| Item | Value |
|---|---|
| Probe code | commit `45e6d188` on branch `design/priority-dev-pi-extension`. The git blob hashes of `orchestrator_host.ts` (`e360862c`), `orchestrator_model.ts` (`42df8d73`), and `host_kill_and_restart.ts` (`cf7e730f`) on the box match the ones in that commit. |
| Machine | The same Lightning box as slice 1: Node v22.24.0 (nvm), `tmux` session `slice2`. The keys came from `~/priority-dev-vision/.env` (mode 600). The logs hold no key. |
| Orchestrator model | `ollama/deepseek-v4-pro:0813` |
| Team lead model | `ollama/glm-5.4` |
| Provider | `startHost` builds `ollama` from pi-ai parts: `createProvider` with `openAICompletionsApi()`, base URL `https://ollama.com/v1`, key from `OLLAMA_API_KEY`. pi-ai 1.8.0 has no Ollama provider. |
| Command | `node host_kill_and_restart.ts` in `probes/host_survival/`, through `~/priority-dev-vision/runs/run_slice2.sh` (the same command, with `tee` and the exit code) |
| Store | a fresh SQLite file in `/tmp` |
| Kill | The probe starts a child host process. When the orchestrator sits idle after `Delegated.` and the team lead works, the probe waits 1.5 seconds. It then sends `SIGKILL` to the child pid (not to the tmux pane). |

Model choice: the engineer switched to Ollama Cloud after slice 1. The main agent sent one `spawn_agent` tool call, 3 times, to 12 Ollama Cloud models. Eleven answered 3 of 3 correctly (`gpt-oss:120b` 2 of 3). Latency per call: `deepseek-v4-pro:0813` 3.0 to 3.5 s, `kimi-k3.1-pro` 2.9 to 4.2 s, `glm-5.4` 3.7 to 5.8 s, `mistral-large-4` 4.2 to 22.3 s.

## The run

Exit code 0. Output, trimmed (`[host process]` lines come from the child that was killed):

```
08:21:46.714Z probe: store=/tmp/host-kill-9Uj5Ox/store.sqlite model=ollama/deepseek-v4-pro:0813 teamLeadModel=ollama/glm-5.4
  [host process] 08:21:47.455Z host input admitted: Spawn one team_lead with the agents tool (blocking false) and this message: "TASK: Add the squares of the integers 1 to 120 ...
  [host process] 08:21:47.859Z host request: model=deepseek-v4-pro:0813 last=user Spawn one team_lead with the agents tool ...
  [host process] 08:21:51.423Z host request: model=glm-5.4 last=user [Task from conversation 1]\nTASK: Add the squares of the integers 1 to ...
  [host process] 08:21:51.428Z host request: model=deepseek-v4-pro:0813 last=tool {"spawned":true,"name":"sum-of-squares","dispatch":23,"reporter":24,...
08:21:53.812Z host process killed: signal=SIGKILL orchestrator=1 teamLead=15 sentAt=2026-12-12T08:21:53.800Z
08:21:53.830Z host restarted on the same store: orchestrator=1
08:21:56.094Z restarted host request: model=glm-5.4 last=user [Task from conversation 1]\nTASK: Add the squares of the integers 1 to ...
08:22:25.801Z restarted host request: model=deepseek-v4-pro:0813 last=user [Agent result] {"target":"15","answer":35,"status":"done","reply":"n=1...
08:22:30.725Z orchestrator transcript:
  08:21:47.444Z user: Spawn one team_lead with the agents tool (blocking false) and this message: "TASK: Add the squares ...
  08:21:47.836Z assistant: [toolCall agents]
  08:21:51.404Z toolResult: {"spawned":true,"name":"sum-of-squares","dispatch":23,"reporter":24,"status":"working","target":"15"}
  08:21:51.426Z assistant: Delegated.
  08:22:25.792Z user: [Agent result] {"target":"15","answer":35,"status":"done","reply":"n=1: 1\nn=2: 5\nn=3: 14 ...
  08:22:25.799Z assistant: The final sum is 583220, and the task is complete.
08:22:30.725Z team lead transcript:
  08:21:51.405Z user: [Task from conversation 1]\nTASK: Add the squares of the integers 1 to 120 one at a time. Write one line for each running total ...
  08:21:56.079Z assistant: n=1: 1\nn=2: 5\nn=3: 14\nn=4: 30\nn=5: 55\nn=6: 91\nn=7: 140 ...
08:22:30.725Z verdict: {"killedBy":"SIGKILL","reportCount":1,"orchestratorResumed":true,"teamLeadResumed":true,"answeredAfterReport":true,"teamLeadTaskInputs":1,"restartedAt":"2026-12-12T08:21:53.812Z","modelRequestsAfterRestart":{"glm-5.4":1,"deepseek-v4-pro:0813":1},"finalAnswer":"The final sum is 583220, and the task is complete."}
EXIT=0
```

How to read the evidence:

- **The kill.** The orchestrator had answered `Delegated.` at 08:21:51.426 and sat idle. The team lead had its task from 08:21:51.405, and its model request (08:21:51.423) had no answer. The probe sent `SIGKILL` at 08:21:53.800. The child ended with signal `SIGKILL`.
- **The restart.** The new host opened the same store 12 ms later. It found orchestrator 1 and team lead 15 (the id from the spawn result), and it did not create a new conversation or spawn again.
- **The team lead resumed.** At 08:21:56.094 the restarted host sent the team lead's interrupted request to `glm-5.4` again. This is the one model call that went out again. The team lead transcript holds the task once and one answer. The team lead's answer carries the right sum: the sum of the squares of 1 to 120 is 583220, and the final answer says 583220.
- **The orchestrator resumed.** The report entered the orchestrator at 08:22:25.792, once. It is the user input `[Agent result] {"target":"15",...}`. The orchestrator answered 7 ms later. The probe waited 3 more seconds and counted again: `reportCount` stays 1.
- **No second delegation.** After the restart the orchestrator sent one model request, and it carries the report. No request carries the delegate prompt.
- **Message times.** A message time in the transcript is the time that the model call started, not when it ended. That is why the team lead answer shows 08:21:56.079 while the report came at 08:22:25.792. The team lead call took about 30 seconds.

Two earlier runs of the probe gave the same verdict, both with `killedBy: SIGKILL`, `reportCount: 1`, and `orchestratorResumed`, `teamLeadResumed`, and `answeredAfterReport` all true, and one `glm-5.4` request after the restart. The first run used an earlier version of the probe that killed 1.5 seconds after the team lead started. The kill then met the orchestrator in the middle of its `Delegated.` call too, so both conversations had a call in flight. The second run used the final probe, but its shell line did not capture the exit code. The third run above has the exit code.

## Surprises

- **The kill state is easy to get wrong.** With the first probe the kill came while the orchestrator still wrote `Delegated.`, so the run showed less than the contract needs. The probe now waits until the orchestrator is idle and the team lead works. If the team lead finishes first, the probe exits with code 4.
- **`envApiKeyAuth` is not exported.** pi-ai 1.8.0 keeps `auth/helpers.js` out of its `exports` map, so `orchestrator_model.ts` writes the 8-line key lookup itself (`ctx.env("OLLAMA_API_KEY")`).
- **The Ollama model entries are placeholders for limits.** The provider needs `contextWindow`, `maxTokens`, `cost`, and `reasoning` for each model. They are set to 128000, 8192, zero cost, and `false`. The record holds no real limit or price for these models.
- **The first `tmux send-keys` can be lost.** The first keys after `new-session` came before the shell was ready, and the shell ran the command in `~`. `run.md` now has a `sleep 2` after `new-session`.
- **Team lead time varies.** The same task took about 5 seconds in the first run and about 30 seconds in the third. The task must run longer than the kill delay in every case, and exit code 4 shows when it did not.

## What this does not show

- A kill while the orchestrator answers a report, and a kill after everything settled. The unit tests cover both with the scripted model. The live run covers the kill during a team lead task.
- Two kills in a row on a live run. The unit tests cover them.
- A kill of the box or a long idle stop of the box. The probe kills the process only.
- Cost. The record holds no token count.

# Spike record: host survival, slice 3 (the waiting-work report)

Date: 2026-12-12. Epic: priority-dev-vision/E1. Slice 3 of 3.

## Result

`waiting_work_report.ts` reads a Durable store while a live host writes to it. It changes no byte of the store file or of its write-ahead log, and it never blocked the host. It showed the team lead as busy while it worked, and then the orchestrator as busy while it worked on the report.

The open mode that works: `new DatabaseSync(storeFile, { readOnly: true })` from `node:sqlite`, then `PRAGMA busy_timeout = 5000`, then all reads inside one `BEGIN` ... `COMMIT`. The store is in WAL mode (`journal_mode` is `wal`). A WAL reader needs no write lock, so the host's commits and the report's reads did not wait on each other. A read-only open of a store that does not exist fails and creates no file.

## What ran

| Item | Value |
|---|---|
| Code | commit `ad1067ce` (`waiting_work_report.ts`) on branch `design/priority-dev-pi-extension`. The probe host is `probes/host_survival/host_for_waiting_work.ts`. |
| Machine | the Lightning box of slice 1, Node v22.24.0, in tmux session `slice3` (window 0 the host, window 1 the reports). The keys came from `~/priority-dev-vision/.env` and no log holds one. |
| Host | a real host on a fresh store `~/priority-dev-vision/runs/slice3.sqlite`. The orchestrator ran on `ollama/deepseek-v4-pro:0813`, and the team lead on `ollama/glm-5.4`. The task was to add the squares of 1 to 200 with one line for each running total. |
| Reports | `node --no-warnings waiting_work_report.ts $S` from the second window, while the host ran. |

## The reports

The host log (UTC): `08:36:21.139` host started, `08:36:28.254` `DELEGATED`, `08:37:05.023` `SETTLED`. Each report below is the JSON of the command with its whitespace removed.

While the team lead worked (08:36:34, 08:36:43, 08:36:46, 08:36:58):

```
{"conversations":[{"id":"1","role":"orchestrator","busy":false},{"id":"15","role":"team_lead","busy":true}],"pendingSteers":[],"attention":[]}
```

At 08:37:01.624, after the team lead reported and while the orchestrator worked on the report:

```
{"conversations":[{"id":"1","role":"orchestrator","busy":true},{"id":"15","role":"team_lead","busy":false}],"pendingSteers":[],"attention":[]}
```

After the host settled (08:38:09), and the pretty-printed output of `--store $S` at the end:

```
{"conversations":[{"id":"1","role":"orchestrator","busy":false},{"id":"15","role":"team_lead","busy":false}],"pendingSteers":[],"attention":[]}
```

Busy went true, then false, for each conversation in turn. Every report exited 0, and the host settled at 08:37:05 as in the log. The run did not count the host's answers, so it does not show that the host answered each input once (the unit test does). The host's own in-process call of `waitingWorkReport` at 08:37:05 returned the same last report.

## The file bytes

SHA-256 of the store file and of its `-wal`, taken before and after reports:

| Moment | Store file | `-wal` |
|---|---|---|
| 08:36:34.18, before one report, with the team lead busy | `89a2318c76452be80e1d743f163f3dd96623b2b05604aa06985c6b5501238362` | `d054c19fe6ed96d328e415664492c4c85c15d243e6e0f1bc4788ed52643f5753` |
| 08:36:34.33, after that report | the same | the same |
| 08:38:09, before two reports, host idle | `89a2318c...` (the same) | `30128ee012c5528f...` |
| 08:38:09, after those two reports | the same | the same |
| After a third report with `--store` (full hashes, `cmp` says SAME) | `89a2318c76452be80e1d743f163f3dd96623b2b05604aa06985c6b5501238362` | `30128ee012c5528f092bc3bb745f6a1ff51be811aa81a064f17dd9852645a1de` |

The first row pair compares a report that ran while the host worked, in a 0.14 second window, so it does not prove that the host wrote nothing in that window. The idle rows prove the report alone changes nothing. The store file stayed at 4096 bytes for the whole run: the host keeps its commits in the WAL (1.98 MB at the end) and writes them into the main file only when it closes. A graceful close of the host at about 08:40 checkpointed the WAL, and the store file grew to 167936 bytes.

## Surprises

- **The report cannot see a recent write that the host has not committed.** It sees a consistent snapshot of the last commit. Busy is the `run` key of the conversation's `pi.live` document, so a busy flag can be a few milliseconds old. At 08:37:01 the report saw the orchestrator busy 4 seconds before the host's `SETTLED` line, which is right.
- **A read-only open can still create files next to the store.** On a store in WAL mode with no live host, the report created an empty `-wal` file and a 32768 byte `-shm` file next to the store. This was seen on a macOS checkout of the fixture. The main file bytes did not change. With a live host the two files already exist and the report creates nothing. A report on a read-only directory was not tried.
- **`pendingSteers` and `attention` are empty on a live host.** No epic writes the two document kinds yet (E4 writes the authorization record, E6 the attention item). The unit tests seed both kinds. The live run shows only the conversations part of the report with real data.
- **The roles come from the Agents fleet document.** The orchestrator has no entry in `howaboua.agents.fleet`, and the team lead has `profile: "team_lead"`. The report reads the profile as the role.
- **Reading a document needs its deltas.** A document is a base revision plus deltas. The report applies the deltas with `apply` from `@earendil-works/chord/delta`, as Durable's own SQLite storage does.
- **`grep` in the tmux pipe held the host log back.** The host log in the probe pipe appeared only when the host closed. The times above come from that log after the run.

## What this does not show

- A report while the host writes a very large commit, or a store on a network disk.
- A report on a store that a host has open in rollback-journal mode. Durable's SQLite storage uses WAL, and this run did not try another mode.
- A pending steer or an attention item written by a live host (see Surprises).
