---
title: "ADR-0060: priority.dev ships the CoBuilder skills and agents to Pi as a package built from the plugins"
status: active
type: architecture
last_verified: 2026-12-27
owner: bjoerns
id: ADR-0060
name: "A build step makes a Pi package from the CoBuilder plugins"
state: tentative
groups: [priority-dev, packaging]
approved_by: ""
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
  - "A team lead sandbox sees only the folders that the host binds."
related_decisions:
  - {type: depends-on, target: ADR-0016}
  - {type: depends-on, target: ADR-0054}
  - {type: is-related-to, target: ADR-0059}
related_concerns: []
history:
  - { state: tentative, date: 2026-12-27, note: "Drafted from the engineer's request to ship the plugins and agents with priority.dev. Read from the plugin files and the Pi 1.11.0 documents. Nothing was run." }
maps_to:
  context: cobuilder-priority
  modules: [priority-dev/cobuilder_kit, priority-dev/hosts/durable/secret_sharing]
  rule: "The plugins are the one source. The Pi package is derived output, and no one edits it by hand."
delivers:
  capability: "A team lead runs a CoBuilder skill and its agents."
  benefit: "The method that a person uses in Claude Code also steers the agents that priority.dev runs."
  beneficiary: [developer]
related:
  - "scripts/export-agent-skills.sh"
---

# ADR-0060: a Pi package built from the plugins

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
  binds them.

## Decision

A build step makes one Pi package, `cobuilder-kit`, from the plugins. It reuses
the export script and adds what that script drops.

1. It copies each skill, each plugin script that a skill names, and `shared/`.
2. It rewrites each plugin path to a path inside the package.
3. It renames each agent from `plugin:name` to `plugin-name`, and rewrites each
   spawn that names it.
4. It maps each Claude Code tool. A skill call becomes a read of the skill file. A
   question becomes a stop that asks, which the host shows as an item. A workflow
   becomes the sub agent workflow tool.
5. It turns the coach hook into a Pi extension on the tool result event. It leaves
   the tracker hooks out of the first version.

The team lead agent template installs the package. The host binds `uv` and the
other programs read-only into the sandbox. The orchestrator gets one read-only
tool that returns the text of a skill from the package. Heavy work stays with its
team leads.

The build fails when a skill still names a construct that Pi lacks. So a new
plugin change cannot ship a broken copy in silence.

## Consequences

- **Positive:** one source serves Claude Code and priority.dev.
- **Constraint introduced:** a plugin change that adds a Claude Code construct
  needs a mapping, or the build fails.
- **Negative:** `cobuilder-memory` and the Claude Code mods are not in the
  package. A skill that needs a person waits longer in a team lead.

## Value delivered

- **New capability:** team leads run the CoBuilder method.
- **Benefit:** agents and people follow one set of rules.
- **Beneficiary:** the engineer as developer.

## Maps to

`priority-dev/cobuilder_kit` (proposed) and the narrowed launch in
`priority-dev/hosts/durable/secret_sharing`.
