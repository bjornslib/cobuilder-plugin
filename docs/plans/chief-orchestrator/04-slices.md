# Slices: chief-orchestrator

Build in table order. Gate 4a waits for your approval. No slice starts before you
review the built code.

Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`

Rubrics path: `.cobuilder/rubrics/chief-orchestrator/`. This plan holds no rubric.

## Order rules

- Board epics E8 and E9 (slices 26 to 38) come before every slice here.
- Slices 1 to 5 of `openrig-borrowings` come before slice 2. Its slice 1
  finishes the grant rule, its slice 2 adds the press, and slices 3 to 5 keep
  team leads apart.
- Slice 1 puts the owner on each record before a second orchestrator exists.

## Program slices

| # | Epic | Slice | Ends with | Score | State |
|---|---|---|---|---|---|
| | **`chief-orchestrator/C1` - Many orchestrators.** A confirmed card starts a co-orchestrator in the same host, and each record has an owner. | | | | |
| 1 | `chief-orchestrator/C1` | **Each team lead and item names its owner** | Each team lead row and item on the page says `chief`, also from an old store. | - | pending |
| 2 | `chief-orchestrator/C1` | **A confirmed start card starts a co-orchestrator** | The page shows a card with each name. After Confirm, the page lists the co-orchestrator with its goal. It cannot write on its board. A second Confirm starts nothing. | - | pending |
| 3 | `chief-orchestrator/C1` | **A co-orchestrator runs its own team lead** | Its team lead gets the card names only, and its stops and items go to it. A later secret waits for your press. No orchestrator steers the lead of another. | - | pending |
| 4 | `chief-orchestrator/C1` | **You stop a co-orchestrator** | One press stops its turn and its team leads, closes its items, and frees its place. | - | pending |
| 5 | `chief-orchestrator/C1` | **You confirm a start card on Telegram** | The card arrives with its names and a code. Your `/confirm` starts it once. A forwarded or bot `/confirm` starts nothing. | - | pending |
| | **`chief-orchestrator/C2` - Board targets.** Orchestrators address each other and each other's team leads on the Board. | | | | |
| 6 | `chief-orchestrator/C2` | **Orchestrators post to each other and each wakes once** | In a live run, a post each way wakes its target once, also after a host kill. A post with `secret:NAME` starts no team lead with it. | - | pending |
| 7 | `chief-orchestrator/C2` | **A post reaches a team lead of another orchestrator** | The named team lead gets the fixed line and replies. The author wakes once. A team lead that waits on you needs your press. | - | pending |
| 8 | `chief-orchestrator/C2` | **The wake cap opens an item** | At the cap of one orchestrator, an item names the threads. The other orchestrators still wake. | - | pending |
| | **`chief-orchestrator/C3` - One page.** One inbox for all orchestrators, and a view of each conversation. | | | | |
| 9 | `chief-orchestrator/C3` | **The page opens on the chief and reaches every orchestrator** | You choose an orchestrator, read its conversation and team leads, and send it a message. | - | pending |
| 10 | `chief-orchestrator/C3` | **One decide list holds every item** | The list shows the items of every orchestrator. Each answer reaches the one that asked. Handled shows each closed item. | - | pending |
| 11 | `chief-orchestrator/C3` | **Telegram carries every orchestrator** | Each message names its orchestrator, goes once, and also after a restart. | - | pending |
| 12 | `chief-orchestrator/C3` | **The page shows every board and every team lead** | You read the board of each orchestrator and the own session of each team lead. | - | pending |
| | **`chief-orchestrator/C4` - Read and remind.** A to-read list, due dates, and reminders. | | | | |
| 13 | `chief-orchestrator/C4` | **A to-read list holds what needs no decision** | A message, a done job, and a day report sit in Read. A mark moves each one out. No item with a decision is there. | - | pending |
| 14 | `chief-orchestrator/C4` | **A due date or a reminder brings an entry back** | A snoozed entry returns at its time, and a reminder reaches the page and Telegram once. | - | pending |
| | **`chief-orchestrator/C5` - Follow-up.** A working list, and one follow-up before a stuck goal reaches you. | | | | |
| 15 | `chief-orchestrator/C5` | **The working list shows each co-orchestrator** | Each row shows the owner, the goal, and the next check. A finished one leaves the list and frees its place. | - | pending |
| 16 | `chief-orchestrator/C5` | **A stuck co-orchestrator gets one follow-up** | At its next check it gets one fixed message. Still stuck at the check after, you get one item. | - | pending |
| | **`chief-orchestrator/C6` - Limits and rules.** The number of co-orchestrators, a cost target, and your Rules file. | | | | |
| 17 | `chief-orchestrator/C6` | **You set the limits on the page** | The page sets how many co-orchestrators run and the wake cap. The host refuses a start over the number and says why. | - | pending |
| 18 | `chief-orchestrator/C6` | **You set a cost target and see the spend** | A goal shows its spend, its target, and what the host cannot count. | - | pending |
| 19 | `chief-orchestrator/C6` | **A goal stops at its cost target** | At the target, its turns and team leads stop, nothing new starts, and one item offers Raise or Stop. A goal with no target runs on. | - | pending |
| 20 | `chief-orchestrator/C6` | **A rule of yours starts a co-orchestrator** | A proposal that fits a rule starts with no card and gets the names of the rule only. Any other one shows a card. | - | pending |
| 21 | `chief-orchestrator/C6` | **Your rules decide a stop and a follow-up** | The chief stops a co-orchestrator alone only where a rule allows it. A rule can turn follow-ups off. | - | pending |
| | **`chief-orchestrator/C7` - CoBuilder kit.** Team leads use the CoBuilder skills, and a gate waits for you. | | | | |
| 22 | `chief-orchestrator/C7` | **The build writes a kit with no Claude Code construct** | One command writes the CoBuilder kit and its manifest. A skill with a known construct fails the build by name. | - | pending |
| 23 | `chief-orchestrator/C7` | **A team lead asks you and only you answer** | `raise_blocker` to `engineer` opens an item. No model send reaches that team lead. Your words reach it as typed. | - | pending |
| 24 | `chief-orchestrator/C7` | **A team lead runs a skill to its first gate** | A live team lead runs one CoBuilder skill and stops at its gate with an item for you. | - | pending |
| 25 | `chief-orchestrator/C7` | **The coach advises a team lead** | After a file write, the team lead reads the habit findings. A write is never blocked. | - | pending |

## What each slice needs

The last column names slices of `openrig-borrowings`.

| Slice | Board slices | `openrig-borrowings` slices |
|---|---|---|
| Slice 1 | 34 | 2, 16 |
| Slice 2 | 27 | 1 to 5 |
| Slice 3 | 26, 31, 33, 36, 37 | 1 to 5, 15 |
| Slice 4 | 34 | 8, 16 |
| Slice 5 | 35 | 1 |
| Slice 6 | 27 | 1 |
| Slice 7 | 29 | 8 |
| Slice 8 | None | 16 |
| Slice 9 | 27 | None |
| Slice 10 | 36 | 16 |
| Slice 11 | 35 | 15 |
| Slice 12 | 34 | 20 |
| Slice 13 | None | 18 |
| Slice 14 | 35, 37 | 16 |
| Slice 15 | 27 | 16 |
| Slice 16 | None | 16 |
| Slice 17 | None | 12 |
| Slice 18 | 34 | 21 |
| Slice 19 | 34, 36 | 8, 16, 21 |
| Slice 20 | None | 1, 4 |
| Slice 21 | None | 16 |
| Slice 22 | None | None |
| Slice 23 | 28, 29, 36 | 8, 15, 16 |
| Slice 24 | 26, 31, 33 | 3, 4 |
| Slice 25 | 33 | None |
