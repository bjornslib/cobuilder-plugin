# Epic Technical Solution Design: C1 - Many orchestrators

Feature: chief-orchestrator
Epic ID: chief-orchestrator/C1

## Scope and Intent

The chief proposes a co-orchestrator, and you confirm a start card. The new one
is a conversation in the same Durable host and store. It has its own team leads
and board family. Each record names its owner. It cannot start an orchestrator.

The owner comes first. Today each record assumes one orchestrator. The start tool
keys a start by task and name only, so a second orchestrator would get the team
lead of the first. The read-only board checks one conversation id. The held start
of `openrig-borrowings` slice 2 has the same key fault.

Messages between orchestrators belong to C2. Their views belong to C3.

## Files Touched

All paths start at `priority-dev/hosts/durable/`.

| Path | Change | Slice |
|---|---|---|
| `orchestrator_registry/orchestrator_records.ts` | New: the record and `ownerOf` | 1, 2 |
| `goal_delivery/start_team_lead_tool.ts`, `held_start.ts` | Each key holds the conversation id | 1 |
| `attention_notification/attention_item.ts`, `orchestrator_board/held_post.ts`, `waiting_lead/held_steer.ts`, team lead record | Gain `orchestratorId` | 1 |
| `engineer_channels/web_page_state.ts`, `web_page/` | Show the owner | 1 |
| `orchestrator_start/start_card.ts`, `propose_tool.ts`, `confirm_start.ts` | New | 2 |
| `engineer_channels/web_gateway.ts` | `POST /api/start-card` | 2 |
| `secret_sharing/engineer_grant.ts` | The `named` set reads every orchestrator conversation | 3 |
| `goal_delivery/held_start.ts`, the escalation watch of openrig slice 15 | The press starts and tells the owner. The watch reads each orchestrator | 3 |
| `orchestrator_board/read_only_board.ts` | Takes each orchestrator id | 2 |
| `team_lead_oversight/oversight_host.ts`, `oversight_tools.ts` | Owner from `api.conversationId`, state for each owner | 3 |
| `team_lead_board/seat.ts`, `team_lead_board.ts`, `members.ts`, `seat_calls/report_interrupted_calls.ts` | The family of the owner | 3 |
| `engineer_channels/engineer_press.ts`, `orchestrator_board/press_held_post.ts` | Send and tell as the owner | 3 |
| `keep_awake/` (board E9) | Busy when any orchestrator is busy | 3 |
| `orchestrator_start/stop_orchestrator.ts`, `stop_delivery/rpc_team_lead_route.ts` | New stop, and `stop(childId)` | 4 |
| `engineer_channels/telegram_gateway.ts` | The card message and `/confirm` | 5 |

## Types & Signatures

`OrchestratorRecord` and `ownerOf` are in `03-program-design.md`.

```ts
// orchestrator_start/start_card.ts
export type StartCard = {
  version: 1; cardId: string; name: string; goal: string;
  repo?: string; secrets: string[]; teamLeadModel?: string;
};
export function cardHash(card: StartCard): string;
export function proposalFault(proposal: Proposal, taken: Iterable<string>): string | undefined;
export function startMessage(card: StartCard, intro: string): string;

// orchestrator_start/confirm_start.ts
export type ConfirmOutcome = "started" | "already" | "rejected" | "stale" | "full" | "unknown";
export function confirmStartCard(
  host: OversightHost, o: { cardId: string; hash: string; decision: "confirm" | "reject" },
): Promise<ConfirmOutcome>;
```

The tool of the chief:

```
propose_orchestrator { name, goal, repo?, secrets?, teamLeadModel? }
```

`proposalFault` refuses:

- A name that is not 1 to 32 letters, digits, `_`, or `-`, or that is taken. The
  names `chief`, `root`, `orchestrator`, and `engineer` are reserved.
- A goal that holds `secret:`, `repo:`, or a line that starts with `Check:`.
- A secret name that is not a vault name, or a repo that is not `owner/name`.

`startMessage` writes the web intro, then `Goal: <inert goal>`, one `repo:` word,
and one `secret:` word for each name. The host admits it with
`ENGINEER_ENTRY` and the request id `start:<cardId>`.

A confirm does these steps. Each one repeats safely after a host kill.

1. Check the hash and that the card is open.
2. Count the open co-orchestrators. The number is `PRIORITY_MAX_ORCHESTRATORS`,
   5 by default. Slice 17 adds the page setting.
3. Make an ownerless conversation with the instructions of board E8 and the
   names of the others. Board gives it its own family.
4. Save the record and close the card in one commit.
5. Send the start message.

The record keeps the card names for display. The grant check of slice 1
of `openrig-borrowings` reads the start message of each turn, and never the record.

## Slice Decomposition

1. **Slice 1** adds the owner helper, the fields, the start key, and the page
   label. No second orchestrator exists.
2. **Slice 2** adds the proposal, the card, the route, the conversation, and the
   record. The co-orchestrator has the read-only board only.
3. **Slice 3** gives it the team lead tools, scoped to its own team leads. A new
   name in a later turn waits on a `grant` item, and that item holds the owner.
   The Escalate watch reads each orchestrator conversation.
4. **Slice 4** adds the stop. It aborts the conversation, stops each team lead
   process by the mark of openrig slice 8, closes its items as `withdrawn`, and
   sets `stopped by engineer`.
5. **Slice 5** adds Telegram. The card text holds each name and the code
   `<cardId>-<first 8 characters of the hash>`. Code reads `/confirm <code>`
   before any model sees it.

## Test Plan

| Slice | Test files | What they assert |
|---|---|---|
| 1 | `orchestrator_registry/orchestrator_records.test.ts`, `goal_delivery/start_team_lead_tool.test.ts` | An absent owner reads as the chief. Two conversations with one task get two starts |
| 2 | `orchestrator_start/*.test.ts`, `engineer_channels/web_gateway.test.ts` | Each refusal, a second confirm, a host kill at each step, the cap, no write on the board |
| 3 | `orchestrator_start/own_team_leads.test.ts` | Own leads only for each tool, a grant of card names only, a press for a new name, owner of each press |
| 4 | `orchestrator_start/stop_orchestrator.test.ts` | No process stays, the items close, a place is free |
| 5 | `engineer_channels/telegram_gateway.test.ts` | A forwarded, bot, unknown-sender, or old code starts nothing |

A live run of slice 2 measures the answer time of the chief while a
co-orchestrator runs a long turn.

## Risks & Open Questions

- The grant rule and its press are not designed here. If they differ from
  `epic-E0-design.md` of `openrig-borrowings`, slice 3 changes.
- A team lead on the host machine could reach the confirm route with the page
  token. Slice 2 checks that a sandboxed team lead cannot read the token.
- A card goal from a model can ask the co-orchestrator to misuse a name on the
  card. You read the goal and each name before you confirm.
- One process holds every goal. A fault of the host stops all of them.
- A start of the chief on Telegram sets no job chat for a co-orchestrator. Slice
  11 repairs this.
