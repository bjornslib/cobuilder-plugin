# Architecture: priority-dev-vision

Grounded in `docs/architecture/designs/priority-dev-vision/contracts.md`,
`research.md`, and ADR-0054. Each line is a prediction until the spikes
confirm it.

## Fit

| Module | Role | Change |
|---|---|---|
| `priority-dev/probes/host_survival/` | Spike E1: one Durable 1.8 host, an orchestrator, and a team lead | New |
| `priority-dev/probes/remote_coding/` | Spike E2: pi-env tools and `pi --mode rpc` on a second machine | New |
| `priority-dev/probes/answer_quality/` | Spike E3: the labelled questions and the score script | New |
| `priority-dev/hosts/durable/` | E4 onward: the Durable host adapter. The host, the team-lead route, the steer tool, the steer gate, attention, and `waiting_work_report.ts` | New TypeScript workspace, in the cobuilder-priority context (ADR-0054) |
| `priority-dev/core/policy_execution/` | E5: `evaluate` and the rules file | New folder in the core |
| `priority-dev/src/priority/` | `priority read`, called as a process (ADR-0045) | No change |
| `priority-dev/hosts/pi/` | The Pi package. E0 splits it into `stop_reading/`, `reader_pane/`, `question_hold/`, and `draft_sending/`. Route R2b uses it only if R2a fails | Moved in E0, no behaviour change |

## Endpoints

- In-process: `conversation(id).submit(...)` and `admit(...)` of Durable. No network endpoint.
- Route R2a: JSON lines over the stdin and stdout of `pi --mode rpc`, through pi-env `openProcess`.
- Route R2b only: `POST /v1/orchestrators/{orchestratorId}/inputs` and `GET /v1/team-leads/{sessionId}/steers`.
- E8: the Telegram Bot API webhook or long poll, and one web page. Both reach the host gateway.

## Data

- One SQLite file, the Durable store of the host. It holds every conversation, task, input, and Board document. The host is its one writer.
- The authorization record and the attention items: Durable documents in the same store.
- The Pi session files of the team leads, on the coding machine.
- `priority-dev/probes/answer_quality/team_lead_questions.jsonl`: at least 80 labelled team-lead questions of E3. The pass bar is a judge score of 0.60.

## Flow

1. The engineer gives a goal to the orchestrator (E1 by a host command, E8 by Telegram).
2. The orchestrator starts a team lead. In R2a the host runs `pi --mode rpc --session <file>` on the coding machine through pi-env `openProcess`.
3. The host reads `agent_settled` on stdout. It runs `priority read` on the session file through pi-env. It checks that `readingHash` names the newest Reading just before each send.
4. The host admits a `ChildReading` with the Reading, the full last response, and `transcriptRef`, as a follow-up input with `requestId` `child.reading:<sessionId>:<leafId>`. The input wakes the orchestrator.
5. The orchestrator reads the Reading and the last response. It calls `session_transcript` when it needs more.
6. The orchestrator calls `steer_team_lead`. The steer gate decides. ALLOW writes the authorization record, then the host writes a `steer` command to stdin. ASK or DENY opens an attention item.

## External

- `@earendil-works/pi-durable` 1.8.0, pinned. pi-durable-components Agents 0.13.0, pinned to the same Durable version.
- pi-env (`RemoteExecutionEnv`, `openProcess`) and its Rust daemon on the coding machine, reached over SSH.
- The Pi CLI on the coding machine.
- The model service of Pi and of `priority read`. Environment variable names follow the Pi and priority-dev docs. No key goes in a record.
- E8: `TELEGRAM_BOT_TOKEN`. E10: the Lightning Sandbox SDK and its key.
- Tracker: no local beads tracker is set up in this checkout. A central bd-sync repo holds the tracker data.
