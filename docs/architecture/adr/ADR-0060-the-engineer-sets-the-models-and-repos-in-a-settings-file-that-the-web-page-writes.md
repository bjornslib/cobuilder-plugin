---
title: "ADR-0060: the engineer sets the models and repos in a settings file that the web page writes"
status: active
type: architecture
last_verified: 2026-12-27
owner: bjoerns
id: ADR-0060
name: "The web page writes the model names and repos to a settings file"
state: decided
groups: [priority-dev, configuration]
approved_by: ""
problem: "The engineer sets models with command line flags, and no setting says which repos an orchestrator has."
decision: "A settings file beside the policy file holds the model names and repos, only the web gateway writes it, and the repo list limits the repos that a task may name."
alternatives:
  - option: "Command line flags only."
    rejected_because: "The engineer asked to set the values on the web page."
  - option: "Put the values in the policy file."
    rejected_because: "The policy file controls steer verdicts (ADR-0064). One bad model name could then stop every steer."
  - option: "A document in the Durable store."
    rejected_because: "A file is readable and follows the reload pattern of the policy file."
  - option: "Count a listed repo as named by the engineer."
    rejected_because: "A model-written repo line could then get the GitHub token with no message of the engineer (ADR-0059). The engineer can still choose this."
forces:
  - "The engineer asked for the assigned repos and the model names of orchestrators, team leads, and sub agents on the web page."
  - "A secret or a repo reaches a team lead only when the engineer names it (ADR-0059)."
  - "A restored team lead must start on the model that its session used."
related_decisions:
  - {type: depends-on, target: ADR-0059}
  - {type: is-related-to, target: ADR-0064}
related_concerns: []
history:
  - { state: decided, date: 2026-12-27, note: "An agent moved the design onto the end state of board E8 and E9. The decision did not change. It waits for the final approval of the engineer." }
  - { state: approved, date: 2026-12-27, note: "The engineer approved both revised designs. Secrets are central, and one orchestrator may use the access of another." }
  - { state: tentative, date: 2026-12-27, note: "Reopened by the engineer to be placed on design/priority-dev-board, which resolves each model from a flag, a variable, the .env file, or a default." }
  - { state: approved, date: 2026-12-27, note: "The engineer approved the program, with every default in the gate questions." }
  - { state: tentative, date: 2026-12-26, note: "A draft review found that counting a listed repo as named breaks the grant rule. The list now limits, until the engineer says otherwise. The sub agent model is a default only." }
  - { state: tentative, date: 2026-12-26, note: "Drafted by an agent from the engineer's request. The engineer has not said whether a listed repo counts as named." }
maps_to:
  context: cobuilder-priority
  modules: [priority-dev/hosts/durable/web_settings, priority-dev/hosts/durable/engineer_channels]
  rule: "Only the web gateway writes the settings file, and no model and no team lead has a tool that writes it."
delivers:
  capability: "The engineer sets the models and repos on the web page."
  benefit: "A change needs no restart for new team leads, and the change log shows each change."
  beneficiary: [developer, operator]
related:
  - "docs/architecture/contexts/cobuilder-priority/boundary.yaml"
---

# ADR-0060: a settings file for models and repos

## Context

The web host resolves the orchestrator model and the team lead model from a flag,
a variable, the `.env` file, or a default. A sub agent uses the model of its parent unless an agent file names
one. No setting lists repos. A goal names a repo as `repo:owner/name`.

## Decision

The host reads `<store>.settings.json`. It holds the model names for the
orchestrator, new team leads, and their sub agents, and the repos of the
orchestrator. Only the web gateway writes it, with the page token, and each save
adds one line to a change log. At save, the host checks each model name against a
model list, with the exact id.

The repo list limits which repos a task may name, when the list is not empty. A
message of the engineer still names the repo. A listed repo does not count as
named.

A model in the settings file wins over the flag, the environment variable, the
`.env` file, and the default. The same file holds the number of
co-orchestrators (ADR-0061).

The orchestrator model applies at the next host start. Team lead and sub agent
models apply to new team leads. A restored team lead keeps its saved model. The
sub agent model is a default: an agent file in the work folder wins over it.

## Consequences

- **Positive:** the engineer changes models without a command line.
- **Constraint introduced:** only the web gateway writes the settings file.
- **Negative:** the token of a repo job reaches every repo that the token allows,
  not only the listed ones. A sub agent model needs `--sandbox` and a copy of each
  built-in sub agent prompt, and a repo or a team lead can override it.

## Value delivered

- **New capability:** models and repos set on the web page.
- **Benefit:** a change takes effect for new team leads with no restart.
- **Beneficiary:** the engineer as developer and as operator.

## Maps to

Context `cobuilder-priority`, the proposed module
`priority-dev/hosts/durable/web_settings`.
