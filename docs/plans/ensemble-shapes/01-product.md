# Plan: ensemble-shapes

This plan waits for your review. It has no approved gate and no ADR yet.

## Status of the code

Epic S1 is built on the branch `design/openrig-borrowings`, ahead of your approval. It is not deployed. The other epics have no code.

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

| Epic | Ends with | Needs |
|---|---|---|
| S1 Provider recovery | A team lead goes on after a rate limit, or on a fallback model | Your review, then a live run |
| S2 Budget for a goal | A goal stops at its budget | S1 |
| S3 Launch and take down | One call starts or stops a team lead from a description | S1 |
| S4 Saved and synced work | No work is only in the folder of a team lead | S3 |
| S5 Shapes | Builder and reviewer first, then fan-out and specialists | S2, S3, S4 |
| S6 Swarms | The chief runs two ensembles for one goal | S5, and epics C1 and C2 of chief-orchestrator |

## Decisions for you

1. **Provider recovery.** Keep the code that is built, change it, or take it out. It waits 1, 2, and 5 minutes, then goes to the next model. With no credit or a refused key, it goes to another provider at once.
2. **The chief starts ensembles.** The approved design needs your confirm for each one. The proposal: it starts and stops them freely inside a goal, with approved repos and secrets only, within the budget, and it tells you each time.
3. **The order.** S1 to S6 as above.

## Screens

- The team list shows the shape of each ensemble and its reason.
- Settings has a Fallbacks field for team leads.
- A goal shows its budget and what it spent.
