# Epic Technical Solution Design: C1 - Many orchestrators

Feature: chief-orchestrator
Epic ID: chief-orchestrator/C1

**Other program.** Build `ensemble-shapes` S1 to S4 first (ADR-0067). Slice 2 takes the
launch description of its slices 7 and 9. Slice 3 adds the owner to its slices 5, 6, and
10. Slice 6 uses the take-down of its slice 8, so `stop(childId)` exists by then.

## Scope and Intent

The chief proposes a co-orchestrator, and you confirm a start card. The new one
is a conversation in the same Durable host and store. It has its own prompt part,
team leads, and board family. Each record names its owner. It cannot start an
orchestrator.

The owner comes first. The code keys a start by task and name only, so a second
orchestrator would get the team lead of the first. The held start of
`openrig-borrowings` slice 7 has the same key fault.

The studio stops itself (board E9). So the epic also brings every orchestrator
back after a start, and measures what one studio carries.

Messages between orchestrators belong to C2. Their views belong to C3.

## Files Touched

All paths start at `priority-dev/hosts/durable/`, unless they start with
`priority-dev/`.

| Path | Change | Slice |
|---|---|---|
| `orchestrator_registry/orchestrator_records.ts` | New: the record and `ownerOf` | 1, 2 |
| `goal_delivery/start_team_lead_tool.ts`, `held_start.ts` | Each key holds the conversation id | 1 |
| `attention_notification/attention_item.ts`, `orchestrator_board/held_post.ts`, `waiting_lead/held_steer.ts`, `stop_delivery/team_lead_route.ts` | Records gain `orchestratorId` | 1 |
| `engineer_channels/web_page_state.ts`, `web_page/` | Show the owner | 1 |
| `orchestrator_start/start_card.ts`, `propose_tool.ts`, `confirm_start.ts` | New | 2 |
| `engineer_channels/web_gateway.ts` | `POST /api/start-card` | 2 |
| `engineer_channels/web_page_state.ts`, `web_page/page_view.js`, `index.html`, `digest_pane.js` | The orchestrator list, and each open card in the item pane | 2 |
| `priority-dev/agents/chief_part.md`, `co_orchestrator_part.md` | New: the part of each role | 2 |
| `priority-dev/agents/orchestrator.md` | The role no longer says that one agent talks to you | 2 |
| `team_lead_oversight/oversight_host.ts` | Instructions for each role, and the set of orchestrator ids before a turn runs | 2 |
| `team_lead_registry/lead_names.ts` | Reserve `chief` and `engineer`, and each orchestrator name | 2 |
| `keep_awake/` (board E9) | Busy when any orchestrator is busy | 2 |
| `team_lead_oversight/oversight_tools.ts` | Owner from `api.conversationId`, state for each owner | 3 |
| `team_lead_board/seat.ts`, `team_lead_board.ts`, `members.ts`, `seat_calls/report_interrupted_calls.ts` | The family of the owner | 3 |
| `engineer_channels/engineer_press.ts`, `orchestrator_board/press_held_post.ts` | Send, restart, and tell as the owner | 3 |
| `board_wake/wake_outbox.ts`, `board_wake.ts`, `board_wake/lead_steers/` | Each wake goes to the owner of its board family | 3 |
| `secret_sharing/engineer_grant.ts`, the escalation watch of `openrig-borrowings` slice 20 | Read each orchestrator conversation | 3 |
| `orchestrator_start/restore_orchestrators.ts` | New: bring back each open one at host open | 4 |
| `priority-dev/probes/orchestrator_load/` | New: the probe | 5 |
| `docs/plans/chief-orchestrator/live/slice-5-record.md` | New: the record of the live run | 5 |
| `orchestrator_start/stop_orchestrator.ts`, `stop_delivery/rpc_team_lead_route.ts` | New stop, and `stop(childId)` | 6 |
| `engineer_channels/web_page/page_view.js` | Stop, and its confirm row, on each co-orchestrator row | 6 |
| `engineer_channels/telegram_gateway.ts` | The card message and `/confirm` | 7 |

## Types & Signatures

`OrchestratorRecord` and `ownerOf` are in `03-program-design.md`.

```ts
// orchestrator_start/start_card.ts
export type StartCard = {
  version: 1; cardId: string; name: string; goal: string;
  number: number; repo?: string; secrets: string[];
  orchestratorModel: string; teamLeadModel: string;
};
export function cardHash(card: StartCard): string;
export function proposalFault(proposal: Proposal, taken: Iterable<string>): string | undefined;
export function startMessage(card: StartCard, intro: string): string;

// orchestrator_start/confirm_start.ts
export type ConfirmOutcome = "started" | "already" | "rejected" | "stale" | "full" | "unknown";
export function confirmStartCard(
  host: OversightHost, o: { cardId: string; hash: string; decision: "confirm" | "reject" },
): Promise<ConfirmOutcome>;

// orchestrator_start/restore_orchestrators.ts
export function restoreOrchestrators(harness: Harness, o: RoleSetup): Promise<string[]>; // open ids
```

The tool of the chief:

```
propose_orchestrator { name, goal, repo?, secrets?, orchestratorModel?, teamLeadModel? }
```

**Prompts.** Board E8 builds the orchestrator instructions from
`orchestrator.md` at each start. The host adds `chief_part.md` for the chief and
`co_orchestrator_part.md` for each other one. Each role has its own extension, so
the prompt test of board E8 runs once for each role. A co-orchestrator learns the
others from `orchestrator_directory` (C2), because the list changes while it
lives.

**Proposal checks.** `proposalFault` refuses:

- A name that is not 1 to 32 letters, digits, `_`, or `-`, or that an
  orchestrator or a team lead holds. The names `chief`, `root`, `orchestrator`,
  and `engineer` are reserved. Today the code reserves only `orchestrator` and
  `root` for team leads.
- A goal that holds `secret:`, `repo:`, or a line that starts with `Check:`.
- A secret name that is not a vault name, or a repo that is not `owner/name`.
- A repo that the shared repo list does not hold, when the list is not empty
  (`openrig-borrowings` slice 18).
- A model that the model check refuses (`openrig-borrowings` slice 17).

The shared config file holds one repo list and the default models. The card sets
the repo and both models of a co-orchestrator. A proposal with no model takes the
default, and the card shows it.

`startMessage` writes the web intro, then `Goal: <inert goal>`, one `repo:` word,
and one `secret:` word for each name. The host admits it with
`ENGINEER_ENTRY` and the request id `start:<cardId>`.

**Confirm.** Each step repeats safely after a host kill.

1. Check the hash and that the card is open.
2. When `PRIORITY_MAX_ORCHESTRATORS` is set, count the open co-orchestrators against
   it. With no value there is no limit. Slice 19 adds `limits.max_orchestrators` to
   the config file, which wins.
3. Call `createConversation` with the model, extensions, and instructions of the
   role. Its `init` writes the record and closes the card in the same commit.
4. Send the start message.

The record keeps the card names for display. Its models are the ones that the host
uses for that orchestrator and its team leads. The grant check reads the start
message of each turn, and never the record.

**Token name.** A repo job gets the vault secret `GITHUB_PERSONAL_ACCESS_TOKEN` with
no `secret:` word, as today. So the card, on the page and on Telegram, lists that
name with the secret names when it has a repo. Code derives it. `StartCard` holds no
field for it.

**Grant rule.** A new team lead gets a secret or a repo with no press only when
the message that started the turn names it. ADR-0061 states the accepted gaps.

**Wakes.** `wake_outbox.ts` wakes one orchestrator today, so a blocker of a
co-orchestrator lead would wake the chief. From slice 3, each wake goes to the
owner of the board family of the post.

**No write on the board.** `readOnlyBoard` already takes a predicate. The host
gives it the set of orchestrator ids. It loads that set before it calls
`harness.resume()` or submits an input.

**After a start of the studio.** `restoreOrchestrators` runs at host open. For
each open record it configures the extensions, instructions, and record model
again. The
host then adopts its team leads with their owner, reports its interrupted board
calls to it, and drains its wakes. A card with no start message gets one. Every
team lead process ended with the studio. A steer of its owner starts it
(`openrig-borrowings` slice 13). That end is not a team lead that ends by itself,
and not a silent stop.

**Sleep rule.** `mustStayAwake` of board E9 stays as it is. The host collects its
signs from every orchestrator. It is busy when any one has a run or a queued
input. The newest wait comes from every team lead. A start card holds nothing
awake.

**Stop.** One commit sets `stopped by engineer`, closes each item as `withdrawn`,
and sets `noRestart` on each team lead record of the owner. `openrig-borrowings`
slice 11 adds that field, so no press, steer, or restart starts the lead again.
The host then stops the turn and calls `stop(childId)`. That call kills the marked
processes of `openrig-borrowings` slice 13. It opens no process-exit item.

## Slice Decomposition

1. **Slice 1** adds the owner helper, the fields, the start key, and the page
   label. No second orchestrator exists.
2. **Slice 2** adds the proposal, the card, the route, the conversation, the
   record, and the two prompt parts. The co-orchestrator has the read-only board
   only.
3. **Slice 3** gives it the team lead tools, scoped to its own team leads, with
   `board_post` on its own board. Wakes go to the owner. A name that the starting
   message of a turn lacks waits on a `grant` item, and that item holds the owner.
4. **Slice 4** adds the restore and proves it with a live stop and start.
5. **Slice 5** measures the load on the studio. No default number
   exists, so you decide from it whether to set one.
6. **Slice 6** adds the stop.
7. **Slice 7** adds Telegram. The card goes to the chat of the message that
   started the turn, else to the all-jobs chat. The card text holds each name and a code of the same
   form as `/allow`: `<number>-<first 8 characters of the card hash>`. The card
   takes its number from the item count, so no two codes share one. Code reads
   `/confirm <code>` before it admits an input. Only a typed message of an allowed
   sender confirms.

## Test Plan

| Slice | Test files | What they assert |
|---|---|---|
| 1 | `orchestrator_registry/orchestrator_records.test.ts`, `goal_delivery/start_team_lead_tool.test.ts` | An absent owner reads as the chief. Two conversations with one task get two starts |
| 2 | `orchestrator_start/*.test.ts`, `engineer_channels/web_gateway.test.ts` | Each refusal, an unlisted model or repo, a second confirm, a host kill at each step, the cap, the prompt tools of each role, no write on the board after a restart, the beat while it works |
| 3 | `orchestrator_start/own_team_leads.test.ts` | Own leads only for each tool, a blocker that wakes the owner and not the chief, a grant of card names only, a press for a new name, owner of each press |
| 4 | `orchestrator_start/restore_orchestrators.test.ts`, a live run | A killed host restores each role, lead, and wake once, with no exit or silent stop item. The live record states what a studio stop lost |
| 5 | A live run | The record states each figure, or why it could not |
| 6 | `orchestrator_start/stop_orchestrator.test.ts` | No process stays, the items close, a place is free, a press and a steer start nothing |
| 7 | `engineer_channels/telegram_gateway.test.ts`, a live run | A forwarded, bot, unknown-sender, or old code starts nothing. A known sender gets the reason. An unknown sender gets no reply, as today |

A live run of slice 2 measures the answer time of the chief while a
co-orchestrator runs a long turn. The live run of slice 7 uses the real bot.

## Risks & Open Questions

- The grant rule and its press are built by `openrig-borrowings`, not here.
- Accepted: a misled orchestrator can reply to a team lead that holds a secret,
  while the answer switch is on.
- Accepted: text that arrives during a turn can misuse a name that the starting
  message gives.
- With `--team-leads local`, a team lead runs on the machine of the host. A read
  that follows a link, or a bind of a named folder, could reach the store, the
  page token, `.env`, or the vault. So slices 8 to 11 of `openrig-borrowings` come
  before slice 2.
- A studio stop loses the writes of the last seconds (board slice 32). A card can
  be open again, and a stop of yours can be undone. Then you press again.
- The sent-once check reads the session file, which can also lack its last lines.
  A steer can then go twice.
- A studio stop removes `node_modules` folders. Board slice 36 copies the
  packages of the agent template again for a restarted lead.
- A card goal from a model can ask the co-orchestrator to misuse a name on the
  card. You read the goal and each name before you confirm.
- One process holds every goal. A fault of the host stops all of them.
- Nobody measured several orchestrators on 4 CPUs. Slice 5 does.
