# Program Design: chief-orchestrator

All paths start at `priority-dev/hosts/durable/`, unless they start with
`priority-dev/`. Each epic design holds the detail. Board E8, board E9, and
`openrig-borrowings` change files before this plan starts, so read each path again
at build time.

## Files

| Epic | New | Main changes | Slices |
|---|---|---|---|
| C1 | `orchestrator_registry/`, `orchestrator_start/`, `priority-dev/agents/chief_part.md`, `co_orchestrator_part.md`, `priority-dev/probes/orchestrator_load/` | Oversight host and tools, seats, stop handler, wake routing, press, sleep signs, web gateway, Telegram | 1 to 7 |
| C2 | `board_targets/` | Wake outbox, board wake, blocker wake, `board_post`, held post press, members | 8 to 10 |
| C3 | `chief_inbox/` | State, conversation and board routes, page panes, Telegram outbox | 11 to 14 |
| C4 | `chief_inbox/inbox_marks.ts`, `reminder_timer.ts` | Inbox route, page, notifier | 15, 16 |
| C5 | `stuck_follow_up/` | Record, `finish_goal`, items | 17, 18 |
| C6 | `cost_target/`, `rules_file/` | Config file limits, start, steer, and restart paths, route | 19 to 23 |
| C7 | `priority-dev/cobuilder_kit/`, `engineer_question/` | Board extension, prompts, deploy script, launch, policy core | 24 to 27 |

## Types & signatures

Only the types that more than one epic uses.

```ts
// orchestrator_registry/orchestrator_records.ts (C1)
export type ClosedAs = "done" | "stopped by engineer" | "failed";
export type OrchestratorRecord = {
  orchestratorId: string; name: string; goal: string;
  grant: { repo?: string; secrets: string[] };
  startedBy: { kind: "card"; cardId: string } | { kind: "rule"; ruleId: string };
  orchestratorModel: string; teamLeadModel: string; costTargetUsd?: number;
  startedAt: number; nextCheck?: number; followedUpAt?: number; closedAs?: ClosedAs;
};
export type Owned = { orchestratorId?: string };
export function ownerOf(record: Owned, chiefId: string): string;
export function openOrchestrators(harness: Harness, chiefId: string): Promise<{ id: string; name: string }[]>;

// attention_notification/attention_item.ts, added to ItemKind of openrig-borrowings
"engineer-question" | "cost-target" | "stuck" | "wake-cap"

// chief_inbox/inbox_entries.ts (C3)
export type InboxList = "decide" | "read" | "working" | "reminder" | "handled";
export type InboxEntry = {
  key: string; list: InboxList; kind: string; text: string;
  source: { orchestratorId: string; name: string; childId?: string };
  level?: AttentionLevel; time: number; due?: number; remindAt?: number; snoozedUntil?: number;
};

// stop_delivery/team_lead_route.ts (C1, used by C6)
stop?(childId: string): Promise<void>;   // end the marked processes, keep the session

// cost_target/goal_spend.ts (C6)
export type GoalRef = { orchestratorId: string } | { childId: string };
export type Spend = { usd: number; uncounted: string[] };
export function spendAllowed(host: OversightHost, goal: GoalRef): Promise<boolean>;
```

Each tool of an orchestrator reads its owner as `api.conversationId`. No tool
takes an owner as an argument.

## Call stack

```
host open                 -> restoreOrchestrators -> orchestrator ids -> adopt leads
                             -> resume turns

chief propose_orchestrator -> proposalFault -> save card -> decide list
POST /api/start-card      -> hash check -> cap check -> createConversation
                             (agent, init: record + card) -> board targets -> start message

stop of a team lead       -> readStop -> ownerOf(lead) -> spendAllowed -> admit to owner

board_post {to}           -> steer gate -> Board post + wake entries (one commit)
                             -> drain: one input for each target orchestrator
                             -> named team lead: running ? board-steer : input to its owner

POST /api/item            -> item.orchestratorId -> steer tool or held post
                             -> host input to that owner

POST /api/answer {item}   -> Engineer question ? team lead, as typed + one note to owner
                             : input to the owner
```

## Grant guard

| Path | Guard | Slice |
|---|---|---|
| Start card confirm | Start message holds the card names and an inert goal | 2 |
| Second confirm | The card is closed, so nothing starts | 2 |
| Restore after a start | It sends no new grant. The stored start message keeps its request id | 4 |
| Forwarded or bot message | Not his input, and no `/confirm` | 7 |
| Start of a team lead by any orchestrator | The grant rule of `openrig-borrowings`. Start and held start keys hold the conversation | 1, 3 |
| Board post, stop, follow-up, cost target input | Host inputs, never his input | 8, 18 |
| Rule start | Names of the rule only | 22 |
| Item answer | Goes to the owner of the item. An answer to an Engineer question goes to the team lead | 3, 25 |

## Test plan

Command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`.
Slice 25 also changes the core, so it runs `npm test` for every workspace. Slices
24 and 27 run `cd priority-dev && npx vitest run cobuilder_kit`. No test uses the
network. Each epic design names its test files.

| Slices | Proof |
|---|---|
| 1 to 3, 6, 7 | Scripted models, fake route, fake Telegram, a host restart. Live runs of slices 2 and 7 |
| 4, 5 | A killed host, and live runs on the studio |
| 8 to 10 | Two and three conversations on one store, scripted models, one live run |
| 11 to 18 | Route tests, page tests on the fake document, fake clock. Live runs of slices 13 and 16 |
| 19 to 23 | Fake route with scripted spend, parser cases, fake clock |
| 24 to 27 | Build output checks, gate tests, a fake deploy. Live runs of slices 25 to 27 |

## Least confident decisions

1. **One `starts` map and one board tool serve every orchestrator.** One missed
   owner check mixes two goals. Slice 1 adds the owner first, for this reason.
2. **A cost count lags by one turn.** The host checks between turns, so a goal can
   pass its target by the cost of one turn.
3. **A team lead runs on the host machine.** Board slice 38 moves the page to a
   Unix socket that no sandbox binds.
4. **The wake outbox keeps version 1** and gains optional fields. Durable document
   migration was not tested.
5. **A skill can ask in plain text.** The build refuses known constructs only.
6. **One studio carries every goal.** Nobody measured it before slice 5.
