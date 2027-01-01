# Rubric: Slice 3 — Crash-safe approval gates via `beforeTool` hooks and `api.memo`

Feature: durable-native-leverage
Epic: durable-native-leverage/D1
Slice goal: `start_team_lead`, `board_post`, and `steer_team_lead` enforce approval gates inside `hook(ToolTask, { beforeTool })` using `sleep: { signals }` and `api.memo`, surviving `SIGKILL` with zero duplicate starts, posts, or steers.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`

All paths start at `priority-dev/hosts/durable/`.

## Criteria

### C1 — Approval gates park via `hook(ToolTask, { beforeTool })` and `api.memo` [CRITICAL]
**Must be true:** `team_lead_oversight/approval_hooks.ts` registers `hook(ToolTask, { beforeTool })` for `start_team_lead`, `board_post`, and `steer_team_lead`. Held calls sleep on a signal key and store their decision and item-opened flag in `api.memo`.
**Evidence to check:**
- Inspect `approval_hooks.ts`, `held_start.ts`, `board_post_tool.ts`, and `steer_tool.ts`.
- Verify Allow signals wake the parked `ToolTask` once, and Deny returns `{ block }`.
**Scoring:**
- 1.0 — all three tools gate via `beforeTool` + `api.memo` + `sleep: { signals }`
- 0.5 — `beforeTool` gates two of the three tools, or misses `api.memo`
- 0.0 — approval gates remain ad-hoc inside `execute()` without `beforeTool`

### C2 — `SIGKILL` mid-park or mid-execution produces zero duplicates [CRITICAL]
**Must be true:** Killing the host with `SIGKILL` while a call is parked at `beforeTool`, or immediately after Allow before tool completion, opens no second attention item and never executes `start_team_lead`, `board_post`, or `steer_team_lead` twice.
**Evidence to check:**
- Run `SIGKILL` crash/restart tests for `HeldStart`, `HeldPost`, and `steer_team_lead` `ASK`.
- Count opened attention items, started team lead processes, Board posts, and steer sends after restart.
**Scoring:**
- 1.0 — `SIGKILL` tests pass for all three gates with count equal to 1 on Allow and 0 on Deny
- 0.5 — passes for two gates, or `SIGKILL` between press and execute is untested
- 0.0 — duplicate item, start, post, or steer occurs after restart

### C3 — Epic E1 `engineerGrant` security invariant holds [CRITICAL]
**Must be true:** A `start_team_lead` call inside a stop turn, Board notice turn, or forwarded Telegram turn still parks for approval or blocks, and Allow grants only the exact named secrets and repo on the item.
**Evidence to check:**
- Run `secret_sharing/engineer_grant.test.ts`, `goal_delivery/held_start.test.ts`, and `engineer_channels/grant_press.test.ts`.
**Scoring:**
- 1.0 — all Epic E1 grant tests pass unchanged
- 0.0 — any unapproved secret or repo leaks through `beforeTool`

## Regression check

- `refused_call_guard.ts` continues to count refused or denied calls accurately.
- `priority-dev/scenarios/peer-thread.json` behavior remains intact in scenario tests.

## Out of scope — do not penalise

- Replacing `waiting_work_report.ts` SQLite reads (Slice 4)
- Moving `defineDoc` scopes to `conversation` (Slice 5)
