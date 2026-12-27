# Epic Technical Solution Design: E2, engineer asks

Feature: openrig-borrowings
Epic ID: openrig-borrowings/E2

## Scope and Intent

Each question to the engineer is one attention item. The item stays open until it
closes with one stated reason. The host keeps a closed record of it.

The board branch already opens items for a blocked steer, a held Board post, and a
held Board steer of a waiting team lead. Slice 2 adds the grant item. This epic
adds no orchestrator tool, no item choices, and no press from Telegram.

## Files Touched

All paths start at `priority-dev/hosts/durable/`.

| Path | Change | Slice |
|---|---|---|
| `attention_notification/attention_item.ts` | All five kinds, a number for each item | 15 |
| `attention_notification/open_ask.ts`, `escalation_watch.ts` (new) | Question items from `Escalate:` answers | 15 |
| `attention_notification/closed_item.ts` (new) | Claim, close, list | 15, 16 |
| `attention_notification/later_facts.ts` (new) | Close on a sent steer, a stop, or a dismissal | 16, 17 |
| `engineer_channels/engineer_press.ts`, `orchestrator_board/press_held_post.ts`, `waiting_lead/held_steer.ts` | Each close writes a record | 16 |
| `engineer_channels/web_gateway.ts` | `itemNumber`, `GET /api/items/closed` | 15, 16 |
| `engineer_channels/telegram_channel.ts`, `telegram_gateway.ts` | `#N` answers from a typed message | 15 |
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
source of a question is its entry id. A steer whose text is an escalation sends
nothing and opens a question item.

**Answers.** The page sends the item number and the text that the board branch
builds, with the item text made inert. Telegram builds the same form for `#N`. A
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

`closeItem` writes the record and retires the item in one commit.

**Exit.** The route calls the handler only when the current process ends by itself.
The host opens one item when the newest Reading does not say done.

## Slice Decomposition

1. **Slice 15**: question items, the watch, answers on the page and Telegram.
2. **Slice 16**: closed records and reasons for each kind, and the closed list.
3. **Slice 17**: the exit signal and its item.

Board slice 37 reads open items in its sleep rule. Slices 15 and 16 check that a
new kind counts as waiting work.

## Test Plan

| Slice | Test files | What they assert |
|---|---|---|
| 15 | `escalation_watch.test.ts`, `open_ask.test.ts`, `item_answer.test.ts`, `telegram_item_answer.test.ts` | One item for each escalation, also after a restart. No steer. No grant from item text |
| 16 | `closed_item.test.ts`, `later_facts.test.ts`, `web_gateway_closed.test.ts`, `web_page/closed_items.test.ts` | One record and one reason for each kind. Two presses give one |
| 17 | `rpc_team_lead_route_exit.test.ts`, `oversight_host_exit.test.ts` | A killed process gives one item. A deliberate close gives none |

## Risks & Open Questions

- The policy file allows an orchestrator reply today, so an `Escalate:` text could
  reach the team lead. The steer tool check stops it.
- A model that writes words before `Escalate:` opens no item.
- An answered item gives the orchestrator the item text made inert. Its `secret`
  words read with a space.
- A crash between the item commit and the send leaves an item with no Telegram
  message.
- A host that stops with `SIGKILL` sees no exit, so no process-exit item opens.
