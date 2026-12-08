# Program Design: priority-dev-vision

Grounded in `docs/architecture/designs/priority-dev-vision/contracts.md` and
ADR-0054. The spikes E1 to E4 write probe folders and records. The build
epics E4 to E10 write the host adapter in `priority-dev/hosts/durable/`.
Each signature is a prediction that the spikes can change.

## Files

| File | Epic | Why |
|---|---|---|
| `priority-dev/probes/durable-host/{package.json,host.ts,run.md}` | E1 | One Durable 1.8 host with an orchestrator and a team lead, pinned versions |
| `priority-dev/probes/durable-host/spike-record.md` | E1 | The wake, kill, and restart results, with quoted output |
| `priority-dev/hosts/durable/host_status.ts` | E1 | The read-only host status command |
| `priority-dev/probes/remote-tools/{package.json,remote.ts,spike-record.md}` | E2 | pi-env tools and `pi --mode rpc` on the second machine |
| `priority-dev/probes/lead-score/{questions.jsonl,score.ts,score-report.md}` | E3 | At least 80 labelled questions and the judge score |
| `priority-dev/hosts/durable/package.json` | E4 | The workspace, with Durable 1.8.0 and pi-durable-components 0.13.0 pinned |
| `priority-dev/hosts/durable/host.ts` | E4 | Starts the harness, the store, and the orchestrator |
| `priority-dev/hosts/durable/team_lead_route.ts` | E4 | The `TeamLeadRoute` port |
| `priority-dev/hosts/durable/rpc_team_lead.ts` | E4 | Route R2a over pi-env `openProcess` |
| `priority-dev/hosts/durable/child_reading.ts` | E4 | Builds `ChildReading`, the quoted data block, and the request id |
| `priority-dev/hosts/durable/session_transcript_tool.ts` | E4 | The read-only transcript tool |
| `priority-dev/hosts/durable/steer_tool.ts` | E4 | `steer_team_lead`, the send-once check, and the readingHash check |
| `priority-dev/hosts/durable/steer_gate.ts` | E4 | The `beforeTool` hook and the fixed rule list |
| `priority-dev/hosts/durable/probe-record.md` | E4 | The route result and the D1 score on R2a stops |
| `priority-dev/core/policy_execution/{evaluate.ts,policy_rules.ts}` | E5 | `evaluate` and the rules file |
| `priority-dev/hosts/durable/attention.ts` | E6 | Attention items and the notifier port |
| `priority-dev/hosts/durable/authorization_record.ts` | E6 | The record, with `followsD1` |
| `priority-dev/hosts/durable/agent_board.ts` | E7 | Board threads and the wake rule |
| `priority-dev/hosts/durable/gateway/{telegram.ts,web.ts}` | E8 | The human channel |
| `priority-dev/hosts/durable/uber_orchestrator.ts` | E9 | Goals to several orchestrators |
| `priority-dev/hosts/durable/sandbox_env.ts` | E10 | Tools in a Lightning sandbox |
| `docs/architecture/contexts/cobuilder-priority/boundary.yaml` | E4 | Covers `priority-dev/hosts/durable`, and is verified again |

## Types & signatures

```ts
type Route = "R1" | "R2a" | "R2b";
interface TranscriptRef { route: Route; machine?: string; sessionFile?: string; conversationId?: string }
interface ChildReading {
  type: "child.reading"; childId: string; sessionId: string; leafId: string;
  reading: Reading; readingHash: string; lastResponse: string; transcriptRef: TranscriptRef;
}
interface TeamLeadRoute {
  start(task: string): Promise<{ childId: string; sessionFile: string }>;
  onStop(handler: (stop: { childId: string; leafId: string }) => Promise<void>): void;
  steer(childId: string, text: string): Promise<"queued" | "refused">;
  restart(childId: string): Promise<void>;
}
function readStop(ports: ProcessPort, ref: TranscriptRef): Promise<ChildReading>;
function quoteTeamLeadData(r: ChildReading): string;           // <team-lead-data childId="...">
function childReadingRequestId(r: ChildReading): string;       // child.reading:<sessionId>:<leafId>

type Verdict = "ALLOW" | "ASK" | "DENY";
interface SteerCall { childId: string; text: string; followsD1: boolean; stepIds?: number[] }
interface GateDecision { verdict: Verdict; ruleId: string; actionHash: string; readingHash: string }
function steerGate(call: SteerCall, state: OrchestratorState): GateDecision;   // E4 rule list, E5 evaluate
function steerTeamLead(call: SteerCall, deps: SteerDeps): Promise<"sent" | "stale" | "blocked" | "duplicate">;

function sessionTranscript(ref: TranscriptRef, opt: { from?: number; to?: number; search?: string; maxBytes?: number })
  : Promise<{ lines: string[]; truncated: boolean }>;
function hostStatus(storeFile: string): { conversations: object[]; pendingSteers: object[]; attention: object[] };
```

## Call stack

R2a stop to steer:

```
rpc_team_lead.ts  stdout line {type:"agent_settled"}
  -> host.ts onStop(childId, leafId)
     -> child_reading.ts readStop() -> ProcessPort.run("priority read <file>") over pi-env
     -> conversation(orchestrator).submit({ content: quoteTeamLeadData(r), whenBusy: "followUp", requestId })
orchestrator run (model)
  -> session_transcript_tool.ts (optional, read-only)
  -> steer_tool.ts steerTeamLead(call)
     -> beforeTool: steer_gate.ts steerGate(call, state)
        ASK | DENY -> attention.ts open item -> notifier
        ALLOW -> authorization_record.ts write
              -> check readingHash is newest, else "stale"
              -> check session file for the same text after a restart, else "duplicate"
              -> rpc_team_lead.ts steer() writes {"type":"steer","message":text} to stdin
```

## Test plan

- `priority-dev/hosts/durable/tests/steer_gate.test.ts`: the first DENY wins. No match gives ASK. An unknown child, `needs_human`, an abstain, and a stale Reading give DENY.
- `tests/steer_tool.test.ts`: ALLOW writes the record before the send. A stale `readingHash` sends nothing. A second send after a restart finds the text and sends nothing. ASK sends nothing.
- `tests/child_reading.test.ts`: one stop gives one input. A repeat leaf id gives the same request id. The text sits inside the data block.
- `tests/rpc_team_lead.test.ts`: with a fake pi-env process, `agent_settled` calls the stop handler once, and `steer` writes one JSON line.
- `tests/host_status.test.ts`: the command reads a store fixture and never writes it.
- E5: the table tests of ADR-0053 over the golden readings.
- Spikes E1 to E4: each record has a blind rubric. A host test kills the process and checks each report once.
- Run: `cd priority-dev && npm test --workspace hosts/durable`.

## Least confident decisions

1. Durable 1.8 may not resume an Agents report once after `kill -9`. E1 tests it first.
2. `pi --mode rpc` may not report `agent_settled` for every stop, such as an aborted turn. E2 and E4 log each event.
3. A search of the session file may not find a steer that Pi stored in another shape. E4 records the stored shape.
4. The npm name of pi-durable-components Agents 0.13.0 is not confirmed. Slice 1 records it.
5. The judge model and the prompt for E3 are not chosen. Slice 6 records them before any score.
