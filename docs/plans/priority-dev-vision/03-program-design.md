# Program Design: priority-dev-vision

Grounded in `docs/architecture/designs/priority-dev-vision/contracts.md` and
ADR-0054. The spikes E1 to E4 write probe folders and records. The build
epics E4 to E10 write the host adapter in `priority-dev/hosts/durable/`.
Each signature is a prediction that the spikes can change.

## Package layout

The layout follows domain-driven design (Evans, Modules, and ADR-0053). It
matches the folders that `priority-dev/core/` already has:
`cards_generation/`, `queue_reader/`, and `policy_execution/`.

1. A package name is a noun phrase of one to three words in snake case: a domain noun and a role noun, such as `steer_gate/`, `stop_delivery/`, or `waiting_work_report/`.
2. A package name holds no verb and forms no sentence. Write `team_lead_sandbox_runner/`, not `team_leads_run_in_sandboxes/`.
3. A package name says what the package gives, not which technical layer it is. Do not use `tools/`, `hooks/`, `gateway/`, `models/`, `handlers/`, `services/`, or `tests/`.
4. A file name is the glossary term that the file holds, such as `steer_gate.ts` or `child_reading.ts`. Do not use `utils`, `helpers`, `types`, `common`, `manager`, `config`, or a bare `index`, except for the entry file that a host requires.
5. A test sits beside its file as `<file>.test.ts`. Fakes and fixtures that many tests share go in `test_support/`.
6. A package holds seven code files or fewer. Split a larger package into sub-packages by what each part gives, never by layer.
7. A sub-package narrows its parent, such as `policy_execution/unpressed_steer_decisions/`. Code that serves the whole parent stays one level up.
8. A package reaches another package only through a port file that names the port, such as `team_lead_route.ts`.
9. A probe folder names the unknown that it measures, such as `probes/host_survival/`, and it holds its record.

### E0: The Pi host adapter by capability

Comes after the spikes E1 to E4. Each file of `priority-dev/hosts/pi/` moves.
Only imports change, and no behaviour changes.

- `priority-dev/hosts/pi/` (root): `index.ts` (the entry that Pi loads), `engine_ports.ts`, `package.json`, `README.md`, `core/` (the vendored core, unchanged)
- `priority-dev/hosts/pi/stop_reading/`: `stop_reading.ts`, `priority_read_tool.ts`, `reload_branch.ts`
- `priority-dev/hosts/pi/reader_pane/`: `reader_pane.ts`, `pane_model.ts`, `pane_text.ts`, `pane_keys.ts`, `key_input.ts`, `reader_status.ts`, `reader_settings.ts`
- `priority-dev/hosts/pi/question_hold/`: `question_hold.ts`, `question_tool.ts`, `question_dialogs.ts`, `question_file.ts`, `question_keys.ts`, `question_pane.ts`, `dialog_guard.ts`, `fallback_menu.ts`
- `priority-dev/hosts/pi/draft_sending/`: `send_draft.ts`, `reader_actions.ts`, `session_marks.ts`
- `priority-dev/hosts/pi/test_support/`: `fake_pi.ts`, `act_support.ts`
- Each test in `tests/` moves beside the file that it tests, and `tests/` is removed. A test of the whole package, such as `index.test.ts`, stays at the root.
- This grouping comes from the file names. GREEN moves a file to another group when its imports show a better home.

### E1: The orchestrator wakes, and survives a host restart

- `priority-dev/probes/host_survival/`
  - `package.json`
  - `wake_on_agents_report.ts`
  - `wake_on_host_input.ts`
  - `host_kill_and_restart.ts`
  - `run.md`
  - `spike-record.md`
- `priority-dev/hosts/durable/conversation_host/`
  - `orchestrator_host.ts`
  - `orchestrator_host.test.ts`
  - `host_input.ts`
  - `host_input.test.ts`
- `priority-dev/hosts/durable/waiting_work_report/`
  - `waiting_work_report.ts`
  - `waiting_work_report.test.ts`
  - `fixtures/store.sqlite`

### E2: Coding runs on a second machine

- `priority-dev/probes/remote_coding/`
  - `package.json`
  - `durable_lead_remote_tools.ts`
  - `pi_session_over_pi_env.ts`
  - `link_drop_check.ts`
  - `run.md`
  - `spike-record.md`

### E3: The orchestrator answers well enough

- `priority-dev/probes/answer_quality/`
  - `team_lead_questions.jsonl`
  - `team_lead_question.ts`
  - `answer_quality_score.ts`
  - `judge-prompt.md`
  - `score-report.md`

### E4: A team-lead stop reaches the orchestrator, and a steer reaches the team lead once

- `priority-dev/hosts/durable/stop_delivery/`
  - `team_lead_route.ts`
  - `rpc_team_lead_route.ts`
  - `rpc_team_lead_route.test.ts`
  - `child_reading.ts`
  - `child_reading.test.ts`
  - `team_lead_data_quote.ts`
  - `team_lead_data_quote.test.ts`
- `priority-dev/hosts/durable/transcript_lookup/`
  - `session_transcript_tool.ts`
  - `session_transcript_tool.test.ts`
- `priority-dev/hosts/durable/steer_delivery/`
  - `steer_team_lead_tool.ts`
  - `steer_team_lead_tool.test.ts`
  - `authorization_record.ts`
  - `steer_sent_once.ts`
  - `steer_sent_once.test.ts`
- `priority-dev/hosts/durable/steer_gate/`
  - `steer_gate.ts`
  - `steer_gate.test.ts`
  - `steer_gate_rule_list.ts`
- `priority-dev/probes/route_choice/`
  - `route_trial_run.ts`
  - `run.md`
  - `probe-record.md`
- `docs/architecture/contexts/cobuilder-priority/`
  - `boundary.yaml` (covers priority-dev/hosts/durable)

### E5: The policy decides each unpressed steer

- `priority-dev/core/policy_execution/`
  - `evaluate.ts`
  - `evaluate.test.ts` (the ADR-0053 tables over the golden readings)
  - `priority_policy.ts`
  - `priority-policy.json`
- `priority-dev/core/policy_execution/unpressed_steer_decisions/`
  - `unpressed_steer_rules.ts`
  - `unpressed_steer_rules.test.ts`
- `priority-dev/hosts/durable/steer_gate/`
  - `steer_gate.ts` (calls evaluate)
  - `steer_gate_rule_list.ts` (deleted)

### E6: The orchestrator decides for the engineer, and the engineer gets the rest

- `priority-dev/hosts/durable/orchestrator_judgement/`
  - `orchestrator_instructions.md`
  - `d1_proposal_view.ts`
  - `d1_proposal_view.test.ts`
  - `decision_run_log.ts`
  - `decision_run_log.test.ts`
  - `fixtures/stops/`
- `priority-dev/hosts/durable/attention_notification/`
  - `attention_item.ts`
  - `attention_item.test.ts`
  - `attention_level.ts`
  - `attention_notifier.ts`
  - `attention_notifier.test.ts`

### E7: A blocker gets an answer

- `priority-dev/hosts/durable/blocker_threads/`
  - `agent_board_thread.ts`
  - `agent_board_thread.test.ts`
  - `board_wake_rule.ts`
  - `board_wake_rule.test.ts`

### E8: The engineer talks to the orchestrator

- `priority-dev/hosts/durable/engineer_channels/`
  - `telegram_channel.ts`
  - `telegram_channel.test.ts`
  - `web_channel.ts`
  - `web_channel.test.ts`
  - `sender_check.ts`
  - `sender_check.test.ts`
  - `web_page/` (from the Gate 2b design)

### E9: Goals spread over several orchestrators

- `priority-dev/hosts/durable/goal_distribution/`
  - `uber_orchestrator.ts`
  - `uber_orchestrator.test.ts`
  - `goal_assignment.ts`
  - `combined_report.ts`
  - `combined_report.test.ts`

### E10: Team leads run in sandboxes

- `priority-dev/hosts/durable/team_lead_sandbox_runner/`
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
function readStop(ports: ProcessPort, ref: TranscriptRef, childId: string): Promise<ChildReading>;   // slice 8: childId added
function createRpcTeamLeadRoute(opts: { env: RemoteExecutionEnv; sessionDir: string; leafId(sessionFile: string): Promise<string> }): TeamLeadRoute;   // slice 8
function quoteTeamLeadData(r: ChildReading): string;           // <team-lead-data childId="...">
function childReadingRequestId(r: ChildReading): string;       // child.reading:<sessionId>:<leafId>

type Verdict = "ALLOW" | "ASK" | "DENY";
interface SteerCall { childId: string; text: string; followsD1: boolean; stepIds?: number[]; readingHash?: string }   // slice 9: the hash from the data block
interface GateDecision { verdict: Verdict; ruleId: string; actionHash: string; readingHash: string }
interface OrchestratorState { teamLeads: string[]; newestReadings: Record<string, ChildReading> }   // slice 9
interface SteerDeps { state(): OrchestratorState; route: Pick<TeamLeadRoute, "steer">; harness: Harness; ports: ProcessPort;
  now(): number; onBlocked?(decision: GateDecision, childId: string): void }   // slice 9; now() in ms; E6 opens the attention item in onBlocked
function steerGate(call: SteerCall, state: OrchestratorState): GateDecision;   // E4 rule list, E5 evaluate
function steerTeamLead(call: SteerCall, deps: SteerDeps): Promise<"sent" | "stale" | "blocked" | "duplicate">;
// slice 9: a refused or failed send throws and leaves the pending record for a retry. A stale steer retires its pending record.
function steerWasSent(ports: ProcessPort, ref: TranscriptRef, leafId: string, text: string): Promise<boolean>;   // a user message after the leaf holds the text

function sessionTranscript(ports: ProcessPort, ref: TranscriptRef, opt: { from?: number; to?: number; search?: string; maxBytes?: number })
  : Promise<{ lines: string[]; truncated: boolean }>;   // slice 8: ports added, to read the second machine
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

- `priority-dev/hosts/durable/steer_gate/steer_gate.test.ts`: the first DENY wins. No match gives ASK. An unknown child, `needs_human`, an abstain, and a stale Reading give DENY. A steer that sends a D1 `continue` step unchanged gives ALLOW, also with `score_holds` false.
- `steer_delivery/steer_team_lead_tool.test.ts`: ALLOW writes the record before the send. A stale `readingHash` sends nothing. A second send after a restart finds the text and sends nothing. ASK sends nothing.
- `stop_delivery/child_reading.test.ts`: one stop gives one input. A repeat leaf id gives the same request id. The text sits inside the data block.
- `stop_delivery/rpc_team_lead_route.test.ts`: with a fake pi-env process, `agent_settled` calls the stop handler once, and `steer` writes one JSON line.
- `waiting_work_report/waiting_work_report.test.ts`: the command reads a store fixture and never writes it.
- E5: the table tests of ADR-0053 over the golden readings.
- Spikes E1 to E4: each record has a blind rubric. A host test kills the process and checks each report once.
- Run: `cd priority-dev && npm test --workspace hosts/durable`.

## Least confident decisions

1. Durable 1.8 may not resume an Agents report once after `kill -9`. E1 tests it first.
2. `pi --mode rpc` may not report `agent_settled` for every stop, such as an aborted turn. E2 and E4 log each event.
3. A search of the session file may not find a steer that Pi stored in another shape. E4 records the stored shape.
4. The npm name of pi-durable-components Agents 0.13.0 is not confirmed. Slice 1 records it.
5. The judge model and the prompt for E3 are not chosen. Slice 6 records them before any score.
