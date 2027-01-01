# Rubric: Slice 5 — Conversation-scoped docs, rewindable forks, and Board decoupling

Feature: durable-native-leverage
Epic: durable-native-leverage/D2
Slice goal: Per-conversation `defineDoc` stores adopt `scope: "conversation"` with `history: "rewindable"` and `fork: "asOf"` where forks apply, and `team_lead_board/seat.ts` drops the private `howaboua.agents.board.members` document mirror.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`

All paths start at `priority-dev/hosts/durable/`.

## Criteria

### C1 — Private Board doc mirror removed from `seat.ts` [CRITICAL]
**Must be true:** `team_lead_board/seat.ts` contains no `defineDoc` for `howaboua.agents.board.members` (`BoardMembers`) and resolves seat addresses from host-owned `Seats` or public `@howaboua/pi-durable-board` APIs.
**Evidence to check:**
- Search all production files in `priority-dev/hosts/durable/` for `howaboua.agents.board.members` and verify zero matches.
- Run `team_lead_board/seat.test.ts`, `board_view/board_view.test.ts`, and `raise_blocker.test.ts`.
**Scoring:**
- 1.0 — zero references to `howaboua.agents.board.members` and all board seat tests pass
- 0.0 — `BoardMembers` mirror remains or seat resolution breaks

### C2 — Conversation-scoped docs use `scope: "conversation"`, `history: "rewindable"`, `fork: "asOf"` [CRITICAL]
**Must be true:** All 26 custom `defineDoc` / `defineDocFamily` definitions are audited, and conversation-bound cursors and thread state (`WatchCursor`, `EarlierLeads`, `Seats`, `BlockerThreads`, `LeadThreadRecords`, `OwedPostRecords`, `MissingStopRecords`, `Asked`) specify `scope: "conversation"`, `history: "rewindable"`, and `fork: "asOf"`.
**Evidence to check:**
- Inspect `doc_audit.test.ts` and the updated `defineDoc` definitions.
- Run a fork/rewind test showing a forked conversation keeps independent `WatchCursor` and `Seats` state without mutating the parent conversation.
**Scoring:**
- 1.0 — audit covers all custom docs, conversation docs use `rewindable`/`asOf`, and fork isolation test passes
- 0.5 — docs updated, but fork isolation is not verified by test
- 0.0 — conversation docs remain `scope: "session"` or forks corrupt parent state

### C3 — Legacy store backfill works cleanly on startup
**Must be true:** Opening a store created before Slice 5 (containing `scope: "session"` `Seats` without `address` or legacy `WatchCursor`) adopts or backfills cleanly without losing seats or re-escalating old answers.
**Evidence to check:**
- Run a startup adoption test with a pre-Slice-5 store fixture.
**Scoring:**
- 1.0 — pre-Slice-5 fixture adopts cleanly with zero lost seats or duplicate escalations
- 0.0 — startup throws or loses seat addresses

## Regression check

- Global host stores (`TeamLeadRecords`, `AttentionItems`, `ClosedItems`, `DayReports`) continue to serve all host queries accurately.
- `board_view` authors and unread counts stay accurate.

## Out of scope — do not penalise

- `UsageDoc` and `DURABLE_TELEMETRY_SCHEMA` (Slice 6)
- SSE and Chord push streams (Slices 7 and 8)
