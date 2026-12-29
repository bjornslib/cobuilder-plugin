---
title: "ADR-0066: a mapped repo that the engineer names gets its token and secrets"
status: active
type: architecture
last_verified: 2026-12-29
owner: bjoerns
id: ADR-0066
name: "A mapped repo that the engineer names gets its token and secrets"
state: approved
groups: [priority-dev, configuration, security]
approved_by: bjornslib
problem: "A team lead gets a repo and the GitHub token only when the engineer types a repo word. A GitHub link gives nothing, and each other secret needs its own word."
decision: "The config file maps a GitHub repo to the secrets of its team leads. A starting message that names a mapped repo, by a link or by owner and name, gives that repo and those secrets."
alternatives:
  - option: "Change the prompts only, so that the orchestrator asks for the repo word."
    rejected_because: "The engineer must type a special word and each secret name for every job."
  - option: "Give a mapped repo in each turn that the engineer starts, also when his message does not name it."
    rejected_because: "A misled orchestrator could pick a repo that the message never names. The engineer can still choose this."
  - option: "Give a mapped repo in every turn, also one that a stop or a post starts."
    rejected_because: "Text of a team lead could then start a new team lead with write access."
  - option: "Let the repo list of ADR-0060 grant."
    rejected_because: "A list that limits and also grants turns a limit into a grant by surprise."
  - option: "Let the host push, so that no team lead holds a token."
    rejected_because: "A team lead needs git and gh, and each of those needs a new host tool."
  - option: "Use GitHub App tokens, one for each repo, for one hour."
    rejected_because: "It needs an app, a key store, and renewal. It stays open for later."
forces:
  - "The engineer is the one user of priority.dev now, and asked for the map on 2026-12-29."
  - "His test on 2026-12-29 could not push, because he gave a GitHub link and no repo word."
  - "A team lead with a token can use each repo that the token allows. The map does not narrow the token."
  - "Only the engineer and the web gateway write the config file (ADR-0060)."
related_decisions:
  - {type: depends-on, target: ADR-0059}
  - {type: depends-on, target: ADR-0060}
related_concerns: []
history:
  - { state: tentative, date: 2026-12-29, note: "Drafted by an agent from the engineer's request for a map of GitHub links to secrets." }
  - { state: approved, date: 2026-12-29, note: "The engineer asked for the map and let the agent improve on it. The rule that his message must name the repo is the agent's change. He has not confirmed it." }
maps_to:
  context: cobuilder-priority
  modules: [priority-dev/hosts/durable/host_config, priority-dev/hosts/durable/secret_sharing, priority-dev/hosts/durable/goal_delivery]
  rule: "No model writes the map, and a repo that no starting message names is not given."
delivers:
  capability: "A GitHub link in a message is enough to start a team lead that can push."
  benefit: "The engineer types no special word and no secret name."
  beneficiary: [developer]
  enables: []
provenance: authored
related:
  - "docs/plans/openrig-borrowings/epic-E1-design.md"
---

# ADR-0066: a mapped repo that the engineer names

## Context

A team lead gets a clone of a repo and the GitHub token only when the message of
the engineer holds `repo:owner/name`. A GitHub link gives nothing, and nothing
says so. Each other secret that a repo needs takes a `secret:NAME` word in each
message. On 2026-12-29 the engineer asked for a map from GitHub links to secrets.

## Decision

The config file of ADR-0060 gets the key `repo_access`.

```yaml
version: 1
repo_access:
  <owner>/<name>: []                 # the GitHub token only
  <owner>/<other>: [<SECRET_NAME>]   # the token and these secrets
```

Each value is a list of vault names. The file holds no secret value.

`start_team_lead` takes an optional `repo`: a GitHub link or `owner/name`.

The host gives a repo of the map when the message that started the turn names it,
by a link or by `owner/name`. Only a message of the engineer counts (ADR-0059).
The word `repo:owner/name` works as before, also for a repo with no entry.

A given repo gets a clone and the GitHub token, as before. A mapped repo also gets
its secrets as environment variables. The task holds no secret value. The host
tells the team lead the names, and the start result tells the orchestrator.

Letter case does not count. With no config file, nothing changes.

Two sentences of ADR-0060 change. The file may hold secret names, in
`repo_access` only. A repo of the map counts as listed for the repo list.

## Consequences

- **Positive:** a link is enough.
- **Constraint introduced:** only the engineer writes the map.
- **Negative:** each message of his that names a mapped repo gives it, also "do
  not touch owner/name".
- **Negative:** the token still reaches each repo that it allows. A team lead can
  read each mapped secret, and its network is open.

## Value delivered

- **New capability:** a team lead starts with push access from a link.
- **Benefit:** no special word and no secret name in a message.
- **Beneficiary:** the engineer as developer.

## Maps to

Context `cobuilder-priority`: `host_config`, `secret_sharing`, and
`goal_delivery` under `priority-dev/hosts/durable`.
