# Epic Technical Solution Design: D2, Official read model and telemetry state

Feature: durable-native-leverage
Epic ID: durable-native-leverage/D2

## Scope and Intent

Six production files (`oversight_host.ts`, `closed_item.ts`, `report_sources.ts`, `conversation_entries.ts`, `goal_run_log.ts`, `decision_run_log.ts`) plus `scenario_run/scenario_blockers.ts` bypass Durable's runtime APIs by calling `waiting_work_report/waiting_work_report.ts` or opening `node:sqlite` directly against Durable's internal tables (`documents`, `document_revisions`, `conversations`, `submissions`) and replaying `@earendil-works/chord/delta` patches manually. Additionally, `team_lead_board/seat.ts:95-101` mirrors Board's internal `howaboua.agents.board.members` document. All 26 custom `defineDoc` stores specify `scope: "session"` and `checkpointWhen: () => false`, while Durable's native `UsageDoc` and `DURABLE_TELEMETRY_SCHEMA` are completely unused.

This epic eliminates every internal SQLite table query and private Board doc mirror in production code, adopts proper `scope: "conversation"` + `history: "rewindable"` / `fork: "asOf"` semantics where per-conversation state belongs, and wires `UsageDoc` and `DURABLE_TELEMETRY_SCHEMA` so orchestrator spend and content-free phase traces become first-class host outputs.

## Files Touched

All paths start at `priority-dev/hosts/durable/`.

| Path | Change | Slice |
|---|---|---|
| `waiting_work_report/waiting_work_report.ts` | Replace `node:sqlite` and `chord/delta` replay with `harness.snapshot`, `tx.scanDocuments`, and `ConversationView` / `storage` queries | 4 |
| `team_lead_oversight/oversight_host.ts` | Replace `liveValues(...)` call at line 399 with official `scanDocuments` helper | 4 |
| `attention_notification/closed_item.ts` | Replace `listClosedItems(storeFile)` SQLite read with `scanDocuments` via `Harness` or `Storage` | 4 |
| `day_report/report_sources.ts`, `engineer_channels/web_gateway.ts` | Pass `harness` and `storage` instead of raw `storeFile` SQLite reads | 4 |
| `conversation_view/conversation_entries.ts` | Replace `liveValues(...)` with `scanDocuments` and `session.entries()` / `ConversationView` | 4 |
| `goal_delivery/goal_run_log.ts`, `orchestrator_judgement/decision_run_log.ts`, `scenario_run/scenario_blockers.ts` | Open read-only `Harness` or `Storage` query instead of raw `DatabaseSync` SQL on internal tables | 4 |
| `team_lead_board/seat.ts` | Remove `BoardMembers` (`howaboua.agents.board.members`) mirror and store address directly in `Seats` at enrolment | 5 |
| `attention_notification/escalation_watch.ts`, `conversation_view/earlier_entries.ts`, `team_lead_board/blocker_threads.ts`, `lead_threads/lead_thread_record.ts`, `lead_threads/owed_post.ts`, `lead_threads/missing_stop.ts`, `team_lead_registry/team_lead_records.ts`, `attention_notification/open_ask.ts` | Audit all 26 `defineDoc` / `defineDocFamily` stores and migrate per-conversation docs to `scope: "conversation"`, `history: "rewindable"`, `fork: "asOf"` | 5 |
| `team_lead_oversight/durable_telemetry.ts` (new) | Telemetry context factory consuming `DURABLE_TELEMETRY_SCHEMA` and `UsageDoc` spend reader | 6 |
| `engineer_channels/web_page_state.ts`, `day_report/day_report.ts` | Surface orchestrator `UsageDoc` token/cost spend alongside team lead figures | 6 |

## Types & Signatures

```ts
// Slice 4: Official read helpers in waiting_work_report/waiting_work_report.ts
export async function readLiveDocuments(
  harness: Harness,
  kinds: readonly string[],
  context?: Context,
): Promise<Map<string, unknown[]>>;

export async function waitingWorkReportFromHarness(
  harness: Harness,
  context?: Context,
): Promise<WaitingWorkReport>;

// CLI compatibility entry opens Durable Storage + read-only Harness instead of raw DatabaseSync
export async function waitingWorkReport(storeFile: string): Promise<WaitingWorkReport>;

// Slice 5: Seat registry without BoardMembers private doc mirror (team_lead_board/seat.ts)
export type SeatEntry = {
  conversationId: ConversationId;
  address: string;
  lastRead: Record<string, string>;
};
const Seats = defineDoc<{ seats: Record<string, SeatEntry> }>({
  kind: "priority.team_lead_seats",
  version: 2,
  scope: "conversation",
  history: "rewindable",
  fork: "asOf",
  initial: () => ({ seats: {} }),
  checkpointWhen: () => false,
});

// Slice 6: Native UsageDoc & DURABLE_TELEMETRY_SCHEMA wiring
export type OrchestratorSpend = {
  totalCostUsd: number;
  models: UsageState["models"];
  tools: UsageState["tools"];
};
export async function readOrchestratorSpend(
  harness: Harness,
  conversationId: ConversationId,
  context?: Context,
): Promise<OrchestratorSpend>;

export type HostTelemetrySink = {
  onSpan(name: keyof typeof DURABLE_TELEMETRY_SCHEMA["spans"], attrs: Record<string, unknown>): void;
  onEvent(name: string, attrs: Record<string, unknown>): void;
};
export function createDurableTelemetryContext(sink: HostTelemetrySink): Context;
```

**Scope & fork classification.** Across the 26 custom `defineDoc` / `defineDocFamily` stores:
- **Global host-wide docs remain `scope: "session"`**: `TeamLeadRecords`, `AttentionItems`, `AttentionCount`, `ClosedItems`, `DayReports`, `DeliveryDoc`, `HeldStarts`, `HeldPosts`, `HeldSteers`, `HeldWakes`, `AuthorizationRecords`, `WaitingLeads`, `TeamLeadStarts`, `BoardSends`, `Recoveries`, `KeptWork`, `WakeOutbox`, `LeadSteers`, `Presses`, `SeatCalls`. (Note: per-orchestrator records carry `owner` / `conversationId` or migrate cleanly in co-orchestrator views.)
- **Conversation-bound cursor and thread docs adopt `scope: "conversation"`, `history: "rewindable"`, `fork: "asOf"`**: `WatchCursor` (`priority.escalation_watch`), `EarlierLeads`, `Seats`, `BlockerThreads`, `LeadThreadRecords`, `OwedPostRecords`, `MissingStopRecords`, `Asked`. Rewinding or forking an orchestrator conversation keeps its cursors and thread state aligned with that branch without corrupting the parent conversation.
- **Tool-scoped docs keep `scope: "task"`**: `Committed` (`priority.board_post_committed`).

**Decoupling `seat.ts` from Board internals.** `seat.ts` currently writes the seat conversation ID and address via `board.enrol(...)` and then looks up the address by duplicating Board's private `howaboua.agents.board.members` schema. Recording `address` directly inside `Seats` during `seat.ts` enrolment removes `BoardMembers` completely. On startup of an existing store where `Seats.seats[id].address` is absent, a one-time backfill resolves existing seat addresses via public `@howaboua/pi-durable-board` enrolment metadata or `readSavedThreads`.

**UsageDoc and telemetry.** `UsageDoc` (`pi.usage`) is already populated automatically by `pi-durable` on every assistant generation and tool result. Reading `harness.snapshot(UsageDoc, conversationId, context)` exposes orchestrator token counts and cost without custom counters. Attaching a `TelemetryContext` aligned with `DURABLE_TELEMETRY_SCHEMA` captures `pi.durable.submit`, `pi.durable.phase`, and `pi.durable.report` events containing IDs and status codes only (content-free).

## Slice Decomposition

1. **Slice 4** replaces `node:sqlite` queries and manual delta replay in `waiting_work_report.ts` and all production callers (`oversight_host.ts`, `closed_item.ts`, `report_sources.ts`, `conversation_entries.ts`, `goal_run_log.ts`, `decision_run_log.ts`, `scenario_blockers.ts`) with `harness.snapshot`, `tx.scanDocuments`, and `session.entries()`.
2. **Slice 5** audits all 26 `defineDoc` definitions, moves conversation-bound docs to `scope: "conversation"` with `history: "rewindable"` / `fork: "asOf"`, and deletes the `BoardMembers` private doc mirror from `seat.ts`.
3. **Slice 6** wires `UsageDoc` spend reporting into host state and day reports and attaches `DURABLE_TELEMETRY_SCHEMA` telemetry sinks with content-free verification.

## Test Plan

| Slice | Test files | What they assert |
|---|---|---|
| 4 | `waiting_work_report/waiting_work_report.test.ts`, `attention_notification/closed_item.test.ts`, `day_report/report_sources.test.ts`, `conversation_view/conversation_entries.test.ts`, `goal_delivery/goal_run_log.test.ts`, `orchestrator_judgement/decision_run_log.test.ts`, `team_lead_oversight/no_sqlite_table_scraping.test.ts` | Static check passes with zero production `node:sqlite` imports reading Durable tables. All read helpers return exact parity with live store state across active, retired, and multi-revision delta documents |
| 5 | `team_lead_board/seat.test.ts`, `team_lead_oversight/doc_audit.test.ts` | Zero `howaboua.agents.board.members` references in production code. Forking an orchestrator conversation isolates `WatchCursor`, `EarlierLeads`, `Seats`, and `BlockerThreads` via `fork: "asOf"` without leaking child edits back |
| 6 | `team_lead_oversight/durable_telemetry.test.ts`, `engineer_channels/web_page_state.test.ts` | `UsageDoc` reports exact orchestrator model and tool cost after mocked turns. `DURABLE_TELEMETRY_SCHEMA` sink receives `pi.durable.submit` and `pi.durable.phase` spans containing IDs only and zero prompt/secret text |

## Risks & Open Questions

- Re-opening an existing store file from CLI tools (`waiting_work_report.ts`, `goal_run_log.ts`, `decision_run_log.ts`) through `openNodeSqliteStorage` + read-only `Harness` must not trigger background migrations or alter `mtime` when inspecting a live host store. Verify `readOnly: true` storage mode works cleanly with `scanDocuments` and `snapshot`.
- Pre-existing stores have `scope: "session"` documents for `WatchCursor` and `Seats`. Slice 5 must include clean fallback/migration when reading an un-migrated store.
