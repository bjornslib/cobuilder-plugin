# Epic Technical Solution Design: D3, Live watch and Chord multiplayer

Feature: durable-native-leverage
Epic ID: durable-native-leverage/D3

## Scope and Intent

Currently `engineer_channels/web_page/page_view.js` polls `GET /api/state` on a `setTimeout` loop (`POLL_MS`), forcing `web_gateway.ts` and `web_page_state.ts` to recompute full snapshots and reopen SQLite on every tick. Meanwhile `harness.observeCommits` is used only once (`attention_notification/escalation_watch.ts`), and `@earendil-works/chord@1.8.0` is installed in `package.json` but unused as a runtime.

This epic delivers real-time push and multi-client synchronization in two phases without changing visual UI layout or relaxing Epic E1 security boundaries:
1. **Phase 1 (Slice 7):** Stream incremental updates from Durable's `conversation.watch()` (`ConversationView`) and `harness.observeCommits` over SSE (`GET /api/events`), removing the HTTP polling loop from `page_view.js`.
2. **Phase 2 (Slices 8–9):** Mount a `@earendil-works/chord` host over `webSocketLink` with `remote()` and `local()` contracts, `self.derive(...)` projections, `Principal` authentication, live assistant streaming across Browser, CLI, and Telegram, and `whenBusy: "steer"` mid-run co-steering.

## Files Touched

All paths start at `priority-dev/hosts/durable/`.

| Path | Change | Slice |
|---|---|---|
| `engineer_channels/sse_events.ts` (new) | SSE broadcaster backed by `conversation.watch()` (`ConversationView`) and `harness.observeCommits` | 7 |
| `engineer_channels/web_gateway.ts` | Add `GET /api/events` SSE route with bearer auth and mount WebSocket Chord upgrade handler `/chord` | 7, 8 |
| `engineer_channels/web_page/page_view.js` | Replace `setTimeout(poll)` loop with `EventSource`/fetch SSE stream + reconnect resume, then Chord `webSocketLink` client | 7, 8, 9 |
| `engineer_channels/chord_contracts.ts` (new) | Define `HostWorkspaceContract` (`remote()`), `ConversationStreamContract` (`remote()`), and `ClientViewPreferences` (`local()`) | 8 |
| `engineer_channels/chord_host.ts` (new) | Create Chord host (`createHost`, `webSocketLink`), `self.derive(...)` over Durable watches, `Principal` admission | 8, 9 |
| `conversation_host/host_input.ts`, `engineer_channels/telegram_gateway.ts` | Support `whenBusy: "steer"` co-steering across browser, CLI, and Telegram while preserving `engineerGrant` | 9 |
| `secret_sharing/engineer_grant.ts` | Verify mid-run `whenBusy: "steer"` inputs adhere strictly to starting-message vs. authenticated-engineer grant checks | 9 |

## Types & Signatures

```ts
// Slice 7: SSE push events in engineer_channels/sse_events.ts
export type HostPushEvent =
  | { type: "snapshot"; state: WebPageState; lastEntryId?: EntryId }
  | { type: "conversation_delta"; conversationId: ConversationId; entries: readonly EntryRecord[]; before?: EntryId }
  | { type: "attention_changed"; attention: AttentionItem[] }
  | { type: "usage_updated"; spend: OrchestratorSpend }
  | { type: "team_leads_changed"; teamLeads: WebTeamLead[] };

export function createSseBroadcaster(deps: {
  host: OversightHost;
  stateOf(): Promise<WebPageState>;
  redact: Redact;
}): {
  subscribe(req: IncomingMessage, res: ServerResponse, resumeAfter?: EntryId): Promise<void>;
  close(): Promise<void>;
};

// Slice 8: Chord contracts in engineer_channels/chord_contracts.ts
export type HostPrincipal = Principal & { readonly tokenHash: string; readonly surface: "web" | "cli" | "telegram" };

export const HostWorkspaceContract = remote("priority.host.workspace", {
  version: 1,
  params: {},
  hostAddress: () => "host/workspace",
  state: {
    teamLeads: arr(TeamLeadSummarySchema),
    attention: arr(AttentionItemSchema),
    spend: OrchestratorSpendSchema,
  },
  methods: {
    pressItem: method(obj({ actionHash: str(), decision: union([lit("allow"), lit("deny")]) }), obj({ ok: bool(), reason: opt(str()) })),
    steerRun: method(obj({ content: str(), requestId: str() }), obj({ status: str(), requestId: str() })),
  },
});

export const ConversationStreamContract = remote("priority.conversation.stream", {
  version: 1,
  params: { conversationId: int() },
  hostAddress: ({ conversationId }) => `host/conversation/${conversationId}`,
  state: {
    view: ConversationViewSchema,
  },
});

export const ClientViewPreferences = local("priority.client.preferences", {
  version: 1,
  params: {},
  members: {
    selectedLeadId: union([str(), nul()]),
    activeTab: str(),
  },
});
```

**Phase 1 SSE mechanics.** When a client connects to `GET /api/events?after=<entryId>` (authenticated via `Authorization: Bearer <token>` or query/header matching existing page auth), the broadcaster attaches a `ConversationViews` watch (`conversation.watch(ctx, { from: after })`) and an `observeCommits` listener. Redaction (`host.redact`) runs on every entry and attention payload before serialization. On disconnect, the client reconnects with `after=<lastSeenEntryId>` so no entries are dropped or duplicated.

**Phase 2 Chord runtime & `Principal` auth.** `chord_host.ts` initializes a `@earendil-works/chord` host (`createHost`) and binds WebSocket upgrades on `/chord` via `webSocketLink(limitedSocket(ws))`. Admission verifies the caller's `Principal` credentials against the host page token (`bearerMatches`). Inside the Chord factory, `self.derive(...)` projects Durable `ConversationView` watches, open attention items, and `UsageDoc` spend into reactive state members so every connected browser tab, CLI watcher, and Telegram bridge receives identical incremental patches.

**Live streaming & `whenBusy: "steer"`.** Active assistant tokens and tool calls stream as `ConversationView` updates through both SSE and Chord. When a second browser tab, CLI client, or Telegram user sends an input while a run is active, `steerRun` / `admitHostInput` submits `{ type: "input", content, requestId, whenBusy: "steer", entry: ENGINEER_ENTRY }`. `engineerGrant` continues to permit secret/repo names only from authenticated engineer entries (`typed: true`), blocking any non-engineer or unpressed grant escalation.

## Slice Decomposition

1. **Slice 7** adds `GET /api/events` (SSE) powered by `conversation.watch()` and `observeCommits` and replaces `setTimeout(poll)` in `page_view.js` while keeping all existing tabs identical.
2. **Slice 8** defines Chord `remote()` and `local()` contracts, mounts `chord_host.ts` over `webSocketLink` with `Principal` auth and `self.derive(...)`, and wires the browser client to subscribe via WebSocket.
3. **Slice 9** delivers multi-client live streaming across Browser, CLI, and Telegram and adds `whenBusy: "steer"` mid-run co-steering verified against `engineerGrant`.

## Test Plan

| Slice | Test files | What they assert |
|---|---|---|
| 7 | `engineer_channels/sse_events.test.ts`, `engineer_channels/web_gateway_sse.test.ts` | Connecting to `/api/events` pushes initial snapshot, streams new entries and attention items on commit without `/api/state` polling, redacts vault values, and resumes cleanly from `?after=<entryId>` after disconnect |
| 8 | `engineer_channels/chord_host.test.ts`, `engineer_channels/chord_contracts.test.ts` | Unauthorized `Principal` is rejected. Authorized `webSocketLink` client receives `self.derive` updates for team leads, attention items, and `ConversationView`. `pressItem` method executes once per hash |
| 9 | `engineer_channels/multi_client_steer.test.ts`, `secret_sharing/co_steer_grant.test.ts` | Two browser clients, CLI, and Telegram see live streaming tokens concurrently. Pressing Allow on client A updates client B immediately. `whenBusy: "steer"` interrupts and steers an active run, and non-engineer steer still grants zero secrets |

## Risks & Open Questions

- Browser `EventSource` cannot set custom `Authorization` headers natively. Slice 7 should use `fetch()` streaming with `ReadableStream` (passing the `Authorization: Bearer` header already stored in `sessionStorage`) or short-lived scoped tokens without leaking the page token in URL logs.
- `whenBusy: "steer"` injects an input mid-turn. Tests must confirm that if a turn started from a team lead stop or Board notice, a mid-run engineer steer only grants secrets explicitly named in that engineer steer or waits for a press.
