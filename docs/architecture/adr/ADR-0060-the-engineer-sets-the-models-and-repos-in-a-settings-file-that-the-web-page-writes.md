---
title: "ADR-0060: one config file holds the models and repos of every host"
status: active
type: architecture
last_verified: 2026-12-27
owner: bjoerns
id: ADR-0060
name: "One config file holds the model names and repos of every host"
state: approved
groups: [priority-dev, configuration]
approved_by: bjornslib
problem: "The engineer sets models with command line flags, no setting says which repos an orchestrator has, and each host needs its own setup."
decision: "One YAML config file holds the model names and repos, the web page edits it, a value in it wins over a flag or a variable, and one copy works on each host."
alternatives:
  - option: "Command line flags only."
    rejected_because: "The engineer asked to set the values on the web page."
  - option: "A JSON settings file beside each store, which only the web page writes."
    rejected_because: "The engineer asked for one file that all hosts and environments can share."
  - option: "Put the values in the policy file."
    rejected_because: "The policy file controls steer verdicts (ADR-0064). One bad model name could then stop every steer."
  - option: "A document in the Durable store."
    rejected_because: "A file is readable and follows the reload pattern of the policy file."
  - option: "Count a listed repo as named by the engineer."
    rejected_because: "A model-written repo line could then get the GitHub token with no message of the engineer (ADR-0059). The engineer can still choose this."
forces:
  - "The engineer asked for the assigned repos and the model names of orchestrators, team leads, and sub agents on the web page."
  - "The engineer asked for a YAML config file that all orchestrator hosts and environments can share."
  - "A secret or a repo reaches a team lead only under the grant rule of ADR-0059."
  - "A restored team lead must start on the model that its session used."
related_decisions:
  - {type: depends-on, target: ADR-0059}
  - {type: is-related-to, target: ADR-0064}
  - {type: is-related-to, target: ADR-0066}
related_concerns: []
history:
  - { state: tentative, date: 2026-12-26, note: "Drafted by an agent from the engineer's request. The engineer has not said whether a listed repo counts as named." }
  - { state: tentative, date: 2026-12-26, note: "A draft review found that counting a listed repo as named breaks the grant rule. The list now limits, until the engineer says otherwise. The sub agent model is a default only." }
  - { state: approved, date: 2026-12-27, note: "The engineer approved the program, with every default in the gate questions." }
  - { state: tentative, date: 2026-12-27, note: "Reopened by the engineer to be placed on design/priority-dev-board, which resolves each model from a flag, a variable, the .env file, or a default." }
  - { state: approved, date: 2026-12-27, note: "The engineer approved both revised designs. Secrets are central, and one orchestrator may use the access of another." }
  - { state: decided, date: 2026-12-27, note: "An agent moved the design onto the end state of board E8 and E9. The decision did not change. It waits for the final approval of the engineer." }
  - { state: approved, date: 2026-12-27, note: "The engineer answered D2 to D6 and asked to complete the design and to write the handover. An agent read this as approval of both designs. The build gates stay pending." }
  - { state: approved, date: 2026-12-29, note: "The engineer removed the wake cap, so `limits` holds the optional number of co-orchestrators only (ADR-0065)." }
  - { state: approved, date: 2026-12-29, note: "ADR-0066 adds `repo_access`. It holds secret names, and a repo in it counts as listed." }
maps_to:
  context: cobuilder-priority
  modules: [priority-dev/hosts/durable/host_config, priority-dev/hosts/durable/engineer_channels]
  rule: "Only the engineer and the web gateway write the config file, and no model and no team lead has a tool that writes it."
delivers:
  capability: "The engineer sets the models and repos once, on the web page or in a file, and uses it on each host."
  benefit: "A change needs no restart for new team leads, and a second host needs one copied file."
  beneficiary: [developer, operator]
related:
  - "docs/architecture/contexts/cobuilder-priority/boundary.yaml"
---

# ADR-0060: one config file for every host

## Context

The web host resolves the orchestrator model and the team lead model from a flag,
a variable, the `.env` file, or a default. A sub agent uses the model of its parent
unless an agent file names one. No setting lists repos. A goal names a repo as
`repo:owner/name`. Each host, such as the studio, sets these values alone. On
2026-12-27 the engineer asked for a config file that every host can share.

## Decision

The host reads one YAML file. `--config <file>` names it, and the default is
`priority.yaml` in the folder of the store.

```yaml
version: 1
repos:
  - <owner>/<name>
models:
  orchestrator: <provider>/<model>
  team_lead: <provider>/<model>
  sub_agent: <provider>/<model>
limits:
  max_orchestrators: <number>
```

Each part but `version` is optional. The schema is closed, and an unknown field
refuses the file and names it. The program `chief-orchestrator` adds `limits`
(ADR-0061), and ADR-0066 adds `repo_access`. The file holds no secret value, no
path, and no machine name. Only `repo_access` holds secret names. So one copy works
on each host.

A value in the file wins over a flag or a variable. A value that the file does not
set falls back to the order of today. To let one environment differ, leave the
value out.

The repo list limits which repos a task may name, when the list is not empty. A
message of the engineer still names the repo. A listed repo never grants.

The Settings tab reads and writes the file, and shows where each value comes from.
It keeps the comments of the file. It refuses a save over a file that changed
since it read it. At save, the host checks each model name against a model list.
Each save adds one line to a change log beside the store.

To share the file, the engineer copies it, or keeps it in a git repository and
points `--config` at the checkout. The host refuses a path inside the jobs folder
or the repos folder, so no team lead can write it. The deploy script never
replaces the file of a host unless the engineer passes one.

The orchestrator model applies at the next host start. Team lead and sub agent
models apply to new team leads. A restored team lead keeps its saved model. The
sub agent model is a default: an agent file in the work folder wins over it.

The host uses the package `yaml` as a direct dependency.

## Consequences

- **Positive:** one file sets up each host and environment.
- **Constraint introduced:** only the engineer and the web gateway write the
  config file.
- **Negative:** a value in the file hides a flag or a variable of one host. The
  token of a repo job reaches every repo that the token allows, not only the listed
  ones. A sub agent model needs `--sandbox` and a copy of each built-in sub agent
  prompt, and a repo or a team lead can override it.

## Value delivered

- **New capability:** models and repos in one file that every host reads.
- **Benefit:** a second host needs one copied file, and a change needs no restart
  for new team leads.
- **Beneficiary:** the engineer as developer and as operator.

## Maps to

Context `cobuilder-priority`, the new module
`priority-dev/hosts/durable/host_config`.
