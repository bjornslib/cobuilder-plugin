# Epic Technical Solution Design: D1, Durable tasks and approval hooks

Feature: durable-native-leverage
Epic ID: durable-native-leverage/D1

## Scope and Intent

Today only two tasks in `priority-dev/hosts/durable` use `defineTask`: `priority.held_post_press` in `orchestrator_board/press_task.ts` and `priority.end_repeated_run` in `team_lead_oversight/refused_call_guard.ts`. Seven separate modules arm Node `setTimeout` or `setInterval` timers, persist deadlines in `defineDoc`, and re-arm manually on `start()`. Meanwhile, `telegram_delivery/telegram_outbox.ts` runs a 250ms `setInterval` poller (`POLL_MS`), and approval gates (`HeldStart`, `HeldPost`, `steer_team_lead`) coordinate bespoke documents inside `execute()` without `hook(ToolTask, { beforeTool })` or `api.memo`.

This epic moves all seven schedulers, `telegram_outbox`, and all approval gates onto native `@earendil-works/pi-durable` task primitives. `HarnessOptions.onWake` connects `harness.wake()` directly to `keep_awake` and studio idle auto-stop. A `SIGKILL` during any sleep window or approval park resumes cleanly from SQLite with zero duplicate fires, starts, posts, or steers.

## Files Touched

All paths start at `priority-dev/hosts/durable/`.

| Path | Change | Slice |
|---|---|---|
| `team_lead_oversight/oversight_host.ts` | Wire `HarnessOptions.onWake`, register D1 tasks and `approvalHooks` extension | 1, 2, 3 |
| `attention_notification/process_exit.ts` | Replace `EXIT_WAIT_MS` `setTimeout` map with `priority.process_exit_wait` `defineTask` + `sleepUntil` | 1 |
| `board_wake/board_wake.ts` | Replace `JOIN_MS` `setTimeout` coalesce with `priority.board_wake_flush` `defineTask` + `sleepUntil` | 1 |
| `provider_recovery/provider_recovery.ts` | Replace `setTimeout` + manual `Recoveries` re-arm with `priority.provider_recovery` `defineTask` + `sleepUntil` | 1 |
| `keep_awake/keep_awake.ts` | Replace `CHECK_MS` `setInterval` with `tx.createTask(..., { background: true })` and `onWake` integration | 1, 2 |
| `stop_delivery/digest_runner.ts` | Replace `LOOK_MS` `setInterval` with `priority.digest_watch` background task using `sleepUntil` | 2 |
| `attention_notification/silent_watch.ts` | Replace `LOOK_MS` `setInterval` with `priority.silent_watch` background task using `sleepUntil` | 2 |
| `day_report/report_delivery.ts` | Replace `TICK_MS` `setInterval` with `priority.day_report_delivery` background task using `sleepUntil` | 2 |
| `telegram_delivery/telegram_outbox.ts` | Replace 250ms `setInterval` poller with `harness.observeCommits` wakeup + `subscribeClose` | 2 |
| `team_lead_oversight/approval_hooks.ts` (new) | `hook(ToolTask, { beforeTool })` gate enforcement and `api.memo` idempotency | 3 |
| `goal_delivery/held_start.ts`, `start_team_lead_tool.ts` | Signal parked `ToolTask` on Allow/Deny press, remove duplicate `execute()` holding | 3 |
| `orchestrator_board/board_post_tool.ts`, `press_task.ts` | Park `board_post` via `beforeTool` and `api.memo`, retire redundant `Committed` pre-check | 3 |
| `steer_delivery/steer_tool.ts`, `steer_team_lead_tool.ts` | Park `ASK` steers in `beforeTool` and record gate decision in `api.memo` | 3 |

## Types & Signatures

```ts
// Slice 1: Durable one-shot sleep tasks
export type ProcessExitInput = { childId: string; dueAt: number; source: string };
export type ProcessExitCheckpoint = { phase: "wait" | "open" };
export const ProcessExitWaitTask: Task<ProcessExitInput, ProcessExitCheckpoint, null>;

export type BoardWakeInput = { conversationId: ConversationId; dueAt: number };
export type BoardWakeCheckpoint = { phase: "coalesce" | "flush" };
export const BoardWakeFlushTask: Task<BoardWakeInput, BoardWakeCheckpoint, null>;

export type RecoveryInput = { childId: string; leafId: string; model: string; dueAt: number };
export type RecoveryCheckpoint = { phase: "wait" | "attempt"; failures: number; tried: string[] };
export const ProviderRecoveryTask: Task<RecoveryInput, RecoveryCheckpoint, null>;

// Slice 1 & 2: onWake bridge for keep_awake
export type WakeAwareness = {
  onWake(wake: Wake): void;
  isActiveWorkPending(): Promise<boolean>;
};

// Slice 2: Background recurring tasks created with tx.createTask(TaskDef, input, { background: true })
export const KeepAwakeTask: Task<{ beatFile: string; intervalMs: number }, { phase: "sleep" | "beat" }, null>;
export const DigestWatchTask: Task<{ intervalMs: number }, { phase: "sleep" | "scan" }, null>;
export const SilentWatchTask: Task<{ intervalMs: number }, { phase: "sleep" | "scan" }, null>;
export const DayReportDeliveryTask: Task<{ hour: number; minute: number }, { phase: "sleep" | "deliver" }, null>;

// Slice 3: ToolTask beforeTool approval hooks & signal keys
export type ApprovalDecisionSignal = { decision: "allow" | "deny"; by: "engineer"; at: number };
export type ApprovalMemo = {
  actionHash: string;
  decided?: ApprovalDecisionSignal;
  itemOpened?: true;
};
export function approvalSignalKey(actionHash: string): SignalKey<ApprovalDecisionSignal>;
export function approvalHooks(deps: ApprovalHookDeps): Extension;
```

**Sleep and `onWake` semantics.** When a task calls `runtime.sleepUntil(dueAt, nextCheckpoint, context)`, Durable persists the wake timestamp in SQLite and invokes `HarnessOptions.onWake(wake)`. `keep_awake` uses `wake` plus `mustStayAwake` to write the studio beat file while orchestration or bounded waits remain active, while ignoring infinite background loops (`DayReportDeliveryTask`, `KeepAwakeTask`) when no active turn, waiting lead, or open item exists.

**Event-driven `telegram_outbox`.** `telegram_outbox.ts` removes `setInterval(poke, POLL_MS)` completely. At startup it runs one initial `poke()`, then registers `harness.observeCommits({ advance: () => poke(), end: () => close() })` and `harness.subscribeClose(() => close())`. Any committed entry, attention item, or held-start update wakes the outbox immediately with zero idle CPU timer ticks.

**Crash-safe `beforeTool` gates.** When `ToolTask` runs `beforeTool(call, api, context)` for `start_team_lead`, `board_post`, or `steer_team_lead`:
1. Check `await api.memo<ApprovalMemo>("approval", context)`. If `decided?.decision === "allow"`, return `undefined` (proceed). If `decided?.decision === "deny"`, return `{ block: DENIED_TEXT }`.
2. Evaluate grant or steer gate. On `ALLOW`, write `api.memo("approval", { actionHash, decided: { decision: "allow", by: "engineer", at: now() } }, context)` and return `undefined`.
3. On `ASK` (`HeldStart`, `HeldPost`, or `steer_team_lead` `ASK`), check `await api.readSignal(approvalSignalKey(actionHash), context)`. If a press signal arrived, persist it in `api.memo` and return either `undefined` or `{ block }`.
4. Otherwise, open the attention item once (guarded by `memo.itemOpened` or transactional doc check) and return `{ sleep: { signals: [approvalSignalKey(actionHash)] } }`.

Because Durable re-runs `beforeTool` whenever a signal arrives or after a `SIGKILL` restart (`gatedCall`), `api.memo` guarantees that an already-opened item or already-granted press never opens twice or starts twice.

## Slice Decomposition

1. **Slice 1** wires `HarnessOptions.onWake` into `keep_awake` and converts `process_exit`, `board_wake`, and `provider_recovery` from `setTimeout` + manual doc re-arming into `defineTask` phase machines with `runtime.sleepUntil`.
2. **Slice 2** converts `digest_runner`, `silent_watch`, `report_delivery`, and `keep_awake` into `tx.createTask(..., { background: true })` loops and replaces the 250ms `telegram_outbox` `setInterval` with `harness.observeCommits`.
3. **Slice 3** moves `HeldStart`, `HeldPost`, and `steer_team_lead` approval parks into `hook(ToolTask, { beforeTool })` with `api.memo` and signal wakeup, removing duplicate holding logic from `execute()`.

## Test Plan

| Slice | Test files | What they assert |
|---|---|---|
| 1 | `provider_recovery/provider_recovery.test.ts`, `board_wake/board_wake.test.ts`, `attention_notification/process_exit.test.ts`, `keep_awake/keep_awake_wake.test.ts` | Zero `setTimeout` in production modules. `SIGKILL` mid-`sleepUntil` resumes at exact `dueAt` with zero duplicate fires. `onWake` keeps beat alive only for active work |
| 2 | `stop_delivery/digest_runner.test.ts`, `attention_notification/silent_watch.test.ts`, `day_report/report_delivery.test.ts`, `telegram_delivery/telegram_outbox.test.ts` | Zero `setInterval` in production modules. Background tasks survive restart and stop cleanly on close. `telegram_outbox` delivers immediately on commit with zero polling ticks |
| 3 | `team_lead_oversight/approval_hooks.test.ts`, `goal_delivery/held_start.test.ts`, `orchestrator_board/post_scene.test.ts`, `steer_delivery/steer_wake.test.ts` | `beforeTool` parks on `ASK`. Allow signals once and Deny blocks cleanly. `SIGKILL` while parked or between press and execution produces zero double starts, posts, or steers. Epic E1 `engineerGrant` tests stay green |

## Risks & Open Questions

- `ToolTask` re-invokes `beforeTool` on every registry reload as well as on signal arrival. All side effects inside `beforeTool` must be idempotent through `api.memo` or transactional document creation.
- Existing stores created before Slice 1 may hold legacy `Recoveries`, `WakeOutbox`, or `HeldStarts` documents. Startup adoption must drain or adopt legacy records once so in-flight waits are not dropped during rollout.
- Long-running `DayReportDeliveryTask` and `KeepAwakeTask` sleep deadlines must be excluded from `mustStayAwake` active-work checks so an idle studio still stops itself on schedule.
