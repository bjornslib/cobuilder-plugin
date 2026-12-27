# Epic Technical Solution Design: C3 - One page

Feature: chief-orchestrator
Epic ID: chief-orchestrator/C3

## Scope and Intent

The page opens on the chief and reaches every orchestrator. One decide list holds
each item. Each answer goes to the owner of the item. Telegram carries every
orchestrator.

Code builds each list from records. No model writes an entry, and no entry holds
an option that a model wrote.

It depends on C1, and slice 12 depends on C2.

## Files Touched

All paths start at `priority-dev/hosts/durable/`.

| Path | Change | Slice |
|---|---|---|
| `engineer_channels/web_page_state.ts`, `web_gateway.ts`, `web_channel.ts`, `engineer_input.ts` | State for one orchestrator, `orchestratorId` on an answer | 9 |
| `conversation_view/` | One view for each orchestrator and team lead | 9 |
| `engineer_channels/web_page/page_view.js`, `chat_pane.js`, `conversation_pane.js`, `index.html`, `page_style.css` | The orchestrator list and composer | 9 |
| `chief_inbox/inbox_entries.ts`, `inbox_route.ts` | New: `decide` and `handled` | 10 |
| `engineer_channels/web_page/inbox_pane.js` | New: replaces the item part of `digest_pane.js` | 10 |
| `telegram_delivery/telegram_outbox.ts`, `engineer_message.ts`, `telegram_delivery_record.ts`, `telegram_job_chat.ts` | A cursor for each conversation | 11 |
| `board_view/board_view.ts`, `engineer_channels/web_page/board_pane.js` | A board for each orchestrator | 12 |
| `conversation_view/` | Group the own session of openrig slice 20 under its owner | 12 |

## Types & Signatures

`InboxEntry` is in `03-program-design.md`.

```ts
// chief_inbox/inbox_entries.ts, pure
export function inboxEntries(sources: InboxSources, marks: InboxMarks, now: number): InboxEntry[];

// engineer_channels/web_page_state.ts, added to WebPageState
orchestrators: {
  id: string; name: string; kind: "chief" | "co"; goal: string;
  openItems: number; busy: boolean; closedAs?: ClosedAs;
}[];
selected: string;

// telegram_delivery, added to the delivery record
cursors?: Record<string, number>;
```

- `GET /api/state?orchestrator=<id>` gives the messages of that one. Without the
  value it gives the chief.
- `POST /api/answer` takes `orchestratorId`. The host refuses an id that it does
  not know. With `childId`, the owner of the team lead decides.
- An entry key is the record id: `item:<actionHash>`, `card:<cardId>`,
  `closed:<number>`.
- The order in `decide` is level N0, N1, N2, then the oldest first.
- A Telegram text of yours goes to the chief. Each message to you starts with
  `[<name>]` when it does not come from the chief.

## Slice Decomposition

1. **Slice 9** shows each conversation and sends your message to the chosen one.
2. **Slice 10** builds the inbox route and the decide and handled lists. A start
   card is a `decide` entry.
3. **Slice 11** reads every orchestrator conversation in the Telegram outbox.
4. **Slice 12** shows each board and each own session.

## Test Plan

| Slice | Test files | What they assert |
|---|---|---|
| 9 | `engineer_channels/web_gateway.test.ts`, `web_page/page_view.test.ts` | The chosen conversation, an unknown id, markup shown as text |
| 10 | `chief_inbox/*.test.ts`, `web_page/inbox_pane.test.ts`, `engineer_channels/engineer_press.test.ts` | Order, owner of each press and answer, no decision in another list |
| 11 | `engineer_channels/telegram_gateway.test.ts` | Each message once, after a restart, to the right chat |
| 12 | `board_view/board_view.test.ts`, `conversation_view/conversation_route.test.ts` | Each family, redaction, no read mark moves |

A browser check of slices 9, 10, and 12 uses a fake host.

## Risks & Open Questions

- Each poll now reads more than one conversation. Slice 9 records the time of a
  poll with five orchestrators.
- `openrig-borrowings` slices 15 to 18 change the same page panes. Read them again
  before slice 10.
- A Telegram reply to a co-orchestrator needs an item number. A free text goes to
  the chief.
