# Epic Technical Solution Design: E2, engineer asks

Feature: openrig-borrowings-phase-2
Epic ID: E2

## Scope and Intent

Each question to the engineer is one attention item. The item stays open until it
closes with one stated reason. The host keeps a closed record of it.

- Slice 4 opens an item for an `Escalate:` answer and takes the answer.
- Slice 5 adds the closing reasons, the closed records, and the closed list.
- Slice 6 opens an item when a team lead process ends with work open.

The epic adds no orchestrator tool, no item choices, and no press from Telegram.
The agent board of ADR-0056 does not exist, so no `board-post` item exists. E2
needs the E1 team lead state (`docs/plans/openrig-borrowings`, slice 2).

## Files Touched

All paths start at `priority-dev/hosts/durable/`.

| File | Change | Slice |
|---|---|---|
| `attention_notification/attention_item.ts` | Item `kind`, optional gate fields, a number for each item | 4 |
| `attention_notification/open_ask.ts` (new) | Opens a `question` or `process-exit` item | 4, 6 |
| `attention_notification/escalation_watch.ts` (new) | Finds `Escalate:` answers from a saved cursor | 4 |
| `attention_notification/closed_item.ts` (new) | Claim, close with a reason, list closed records | 4, 5 |
| `attention_notification/later_facts.ts` (new) | Closes items on a sent steer, a stop, or a dismissal | 5, 6 |
| `team_lead_oversight/oversight_host.ts` | Watch, held `Escalate:` steer, exit handler, instructions line | 4, 5, 6 |
| `engineer_channels/engineer_press.ts` | Allow for gate items only, `answerItem`, reasons | 4, 5, 6 |
| `engineer_channels/web_channel.ts`, `web_gateway.ts` | `itemNumber` on an answer, a known `childId` only, `GET /api/items/closed` | 4, 5 |
| `engineer_channels/web_page_state.ts` | Item type by kind | 4 |
| `engineer_channels/web_page/digest_pane.js`, `page_view.js` | Cards by kind, no quoted text, items with no team lead | 4, 6 |
| `engineer_channels/web_page/closed_items.js` (new), `index.html`, `page_style.css` | The closed list | 5 |
| `engineer_channels/telegram_channel.ts`, `telegram_gateway.ts`, `web_page_host.ts` | `#N` answers, no forwarded message, store file for the gateway | 4 |
| `test_support/web_page_preview.ts` (from E7) | A scene with open and closed items | 4, 5, 6 |
| `telegram_delivery/telegram_outbox.ts`, `engineer_message.ts` | Item text by kind, no second send of an `Escalate:` answer | 4 |
| `conversation_view/conversation_entries.ts` | Attention entries for items with no verdict | 4 |
| `stop_delivery/team_lead_route.ts`, `rpc_team_lead_route.ts` | A new exit port | 6 |
| `team_lead_state/team_lead_state.ts` (from E1) | `closedAs` | 6 |

Tests sit beside each file. Shared fakes go in `test_support/`.

## Types & Signatures

```ts
// attention_notification/attention_item.ts
export type ItemKind = "gate" | "question" | "process-exit";
export type AttentionItem = {
	childId: string;            // "" when no team lead applies
	level: AttentionLevel;
	kind?: ItemKind;            // absent reads as "gate"
	verdict?: "ASK" | "DENY";   // gate only
	ruleId?: string;            // gate only
	actionHash: string;         // the item key for every kind
	readingHash: string;        // "" when none
	text?: string; reason?: string; number?: number; time?: number;
	label?: "Silent stop";      // slice 13, on a question item only
};

// attention_notification/open_ask.ts
export type Ask = { kind: "question" | "process-exit"; childId: string; source: string; text: string; reason: string; label?: "Silent stop" };
export function openAsk(ask: Ask, deps: AttentionDeps & { now(): number }): Promise<AttentionItem | null>;
export function isEscalation(text: string): boolean; // trimStart().startsWith("Escalate:")

// attention_notification/escalation_watch.ts
export function watchEscalations(d: {
	harness: Harness; orchestratorId: string;
	open(found: { entryId: number; childId: string; text: string }): Promise<void>;
}): { scan(): Promise<void> };

// attention_notification/closed_item.ts
export type ClosingReason = "allowed" | "denied" | "answered" | "withdrawn" | "overtaken" | "team lead ended";
export type ClosedItem = { item: AttentionItem; reason: ClosingReason; by: "engineer" | "host"; closedAt: number; answer: string };
export function claimItem(harness: Harness, actionHash: string): (() => void) | null;
export function closeItem(harness: Harness, actionHash: string, c: Omit<ClosedItem, "item">): Promise<ClosedItem | null>;
export function listClosedItems(storeFile: string): ClosedItem[]; // newest first

// engineer_channels/engineer_press.ts
export function pressItem(host, actionHash, decision): Promise<PressOutcome>; // signature as today
export function answerItem(host: OversightHost, itemNumber: number, a: { text: string; requestId: string }): Promise<"answered" | "unknown">;

// stop_delivery/team_lead_route.ts
onExit?(handler: (exit: { childId: string }) => void | Promise<void>): void;

// team_lead_state/team_lead_state.ts
closedAs?: "team lead ended";
```

The kind `priority.closed_item` is a document family keyed by the item number.
`closeItem` writes the record and retires the item in one commit. The kind
`priority.escalation_cursor` holds the last entry that the watch read.

**Question items.** `openAsk` keys a question by the team lead and its source. The
source of an answer is its entry id, so a later repeat opens a new item. The
item takes its `childId` from the input of the turn (`inputMessage`). The level
comes from `attentionLevel` of the newest Reading.

**Escalation watch.** The watch scans after each commit (`harness.observeCommits`,
deferred with `setImmediate`) and once at host open. It writes only when it read a
new entry. A store with no cursor starts at the newest entry.

**Escalate as a steer.** `steer_team_lead` with a text that `isEscalation` accepts
sends nothing. It opens a question item and returns a result that says so. The
gate is not asked.

**Grant guard.** The grant and `Check:` readers trust engineer inputs, so no model
text, team lead text, or file text may sit inside one.

- The page posts `{ text, requestId, itemNumber }` for an item answer. It posts no
  item text and no `childId`.
- The host builds the input: the web or Telegram intro, then
  `About attention item #N, a <kind> item about team lead <id>: <words>`. The kind
  and the id come from code. With no team lead that the host started, the part
  about the team lead is absent.
- The `childId` of a gate item can be model text, because `steer_team_lead` takes
  any `childId`. So the host never copies an item `childId` that it did not start.
- A chat message can name a team lead. The gateway drops a `childId` that the host
  did not start.
- The host input of a press never starts with the web or Telegram intro.
- An Allow on a question or a process-exit item sends nothing.
- `openAsk` sets `childId` to `""` when the host did not start that team lead.

**Who closes, and why.**

| Fact | Items | Reason | By |
|---|---|---|---|
| Allow press, outcome `sent` or `duplicate` | gate | `allowed` | engineer |
| Deny or Dismiss | gate, question | `denied` | engineer |
| Deny of a gate item whose Reading is not the newest | gate | `overtaken` | engineer |
| Answer on the item, or `#N` on Telegram | gate, question | `answered` | engineer |
| Answer on the item | process-exit | `answered` | engineer |
| A steer of the orchestrator is sent to that team lead | gate | `overtaken` | host |
| A stop arrives from that team lead, or a steer is sent to it | process-exit | `withdrawn` | host |
| Dismiss of a process-exit item | all open items of that team lead | `team lead ended` | engineer |
| A new stop arrives from that team lead (slice 13) | silent stop only | `overtaken` | host |

A new stop alone closes no gate item and no other question. The silent stop item
of E5 is a `question` with the label "Silent stop", and a new stop closes it. A
stale Allow keeps the item open, as `engineer_press.test.ts` requires today. A
question and a process-exit item show Answer and Dismiss. A gate item shows
Answer, Allow, and Deny.

**Process exit.** In `rpc_team_lead_route.ts`, `ended` calls the exit handler only
for the current process token. It waits for `lead.stops` first, so the last stop
is read. A restart, the E1 `close()`, and the E1 model check replace the token or
set a closing flag before they close Pi. The host opens one item when the newest
Reading is not `done`, or when no stop exists. The item text names the team lead
and holds none of its words.

**Telegram.** The item message carries the whole question and ends with
`Reply: #N your answer`. `engineerMessages` skips an answer that `isEscalation`
accepts. The gateway treats `#N <text>` from an allowed sender as the answer to
open item N. Any other typed text stays a normal message.

A forwarded message holds the text of another writer, perhaps of a model. For a
message with `forward_origin` or `forward_date`, the gateway admits no input and
closes no item. It replies that it reads typed messages only. Slice 4 adds this.

## Slice Decomposition

1. **Slice 4**: item kinds, `openAsk`, the watch, the held steer, page and
   Telegram answers, the grant guard, and the close of an answered or dismissed
   question.
2. **Slice 5**: closed records, all reasons for gate and question items, claim,
   the route, and the closed list.
3. **Slice 6**: the exit port, the process-exit item, its Dismiss, `withdrawn`,
   `team lead ended`, and `closedAs`.

## Test Plan

Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`

Tests use `startOversightHost` with a scripted model, `fakeRoute`, a fake process
port, a fake Telegram API, and a temporary store. No test uses the network.

| Slice | Test files | What they assert |
|---|---|---|
| 4 | `attention_notification/escalation_watch.test.ts`, `open_ask.test.ts`, `team_lead_oversight/oversight_host_escalate.test.ts`, `engineer_channels/item_answer.test.ts`, `telegram_item_answer.test.ts` | One item for each escalation, also after a restart. No steer. No model text in an answer input. No forwarded message. No Allow |
| 5 | `attention_notification/closed_item.test.ts`, `later_facts.test.ts`, `web_gateway_closed.test.ts`, `web_page/closed_items.test.ts` | One record and one reason for each close. Two presses give one. A repeat opens a new item |
| 6 | `stop_delivery/rpc_team_lead_route_exit.test.ts`, `team_lead_oversight/oversight_host_exit.test.ts` | A killed fake process gives one item. A deliberate close gives none |

The restart test and the exit tests run on Linux, because the E1 stop of a
process reads `/proc`.

Existing tests that change: `telegram_outbox.test.ts` line 142 expects one
notification after a blocked steer and an `Escalate:` answer. It becomes two.

## Risks & Open Questions

Facts in the code that make the slices harder:

- An `Escalate:` text sent through `steer_team_lead` gets ALLOW today, by
  `core/policy_execution/priority-policy.json` line 9. A probe of `steerGate`
  confirmed it. The team lead would receive the question.
- `web_page/digest_pane.js` line 8 puts the steer text inside the engineer input
  today. Slice 1 of `openrig-borrowings` removes it. The same file still posts the
  item `childId`, which can be model text. Slice 4 removes that.
- `engineer_press.ts` lines 20 to 30 send `item.text` to the team lead on Allow.
  Without a kind check, Allow on a question sends the question.
- `web_page/page_view.js` line 174 shows only the items of the selected team lead.
  An item with no team lead would never show.
- `telegram_delivery/engineer_message.ts` line 67 already sends each answer to
  Telegram. Without the skip, one question arrives twice.
- `TeamLeadRoute` has no exit signal. `rpc_team_lead_route.ts` lines 102 to 107
  only clear the process.
- The host sees only the text of an answer. A model that writes `**Escalate:**`
  or puts words before it opens no item.
- An `Escalate:` answer to a Telegram input also goes back as the reply. That one
  case can show the question twice.
- A crash between the item commit and the send leaves an open item with no
  Telegram message. Gate items behave so today.
- An item answer becomes the newest engineer input. Under the E0 grant rule, a
  later team lead start then loses the names of the goal.
- A host that stops with `SIGKILL` sees no exit, so no process-exit item opens.
- `mockups/items.html` shows the items, and Gate 2b is pending.

The open questions of this epic are lines 5 and 6 of `01-product.md`.
