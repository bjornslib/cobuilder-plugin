# Program Design: priority-dev-vision

Grounded in `docs/architecture/designs/priority-dev-vision/contracts.md` and
ADR-0054. The spikes E1 to E4 write probe folders and records. The build
epics E4 to E10 write the host adapter in `priority-dev/hosts/durable/`.
Each signature is a prediction that the spikes can change.

## Package layout

The layout follows domain-driven design. A package names the outcome that it
delivers, and a file names the glossary term that it holds (Evans, Modules,
and ADR-0053).

1. A package is a folder named for its business outcome, in two to six words of snake case. An example is `steers_reach_team_lead_once/`. No package is named for a technical layer, such as `tools/`, `hooks/`, `gateway/`, or `models/`.
2. A file names one glossary term or the result that it gives, such as `steer_gate.ts` or `waiting_work_report.ts`. No file has a generic name: `utils`, `helpers`, `types`, `handlers`, `service`, `manager`, `config`, or a bare `index`.
3. A test sits beside its file as `<file>.test.ts`. No package has a separate `tests/` folder.
4. A package holds seven code files or fewer. A larger package splits by outcome, never by layer.
5. A package reaches another package only through a port file that names the port, such as `team_lead_route.ts` or `attention_notifier.ts`.
6. A probe folder names the question that it answers, and it holds its record.
7. `priority-dev/hosts/durable/package.json` points `main` at `one_host_keeps_every_conversation/orchestrator_host.ts`.


### E1: The orchestrator wakes, and survives a host restart

- `priority-dev/probes/orchestrator_wakes_and_survives_restart/`
  - `package.json`
  - `wake_on_agents_report.ts`
  - `wake_on_host_input.ts`
  - `host_kill_and_restart.ts`
  - `run.md`
  - `spike-record.md`
- `priority-dev/hosts/durable/one_host_keeps_every_conversation/`
  - `orchestrator_host.ts`
  - `orchestrator_host.test.ts`
  - `host_input.ts`
  - `host_input.test.ts`
- `priority-dev/hosts/durable/engineer_sees_waiting_work/`
  - `waiting_work_report.ts`
  - `waiting_work_report.test.ts`
  - `fixtures/store.sqlite`

### E2: Coding runs on a second machine

- `priority-dev/probes/coding_runs_on_second_machine/`
  - `package.json`
  - `durable_lead_remote_tools.ts`
  - `pi_session_over_pi_env.ts`
  - `link_drop_check.ts`
  - `run.md`
  - `spike-record.md`

### E3: The orchestrator answers well enough

- `priority-dev/probes/orchestrator_answer_quality/`
  - `team_lead_questions.jsonl`
  - `team_lead_question.ts`
  - `answer_quality_score.ts`
  - `judge-prompt.md`
  - `score-report.md`

### E4: A team-lead stop reaches the orchestrator, and a steer reaches the team lead once

- `priority-dev/hosts/durable/team_lead_stops_reach_orchestrator/`
  - `team_lead_route.ts`
  - `rpc_team_lead_route.ts`
  - `rpc_team_lead_route.test.ts`
  - `child_reading.ts`
  - `child_reading.test.ts`
  - `team_lead_data_quote.ts`
  - `team_lead_data_quote.test.ts`
- `priority-dev/hosts/durable/orchestrator_reads_team_lead_transcript/`
  - `session_transcript_tool.ts`
  - `session_transcript_tool.test.ts`
- `priority-dev/hosts/durable/steers_reach_team_lead_once/`
  - `steer_team_lead_tool.ts`
  - `steer_team_lead_tool.test.ts`
  - `authorization_record.ts`
  - `steer_sent_once.ts`
  - `steer_sent_once.test.ts`
- `priority-dev/hosts/durable/only_allowed_steers_send/`
  - `steer_gate.ts`
  - `steer_gate.test.ts`
  - `steer_gate_rule_list.ts`
- `priority-dev/probes/team_lead_route_choice/`
  - `route_trial_run.ts`
  - `run.md`
  - `probe-record.md`
- `docs/architecture/contexts/cobuilder-priority/`
  - `boundary.yaml` (covers priority-dev/hosts/durable)

### E5: The policy decides each unpressed steer

- `priority-dev/core/policy_execution/`
  - `evaluate.ts`
  - `evaluate.test.ts`
  - `priority_policy.ts`
  - `priority-policy.json`
- `priority-dev/hosts/durable/only_allowed_steers_send/`
  - `steer_gate.ts` (calls evaluate)
  - `steer_gate_rule_list.ts` (deleted)

### E6: The orchestrator decides for the engineer, and the engineer gets the rest

- `priority-dev/hosts/durable/orchestrator_decides_for_engineer/`
  - `orchestrator_instructions.md`
  - `d1_proposal_view.ts`
  - `d1_proposal_view.test.ts`
  - `decision_run_log.ts`
  - `decision_run_log.test.ts`
  - `fixtures/stops/`
- `priority-dev/hosts/durable/engineer_gets_attention/`
  - `attention_item.ts`
  - `attention_item.test.ts`
  - `attention_level.ts`
  - `attention_notifier.ts`
  - `attention_notifier.test.ts`

### E7: A blocker gets an answer

- `priority-dev/hosts/durable/blockers_get_answered/`
  - `agent_board_thread.ts`
  - `agent_board_thread.test.ts`
  - `board_wake_rule.ts`
  - `board_wake_rule.test.ts`

### E8: The engineer talks to the orchestrator

- `priority-dev/hosts/durable/engineer_talks_to_orchestrator/`
  - `telegram_channel.ts`
  - `telegram_channel.test.ts`
  - `web_channel.ts`
  - `web_channel.test.ts`
  - `sender_check.ts`
  - `sender_check.test.ts`
  - `web_page/` (from the Gate 2b design)

### E9: Goals spread over several orchestrators

- `priority-dev/hosts/durable/goals_spread_over_orchestrators/`
  - `uber_orchestrator.ts`
  - `uber_orchestrator.test.ts`
  - `goal_assignment.ts`
  - `combined_report.ts`
  - `combined_report.test.ts`

### E10: Team leads run in sandboxes

- `priority-dev/hosts/durable/team_leads_run_in_sandboxes/`
  - `lightning_sandbox_env.ts`
  - `lightning_sandbox_env.test.ts`
  - `sandbox_lifecycle.ts`
  - `sandbox-record.md`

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
function waitingWorkReport(storeFile: string): { conversations: object[]; pendingSteers: object[]; attention: object[] };
```

## Call stack

R2a stop to steer:

```
rpc_team_lead_route.ts  stdout line {type:"agent_settled"}
  -> orchestrator_host.ts onStop(childId, leafId)
     -> child_reading.ts readStop() -> ProcessPort.run("priority read <file>") over pi-env
     -> conversation(orchestrator).submit({ content: quoteTeamLeadData(r), whenBusy: "followUp", requestId })
orchestrator run (model)
  -> session_transcript_tool.ts (optional, read-only)
  -> steer_team_lead_tool.ts steerTeamLead(call)
     -> beforeTool: steer_gate.ts steerGate(call, state)
        ASK | DENY -> attention_item.ts open item -> attention_notifier.ts
        ALLOW -> authorization_record.ts write
              -> check readingHash is newest, else "stale"
              -> steer_sent_once.ts checks the session file after a restart, else "duplicate"
              -> rpc_team_lead_route.ts steer() writes {"type":"steer","message":text} to stdin
```

## Test plan

- `priority-dev/hosts/durable/only_allowed_steers_send/steer_gate.test.ts`: the first DENY wins. No match gives ASK. An unknown child, `needs_human`, an abstain, and a stale Reading give DENY.
- `steers_reach_team_lead_once/steer_team_lead_tool.test.ts`: ALLOW writes the record before the send. A stale `readingHash` sends nothing. A second send after a restart finds the text and sends nothing. ASK sends nothing.
- `team_lead_stops_reach_orchestrator/child_reading.test.ts`: one stop gives one input. A repeat leaf id gives the same request id. The text sits inside the data block.
- `team_lead_stops_reach_orchestrator/rpc_team_lead_route.test.ts`: with a fake pi-env process, `agent_settled` calls the stop handler once, and `steer` writes one JSON line.
- `engineer_sees_waiting_work/waiting_work_report.test.ts`: the command reads a store fixture and never writes it.
- E5: the table tests of ADR-0053 over the golden readings.
- Spikes E1 to E4: each record has a blind rubric. A host test kills the process and checks each report once.
- Run: `cd priority-dev && npm test --workspace hosts/durable`.

## Least confident decisions

1. Durable 1.8 may not resume an Agents report once after `kill -9`. E1 tests it first.
2. `pi --mode rpc` may not report `agent_settled` for every stop, such as an aborted turn. E2 and E4 log each event.
3. A search of the session file may not find a steer that Pi stored in another shape. E4 records the stored shape.
4. The npm name of pi-durable-components Agents 0.13.0 is not confirmed. Slice 1 records it.
5. The judge model and the prompt for E3 are not chosen. Slice 6 records them before any score.
