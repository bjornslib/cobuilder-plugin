# Rubric: Slice 2 — Durable recurring tasks and event-driven outbox

Feature: durable-native-leverage
Epic: durable-native-leverage/D1
Slice goal: `digest_runner`, `silent_watch`, `report_delivery`, and `keep_awake` run as `tx.createTask(..., { background: true })` phase loops, and `telegram_outbox` wakes via `harness.observeCommits` with zero 250ms `setInterval` polling.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`

All paths start at `priority-dev/hosts/durable/`.

## Criteria

### C1 — Recurring loops run as `{ background: true }` Durable tasks [CRITICAL]
**Must be true:** `stop_delivery/digest_runner.ts`, `attention_notification/silent_watch.ts`, `day_report/report_delivery.ts`, and `keep_awake/keep_awake.ts` schedule recurring passes via `tx.createTask(..., { background: true })` and `runtime.sleepUntil` with zero `setInterval` calls in production code.
**Evidence to check:**
- Inspect all four modules for `createTask` with `{ background: true }`, `sleepUntil`, and zero `setInterval`.
- Run tests verifying recurring execution, host close cleanup, and `SIGKILL` restart continuity for `report_delivery` and `silent_watch`.
**Scoring:**
- 1.0 — all four modules use background Durable tasks and pass restart and close tests
- 0.5 — background tasks work, but one module retains `setInterval` fallback
- 0.0 — any module still relies on `setInterval` or fails restart tests

### C2 — `telegram_outbox` replaces 250ms `setInterval` polling with `observeCommits` [CRITICAL]
**Must be true:** `telegram_delivery/telegram_outbox.ts` removes `setInterval(poke, POLL_MS)` and triggers `poke()` immediately on `harness.observeCommits`, stopping cleanly on `harness.subscribeClose`.
**Evidence to check:**
- Inspect `telegram_outbox.ts` to verify `setInterval` is absent and `observeCommits` + `subscribeClose` are registered.
- Run `telegram_outbox.test.ts` and `telegram_outbox_all_jobs.test.ts` to confirm immediate delivery on commit without polling delays.
**Scoring:**
- 1.0 — zero `setInterval` in `telegram_outbox.ts` and commit-driven delivery tests pass
- 0.5 — `observeCommits` is wired, but a backup `setInterval` remains
- 0.0 — 250ms polling remains or messages fail to deliver on commit

### C3 — Background maintenance tasks do not prevent studio idle sleep
**Must be true:** Infinite periodic background tasks (`KeepAwakeTask`, `DayReportDeliveryTask`, `SilentWatchTask`, `DigestWatchTask`) do not cause `mustStayAwake` to write the beat file when no active turn, waiting lead, or open attention item exists.
**Evidence to check:**
- Run `keep_awake` tests with active background tasks and zero open orchestration work.
**Scoring:**
- 1.0 — idle host stops writing `beatFile` on schedule while background tasks remain registered
- 0.0 — background tasks keep the studio awake indefinitely

## Regression check

- All existing tests in `priority-dev-durable-host` pass, including `report_delivery`, `digest_wiring`, and `silent_watch` suites.
- `day_report` never sends twice for the same date across host restarts.

## Out of scope — do not penalise

- `beforeTool` approval gates (Slice 3)
- Replacing `waiting_work_report.ts` SQLite reads (Slice 4)
