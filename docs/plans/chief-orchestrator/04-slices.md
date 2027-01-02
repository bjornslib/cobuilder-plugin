# Slices: chief-orchestrator

Build in table order. Gate 4a waits for your approval. No slice starts before you
review the built code. The plan starts where board E8 and board E9 finish, so it
treats board slices 26 to 38 as done.

Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`

Rubrics path: `.cobuilder/rubrics/chief-orchestrator/`.

Each live run writes `docs/plans/chief-orchestrator/live/slice-N-record.md`. A record
holds no key, token, or secret value.

## Turns with `ensemble-shapes`

The engineer decided this order on 2026-12-31 (ADR-0067). The slices of that program are in
`docs/plans/ensemble-shapes/04-slices.md`.

| Step | Build |
|---|---|
| Step 1 | `ensemble-shapes` S1 to S4 (its slices 1 to 14) |
| Step 2 | C1 to C3 (slices 1 to 9 and 11 to 14) |
| Step 3 | `ensemble-shapes` S5 and S6 (its slices 15 to 21) |
| Step 4 | C4 to C7 (slices 15 to 19 and 22 to 27) |

- **Slices 20 and 21 moved.** Build them as `ensemble-shapes` slices 5 and 6 (S2). Do not
  build them here.
- Slice 2 uses the launch description of `ensemble-shapes` slices 7 and 9 (S3) for its card.
- Slice 3 adds the owner to the spend of `ensemble-shapes` slices 5 and 6 (S2), and to
  the repo approval of its slice 10 (S3). The spend of a co-orchestrator then counts for its goal.
- Slice 6 uses the take-down of `ensemble-shapes` slice 8 (S3), with the saved work of
  its slice 11 (S4).
- Slices 2 and 23 keep the card and the rules for a start or a stop outside a goal of yours.
  Inside a goal, `ensemble-shapes` slice 19 (S6) needs neither.

## Rests on work that is not built

- Board E8 (slices 31 and 26 to 30) and board slices 36 to 38 do not exist yet.
  Board slices 32 to 35 are done (`40b9ec5e`).
- Slices 6 to 11, 20, and 21 of `openrig-borrowings` come before slice 1. They
  finish the grant rule, keep the files of the host away from team leads, and
  close each item. Those last two need board slices 28 and 29.
- Some slices also need a later slice of `openrig-borrowings`, as this list shows.

- Epic E0 of `openrig-borrowings` (slices 1 to 5) comes before all of them. It
  gives the lead thread, the roles, and messages with no count limit (ADR-0065).
- Number 10 is not used. It was the wake cap, which the engineer removed on
  2026-12-29.

In this list, the first number is a slice here. The numbers after "needs" are slices
of `openrig-borrowings`.

- Slice 2 needs 12, 17, and 18. Slice 3 needs 13. Slice 4 needs 13, 14, and 15.
- Slice 6 needs 13 and 22. Slice 9 needs 13. Slice 14 needs 25. Slice 15 needs 23.
- Slice 18 needs 29. Slices 20 and 21 moved to `ensemble-shapes`, with their needs.
- Slice 25 needs 13. Slice 26 needs 15.

## Program slices

| # | Epic | Slice | Ends with | Score | State |
|---|---|---|---|---|---|
| | **`chief-orchestrator/C1` - Many orchestrators.** A confirmed card starts a co-orchestrator in the same host, it survives a studio stop, and each record has an owner. First build `ensemble-shapes` S1 to S4. | | | | |
| 1 | `chief-orchestrator/C1` | **Each team lead and item names its owner** | Each team lead row and item on the page says `chief`, also from an old store. | 1 | done |
| 2 | `chief-orchestrator/C1` | **A confirmed start card starts a co-orchestrator** | After Confirm, the page lists the co-orchestrator with its goal, and it starts from its own prompt. It cannot write on its board, also after a host restart. A second Confirm starts nothing. The studio stays awake while it works. | 0.875 | code-done (live C8 deferred) |
| 3 | `chief-orchestrator/C1` | **A co-orchestrator runs its own team lead** | Its team lead gets the card names only. Its stops, items, and blockers reach it, not the chief. A name that your message lacks waits for your press. No orchestrator steers the lead of another. | - | pending |
| 4 | `chief-orchestrator/C1` | **After a studio start, every orchestrator comes back** | In a live stop and start, each open co-orchestrator returns with its prompt, tools, and team leads. A steer wakes its own lead, which keeps its Pi packages. | - | pending |
| 5 | `chief-orchestrator/C1` | **A studio report measures several orchestrators** | A record of a live run states the answer time, load, and memory with the chief, five co-orchestrators, and one team lead each. It says what failed. | - | pending |
| 6 | `chief-orchestrator/C1` | **You stop a co-orchestrator** | Stop, then its confirm row, stops its turn and its team leads, closes its items, and frees its place. No later press, steer, or start of the studio runs them again. | - | pending |
| 7 | `chief-orchestrator/C1` | **You confirm a start card on Telegram** | The card arrives with its names and a code, in the chat that started the turn or your all-jobs chat. Your `/confirm` starts it once. A forwarded or bot `/confirm` starts nothing. | - | pending |
| | **`chief-orchestrator/C2` - Board targets.** Orchestrators address each other and each other's team leads on the Board. | | | | |
| 8 | `chief-orchestrator/C2` | **Orchestrators post to each other and each wakes once** | In a live run, a post each way wakes its target once, also after a host kill. A post with `secret:NAME` starts no team lead with it. | - | pending |
| 9 | `chief-orchestrator/C2` | **A post reaches a team lead of another orchestrator** | The named team lead gets the fixed line and replies. A reply in its blocker thread wakes it. A waiting lead needs your press. The notice of a stopped lead goes to its owner. | - | pending |
| | **`chief-orchestrator/C3` - One page.** One inbox for all orchestrators, and a view of each conversation. | | | | |
| 11 | `chief-orchestrator/C3` | **The page opens on the chief and reaches every orchestrator** | You choose an orchestrator, read its conversation and team leads, and send it a message. | - | pending |
| 12 | `chief-orchestrator/C3` | **One decide list holds every item** | The list shows the items of every orchestrator. Each answer reaches the one that asked. Handled shows each closed item. | - | pending |
| 13 | `chief-orchestrator/C3` | **Telegram carries every orchestrator** | Each message names its orchestrator, also `chief`. It reaches your chat, also the first one of a new orchestrator. | - | pending |
| 14 | `chief-orchestrator/C3` | **The page shows every board and every team lead** | You read the board of each orchestrator and the own session of each team lead. | - | pending |
| | **`chief-orchestrator/C4` - Read and remind.** A to-read list, due dates, and reminders. First build `ensemble-shapes` S5 and S6. | | | | |
| 15 | `chief-orchestrator/C4` | **A to-read list holds what needs no decision** | A message, a done job, and a day report sit in Read. A mark moves each one out. No item with a decision is there. | - | pending |
| 16 | `chief-orchestrator/C4` | **A due date or a reminder brings an entry back** | A snoozed entry returns at its time. A reminder reaches the page and Telegram, also after a studio stop, and it never keeps the studio awake. | - | pending |
| | **`chief-orchestrator/C5` - Follow-up.** A working list, and one follow-up before a stuck goal reaches you. | | | | |
| 17 | `chief-orchestrator/C5` | **The working list shows each co-orchestrator** | Each row shows the owner, the goal, and the next check. A finished one leaves the list and frees its place. | - | pending |
| 18 | `chief-orchestrator/C5` | **A stuck co-orchestrator gets one follow-up** | At its next check it gets one fixed message. Still stuck at the check after, you get one item. A studio stop alone makes none stuck. | - | pending |
| | **`chief-orchestrator/C6` - Limits and rules.** The number of co-orchestrators, a cost target, and your Rules file. | | | | |
| 19 | `chief-orchestrator/C6` | **You can limit the co-orchestrators on the page** | With no number, the host has no limit. The Settings tab writes your number to the config file, and a second host with a copy shows it. The host then refuses a start over the number and says why. | - | pending |
| 20 | `chief-orchestrator/C6` | **You set a cost target and see the spend** | Moved: build it as `ensemble-shapes` slice 5 (S2). A goal shows its spend, its target, and what the host cannot count. | - | pending |
| 21 | `chief-orchestrator/C6` | **A goal stops at its cost target** | Moved: build it as `ensemble-shapes` slice 6 (S2). At the target, its turns and team leads stop, nothing starts them again, and one item offers Raise or Stop. A goal with no target runs on. | - | pending |
| 22 | `chief-orchestrator/C6` | **A rule of yours starts a co-orchestrator** | A proposal that fits a rule starts with no card. It gets the names of the rule only. A `DENY` rule refuses a proposal with the reason. Any other one shows a card. | - | pending |
| 23 | `chief-orchestrator/C6` | **Your rules decide a stop and a follow-up** | The chief stops a co-orchestrator alone only where a rule allows it. A rule can turn follow-ups off. | - | pending |
| | **`chief-orchestrator/C7` - CoBuilder kit.** Team leads use the CoBuilder skills, and a gate waits for you. | | | | |
| 24 | `chief-orchestrator/C7` | **The build writes a kit with no Claude Code construct** | One command writes the CoBuilder kit and its manifest. A skill with a known construct fails the build by name. | - | pending |
| 25 | `chief-orchestrator/C7` | **A team lead asks you and only you answer** | `raise_blocker` with `to: engineer` opens an item and writes no thread. No model send reaches that team lead. Your words reach it as typed. | - | pending |
| 26 | `chief-orchestrator/C7` | **A team lead runs a skill to its first gate** | After a studio deploy, a new team lead runs one CoBuilder skill from the agent template. It stops at its gate with an item for you. No other job reads its `uv` cache. With no tracker config, the team lead reads the repo through the `files` adapter. | - | pending |
| 27 | `chief-orchestrator/C7` | **The coach advises a team lead** | After a file write, the team lead reads the habit findings. A write is never blocked. | - | pending |
