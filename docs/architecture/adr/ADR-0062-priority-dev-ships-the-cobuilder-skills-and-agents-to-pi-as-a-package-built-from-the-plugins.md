---
title: "ADR-0062: priority.dev ships the CoBuilder skills and agents to Pi as a package built from the plugins"
status: active
type: architecture
last_verified: 2026-12-27
owner: bjoerns
id: ADR-0062
name: "A build step makes a Pi package from the CoBuilder plugins"
state: approved
groups: [priority-dev, packaging]
approved_by: bjornslib
problem: "Orchestrators and team leads run in priority.dev, and the CoBuilder skills and agents are Claude Code plugins that they cannot use."
decision: "One build step makes a Pi package from the plugins, with renamed agents, rewritten paths, and copied scripts, and the team lead agent template installs it."
alternatives:
  - option: "Keep a second, hand-written Pi copy of each skill."
    rejected_because: "Two copies drift. A change to a skill would need two edits and two reviews."
  - option: "Point Pi at the plugin folders as they are."
    rejected_because: "The skills name CLAUDE_PLUGIN_ROOT, Claude Code tools, and agent names with a colon, which the Pi sub agent package skips."
  - option: "Run team leads in Claude Code instead of Pi."
    rejected_because: "The team lead route speaks the Pi RPC protocol (ADR-0054)."
forces:
  - "The plugins stay the one source of each skill (ADR-0016, ADR-0017)."
  - "A team lead runs headless, so nothing answers a dialog."
  - "The orchestrator may answer a team lead stop by default, so a plain question is not a safe gate."
  - "A team lead sandbox sees only the folders that the host binds."
related_decisions:
  - {type: depends-on, target: ADR-0016}
  - {type: depends-on, target: ADR-0056}
  - {type: is-related-to, target: ADR-0057}
  - {type: is-related-to, target: ADR-0058}
  - {type: depends-on, target: ADR-0054}
  - {type: is-related-to, target: ADR-0061}
related_concerns: []
history:
  - { state: tentative, date: 2026-12-27, note: "The board branch planned raise_blocker in epic E8, so a gate uses it and no second tool is added." }
  - { state: tentative, date: 2026-12-27, note: "Placed on design/priority-dev-board. The question to the engineer now uses the Board bridge extension." }
  - { state: tentative, date: 2026-12-27, note: "Drafted from the engineer's request to ship the plugins and agents with priority.dev. Read from the plugin files and the Pi 1.11.0 documents. Nothing was run." }
  - { state: approved, date: 2026-12-27, note: "The engineer approved both revised designs. Secrets are central, and one orchestrator may use the access of another." }
  - { state: decided, date: 2026-12-27, note: "Rebased on the planned end of board E8 and E9: the agent template, the role prompts, and the studio. It waits for the final approval of the engineer." }
  - { state: approved, date: 2026-12-27, note: "The engineer answered D2 to D6 and asked to complete the design and to write the handover. An agent read this as approval of both designs. The build gates stay pending." }
  - { state: approved, date: 2026-12-27, note: "An agent added that the files adapter refuses each write. The engineer has not reviewed that line." }
maps_to:
  context: cobuilder-priority
  modules: [priority-dev/cobuilder_kit, priority-dev/team_lead_extension, priority-dev/hosts/durable/secret_sharing, priority-dev/tools/machines/lightning_studio]
  rule: "The plugins are the one source. The Pi package is derived output, and no one edits it by hand."
delivers:
  capability: "A team lead runs a CoBuilder skill and its agents."
  benefit: "The method that a person uses in Claude Code also steers the agents that priority.dev runs."
  beneficiary: [developer]
related:
  - "scripts/export-agent-skills.sh"
---

# ADR-0062: a Pi package built from the plugins

## Context

Each CoBuilder plugin is a set of skills, commands, agents, hooks, and scripts for
Claude Code. A read on 27 December 2026 found these facts.

- Pi loads a skill that has `name` and `description`, so the skill text works.
- The skills name `CLAUDE_PLUGIN_ROOT` about 90 times. Pi does not set it.
- The Pi sub agent package skips an agent name that holds a colon, such as
  `implement:red`.
- `scripts/export-agent-skills.sh` copies skills, agents, and `shared/`. It drops
  plugin scripts, commands, and hooks, and it rewrites only `shared/` paths.
- Pi has no `Skill`, `AskUserQuestion`, or `Workflow` tool. A headless team lead
  has no one to answer a dialog.
- A sandboxed team lead does not see `uv`, `bd`, or `habit-hooks` unless the host
  binds them. Its home folder is the job worktree.
- The policy file lets the orchestrator answer a team lead stop, also a question
  (`priority-policy.json`, rule `orchestrator-reply`).
- The launch copies an agent template folder into the agent folder of each new
  team lead. It copies nothing into a folder that exists.
- Pi loads a local package from its path, with no copy (Pi 1.10.0 documents).

Board E9 has built the coding harness adapter and the studio deploy and host
scripts. Board E8 plans an authored team lead prompt and the tool `raise_blocker`.
A studio stop removes `node_modules` folders (ADR-0057).

## Decision

A build step makes one Pi package, `cobuilder-kit`, from the plugins. It reuses
the export script and adds what that script drops.

The kit holds the four plugins of the umbrella: `architect`, `pr`, `artifact`, and
`implement`. A mode that needs a Claude service, such as publishing an artifact,
says so and stops. The opt-in `cobuilder-memory` mod stays out.

1. It copies each skill, each whole script folder of a plugin, and `shared/`.
2. It rewrites each plugin path to a path inside the package.
3. It renames each agent from `plugin:name` to `plugin-name`, and rewrites each
   spawn that names it. It maps the model names and tool names of each agent.
4. A skill call becomes a read of the skill file. A workflow becomes the sub agent
   workflow tool.
5. A gate or a question becomes `raise_blocker` with `to: engineer`. Board E8
   gives that tool, and this design adds the target `engineer`.
   The host opens an item and marks the team lead as waiting. While it waits, no
   send of a model reaches that team lead without a press, and host code delivers
   the answer of the engineer.
6. The coach hook becomes a Pi extension on the tool result event. The first
   version leaves out the tracker hooks.

The kit goes into the Pi agent template folder, installed there by a relative
path, so each new team lead gets it with its template. The studio deploy script of
board E9 builds and carries it, and the host script binds the programs. A team lead that exists keeps its old kit. The host
binds `uv` and the other programs with its read-only flag. Each team lead gets its
own `uv` cache at `<jobsRoot>/<childId>/cache`, bound to that lead only. The cache
also holds the Python that `uv` installs. A cache that jobs share would repeat the
fault of the shared repo mirror. Each orchestrator gets one read-only tool that
returns the text of a skill. Its team leads do the work.

The kit belongs to the Pi adapter (ADR-0058). A second coding harness needs its
own kit.

A job uses the tracker that its repo names. A repo with no tracker config gets the
`files` adapter, through `tracker.py --config`, with the config outside the repo.
The kit runs no setup that needs consent. If the tracker cannot be read, the team
lead asks. The `files` adapter refuses each write, so on a write the team lead also
asks, and such a job records no state.

The build fails when a skill still names a Claude Code construct from a known list.
A new kind of construct can pass the list, so each kit change needs one live run.

## Consequences

- **Positive:** one source serves Claude Code and priority.dev.
- **Constraint introduced:** a plugin change that adds a Claude Code construct
  needs a mapping, or the build fails.
- **Constraint introduced:** no model may answer a gate of a CoBuilder skill.
- **Negative:** `cobuilder-memory` and the Claude Code mods are not in the
  package. A skill that needs a person waits longer in a team lead.

## Value delivered

- **New capability:** team leads run the CoBuilder method.
- **Benefit:** agents and people follow one set of rules.
- **Beneficiary:** the engineer as developer.

## Maps to

`priority-dev/cobuilder_kit` (new) and the narrowed launch in
`priority-dev/hosts/durable/secret_sharing`.
