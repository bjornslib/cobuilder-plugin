# Slices: ensemble-shapes

The engineer approved the plan and the order on 2026-12-31. The gates are not recorded yet, and slices 5 to 21 have no code.

Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`

A slice of another program always has the name of its program here, such as `chief-orchestrator` slice 2. A number alone is a slice of this program.

## Order over both programs

| Step | Build | Then |
|---|---|---|
| Step 0 | `openrig-borrowings` slices 6 to 11, 20, and 21 pass. Only 7 is open | It must pass before step 2 |
| Step 1 | `ensemble-shapes` S1 to S4 (slices 1 to 14) | Go to `chief-orchestrator` C1 |
| Step 2 | `chief-orchestrator` C1 to C3 (its slices 1 to 9 and 11 to 14) | Come back to S5 |
| Step 3 | `ensemble-shapes` S5 and S6 (slices 15 to 21) | Go to `chief-orchestrator` C4 |
| Step 4 | `chief-orchestrator` C4 to C7 (its slices 15 to 19 and 22 to 27) | Done |

`chief-orchestrator` slices 20 and 21 are built in step 1, as slices 5 and 6 here. Do not build them twice.

## Needs from other programs

| Slice | Needs from `chief-orchestrator` | Needs from `openrig-borrowings` |
|---|---|---|
| Slice 5 | None. It takes the place of slice 20 (C6) | 26 |
| Slice 6 | None. It takes the place of slice 21 (C6) | 13, 26 |
| Slices 7, 9 | None | 17, 18 |
| Slice 8 | None | 13, 22 |
| Slice 10 | None | 6 to 9 |
| Slice 15 | 1 and 3 (C1), 11 and 14 (C3) | None |
| Slices 16, 17, 18 | 3 (C1) | None |
| Slice 19 | 2, 3, and 6 (C1), 8 (C2) | None |
| Slice 20 | 2 (C1) | 17 |
| Slice 21 | 8 and 9 (C2), 12 (C3) | None |

## Program slices

| # | Epic | Slice | Ends with | Score | State |
|---|---|---|---|---|---|
| | **`ensemble-shapes/S1` - Provider recovery.** A team lead goes on after its model provider fails. | | | | |
| 1 | `ensemble-shapes/S1` | **A provider failure shows as one** | The page and the lead thread say "provider failed" with the reason. No empty reply and no "done". | 1 | done |
| 2 | `ensemble-shapes/S1` | **The host tries again, then changes the model** | It waits 1, 2, and 5 minutes, then goes to the next model. With nothing left, you get one item. It goes on after a host restart. | 1 | done |
| 3 | `ensemble-shapes/S1` | **Settings holds the fallbacks** | You save an ordered list on the Settings tab. A model that no list holds is refused with the cause. | 1 | done |
| 4 | `ensemble-shapes/S1` | **A live record proves the recovery** | On the studio, a real rate limit leads to a wait, and a real failure leads to a fallback model that does work. | - | pending |
| | **`ensemble-shapes/S2` - Budget for a goal.** Moved here from `chief-orchestrator/C6`. | | | | |
| 5 | `ensemble-shapes/S2` | **You set a budget for a goal and see the spend** | A goal shows its spend, its budget, and what the host cannot count. It counts each team lead of the goal. | - | pending |
| 6 | `ensemble-shapes/S2` | **A goal stops at its budget** | At the budget, its turns and team leads stop, no recovery starts them again, and one item offers Raise or Stop. A goal with no budget runs on. | - | pending |
| | **`ensemble-shapes/S3` - Launch and take down.** One description for the tool call, the API, and YAML files. | | | | |
| 7 | `ensemble-shapes/S3` | **One description starts a team lead** | The orchestrator gives role, task, models, work folder, and access in one call. The old arguments still work. An unknown field is refused by name. | - | pending |
| 8 | `ensemble-shapes/S3` | **One call takes a team lead down** | Its turn and process stop, its items close, and the result names what is not merged. A restart starts it again on its session. | - | pending |
| 9 | `ensemble-shapes/S3` | **A YAML file describes a shape** | The orchestrator lists the shape files and starts one by name, with its own changes. A file that names a secret or a repo is refused. | - | pending |
| 10 | `ensemble-shapes/S3` | **One repo approval counts for the goal** | A second team lead of the goal gets the repo with no press. A secret still needs its own approval, and another goal gets nothing. | - | pending |
| | **`ensemble-shapes/S4` - Saved and synced work.** The host saves and pushes. A team lead merges. | | | | |
| 11 | `ensemble-shapes/S4` | **No stop loses work** | After each stop and before a take-down, the host holds a copy of the uncommitted work. The branch and the index of the team lead do not change. | - | pending |
| 12 | `ensemble-shapes/S4` | **The host pushes the commits of a team lead** | Its commits are on its own branch on GitHub. A commit that holds a known secret is not pushed, and you get an item. The host never pushes to the main branch. | - | pending |
| 13 | `ensemble-shapes/S4` | **A team lead knows when it is behind** | It gets one line that names the branch and the number of commits, and it merges them itself. | - | pending |
| 14 | `ensemble-shapes/S4` | **The orchestrator chooses the work folder** | Own copy, shared with one writer, or shared with several writers. A reader gets a fixed commit and no GitHub token. | - | pending |
| | **`ensemble-shapes/S5` - Shapes.** First build `chief-orchestrator` C1 to C3. | | | | |
| 15 | `ensemble-shapes/S5` | **The page shows the shape and its reason** | Each ensemble shows its shape. Your message changes it afterwards, and no start waits for you. | - | pending |
| 16 | `ensemble-shapes/S5` | **A builder and a reviewer work as a pair** | In a live run, a reviewer on another model finds a planted fault, and the builder fixes it. They stop after two rounds. | - | pending |
| 17 | `ensemble-shapes/S5` | **Several team leads split a goal** | In a live run, two or more team leads finish independent parts. The team lead that the orchestrator named merges them, and the tests pass. | - | pending |
| 18 | `ensemble-shapes/S5` | **Specialists agree on one answer** | Team leads with set roles talk on the board, and the orchestrator gives you one answer. | - | pending |
| | **`ensemble-shapes/S6` - Swarms.** The chief runs several ensembles for one goal. | | | | |
| 19 | `ensemble-shapes/S6` | **The chief starts and stops ensembles inside your goal** | A start with approved repos and secrets, inside the budget, needs no card, and the chief tells you. Any other start shows the card of `chief-orchestrator` slice 2. | - | pending |
| 20 | `ensemble-shapes/S6` | **A YAML file describes a swarm** | One file names several ensembles, and the chief starts it by name. | - | pending |
| 21 | `ensemble-shapes/S6` | **The chief combines two ensembles** | In a live run, two ensembles message each other, a named team lead merges the code, and the chief gives you one result. | - | pending |
