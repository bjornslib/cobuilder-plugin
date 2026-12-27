# Epic Technical Solution Design: C5 - Follow-up

Feature: chief-orchestrator
Epic ID: chief-orchestrator/C5

## Scope and Intent

The working list shows each open co-orchestrator with its goal and next check. A
stuck one gets one follow-up with fixed text. If it is still stuck at the next
check, you get an item. Code decides each step, and no model judges it.

The silent stop of one team lead belongs to `openrig-borrowings` slice 24. This epic
reads the co-orchestrator as a whole.

## Files Touched

All paths start at `priority-dev/hosts/durable/`.

| Path | Change | Slice |
|---|---|---|
| `stuck_follow_up/next_check.ts`, `finish_goal_tool.ts` | New | 15 |
| `orchestrator_registry/orchestrator_records.ts` | `nextCheck`, `followedUpAt`, `closedAs` | 15 |
| `chief_inbox/inbox_entries.ts` | The `working` list | 15 |
| `stuck_follow_up/follow_up_timer.ts` | New | 16 |
| `attention_notification/attention_item.ts` | An item of kind `stuck` | 16 |

## Types & Signatures

```ts
// stuck_follow_up/next_check.ts, pure
export const CHECK_AFTER_MS = 3_600_000;
export type GoalFacts = { busy: boolean; runningLeads: number; openItems: number; lastActivityAt: number; stopped: boolean };
export function nextCheckOf(facts: GoalFacts): number;
export function followUpStep(record: OrchestratorRecord, facts: GoalFacts, now: number): "none" | "follow up" | "ask";
```

The tool of a co-orchestrator:

```
finish_goal { summary }
```

It sets `closedAs` to `done` only with no running team lead and no open item.
Else it answers with the reason.

A co-orchestrator is stuck when its next check passed and all of these hold: it
has no run, no team lead of it runs, and it has no open item. A stop at a cost
target is not stuck.

The next check is one hour after its last activity. The follow-up is a host input
with the request id `follow-up:<orchestratorId>:<lastActivityAt>`. It is not your
input, so it grants nothing. Its text is:

```
Your goal is open and nothing runs. State what blocks it, or go on.
```

Activity after the follow-up clears `followedUpAt`.

## Slice Decomposition

1. **Slice 15** adds the next check, the working list, and `finish_goal`.
2. **Slice 16** adds the timer, the one follow-up, and the item.

## Test Plan

| Slice | Test files | What they assert |
|---|---|---|
| 15 | `stuck_follow_up/next_check.test.ts`, `finish_goal_tool.test.ts` | Each fact, a refused finish, a freed place |
| 16 | `stuck_follow_up/follow_up_timer.test.ts` | One follow-up, one item, none while a lead runs, none at a cost target, a restart |

The tests use a fake clock. A rule can turn follow-ups off from slice 21.

## Risks & Open Questions

- A long command in a team lead is a run, so it is not stuck. A team lead that
  hangs without a stop stays in the working list.
- A stopped studio runs no timer. At the next start, each overdue check runs
  once.
- A follow-up costs one model turn of the co-orchestrator.
