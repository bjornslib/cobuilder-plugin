# Slices: durable-native-leverage

Gate 4a for epics D1 to D4 of this program. The rows sit in build order from 1 to 11.
Each slice delivers one vertical capability grounded in `priority-dev/hosts/durable/`
without breaking existing screens, Epic E1 grant rules, or `CodingHarnessAdapter`
team lead sandboxes.

Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`

Rubrics path: `.cobuilder/rubrics/durable-native-leverage/`.

## Order inside this program

Each slice depends on the slices above it in its own epic and on these cross-epic
links:

- Slice 2 needs Slice 1 (`onWake` and `sleepUntil` task infrastructure).
- Slice 4 needs Slice 1 and 2 task stores settled so read APIs cover the final
  task and document schemas.
- Slice 6 needs Slice 5 (`scope: "conversation"` document model and telemetry context).
- Slice 7 needs Slice 4 and 6 (official read APIs and `UsageDoc` summaries).
- Slice 8 needs Slice 7 (SSE watch transport and `ConversationView` stream adapters).
- Slice 9 needs Slice 3 and 8 (`beforeTool` approval signaling and Chord contracts).
- Slice 11 needs Slices 1 to 10 (verifies every upgraded boundary together).

## Program slices

| # | Epic | Slice | Ends with | Score | State |
|---|---|---|---|---|---|
| | **`durable-native-leverage/D1` — Durable tasks and approval hooks.** One Durable task scheduler and `beforeTool` gate replace custom timers, pollers, and ad-hoc press state. | | | | |
| 1 | `durable-native-leverage/D1` | **Durable wakeup, `onWake`, and one-shot timers** | `HarnessOptions.onWake` drives `keep_awake`. `process_exit`, `board_wake`, and `provider_recovery` use `defineTask` with `runtime.sleepUntil`, surviving `SIGKILL` mid-sleep with zero duplicate fires and zero raw `setTimeout` schedulers. | — | pending |
| 2 | `durable-native-leverage/D1` | **Durable recurring tasks and event-driven outbox** | `digest_runner`, `silent_watch`, `report_delivery`, and `keep_awake` run as `tx.createTask(..., { background: true })` loops. `telegram_outbox` wakes via `harness.observeCommits` with zero 250ms `setInterval` polling. | — | pending |
| 3 | `durable-native-leverage/D1` | **Crash-safe approval gates via `beforeTool` hooks and `api.memo`** | `start_team_lead`, `board_post`, and `steer_team_lead` park inside `hook(ToolTask, { beforeTool })` with `api.memo` idempotency. Press or `/allow` signals once, and `SIGKILL` mid-park or mid-run never starts, posts, or steers twice. | — | pending |
| | **`durable-native-leverage/D2` — Official read model and telemetry state.** All reads use public Durable and Board APIs with conversation-scoped docs and native spend/telemetry schemas. | | | | |
| 4 | `durable-native-leverage/D2` | **Official Durable read APIs replace SQLite table scraping** | `waiting_work_report.ts` and all production callers (`oversight_host`, `closed_item`, `report_sources`, `conversation_entries`, `goal_run_log`, `decision_run_log`, `scenario_blockers`) use `snapshot`, `scanDocuments`, `entries()`, and `ConversationView` with zero direct `node:sqlite` queries on Durable tables. | — | pending |
| 5 | `durable-native-leverage/D2` | **Conversation-scoped docs, rewindable forks, and Board decoupling** | Conversation-bound `defineDoc` stores move to `scope: "conversation"` with `history: "rewindable"` and `fork: "asOf"` where forks apply. `seat.ts` drops the private `howaboua.agents.board.members` mirror. | — | pending |
| 6 | `durable-native-leverage/D2` | **Native `UsageDoc` and `DURABLE_TELEMETRY_SCHEMA` wiring** | `UsageDoc` tracks orchestrator token and cost spend per model and tool, surfaced in host state and reports. `DURABLE_TELEMETRY_SCHEMA` emits content-free submission, phase, and report traces. | — | pending |
| | **`durable-native-leverage/D3` — Live watch and Chord multiplayer.** Push updates and Chord contracts replace `/api/state` polling and connect Browser, CLI, and Telegram. | | | | |
| 7 | `durable-native-leverage/D3` | **Push-driven web gateway via `ConversationView` watches and `observeCommits`** | `web_gateway.ts` streams incremental updates over `GET /api/events` (SSE) from `session.watch()` and `observeCommits`. `page_view.js` drops its `setTimeout(poll)` loop while keeping all existing tabs identical. | — | pending |
| 8 | `durable-native-leverage/D3` | **Chord host and remote contracts (`local`, `remote`, `webSocketLink`, `Principal`)** | `@earendil-works/chord` runs in the host over `webSocketLink` with `remote()` and `local()` contracts, `self.derive(...)` projections, and `Principal` token admission. | — | pending |
| 9 | `durable-native-leverage/D3` | **Multi-client sync, live streaming, and `whenBusy: "steer"` co-steering** | Multiple browser tabs, CLI, and Telegram gateways share live assistant streaming, synchronized press/close updates, and mid-run `whenBusy: "steer"` steering without weakening `engineerGrant`. | — | pending |
| | **`durable-native-leverage/D4` — Composition and upgrade readiness.** Native extension composition and automated compatibility checks prepare the host for Durable and Board upgrades. | | | | |
| 10 | `durable-native-leverage/D4` | **Dynamic `section(...)` prompts and `wrapTool(...)` tool composition** | `oversight_host.ts` renders reply rules via `section(...)` recorded in the transcript for exact replay. `read_only_board.ts` and `oversight_tools.ts` wrap tools via `wrapTool(...)`, keeping team leads behind `CodingHarnessAdapter`. | — | pending |
| 11 | `durable-native-leverage/D4` | **Upgrade readiness harness and compatibility suite** | An automated compatibility suite validates clean and migrated stores across `defineTask` checkpoints, `UsageDoc`, `ConversationView`, public Board APIs, `CodingHarnessAdapter` isolation, and zero SQLite/private-doc imports. | — | pending |
