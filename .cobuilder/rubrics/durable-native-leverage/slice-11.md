# Rubric: Slice 11 — Upgrade readiness harness and compatibility suite

Feature: durable-native-leverage
Epic: durable-native-leverage/D4
Slice goal: An automated compatibility suite validates clean and migrated stores across `defineTask` checkpoints, `UsageDoc`, `ConversationView`, public Board APIs, `CodingHarnessAdapter` isolation, and zero SQLite scraping or private Board doc mirrors.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`

All paths start at `priority-dev/hosts/durable/`.

## Criteria

### C1 — Static guard proves zero internal Durable or Board coupling [CRITICAL]
**Must be true:** `team_lead_oversight/upgrade_compat.test.ts` scans all production `.ts` files in `priority-dev/hosts/durable/` and passes only when there are zero `node:sqlite` imports, zero direct SQL queries on `documents`/`document_revisions`/`conversations`/`submissions`, zero `@earendil-works/chord/delta` manual replays, zero `howaboua.agents.board.members` references, and zero raw `setInterval`/`setTimeout` timer schedulers replacing D1 tasks.
**Evidence to check:**
- Read `team_lead_oversight/upgrade_compat.test.ts`.
- Run `cd priority-dev && npm test --workspace=priority-dev-durable-host` and verify the static guard passes cleanly.
**Scoring:**
- 1.0 — automated static guard covers all five forbidden patterns and passes
- 0.5 — static guard covers SQLite and Board mirrors, but misses timer/delta checks
- 0.0 — static guard is missing or any production file violates a ban

### C2 — Pre-upgrade store fixture migration and full runtime verification [CRITICAL]
**Must be true:** `upgrade_compat.test.ts` opens a representative pre-leverage SQLite store fixture (containing legacy `Recoveries`, `Seats`, `WatchCursor`, `HeldStarts`, and `AttentionItems`), starts the upgraded host, verifies clean adoption/migration, runs a full turn with `beforeTool` press, `UsageDoc`, `ConversationView` watch, Chord `webSocketLink`, `section` prompt, and `wrapTool`, and survives `SIGKILL` restart.
**Evidence to check:**
- Inspect fixture setup and assertions in `upgrade_compat.test.ts`.
- Run the full suite and confirm 100% pass rate with zero skipped assertions.
**Scoring:**
- 1.0 — clean store and pre-upgrade fixture both pass end-to-end including `SIGKILL` recovery
- 0.5 — clean store passes end-to-end, but pre-upgrade fixture coverage is partial
- 0.0 — fixture fails to open, drops state, or tests fail

### C3 — `CodingHarnessAdapter` and `no_probe_imports` checks stay green
**Must be true:** `CodingHarnessAdapter` isolation tests (`pi --mode rpc` in `bwrap`), `no_probe_imports.test.ts`, and Epic E1 grant tests all pass in the same workspace run.
**Evidence to check:**
- Inspect full `vitest run` output showing zero skipped or relaxed tests.
**Scoring:**
- 1.0 — entire `priority-dev-durable-host` test suite passes with zero failures
- 0.0 — any test in the workspace fails or is skipped

## Regression check

- Entire `priority-dev-durable-host` suite passes cleanly after final edits.

## Out of scope — do not penalise

- Modifying `package.json` versions of `@earendil-works/pi-durable`, `@earendil-works/chord`, or `@howaboua/pi-durable-board`
- Multi-studio clustering or visual UI redesigns
