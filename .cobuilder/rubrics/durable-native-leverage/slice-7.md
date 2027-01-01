# Rubric: Slice 7 — Push-driven web gateway via `ConversationView` watches and `observeCommits`

Feature: durable-native-leverage
Epic: durable-native-leverage/D3
Slice goal: `web_gateway.ts` streams incremental updates over `GET /api/events` (SSE) backed by `session.watch()` (`ConversationView`) and `harness.observeCommits`, and `page_view.js` removes its `setTimeout(poll)` loop while keeping all existing tabs identical.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`

All paths start at `priority-dev/hosts/durable/`.

## Criteria

### C1 — SSE stream driven by `conversation.watch()` and `harness.observeCommits` [CRITICAL]
**Must be true:** `engineer_channels/sse_events.ts` and `web_gateway.ts` serve `GET /api/events`, authenticated with the host bearer token, pushing initial state and incremental `ConversationView` / attention / spend updates on commit.
**Evidence to check:**
- Inspect `sse_events.ts` for `conversation.watch()` (`ConversationView`) and `harness.observeCommits`.
- Run `sse_events.test.ts` and `web_gateway_sse.test.ts`: verify unauthenticated requests return 401/403, initial event delivers current state, and a new entry or attention item arrives over SSE without polling `GET /api/state`.
**Scoring:**
- 1.0 — SSE uses `watch()` and `observeCommits`, enforces bearer auth, and passes push tests
- 0.5 — SSE works, but re-runs full state snapshots instead of `ConversationView` delta windows
- 0.0 — SSE route missing, unauthenticated, or fails tests

### C2 — `page_view.js` drops `setTimeout(poll)` while preserving existing UI [CRITICAL]
**Must be true:** `engineer_channels/web_page/page_view.js` replaces its repeating `setTimeout(poll, wait)` loop with SSE stream subscription and automatic reconnect, without adding new tabs or changing page layout.
**Evidence to check:**
- Inspect `page_view.js` to confirm `setTimeout(poll` is gone and stream reconnection handles `after=<entryId>` resume.
- Run web page tests verifying DOM state updates for team leads, attention items, and conversation entries.
**Scoring:**
- 1.0 — polling loop removed, SSE reconnect works, and all web page tests pass
- 0.5 — SSE added, but fallback polling timer still runs periodically
- 0.0 — `setTimeout(poll)` loop still drives page refreshes

### C3 — Vault redaction and reconnect continuity [CRITICAL]
**Must be true:** Every SSE payload passes through `host.redact` before serialization, and reconnecting with `?after=<entryId>` (including after a host restart or `SIGKILL`) delivers missed entries without duplicates.
**Evidence to check:**
- Run SSE redaction and reconnect-resume tests with a vault secret in a tool result and entries committed while disconnected.
**Scoring:**
- 1.0 — zero secret leaks and exact missed-entry delivery on reconnect
- 0.0 — unredacted secret leaks or entries are lost/duplicated on reconnect

## Regression check

- `GET /api/state` still responds for compatibility with existing CLI/scenario scripts.
- Existing tabs (`Work`, `Conversations`, `Board`, `Day report`, `Settings`) function identically.

## Out of scope — do not penalise

- Chord `remote()`/`local()` contracts over `webSocketLink` (Slice 8)
- Multi-client `whenBusy: "steer"` co-steering (Slice 9)
