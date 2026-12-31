# Epic Technical Solution Design: C3 - One page

Feature: chief-orchestrator
Epic ID: chief-orchestrator/C3

**Other program.** After this epic, go to `ensemble-shapes` slice 15 (S5), which shows the
shape of each ensemble on this page (ADR-0067).

## Scope and Intent

The page opens on the chief and reaches every orchestrator. One decide list holds
each item. Each answer goes to the owner of the item, except an answer to an
Engineer question (slice 25). Telegram carries every orchestrator.

Code builds each list from records. No model writes an entry, and no entry holds
an option that a model wrote.

The page runs on the studio and listens on a Unix socket (board
slice 38). You open it with the one command of board slice 38. It loses its link
when the studio stops.

It depends on C1, and slice 14 depends on C2.

## Files Touched

All paths start at `priority-dev/hosts/durable/`.

| Path | Change | Slice |
|---|---|---|
| `engineer_channels/web_page_state.ts`, `web_gateway.ts`, `web_channel.ts`, `engineer_input.ts` | State for one orchestrator, `orchestratorId` on an answer | 11 |
| `conversation_view/` | One view for each orchestrator and team lead | 11 |
| `engineer_channels/web_page/page_view.js`, `chat_pane.js`, `conversation_pane.js`, `index.html`, `page_style.css` | Selection in the orchestrator list, and the composer | 11 |
| `chief_inbox/inbox_entries.ts`, `inbox_route.ts` | New: `decide` and `handled` | 12 |
| `engineer_channels/web_page/inbox_pane.js` | New: replaces the item part of `digest_pane.js` | 12 |
| `telegram_delivery/telegram_outbox.ts`, `engineer_message.ts`, `telegram_delivery_record.ts`, `telegram_job_chat.ts` | A cursor for each conversation, and the name | 13 |
| `engineer_channels/telegram_gateway.ts` | The name on each direct answer | 13 |
| `board_view/board_view.ts`, `engineer_channels/web_page/board_pane.js` | A board for each orchestrator | 14 |
| `conversation_view/` | Group the own session of `openrig-borrowings` slice 25 under its owner | 14 |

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
  not know. With `childId` or `itemNumber`, the owner of that record decides.
- One route serves each item answer, from the page and from `#N` on Telegram. The
  answer to an Engineer question goes to the team lead as typed, and its owner
  gets one note. Every other item answer goes to the owner.
- An entry key is the record id: `item:<actionHash>`, `card:<cardId>`,
  `closed:<number>`.
- The order in `decide` is level N0, N1, N2, then the oldest first.
- A Telegram text of yours with no `#N` goes to the chief. Each message to you
  starts with `[<name>]`, also `[chief]`. The first part of a long message carries
  it. Tests that pin the text of a chief message change with slice 13.
- The delivery record starts a store after its old entries. A conversation that
  the host made later starts at 0, so its first message goes.

## Slice Decomposition

1. **Slice 11** shows each conversation and sends your message to the chosen one.
2. **Slice 12** builds the inbox route and the decide and handled lists. A start
   card is a `decide` entry. Item kinds and closed records come from
   `openrig-borrowings` slices 20 and 21.
3. **Slice 13** reads every orchestrator conversation in the Telegram outbox.
4. **Slice 14** shows each board and each own session.

## Test Plan

| Slice | Test files | What they assert |
|---|---|---|
| 11 | `engineer_channels/web_gateway.test.ts`, `web_page/page_view.test.ts` | The chosen conversation, an unknown id, markup shown as text |
| 12 | `chief_inbox/*.test.ts`, `web_page/inbox_pane.test.ts`, `engineer_channels/engineer_press.test.ts` | Order, owner of each press and answer, no decision in another list |
| 13 | `engineer_channels/telegram_gateway.test.ts`, a live run | The first message of a new conversation, each name, a restart, the right chat |
| 14 | `board_view/board_view.test.ts`, `conversation_view/conversation_route.test.ts` | Each family, redaction, no read mark moves |

A browser check of slices 11, 12, and 14 uses a fake host.

## Risks & Open Questions

- Each poll now reads more than one conversation. Slice 11 records the time of a
  poll with five orchestrators.
- `openrig-borrowings` slices 20 to 23 change the same page panes. Read them again
  before slice 12.
- A studio stop can lose the last writes. A Telegram message can then go twice.
- Telegram keeps an update for 24 hours at most. A studio that stays stopped
  longer loses the messages that you sent to it. You accepted this.
