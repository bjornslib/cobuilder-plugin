# Epic Technical Solution Design: E5, engineer asks

Feature: openrig-borrowings
Epic ID: openrig-borrowings/E5

## Scope and Intent

Each question to the engineer is one attention item. The item stays open until it
closes with one stated reason. The host keeps a closed record of it.

The host already opens items for a blocked steer, a held Board post, and a held
Board steer of a waiting team lead. Board slice 36 makes a press start a stopped
team lead. Slice 7 adds the grant item and its `/allow` press on Telegram. This
epic adds no orchestrator tool, no item choices, and no Telegram press for another
kind.

Board E8 adds `raise_blocker`, and the orchestrator gets the blocker by default.
When it needs you, it answers with `Escalate:`. That answer opens a question item
for the team lead that raised the blocker. Your answer reaches the orchestrator,
which replies on the thread. The reply wakes a team lead that runs. It does not
start a stopped one. The orchestrator then gets one message, and its steer starts
that team lead (slice 13).

## Files Touched

All paths start at `priority-dev/hosts/durable/`.

| Path | Change | Slice |
|---|---|---|
| `attention_notification/attention_item.ts` | All five kinds, a number for each item | 20 |
| `attention_notification/open_ask.ts`, `escalation_watch.ts` (new) | Question items from `Escalate:` answers | 20 |
| `attention_notification/closed_item.ts` (new) | Claim, close, list | 20, 21 |
| `attention_notification/later_facts.ts` (new) | Close on a sent steer, a stop, or a dismissal | 21, 22 |
| `engineer_channels/engineer_press.ts`, `engineer_channels/web_page/digest_pane.js` | The press and the card go by `kind`. Today an item with no `childId` counts as a held post | 20 |
| `engineer_channels/engineer_press.ts`, `orchestrator_board/press_held_post.ts`, `press_task.ts`, `board_post_tool.ts`, `waiting_lead/held_steer.ts`, `waiting_state.ts` | Each close writes a record, also the closes that exist today | 21 |
| `engineer_channels/web_gateway.ts` | `itemNumber`, `GET /api/items/closed` | 20, 21 |
| `engineer_channels/telegram_channel.ts`, `telegram_gateway.ts`, `telegram_delivery/telegram_outbox.ts` | Item text by kind, and `#N` answers from a typed message | 20 |
| `engineer_channels/web_page/digest_pane.js`, `closed_items.js` (new), `page_view.js` | Cards by kind, closed list | 20, 21 |
| `stop_delivery/team_lead_route.ts`, `rpc_team_lead_route.ts` | Exit signal | 22 |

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
| The first stop after a steer reached that team lead | held Board steer | `overtaken` | host |
| The gate allows the same post in a later call | board-post | `allowed` | host |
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

**Sleep rule.** Board slice 37 counts a waiting team lead, and each open item with a
time, of any kind. So a question or a grant item holds the studio awake for up to 8
hours with no new code. It can cost money.

## Slice Decomposition

1. **Slice 20**: question items, the watch, answers on the page and Telegram. It
   needs board slices 28 and 29 for the blocker case, and board slice 37 for the
   sleep rule.
2. **Slice 21**: closed records and reasons for each kind, and the closed list.
3. **Slice 22**: the exit signal and its item. It needs slice 13.

## Test Plan

| Slice | Test files | What they assert |
|---|---|---|
| 20 | `escalation_watch.test.ts`, `open_ask.test.ts`, `item_answer.test.ts`, `telegram_item_answer.test.ts` | One item for each escalation, also after a restart. A blocker escalation names its team lead. No steer. No grant from item text. An open item keeps the studio awake |
| 21 | `closed_item.test.ts`, `later_facts.test.ts`, `web_gateway_closed.test.ts`, `engineer_channels/web_page/closed_items.test.ts` | One record and one reason for each kind. Two presses give one |
| 22 | `rpc_team_lead_route_exit.test.ts`, `oversight_host_exit.test.ts` | A killed process gives one item. A deliberate close gives none. A host stop inside the wait gives none |

Two live runs on the studio follow. For slice 20, a real escalation reaches the page
and real Telegram, and a `#N` answer closes it. For slice 22, a killed team lead
gives one item, and a studio stop gives none. The records are `slice-20-record.md`
and `slice-22-record.md` in `docs/plans/openrig-borrowings/live/`.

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
