# Epic Technical Solution Design: E2, engineer asks

Feature: openrig-borrowings
Epic ID: openrig-borrowings/E2

## Scope and Intent

Each question to the engineer is one attention item. The item stays open until it
closes with one stated reason. The host keeps a closed record of it.

The host already opens items for a blocked steer, a held Board post, and a held
Board steer of a waiting team lead. Board slice 36 makes a press start a stopped
team lead. Slice 2 adds the grant item and its `/allow` press on Telegram. This
epic adds no orchestrator tool, no item choices, and no Telegram press for another
kind.

Board E8 adds `raise_blocker`, and the orchestrator gets the blocker by default.
When it needs you, it answers with `Escalate:`. That answer opens a question item
for the team lead that raised the blocker. Your answer reaches the orchestrator,
which replies on the thread. The reply wakes a team lead that runs. It does not
start a stopped one. The orchestrator then gets one message, and its steer starts
that team lead (slice 8).

## Files Touched

All paths start at `priority-dev/hosts/durable/`.

| Path | Change | Slice |
|---|---|---|
| `attention_notification/attention_item.ts` | All five kinds, a number for each item | 15 |
| `attention_notification/open_ask.ts`, `escalation_watch.ts` (new) | Question items from `Escalate:` answers | 15 |
| `attention_notification/closed_item.ts` (new) | Claim, close, list | 15, 16 |
| `attention_notification/later_facts.ts` (new) | Close on a sent steer, a stop, or a dismissal | 16, 17 |
| `engineer_channels/engineer_press.ts`, `orchestrator_board/press_held_post.ts`, `waiting_lead/held_steer.ts` | Each close writes a record | 16 |
| `keep_awake/` (board slice 37) | An open question or grant item counts as a wait | 15 |
| `engineer_channels/web_gateway.ts` | `itemNumber`, `GET /api/items/closed` | 15, 16 |
| `engineer_channels/telegram_channel.ts`, `telegram_gateway.ts`, `telegram_delivery/telegram_outbox.ts` | Item text by kind, and `#N` answers from a typed message | 15 |
| `web_page/digest_pane.js`, `closed_items.js` (new), `page_view.js` | Cards by kind, closed list | 15, 16 |
| `stop_delivery/team_lead_route.ts`, `rpc_team_lead_route.ts` | Exit signal | 17 |

## Types & Signatures

```ts
export type ClosingReason = "allowed" | "denied" | "answered" | "withdrawn" | "overtaken" | "team lead ended";
export type ClosedItem = { item: AttentionItem; reason: ClosingReason; by: "engineer" | "host"; closedAt: number; answer: string };
export function openAsk(ask: { kind: "question" | "process-exit"; childId?: string; source: string;
  text: string; reason: string; label?: "Silent stop" }, deps): Promise<AttentionItem | null>;
export function isEscalation(text: string): boolean; // starts with "Escalate:" after spaces
export function closeItem(harness: Harness, actionHash: string, c: Omit<ClosedItem, "item">): Promise<ClosedItem | null>;
export function listClosedItems(storeFile: string): ClosedItem[];
onExit?(handler: (exit: { childId: string }) => void | Promise<void>): void;
```

**Question items.** The watch scans after each commit from a saved cursor. The
source of a question is its entry id. The team lead comes from the input that the
answer replies to: a stop, or the post of a blocker. A steer whose text is an
escalation sends nothing and opens a question item.

**Answers.** The page sends the item number and the text that the page builds
today, with the item text made inert. Telegram builds the same form for `#N`. A
forwarded or bot message answers no item.

**Who closes, and why.**

| Fact | Items | Reason | By |
|---|---|---|---|
| Allow press that did its act | gate, board-post, grant | `allowed` | engineer |
| Deny or Dismiss | gate, board-post, grant, question | `denied` | engineer |
| Deny of a gate item whose Reading is old | gate | `overtaken` | engineer |
| The board refuses an allowed post | board-post | `withdrawn` | host |
| A steer of the orchestrator reaches that team lead | gate | `overtaken` | host |
| Your answer | question, process-exit | `answered` | engineer |
| A stop or a steer of that team lead | process-exit | `withdrawn` | host |
| Dismiss of a process-exit item | all open items of that team lead | `team lead ended` | engineer |
| A new stop | silent stop only | `overtaken` | host |

`closeItem` writes the record and retires the item in one commit. Items, held
posts, and closed records sit in one store, so a studio stop takes them back
together. A closed item can then be open again.

**Exit.** The route calls the handler only when the current process ends by itself.
A host stop marks the route as closing first, so it calls nothing. A studio stop
from outside can end a team lead before the host. So the host waits 30 seconds
after an exit, and then opens one item when the newest Reading does not say done.

**Sleep rule.** Board slice 37 counts a waiting team lead, from its Reading. It
reads no attention item. Slice 15 also gives the time of the newest open question
or grant item as `newestWaitSince`, so such an item holds the studio awake for up
to 8 hours. It can cost money.

## Slice Decomposition

1. **Slice 15**: question items, the watch, answers on the page and Telegram. It
   needs board slices 28 and 29 for the blocker case, and board slice 37 for the
   sleep rule.
2. **Slice 16**: closed records and reasons for each kind, and the closed list.
3. **Slice 17**: the exit signal and its item. It needs slice 8.

## Test Plan

| Slice | Test files | What they assert |
|---|---|---|
| 15 | `escalation_watch.test.ts`, `open_ask.test.ts`, `item_answer.test.ts`, `telegram_item_answer.test.ts` | One item for each escalation, also after a restart. A blocker escalation names its team lead. No steer. No grant from item text. An open item keeps the studio awake |
| 16 | `closed_item.test.ts`, `later_facts.test.ts`, `web_gateway_closed.test.ts`, `web_page/closed_items.test.ts` | One record and one reason for each kind. Two presses give one |
| 17 | `rpc_team_lead_route_exit.test.ts`, `oversight_host_exit.test.ts` | A killed process gives one item. A deliberate close gives none. A host stop inside the wait gives none |

Two live runs on the studio follow. For slice 15, a real escalation reaches the page
and real Telegram, and a `#N` answer closes it. For slice 17, a killed team lead
gives one item, and a studio stop gives none. The records are `slice-15-record.md`
and `slice-17-record.md` in `docs/plans/openrig-borrowings/live/`.

## Risks & Open Questions

- The policy file allows an orchestrator reply today, so an `Escalate:` text could
  reach the team lead. The steer tool check stops it.
- A model that writes words before `Escalate:` opens no item.
- An answered item gives the orchestrator the item text made inert. Its `secret`
  words read with a space.
- A crash between the item commit and the send leaves an item with no Telegram
  message.
- A host that stops with `SIGKILL` sees no exit, so no process-exit item opens.
- A studio stop can lose an answer that Telegram already counts as read.
