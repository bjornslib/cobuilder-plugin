# Rubric: Slice 8 — Chord host and remote contracts

Feature: durable-native-leverage
Epic: durable-native-leverage/D3
Slice goal: `@earendil-works/chord` runs in the host over `webSocketLink` with `remote()` and `local()` contracts, `self.derive(...)` projections from Durable watches, and `Principal` token admission.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`

All paths start at `priority-dev/hosts/durable/`.

## Criteria

### C1 — Chord contracts and host mounted over `webSocketLink` [CRITICAL]
**Must be true:** `engineer_channels/chord_contracts.ts` declares `remote()` contracts for workspace and conversation streams plus `local()` client state, and `engineer_channels/chord_host.ts` mounts a `@earendil-works/chord` host over `webSocketLink` on `web_gateway.ts`.
**Evidence to check:**
- Inspect `chord_contracts.ts` and `chord_host.ts` for `remote()`, `local()`, `createHost`, `self.derive`, and `webSocketLink`.
- Run `chord_contracts.test.ts` and `chord_host.test.ts`.
**Scoring:**
- 1.0 — contracts, `self.derive` projections, and `webSocketLink` server/client round-trip pass
- 0.5 — contracts defined, but `self.derive` still falls back to manual polling
- 0.0 — Chord runtime is not mounted or contracts fail

### C2 — `Principal` admission enforces host authentication [CRITICAL]
**Must be true:** Chord admission inspects the caller's `Principal` credentials against the host page token (`bearerMatches`), rejecting unauthorized WebSocket links and admitting valid ones without exposing unredacted secrets.
**Evidence to check:**
- Run `chord_host.test.ts` cases for missing token, wrong token, and valid token.
**Scoring:**
- 1.0 — unauthorized principals are rejected and valid principals receive redacted state
- 0.0 — unauthenticated clients can subscribe to or invoke Chord methods

### C3 — Idempotent press action through Chord remote method
**Must be true:** Invoking `pressItem` via the Chord `HostWorkspaceContract` invokes `pressItem` once per `actionHash` and updates subscribed clients via `self.derive` immediately.
**Evidence to check:**
- Run a Chord client method test calling `pressItem` twice for the same `actionHash`.
**Scoring:**
- 1.0 — first call executes press, second call causes no duplicate start/post, and replicas update
- 0.0 — duplicate execution occurs or state fails to update

## Regression check

- Existing HTTP API routes and SSE `/api/events` stay intact.
- Browser client `page_view.js` connects cleanly over `webSocketLink` when WebSocket is available.

## Out of scope — do not penalise

- Telegram and CLI co-steering via `whenBusy: "steer"` (Slice 9)
- `section(...)` and `wrapTool(...)` refactors (Slice 10)
