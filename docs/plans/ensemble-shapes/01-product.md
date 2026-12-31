# Plan: ensemble-shapes

You approved this plan and its order on 2026-12-31. ADR-0067 holds the decision, and `04-slices.md` holds the slices. The gates are not recorded yet.

## Status of the code

Epic S1 is built on the branch `design/openrig-borrowings`, before the plan. You decided to keep it. It is not deployed. The other epics have no code.

## Who decides what

| Decision | Who | Your part |
|---|---|---|
| How many ensembles | The chief | You see it, and can change it afterwards |
| The shape of an ensemble | Its orchestrator | You see it with its reason, and can change it afterwards |
| Who combines code in an ensemble | Its orchestrator names a team lead | None |
| Who combines work across ensembles | The chief, or an orchestrator that it names | None |
| A new repo or secret | You | You approve it |

Orchestrators can message each other across ensembles, as ADR-0061 decided.

## Shapes

| Shape | Team | When |
|---|---|---|
| Solo | One team lead | The default |
| Builder and reviewer | One builds, one checks on another model | A change that needs a second opinion |
| Fan-out | Several team leads | Independent parts |
| Specialists | Team leads with set roles | A question that crosses areas |

The orchestrator starts with the smallest shape that fits. It adds a team lead for independent parts, for a second opinion, or when a team lead is stuck.

## One launch description

The tool call uses it as JSON. A file holds the same fields as YAML.

```yaml
shape: builder-reviewer
use_when: Code changes that need a second opinion
roles:
  builder:  { count: 1, models: [model-a, model-b], workspace: own }
  reviewer: { count: 1, models: [model-c], workspace: own, access: read }
combine: builder
limits: { review_rounds: 2 }
```

- The orchestrator names a shape and adds the goal and the tasks. It can change any field, or describe a new shape.
- A swarm file lists several ensembles, and the chief uses it.
- A file says who is in the team. It holds no steps, and it gives no secret and no repo.
- Taking a team lead down saves its work, stops it, and reports what is not merged. Its session stays, so it can start again.

## Git

| The host does, in code | The agents do, by prompt |
|---|---|
| Saves uncommitted work at each stop and before a take-down | Make commits with a clear purpose |
| Pushes commits to the team lead's own branch, after a check for known secrets | Merge the work of others and resolve conflicts |
| Tells a team lead when it is behind | Decide when work is ready |

The host never merges, and it never pushes to the main branch.

The orchestrator chooses the work folder of each team lead:

- **Own copy.** The default.
- **Shared, one writer.** The others only read.
- **Shared, several writers.** Each one has its own files, and one of them commits.

A reviewer gets its own copy at a fixed commit.

## Access

- Your approval of a repo counts for each team lead of that goal.
- A secret still needs your approval for each team lead.
- A team lead that only reads gets a copy from the host, and no GitHub token.

## Order

This program and `chief-orchestrator` take turns:

| Step | Program | Epics | Slices |
|---|---|---|---|
| 1 | `ensemble-shapes` | S1 Provider recovery, S2 Budget, S3 Launch and take down, S4 Saved and synced work | 1 to 14 |
| 2 | `chief-orchestrator` | C1 Many orchestrators, C2 Board targets, C3 One page | 1 to 9, 11 to 14 |
| 3 | `ensemble-shapes` | S5 Shapes, S6 Swarms | 15 to 21 |
| 4 | `chief-orchestrator` | C4 Read and remind, C5 Follow-up, C6 Limits and rules, C7 CoBuilder kit | 15 to 19, 22 to 27 |

- `chief-orchestrator` slices 20 and 21 (C6) are slices 5 and 6 here (S2).
- Step 2 also needs `openrig-borrowings` slices 7, 20, and 21 to pass.

## Decided on 2026-12-31

1. The provider recovery stays.
2. The chief starts and stops ensembles with no card inside a goal that you gave it. It uses approved repos and secrets only, stays in the budget, and tells you each time.
3. The two programs take turns as above.

## Screens

- The team list shows the shape of each ensemble and its reason.
- Settings has a Fallbacks field for team leads.
- A goal shows its budget and what it spent.
