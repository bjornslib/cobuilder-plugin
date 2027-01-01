# Rubric: Slice 4 — Official Durable read APIs replace SQLite table scraping

Feature: durable-native-leverage
Epic: durable-native-leverage/D2
Slice goal: `waiting_work_report.ts` and all production callers (`oversight_host`, `closed_item`, `report_sources`, `conversation_entries`, `goal_run_log`, `decision_run_log`, `scenario_blockers`) use official Durable read APIs (`snapshot`, `scanDocuments`, `entries()`, `ConversationView`) with zero direct `node:sqlite` queries on Durable tables.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`

All paths start at `priority-dev/hosts/durable/`.

## Criteria

### C1 — Zero direct `node:sqlite` table scraping in production code [CRITICAL]
**Must be true:** No production `.ts` file in `priority-dev/hosts/durable/` imports `node:sqlite` or queries `documents`, `document_revisions`, `conversations`, or `submissions` directly, and none imports `@earendil-works/chord/delta` to replay document patches manually.
**Evidence to check:**
- Run a static search across all production files (`!*.test.ts`, `!test_support/**`) for `node:sqlite`, `DatabaseSync`, `document_revisions`, and `chord/delta`.
- Verify a dedicated automated test enforces this ban.
**Scoring:**
- 1.0 — zero forbidden imports or SQL queries in production files, enforced by an automated test
- 0.5 — production files are clean, but no automated guard test exists
- 0.0 — any production caller still queries Durable SQLite tables directly

### C2 — All six callers and `waiting_work_report` preserve exact read parity [CRITICAL]
**Must be true:** `waiting_work_report.ts`, `oversight_host.ts`, `closed_item.ts`, `report_sources.ts`, `conversation_entries.ts`, `goal_run_log.ts`, `decision_run_log.ts`, and `scenario_blockers.ts` return identical data using `harness.snapshot`, `tx.scanDocuments`, `session.entries()`, and `ConversationView`.
**Evidence to check:**
- Run `waiting_work_report.test.ts`, `closed_item.test.ts`, `report_sources.test.ts`, `conversation_entries.test.ts`, `goal_run_log.test.ts`, and `decision_run_log.test.ts`.
- Verify documents with retired versions and multiple delta revisions return the exact latest value.
**Scoring:**
- 1.0 — all callers migrated and all parity tests pass
- 0.5 — all callers migrated, but multi-revision delta parity is untested
- 0.0 — any caller fails or drops entries/records

### C3 — Read-only store inspection leaves live stores unmodified
**Must be true:** CLI or offline inspection via `waitingWorkReport(storeFile)`, `goalRunLog(storeFile)`, and `runLog(storeFile)` opens the store read-only via official Durable storage/harness APIs without mutating the file or failing on missing files.
**Evidence to check:**
- Run tests asserting nonexistent store files throw without creating a file, and live WAL stores read cleanly without mutation.
**Scoring:**
- 1.0 — read-only inspection verified without creating or mutating files
- 0.0 — inspection creates files, mutates WAL state, or fails under concurrent writes

## Regression check

- `GET /api/state`, `GET /api/items/closed`, and `GET /api/day/<date>` return exact expected JSON.
- `no_probe_imports.test.ts` passes.

## Out of scope — do not penalise

- Moving `defineDoc` scopes from `session` to `conversation` (Slice 5)
- Removing `BoardMembers` from `seat.ts` (Slice 5)
- `UsageDoc` and `DURABLE_TELEMETRY_SCHEMA` (Slice 6)
