# Rubric: Slice 1 — Durable wakeup, `onWake`, and one-shot timers

Feature: durable-native-leverage
Epic: durable-native-leverage/D1
Slice goal: `HarnessOptions.onWake` drives `keep_awake`, and `process_exit`, `board_wake`, and `provider_recovery` run as `defineTask` phase machines with `runtime.sleepUntil`, surviving `SIGKILL` mid-sleep with zero duplicate fires and zero raw `setTimeout` schedulers.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`

All paths start at `priority-dev/hosts/durable/`.

## Criteria

### C1 — One-shot schedulers use `defineTask` and `runtime.sleepUntil` [CRITICAL]
**Must be true:** `attention_notification/process_exit.ts`, `board_wake/board_wake.ts`, and `provider_recovery/provider_recovery.ts` define `defineTask` tasks using `runtime.sleepUntil` with zero `setTimeout` calls in production timer code.
**Evidence to check:**
- Inspect `process_exit.ts`, `board_wake.ts`, and `provider_recovery.ts` for `defineTask`, `sleepUntil`, and absence of `setTimeout`.
- Run `npm test --workspace=priority-dev-durable-host` and verify all tests in `process_exit.test.ts`, `board_wake.test.ts`, and `provider_recovery.test.ts` pass.
**Scoring:**
- 1.0 — all three modules use `defineTask` and `sleepUntil` with zero production `setTimeout` schedulers
- 0.5 — all three pass tests, but one still falls back to `setTimeout`
- 0.0 — any of the three still relies on `setTimeout` or tests fail

### C2 — `SIGKILL` mid-sleep resumes at exact due time with zero duplicate fires [CRITICAL]
**Must be true:** Killing the host process with `SIGKILL` while a `process_exit`, `board_wake`, or `provider_recovery` task is sleeping on `sleepUntil` and restarting it fires the pending action once at its stored deadline.
**Evidence to check:**
- Run the child-process `SIGKILL` crash/restart tests for `process_exit`, `board_wake`, and `provider_recovery`.
- Verify that the restarted host opens no duplicate exit item, sends no duplicate wake input, and runs no extra recovery attempt.
**Scoring:**
- 1.0 — `SIGKILL` recovery passes for all three task types with exact single delivery
- 0.5 — recovery passes for one or two task types, or misses an assertion
- 0.0 — a `SIGKILL` test is missing, loses a pending wait, or fires twice

### C3 — `HarnessOptions.onWake` integrates with `keep_awake` [CRITICAL]
**Must be true:** `team_lead_oversight/oversight_host.ts` wires `HarnessOptions.onWake` into `keep_awake`, so active `harness.wake()` deadlines keep the studio beat alive without blocking idle shutdown when no wait is open.
**Evidence to check:**
- Read `oversight_host.ts` and `keep_awake/keep_awake.ts` for `onWake`.
- Run `keep_awake` unit tests covering active wake, expired wait, and idle stop.
**Scoring:**
- 1.0 — `onWake` drives `keep_awake` and all active/idle tests pass
- 0.5 — `onWake` is wired, but idle-stop boundaries lack test coverage
- 0.0 — `onWake` is missing or broken

## Regression check

- All existing tests in `priority-dev-durable-host` and `no_probe_imports.test.ts` pass.
- Legacy `Recoveries` or `WakeOutbox` records do not crash host startup.

## Out of scope — do not penalise

- Converting `setInterval` loops in `digest_runner`, `silent_watch`, `report_delivery`, `keep_awake`, and `telegram_outbox` (Slice 2)
- Converting `beforeTool` approval gates (Slice 3)
