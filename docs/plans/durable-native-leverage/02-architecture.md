# Architecture: durable-native-leverage

Grounded in `docs/architecture/designs/durable-native-leverage/intent.json`,
ADR-0054, ADR-0056, ADR-0059, ADR-0061, ADR-0067, and ADR-0069. All paths start
at `priority-dev/hosts/durable/`.

## The base

The host pins `@earendil-works/pi-durable@1.8.0`, `@earendil-works/chord@1.8.0`,
and `@howaboua/pi-durable-board@0.13.0`. Team leads run inside `bwrap` sandboxes
behind `CodingHarnessAdapter` (`coding_harness/pi/`). That isolation boundary
stays intact across all four epics.

| Area today | Current mechanism | Target primitive | Epic |
|---|---|---|---|
| `provider_recovery/`, `board_wake/`, `process_exit.ts` | `setTimeout` + `defineDoc` deadlines | `defineTask` + `runtime.sleepUntil` + `HarnessOptions.onWake` | D1 |
| `digest_runner.ts`, `silent_watch.ts`, `report_delivery.ts`, `keep_awake.ts` | `setInterval` loops | `tx.createTask(..., { background: true })` + `sleepUntil` | D1 |
| `telegram_outbox.ts` | 250ms `setInterval` poller | `harness.observeCommits` + `harness.subscribeClose` | D1 |
| `held_start.ts`, `board_post_tool.ts`, `steer_tool.ts` | Custom pre-checks + `Committed` docs | `hook(ToolTask, { beforeTool })` + `api.memo` | D1 |
| `waiting_work_report.ts` + 6 callers | Direct `node:sqlite` + `chord/delta` replay | `harness.snapshot`, `tx.scanDocuments`, `session.entries`, `ConversationView` | D2 |
| `seat.ts:95-101` | Private `howaboua.agents.board.members` doc | Host `Seats` registry + public Board enrolment API | D2 |
| 26 custom `defineDoc` stores | `scope: "session"`, `checkpointWhen: () => false` | `scope: "conversation"` + `history: "rewindable"` / `fork: "asOf"` where per-conversation | D2 |
| Host spend & traces | Team lead figures only | `UsageDoc` (`pi.usage`) + `DURABLE_TELEMETRY_SCHEMA` | D2 |
| `web_gateway.ts`, `page_view.js` | `setTimeout(poll)` on `GET /api/state` | `session.watch()` (`ConversationView`) + `observeCommits` SSE, then Chord | D3 |
| Multi-client sync | Single browser polling, no co-steer | Chord `local()`/`remote()`, `webSocketLink`, `self.derive`, `Principal`, `whenBusy: "steer"` | D3 |
| `oversight_host.ts:71-73`, `read_only_board.ts`, `oversight_tools.ts` | `.replace("<!-- reply rules -->")` + object spread | `section(...)` dynamic renders + `wrapTool(...)` | D4 |

## Fit

| Module | Change | Epic |
|---|---|---|
| `provider_recovery/provider_recovery.ts` | Replace `setTimeout` + `Recoveries` re-arm with `priority.provider_recovery` task | D1 |
| `board_wake/board_wake.ts` | Replace `JOIN_MS` `setTimeout` coalesce with `priority.board_wake_flush` task | D1 |
| `attention_notification/process_exit.ts` | Replace `EXIT_WAIT_MS` `setTimeout` with `priority.process_exit_wait` task | D1 |
| `stop_delivery/digest_runner.ts` | Replace `LOOK_MS` `setInterval` with background `priority.digest_watch` task | D1 |
| `attention_notification/silent_watch.ts` | Replace `LOOK_MS` `setInterval` with background `priority.silent_watch` task | D1 |
| `day_report/report_delivery.ts` | Replace `TICK_MS` `setInterval` with background `priority.day_report_delivery` task | D1 |
| `keep_awake/keep_awake.ts` | Wire `HarnessOptions.onWake` (`harness.wake()`) and replace `CHECK_MS` `setInterval` | D1 |
| `telegram_delivery/telegram_outbox.ts` | Replace 250ms `setInterval` with `harness.observeCommits` trigger | D1 |
| `goal_delivery/held_start.ts`, `orchestrator_board/board_post_tool.ts`, `steer_delivery/steer_tool.ts` | Park and verify in `hook(ToolTask, { beforeTool })` using `api.memo` | D1 |
| `waiting_work_report/waiting_work_report.ts`, `oversight_host.ts`, `closed_item.ts`, `report_sources.ts`, `conversation_entries.ts`, `goal_run_log.ts`, `decision_run_log.ts`, `scenario_blockers.ts` | Replace `node:sqlite` queries with `snapshot`, `scanDocuments`, `entries()`, and `ConversationView` | D2 |
| `team_lead_board/seat.ts` | Remove `BoardMembers` (`howaboua.agents.board.members`) mirror and track addresses in `Seats` | D2 |
| Per-conversation `defineDoc` modules | Move conversation-bound docs to `scope: "conversation"`, `history: "rewindable"`, `fork: "asOf"` | D2 |
| `conversation_view/conversation_route.ts`, `team_lead_oversight/oversight_host.ts` | Read `UsageDoc` and wire `DURABLE_TELEMETRY_SCHEMA` sink | D2 |
| `engineer_channels/web_gateway.ts`, `web_page/page_view.js` | Add `GET /api/events` SSE push from `ConversationView` watches, then Chord WebSocket endpoint | D3 |
| `engineer_channels/chord_host.ts` (new), `telegram_gateway.ts` | Mount Chord `remote()`/`local()` contracts with `Principal` auth, `self.derive`, and `whenBusy: "steer"` | D3 |
| `team_lead_oversight/oversight_host.ts`, `oversight_tools.ts`, `orchestrator_board/read_only_board.ts` | Use `section(...)` and `wrapTool(...)` | D4 |

## Endpoints and transports

All existing HTTP routes keep their auth checks (`bearerMatches`) and response
shapes so existing clients and scripts remain compatible during rollout.

| Surface | Transport / Route | Change | Epic |
|---|---|---|---|
| Web push (Phase 1) | `GET /api/events` (SSE) | Streams `ConversationView` deltas, attention changes, and `UsageDoc` updates via `session.watch()` and `observeCommits` | D3 |
| Chord sync (Phase 2) | `WS /chord` (`webSocketLink`) | Serves typed workspace, conversation, attention, and usage contracts authenticated by `Principal` | D3 |
| Mid-run co-steer | `POST /api/answer`, Chord method, Telegram | Admits `whenBusy: "steer"` submissions when an operator steers an active run | D3 |

## Data and scope model

- **Task state (D1):** durable tasks store phase, checkpoint timestamps, and `api.memo`
  decisions inside Durable's task table instead of ad-hoc `due` fields in `defineDoc`.
- **Document scopes (D2):** global host records (`TeamLeadRecords`, `DayReports`,
  `AttentionItems`, `ClosedItems`) keep `scope: "session"`. Conversation-specific
  cursors and thread state (`WatchCursor`, `EarlierLeads`, `Seats`, `BlockerThreads`,
  `LeadThreadRecords`, `OwedPostRecords`, `MissingStopRecords`) move to
  `scope: "conversation"` with `history: "rewindable"` and `fork: "asOf"` where
  branched conversations must keep independent history.
- **Built-in docs and telemetry (D2):** `UsageDoc` (`pi.usage`) supplies orchestrator
  spend per model and tool. `DURABLE_TELEMETRY_SCHEMA` emits span and event records
  with IDs only and zero content payloads.

## Flow

1. **D1 lifecycle:** `HarnessOptions.onWake` notifies `keep_awake` whenever `harness.wake()`
   changes. One-shot and background tasks sleep with `runtime.sleepUntil`. Tool
   calls requiring approval park inside `beforeTool`, emit their attention item,
   and wake when the engineer presses Allow or Deny.
2. **D2 read path:** Every state summary, closed-item list, day report, and run log
   reads committed Durable documents via `snapshot` and `scanDocuments`.
3. **D3 live sync:** `session.watch()` and `observeCommits` drive SSE events first,
   then feed `self.derive(...)` watchables in Chord contracts over `webSocketLink`.
   Authorized clients stream assistant output live and submit `whenBusy: "steer"`.
4. **D4 composition:** `section(...)` records prompt renders in the transcript for
   exact replay, and `wrapTool(...)` preserves base tool metadata across upgrades.
