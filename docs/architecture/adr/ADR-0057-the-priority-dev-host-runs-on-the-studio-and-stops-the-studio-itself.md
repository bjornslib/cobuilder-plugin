---
# --- doc-gardener required frontmatter ---
title: "ADR-0057 — The priority-dev host runs on the studio, and it stops the studio itself"
status: active
type: architecture
last_verified: 2026-12-27
owner: bjornslib
# --- 42010 decision-record index (schema: references/decision-records.md §2) ---
id: ADR-0057
name: "The priority-dev host runs on the studio, and it stops the studio itself"
state: decided
groups: [platform]
approved_by: ""
problem: "The host runs on the laptop of the engineer, and each team lead lives on its ssh connection. When the laptop sleeps, the connection closes and each team lead stops in the middle of its work. A keepalive on the laptop holds only the studio awake, not the team."
decision: "The host runs on the studio. It starts team leads through a pi-env daemon on the same machine, with a clean environment. It writes a beat file while the team must stay awake. A small guard on the studio stops the studio when the beat is old and nobody else uses the studio. Auto-sleep stays on as it is."
alternatives:
  - option: "Keep the host on the laptop and move only the keepalive to the studio"
    rejected_because: "pi-env ends each process of a dropped connection. The team leads still stop when the laptop sleeps."
  - option: "Let Lightning auto-sleep alone put the studio to sleep"
    rejected_because: "In the measurement of 2026-12-27, a studio with nothing running slept after a start with no connection. It stayed awake for 16 minutes or more after ssh sessions. The cause is not known."
  - option: "Turn auto-sleep off and let a guard stop the studio"
    rejected_because: "It needs a paid plan. A guard that fails then has no second way to sleep, not even a weak one."
  - option: "A longer auto-sleep timeout"
    rejected_because: "The longest timeout is 2 hours. A team lead can wait for the engineer for 8 hours."
  - option: "The guard reads the store of the host and decides alone"
    rejected_because: "A second reader of the store repeats the rules of the host. The host knows its own work."
  - option: "The host reaches the team leads over ssh to its own machine"
    rejected_because: "The host needs a key on the studio, and the connection adds nothing that the local daemon does not give."
forces:
  - "The studio stops with all its processes. Its home folder stays, but node_modules folders do not."
  - "A team lead is a pi --mode rpc process that pi-env starts, and it gets the environment of the pi-env daemon."
  - "A team lead sandbox shares the network of the studio."
  - "The studio can stop itself with its own Lightning login. A test showed it on 2026-12-27."
  - "One Telegram bot accepts one reader of getUpdates."
  - "The engineer can use the same studio for other work."
  - "The sshd of the studio sets no client timeout, so a session of a sleeping laptop can stay."
  - "The docs of Lightning for students say that the free CPU studio is free for the first 4 hours after a start, then billed."
related_decisions:
  - { type: amends, target: ADR-0054 }
  - { type: is-related-to, target: ADR-0056 }
related_concerns: []
history:
  - { state: tentative, date: 2026-12-27, note: "The engineer approved the move of the host, the heartbeat, and the sleep rule of 2 hours and 8 hours. The agent proposed that the studio stops itself after the measurement." }
  - { state: tentative, date: 2026-12-27, note: "The engineer accepts that a wait can cost money. He is on the free plan with credits from a paid plan. The team stays on his one studio, and a second studio can come later." }
  - { state: tentative, date: 2026-12-27, note: "The engineer accepted the architecture, then asked for an abstraction of the environment. The machine got an interface, and the Lightning facts moved to one folder of the guard." }
  - { state: decided, date: 2026-12-27, note: "The engineer approved the E8 and E9 slice plans and asked to build both." }
maps_to:
  context: cobuilder-priority
  modules: [priority-dev/hosts/durable/engineer_channels, priority-dev/hosts/durable/stop_delivery]
  rule: "The host runs on the machine of the team leads. A team lead gets no variable of the host environment. Only the guard stops the studio, and only when the beat is old and nobody else uses the studio."
delivers:
  capability: "The team works with the laptop closed, and the studio stops when the team has nothing to do."
  benefit: "The engineer can leave. The cost of an idle studio has a limit that the engineer chose."
  beneficiary: [developer]
  enables: ["A team that takes work from Telegram at any time of the day"]
  addresses_problem: P1
source_pr: null
related:
  - "docs/plans/priority-dev-board/02-architecture.md"
---

# ADR-0057 — The priority-dev host runs on the studio, and it stops the studio itself

## Context

ADR-0054 put one Durable host on a Lightning machine, and it reaches the team
leads over pi-env. The build ran that host on the laptop instead, and reached
the studio over ssh. A team lead is a child of that connection. The engineer
asked that the team works with his laptop closed.

## Measurement, 2026-12-27

| Run on the studio | Seen |
|---|---|
| Start with no connection, nothing running | Auto-sleep about 15 minutes after the start |
| Idle host, started over ssh, clean start | Awake 19 minutes after the last connection |
| Nothing running, after ssh sessions | Awake for 16 minutes or more, in two runs |
| `lightning studio stop` from inside the studio | The studio stopped, as a stop by the user |
| Restart | The `node_modules` folders were gone |

The first and third rows show that auto-sleep is not a base for the sleep rule.
The measurement does not show if an idle host holds the studio by itself.

## Decision

**Place.** The host runs on the studio from the copy of `priority-dev` there. Its
store, page token, and log sit in one folder of the home folder, outside each
sandbox. The web page listens on a Unix socket in that folder, on no TCP port. A
team lead shares the network of the studio, but no sandbox mounts that folder.

**Team leads.** The host starts a pi-env daemon on the same machine. The daemon
starts with a clean environment: the home folder, the path, and the locale.
So a team lead sees no model key of the host, no bot token, no page token, and
no Lightning login. The local route needs the sandbox.

**Sleep rule.** Each minute the host writes the beat file if one of these is true:

- A team lead has a turn in progress.
- The orchestrator has work.
- A team lead waits on the engineer, for less than 8 hours.
- The last work or the last message of the engineer is less than 2 hours old.

A team lead waits on the engineer by the rule of `lead-waits-for-engineer`.

**Guard.** A shell script on the studio runs in its own restart loop, apart from
the host. It stops the studio when all are true:

- The beat file is more than 5 minutes old.
- The studio started more than 15 minutes ago.
- No ssh session runs a program. A tunnel runs none. A terminal session counts
  only if it had input or output in the last 30 minutes.
- The browser editor of the studio wrote no heartbeat in the last 10 minutes.
- No container runs.

The guard first ends the host in the normal way. A host that fails or hangs
writes no beat, so the guard also covers it.

**After a sleep.** The stored records and waiting items stay. An answer to a
stopped team lead starts that lead again on its session file, then sends. The
launch script copies the packages of the agent template again when a studio stop
removed them.

## The team-lead machine

The studio is the first team-lead machine, and no other one is built.

- The Durable host reaches a machine through `TeamLeadMachine`: commands,
  processes, and folders, over a pi-env connection. It has an ssh form and a local
  form.
- The local form starts the daemon through `env -i`. A test on the Mac showed
  that a plain daemon gives each variable of the Durable host to its child.
- The beat file is the one contract with the platform. The Durable host never
  names Lightning.
- `tools/idle_guard.sh` is the general guard. The two studio facts, the use check
  and the stop, sit in `tools/machines/lightning_studio/`, with the start, deploy,
  and open scripts. `epic-E9-design.md` holds the signatures.

## Consequences

- The engineer talks to the team on Telegram. The web page needs an ssh tunnel
  from the laptop. The tunnel does not stop the guard, so the page loses its
  connection when the studio stops.
- If the guard loop dies, or the stop command fails, only auto-sleep remains.
  Auto-sleep did not fire after ssh sessions, and a running loop can hold the
  studio awake. So the studio can then cost money until a person stops it.
- The sleep rule can keep one start awake for more than 4 hours. The time after
  4 hours can then be billed. The engineer accepts this cost.
- A program that a dead ssh session left running holds the studio until it ends.
- The host and the team leads share one machine. The sandbox hides the host
  files and processes. The page has no TCP port, so a team lead cannot reach it
  or take its place. Other services of the studio on the loopback address stay
  open to a team lead.
- The guard can stop work of the engineer that it does not see, such as a
  background script with no ssh session, editor, or container.
- The studio must hold a model key with credit on an active line of `.env`.
- The laptop keepalive and its test go away.

## Measured in slice 32

A loop that writes a beat file each minute holds the studio awake. A stop during
writes left a SQLite store whole, and it lost the writes of the last seconds. So
the guard ends the Durable host and waits before it stops the studio.

## Not decided

- How long the guard waits so that no record is lost. Slice 37 measures it.

## Value delivered

The engineer gives a job, closes the laptop, and gets the result on Telegram.

## Maps to

`priority-dev/hosts/durable/engineer_channels`,
`priority-dev/hosts/durable/stop_delivery`,
`priority-dev/hosts/durable/keep_awake` (new), and `priority-dev/tools`.
