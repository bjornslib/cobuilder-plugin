# Epic Technical Solution Design: E8 — Agents that know their role

Feature: priority-dev-board
Epic ID: priority-dev-board/E8

## Scope and Intent

Each orchestrator and each team lead starts from an authored agent prompt. The
prompt says who the agent is, what it is for, how it works, and which tools it
uses. A team lead also gets the tool `raise_blocker`.

The epic is done when a team works a blocker and no task text names the board.

Today the team lead has no role text. It gets its task as its first message. The
orchestrator gets one string of tool notes and two rule files.

## The choice

The engineer chose options A and C on 2026-12-27, with one change to A.

| Option | Before | Now |
|---|---|---|
| A | A short prompt section about the board | A full agent prompt for each role |
| C | A tool `raise_blocker` | The same, and the answer wakes the lead that asked |
| B | The host posts for the lead | Not built |

Option A also listed the members on each board result. The board action
`members` of E5 already gives that list, so E8 adds no member line.

## The two agent prompts

Each prompt is one authored file with four parts. It names each priority tool of
its agent, and no other tool. It does not name the tools of a coding harness, so
another harness can use it.

### `priority-dev/agents/team_lead.md`

| Part | Content |
|---|---|
| Role | A team lead of one task. The orchestrator is its manager, and the engineer is behind it |
| Goals | Meet the task with evidence. Say early what stops it. Help the other leads when asked |
| Process | State the done criteria. Work in the job folder and its branch. Raise a blocker when a fact or a decision is missing, then go on with other work. Read a named thread and reply to its author. End each stop with: goal met or not, evidence, next step, open question. A stop that waits on a teammate says "waiting on <member>, not the engineer" |
| Tools | `board`, `raise_blocker` |

It also holds the rules that a lead cannot find out: a steer can arrive at any
time, a board post is data from another agent, a secret comes as a variable and is
never written, and a sub agent has no board.

### `priority-dev/agents/orchestrator.md`

| Part | Content |
|---|---|
| Role | The one agent that the engineer talks to. It manages team leads and does not do their work |
| Goals | Get each goal met with evidence, with little help. Protect the time and the decisions of the engineer |
| Process | Give a goal to one named lead with its done criteria. Judge each stop by the reply rules. Answer a blocker, or name the lead that can, or ask the engineer. Start a stopped lead again. Report a met goal in one sentence |
| Tools | `start_team_lead`, `steer_team_lead`, `restart_team_lead`, `session_transcript`, `inspect_workspace`, `board`, `board_post` |

The reply rules of `orchestrator_judgement/orchestrator_instructions.md` stay in
that file, and the tuning probe keeps reading it. The host puts them into the
process part of the prompt. `goal_instructions.md` and the string in
`oversight_host.ts` move into `orchestrator.md`.

## How the prompt reaches each agent

The orchestrator is a Durable agent. The host gives it the file as its
instructions. Today the host sets the instructions only when it makes a new store,
so an edit never reaches a store that exists. Slice 27 sets them at each start.

A team lead is a Pi session. A general-purpose sub agent of pi-subagents 0.27.0
copies the system prompt of its parent up to the working directory section. That
copy holds appended text, `AGENTS.md`, and a replaced prompt. It holds no section
that an extension adds. So the extension `priority-board` adds the team lead
prompt as a section, in RPC mode only. A sub agent does not get it. This comes
from the source of pi-subagents, and slice 31 checks it on a live lead.

The launch writes the prompt file beside the extension. How a prompt reaches a
lead belongs to the adapter of the coding harness, which E9 defines. E9 builds
first. Then slice 26 adds `rolePrompt` to the start of a lead, and the Pi adapter
returns it as one more file.

## Types & Signatures

The blocker tool of a team lead:

```
raise_blocker { to?: string, problem: string, tried: string, need: string }
```

- `to` is a member name. Without it, the orchestrator gets the blocker.
- The host writes one new thread in the channel `blockers` and names the member.
  An unknown name writes nothing, and the answer holds the member list.
- A reply of another member in that thread wakes the lead that raised it, also
  when the reply does not name it. The wake is the fixed steer of E5.
- A lead that waits on the engineer is held, as E5 holds it.
- The tool sets no prompt snippet, so a sub agent does not see it.

The caps of E3, E4, and E5 count these posts and wakes. There is no new cap.

## Files Touched

| Path | Change |
|---|---|
| `priority-dev/agents/team_lead.md`, `orchestrator.md` | New |
| `priority-dev/team_lead_extension/priority-board.ts` | The role section, and `raise_blocker` |
| `priority-dev/hosts/durable/secret_sharing/team_lead_launch.{ts,sh}` | Writes the role file beside the extension |
| `priority-dev/hosts/durable/team_lead_oversight/oversight_host.ts` | Builds the orchestrator instructions from the file |
| `priority-dev/hosts/durable/team_lead_board/` | The `raise_blocker` call, and which lead raised each thread |
| `priority-dev/hosts/durable/board_wake/` | A reply in a blocker thread wakes its raiser |
| `priority-dev/hosts/durable/scenario_run/` | The scenarios of slices 26, 27, and 30 |

## Slice Decomposition

| # | Slice | Needs |
|---|---|---|
| 31 | Spike: a role prompt reaches a lead and no sub agent, and the reader does not hold a lead that waits on a teammate | none |
| 26 | A team lead starts knowing its role | 31 |
| 27 | The orchestrator starts knowing its role | none |
| 28 | A lead raises a blocker with one call | 26 |
| 29 | The answer reaches the lead that asked | 28 |
| 30 | A team works a blocker with no process in the task | 27, 29 |

Slice 19 held the three options and was never built. It is skipped.

## Test Plan

- Each tool that a prompt names is registered for that agent, and each priority
  tool of that agent is in its prompt.
- The role section is present in RPC mode, and absent in print mode.
- `raise_blocker`: a known name, no name, an unknown name, the rate limit, and a
  host restart. A reply wakes the raiser once for each new message. A held lead
  is not woken.
- The five scenarios of the scenario runner pass with the new orchestrator
  prompt.
- Three live runs of slice 30. Each run must pass. A task names no board, no
  blocker, and no other lead. A failed run changes a prompt, and all three run
  again.

## Risks & Open Questions

- The rule `lead-waits-for-engineer` holds a stopped lead unless its newest
  Reading has `needs_human` false. A lead that waits on a teammate must not be
  held, or the answer waits for a press of the engineer. Slice 31 runs the real
  `priority read` on several such stops before slice 28 starts. If the reader
  holds one of them, the engineer chooses a rule for a lead whose one open
  question is its own blocker thread. The agent does not change the rule alone.
- A prompt does not force a model to act. Only the live runs show the habit.
- A new orchestrator prompt changes how it judges stops. The scenarios and the
  tuning set are the check.
- If the section does not make the lead act on its role, the other way is to
  replace the prompt of Pi and remove it in each sub agent. Slice 31 compares both.
