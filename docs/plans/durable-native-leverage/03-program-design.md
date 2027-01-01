# Program Design: durable-native-leverage

All paths start at `priority-dev/hosts/durable/`. Every slice builds end-to-end
against real Durable `Storage` and `Harness` instances, keeping team leads behind
`CodingHarnessAdapter` (`pi --mode rpc` in `bwrap`).

## Files

| Epic | New | Main changes | Slices |
|---|---|---|---|
| D1 | `team_lead_oversight/approval_hooks.ts`, task modules under `provider_recovery/`, `board_wake/`, `attention_notification/`, `day_report/`, `stop_delivery/`, `keep_awake/` | `oversight_host.ts`, `process_exit.ts`, `board_wake.ts`, `provider_recovery.ts`, `digest_runner.ts`, `silent_watch.ts`, `report_delivery.ts`, `keep_awake.ts`, `telegram_outbox.ts`, `held_start.ts`, `board_post_tool.ts`, `steer_tool.ts` | 1 to 3 |
| D2 | `team_lead_oversight/durable_telemetry.ts`, `team_lead_oversight/doc_audit.test.ts` | `waiting_work_report.ts`, `oversight_host.ts`, `closed_item.ts`, `report_sources.ts`, `conversation_entries.ts`, `goal_run_log.ts`, `decision_run_log.ts`, `scenario_blockers.ts`, `seat.ts`, conversation-scoped `defineDoc` files, `web_page_state.ts` | 4 to 6 |
| D3 | `engineer_channels/sse_events.ts`, `engineer_channels/chord_contracts.ts`, `engineer_channels/chord_host.ts` | `web_gateway.ts`, `web_page/page_view.js`, `telegram_gateway.ts`, `conversation_host/host_input.ts` | 7 to 9 |
| D4 | `team_lead_oversight/upgrade_compat.test.ts` | `oversight_host.ts`, `oversight_tools.ts`, `orchestrator_board/read_only_board.ts` | 10, 11 |

## Types & signatures

Only types and seams shared across two or more epics appear here.

```ts
// keep_awake/keep_awake.ts (D1; used by D3 idle presence)
export type WakeAwareness = {
  onWake(wake: Wake): void;
  isActiveWorkPending(): Promise<boolean>;
};

// team_lead_oversight/approval_hooks.ts (D1; read by D2 read model and D3 presses)
export type ApprovalSignalKey = SignalKey<{ decision: "allow" | "deny"; by: "engineer"; at: number }>;
export function approvalHooks(deps: ApprovalHookDeps): Extension;

// waiting_work_report/waiting_work_report.ts (D2; read by D3 state projections and D4 compat tests)
export async function readLiveDocuments(
  harness: Harness,
  storage: Storage,
  kinds: readonly string[],
  context?: Context,
): Promise<Map<string, unknown[]>>;
export async function waitingWorkReportFromStore(
  storage: Storage,
  harness: Harness,
  context?: Context,
): Promise<WaitingWorkReport>;

// team_lead_oversight/durable_telemetry.ts (D2; consumed by D3 usage updates and D4 compat tests)
export type OrchestratorSpend = {
  models: Record<string, UsageState["models"][string]>;
  tools: Record<string, UsageState["tools"][string]>;
};
export function attachDurableTelemetry(sink: TelemetrySink): TelemetryContext;
export async function readOrchestratorSpend(
  harness: Harness,
  conversationId: ConversationId,
  context?: Context,
): Promise<OrchestratorSpend>;

// engineer_channels/chord_contracts.ts (D3; verified by D4 compat tests)
export const HostWorkspaceContract: Contract<...>;
export const ConversationStreamContract: Contract<...>;
```

## Call stack

```
D1 approval gate:
  model calls start_team_lead | board_post | steer_team_lead
    -> ToolTask enters hook(ToolTask, { beforeTool })
    -> api.memo("decision") absent -> open attention item + return { sleep: { signals: [key] } }
    -> engineer presses Allow / Deny -> signal sent + tool task wakes
    -> beforeTool re-enters -> reads signal + records api.memo -> allows or blocks call

D1 scheduler & outbox:
  commit happens -> harness.observeCommits -> telegram_outbox.poke() (no 250ms timer)
  task sleeps with sleepUntil(dueAt) -> HarnessOptions.onWake updates keep_awake
  due time reached -> task phase runs -> schedules next sleepUntil or completes

D2 official reads:
  closed_item / report_sources / conversation_entries / goal_run_log / decision_run_log / oversight_host
    -> harness.snapshot + tx.scanDocuments + session.entries()
    -> zero node:sqlite table queries

D3 live push & Chord sync:
  conversation.watch() + harness.observeCommits
    -> SSE /api/events (Slice 7)
    -> Chord Host self.derive + webSocketLink (Slice 8)
    -> Browser + CLI + Telegram submit with whenBusy: "steer" (Slice 9)

D4 composition:
  oversight_host registers section("priority.reply_rules", ...)
  oversight_tools & read_only_board wrap tools via wrapTool(...)
```

## Invariants

| Guard | Rule | Verified in |
|---|---|---|
| No SQLite scraping | Production files in `priority-dev/hosts/durable/` never query `documents`, `document_revisions`, `conversations`, or `submissions` directly via `node:sqlite`. | Slices 4, 11 |
| No private Board mirror | `seat.ts` never defines or snapshots `howaboua.agents.board.members`. | Slices 5, 11 |
| Epic E1 grant rule | `beforeTool` and `whenBusy: "steer"` never grant secrets or repos from non-engineer inputs or unpressed calls. | Slices 3, 9 |
| Sandbox boundary | Team lead processes remain isolated in `bwrap` behind `CodingHarnessAdapter`. | Slices 10, 11 |
| Wake hygiene | Background maintenance tasks (`report_delivery`, `keep_awake`) never prevent studio idle shutdown when no orchestration work is pending. | Slices 1, 2 |

## Test plan

Command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`.
No test hits the live network or real Telegram servers. Each epic design names its
test files and `SIGKILL` recovery harnesses.

| Slices | Proof |
|---|---|
| 1 to 3 | Fake ports, fake clock, real Durable `MemoryStorage` and `openNodeSqliteStorage`, child process `SIGKILL` mid-sleep and mid-gate restart tests |
| 4 to 6 | Static `node:sqlite` / private-doc import guard, `scanDocuments` and `snapshot` parity tests, rewindable fork tests, `UsageDoc` and telemetry sink assertions |
| 7 to 9 | Real HTTP SSE reconnect tests, Chord `webSocketLink` multi-client sync tests, `Principal` rejection tests, `whenBusy: "steer"` + `engineerGrant` tests |
| 10, 11 | Transcript section replay tests, `wrapTool` metadata preservation tests, clean + pre-migration SQLite fixture upgrade compatibility tests |

## Least confident decisions

1. **Private Board member replacement in `seat.ts`.** `@howaboua/pi-durable-board@0.13.0`
   does not export `BoardMembers`. Storing the enrolled address in host-owned
   `Seats` removes the private doc dependency without waiting for a Board bump,
   though pre-existing stores must backfill addresses on startup.
2. **Background task interaction with `onWake`.** `Harness.wake()` treats active
   tasks and scheduled wakes uniformly unless the host distinguishes long-period
   maintenance tasks from active work in `keep_awake`.
3. **Co-steering during active turns.** `whenBusy: "steer"` is safe only when
   `engineerGrant` validates each admitted input independently so a mid-run steer
   never inherits or leaks grants across turns.
