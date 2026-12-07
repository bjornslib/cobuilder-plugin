# Research: the technical parts of priority-dev-vision

Captured on 2026-12-07 for the `priority-dev-vision` design. Every claim
comes from a source read on that date, with its file and line. A claim
marked "not found" was searched for and is absent. A claim marked
"unknown" needs a spike. This record feeds stages 3 and 4 of design mode.
It records no decision.

Sources: `earendil-works/pi` at 1.8.0 (`packages/durable`, `env`, `chord`),
`IgorWarzocha/pi-durable-components` at 0.13.0, `disler/durable-pi`, and
the post <https://earendil.com/posts/pi-durable/> (2026-10-01).

## 1. Pi Durable 1.8.0: the host

| Fact | Evidence |
|---|---|
| A harness is storage plus the code that runs many model conversations at once. Every model call and tool call is a task with a checkpoint. | The post |
| Storage backends: Memory, IndexedDB, SQLite, JSONL, Cloudflare Durable Object, and `StoreStorage` on the Chord store. No Postgres adapter ships. A custom backend implements `commit()` and runs the conformance suite. | `durable/README.md`, section Storage |
| One process writes a storage at a time. No lock works across processes. Other processes open the store read-only. | `durable/README.md:1054`, `durable/docs/spec.md:855-864` |
| Durable has no network endpoint. `submit`, `admit`, and `harness.signal` are calls inside the host process. A gateway or a web app must reach that process. | Not found in `durable/src`. `durable/src/signals.ts:198-225` |
| Any code that holds a conversation id can submit to that conversation. No authorization layer exists. | `durable/docs/spec.md:4524-4528` |
| The status is experimental, and the API can change between releases. | `durable/README.md`, the post |

### 1.1 How conversations talk

| Route | How it works | Wakes an idle receiver |
|---|---|---|
| Background subagent (example 22) | An anchor task owns the child. A reporter task submits each message to the child, then submits the answer to the parent with `whenBusy: "followUp"` and a `requestId`. | Yes. A follow-up starts a run. |
| Parked delegation (example 43) | The parent tool submits with `notify` and sleeps on `SubmissionSettled`. No process waits. | Yes, as a tool result. The parent run stays busy. |
| Direct submit by id | A tool or task calls `conversation(id).admit(...)`. | Yes. The sender must dedupe with `requestId`. |
| Signal to a parked task (examples 38, 39, 44) | A task sleeps on a typed key. A sender calls `harness.signal(taskId, token, key, value)`. A value is stored before it is `delivered`, and a retry gives `duplicate`. | Yes. One wait for each key. |

Evidence: `durable/test/examples/22-subagent-background.ts:90-117`,
`43-subagent-waits.ts:53-85`, `38-signals.ts:57-59`,
`39-ask-a-person.ts:28-101`, `durable/src/harness/inbox.ts:80-182`.

### 1.2 Hooks at a stop

- `onYield` runs on a final answer, before the answer stands. Its task can send the agent back with `{ continue }`.
- `afterRun` runs after the answer is committed. It never runs after a failure or an abort. For those, watch `pi.live.runFailure`.
- A hook body must not run a side effect, because a crash runs it again. It returns `hookTask(...)`, and a task phase may run a process, such as `priority read`.

Evidence: `durable/src/harness/types.ts:1098-1166`,
`durable/src/harness/generation.ts:394,864,939,1222`,
`durable/test/examples/32-tests-after-edits.ts:45-70`,
`45-review-on-yield.ts:35-44`.

### 1.3 Tools on other machines: pi-env

- `RemoteExecutionEnv` runs the tools of a conversation on another machine, over SSH, through a small Rust daemon. The host keeps the storage and the keys. (`env/README.md:1-29`)
- The `env` function runs for each tool call, so each conversation can have its own machine. (example 28)
- When the link drops, the daemon kills every process that it started within 30 seconds. A remote command does not survive a host restart. (`env/docs/protocol.md:69-75`)
- A long job must start detached, and a signal or a poll must track it. (examples 40 and 41)

### 1.4 Chord

- Chord links objects in several processes over IPC or WebSocket, and it gives HTTP routes, sign-in, and device pairing. (`chord/docs/design.md:411-450, 4199-4230, 4413-4450`)
- A Durable harness can be a Chord object that other objects follow. (`chord/docs/design.md:4689-4755`)
- Chord sync is experimental. It applies batches only while the host is stopped, so it is not a store for many live writers. (`chord/README.md:40`, `chord/docs/design.md:1967-1970`)

### 1.5 Pi sessions outside Durable

- `pi --mode rpc` runs Pi as a long-lived process with JSON lines on stdin and stdout. (`coding-agent/docs/rpc.md:1-60`)
- `{"type":"steer","message":...}` queues a message after the current tool round, before the next model call. (`coding-agent/docs/rpc-commands.md:46-68`)
- stdout reports `agent_end` and `agent_settled`. `agent_settled` means Pi has no more automatic work. (`coding-agent/docs/json.md:44-56`)
- An extension steers its own session with `pi.sendUserMessage(text, { deliverAs: "steer" })`. (`coding-agent/docs/extensions.md:1639-1679`)
- pi-env `openProcess` runs a program with plain pipes on the remote machine, for a program that speaks a protocol on stdin and stdout. (`env/README.md:58-67`)
- So the host can steer a Pi session on a coding machine with no ingress: route R2a. A `whenBusy: "steer"` submit applies only to a Durable conversation, route R1.

## 2. pi-durable-components 0.13.0

All packages pin Durable, pi-ai, and Chord to exactly 1.8.0. Each Durable
minor version needed its own release. The packages are MIT, and they have
one author. Board has 3 workflow tests, and Agents has 6. Most other
packages have none.

| Package | What it gives | Limit |
|---|---|---|
| Agents | `spawn`, `send`, `assign`, `read`, `reply`, `watch`. A report returns as an `[Agent result]` follow-up input. A spawned agent can spawn more, so orchestrator, team lead, and workers nest. | Strict tree. A peer cannot reach a peer. `stop` is a host call. |
| Board | Channels, threads, posts, a thread status, and subscriptions, kept as Durable documents in the host store. Host calls: `enrol`, `grantParticipation`, `ensureThread`, `post`. | A notice never wakes an idle conversation (`board/src/notices.ts:91`). Each call scans all conversations. All post metadata sits in one document. |
| Ask | Structured questions to a person. The host shows them with `watch()` and answers with `reply()`. | The host draws the question. |
| Pulses | Scheduled prompts. `target: resident` wakes a named conversation. | Submits with `whenBusy: "reject"`. |
| agent-comms | An HTTP client for the author's own comms server. It works across machines. | No idle wake, no tests. |
| sandbox | A local Gondolin VM (QEMU or HVF). | No cloud backend. |

## 3. durable-pi (disler)

A device backend on Durable 1.0.3: SQLite for each session, a bearer-token
HTTP API with SSE, and `POST .../agents/main/messages` with `requestId`
and `waitMs`. Devices do not talk to each other. It has no message board.
Its own README says that a token is a shell. The pattern of its HTTP API
suits a channel gateway, but its code pins an old Durable.

## 4. Channels and other tools

| Project | Fact |
|---|---|
| pi-durable-bot 0.9.1 | A gateway daemon for many bots: Slack, Discord, Telegram, Feishu, WeChat, and web pages with forms. MIT and MPL-2.0. The bot has full shell control with no approval step. |
| pi-pocket | A mobile PWA, and a relay to Telegram, Slack, and Matrix. Pi CLI extensions do not run in it unchanged. |
| herdr | Apache-2.0. It has `hc send` messages between agents. The README does not say how they travel or whether they persist. |
| agent-comms (ExaDev) | MIT. A localhost TCP mesh for Pi, Claude Code, Codex, and MCP. The pages do not say that it crosses machines. |
| Lightning Sandbox SDK | Create, run, stop, resume, and snapshot (files only). A port has no public URL. The price and the maximum lifetime are not stated. |

## 5. Variations for the spikes

| Concern | Variation | For | Against |
|---|---|---|---|
| Orchestrator and team lead | A. Agents tree: reports wake the orchestrator | Built in, durable, idempotent | A tree only |
| | B. Agents plus Board: talk on Board, results through Agents | One shared record | Board does not wake |
| | C. Host-owned Board families, and the host wakes the receiver after a post | Peers and a later uber orchestrator | We write the wake rule |
| | D. Signals to parked tasks | Typed, deduped, the same path as a person's answer | The sender needs the task id and key |
| Reading a stop of a Durable child | R1. `onYield` or `afterRun` hook task runs `priority read` on a new `durable` dialect | One host, no extra process to start | A third transcript adapter, and D1 is unscored on it |
| | R2a. The host runs `pi --mode rpc` on the coding machine over pi-env, reads `agent_settled`, and writes steers to stdin | No ingress, reuses the `pi` dialect | The process dies with the pi-env link |
| | R2b. A free-standing Pi session with the Pi package posts `ChildReading` and long-polls for steers | Survives a host restart | An authenticated ingress and a long poll |
| Message store | M1. Board in the host store | One store, one writer | Scales with one SQLite file |
| | M2. An event log in the host store (Durable documents) | Plain, close to the priority-dev event log | We build it |
| | M3. agent-comms server | Crosses machines | A second service with no tests |
| Human channel | H1. A gateway inside the host process, in the shape of pi-durable-bot | No second writer | We build the adapters |
| | H2. pi-durable-bot as it ships | Many channels now | Its own host and its shell rule |

## 6. Unknowns for the spikes

1. Does one Durable 1.8 host keep an orchestrator and a team lead through a host kill and restart, with the report delivered once?
2. Does pi-env run a coding agent's tools on a second machine from the Lightning box, and what does a dropped link do to a running tool?
3. On a fixed set of team-lead questions, how often does the orchestrator answer correctly?
4. Which route, R1, R2a, or R2b, gives one Reading for each stop and delivers a steer once?
5. How does D1 score on the stops of the route that wins?
