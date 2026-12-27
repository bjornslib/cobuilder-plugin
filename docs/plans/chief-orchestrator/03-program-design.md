# Program Design: chief-orchestrator

All paths start at `priority-dev/hosts/durable/`, unless they start with
`priority-dev/`. Each epic design holds the detail. Board epics E8 and E9 move
files before this plan starts, so read each path again at build time.

## Files

| Epic | New | Main changes | Slices |
|---|---|---|---|
| C1 | `orchestrator_registry/`, `orchestrator_start/` | Oversight host and tools, seats, stop handler, press, web gateway, Telegram | 1 to 5 |
| C2 | `board_targets/` | Wake outbox, board wake, `board_post`, held post press, members | 6 to 8 |
| C3 | `chief_inbox/` | State, conversation and board routes, page panes, Telegram outbox | 9 to 12 |
| C4 | `chief_inbox/inbox_marks.ts`, `reminder_timer.ts` | Inbox route, page, notifier | 13, 14 |
| C5 | `stuck_follow_up/` | Record, `finish_goal`, items | 15, 16 |
| C6 | `cost_target/`, `rules_file/` | Settings, start and steer paths, route | 17 to 21 |
| C7 | `priority-dev/cobuilder_kit/`, `engineer_question/` | Board extension, launch, policy core | 22 to 25 |

## Types & signatures

Only the types that more than one epic uses.

```ts
// orchestrator_registry/orchestrator_records.ts (C1)
export type ClosedAs = "done" | "stopped by engineer" | "failed";
export type OrchestratorRecord = {
  orchestratorId: string; name: string; goal: string;
  grant: { repo?: string; secrets: string[] };
  startedBy: { kind: "card"; cardId: string } | { kind: "rule"; ruleId: string };
  teamLeadModel?: string; costTargetUsd?: number;
  startedAt: number; nextCheck?: number; followedUpAt?: number; closedAs?: ClosedAs;
};
export type Owned = { orchestratorId?: string };
export function ownerOf(record: Owned, chiefId: string): string;
export function openOrchestrators(harness: Harness, chiefId: string): Promise<{ id: string; name: string }[]>;

// chief_inbox/inbox_entries.ts (C3)
export type InboxList = "decide" | "read" | "working" | "reminder" | "handled";
export type InboxEntry = {
  key: string; list: InboxList; kind: string; text: string;
  source: { orchestratorId: string; name: string; childId?: string };
  level?: AttentionLevel; time: number; due?: number; remindAt?: number; snoozedUntil?: number;
};

// stop_delivery/team_lead_route.ts (C1, used by C6)
stop?(childId: string): Promise<void>;   // close the process, keep the session

// cost_target/goal_spend.ts (C6)
export type GoalRef = { orchestratorId: string } | { childId: string };
export type Spend = { usd: number; uncounted: string[] };
export function spendAllowed(host: OversightHost, goal: GoalRef): Promise<boolean>;
```

Each tool of an orchestrator reads its owner as `api.conversationId`. No tool
takes an owner as an argument.

## Call stack

```
chief propose_orchestrator -> proposalFault -> save card -> decide list
POST /api/start-card      -> hash check -> cap check -> createConversation
                             -> record -> board targets -> start message

stop of a team lead       -> readStop -> ownerOf(lead) -> spendAllowed -> admit to owner

board_post {to}           -> steer gate -> Board post + wake entries (one commit)
                             -> drain: one input for each target orchestrator
                             -> named team lead: board-steer, gate of its owner

POST /api/item            -> item.orchestratorId -> steer tool or held post
                             -> host input to that owner
```

## Grant guard

| Path | Guard | Slice |
|---|---|---|
| Start card confirm | Start message holds the card names and an inert goal | 2 |
| Second confirm | The card is closed, so nothing starts | 2 |
| Forwarded or bot message | Not his input, and no `/confirm` | 5 |
| Start of a team lead by any orchestrator | openrig slices 1 and 2. Start and held start keys hold the conversation | 1, 3 |
| Board post, stop, follow-up, cost target input | Host inputs, never his input | 6, 16 |
| Rule start | Names of the rule only, on a host with `--sandbox` | 20 |
| Item answer | Goes to the owner of the item. An Engineer question goes to the team lead | 3, 23 |

## Test plan

Command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`.
Slice 23 also changes the core, so it runs `npm test` for every workspace. No
test uses the network. Each epic design names its test files.

| Slices | Proof |
|---|---|
| 1 to 5 | Scripted models, fake route, fake Telegram, a host restart |
| 6 to 8 | Two and three conversations on one store, scripted models, one live run |
| 9 to 16 | Route tests, page tests on the fake document, fake clock |
| 17 to 21 | Fake route with scripted spend, parser cases, fake clock |
| 22 to 25 | Build output checks, gate tests, one live run with a real team lead |

## Least confident decisions

1. **One `starts` map and one board tool serve every orchestrator.** One missed
   owner check mixes two goals. Slice 1 adds the owner first, for this reason.
2. **A cost count lags by one turn.** The host checks between turns, so a goal can
   pass its target by the cost of one turn.
3. **A team lead on the host machine** (board E9) has network access to the page
   port. Only the page token protects the confirm route. Check that a sandboxed
   team lead cannot read the token or the store.
4. **The wake outbox keeps version 1** and gains optional fields. Durable document
   migration was not tested.
5. **A skill can ask in plain text.** The build refuses known constructs only.
