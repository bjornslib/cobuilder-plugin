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
