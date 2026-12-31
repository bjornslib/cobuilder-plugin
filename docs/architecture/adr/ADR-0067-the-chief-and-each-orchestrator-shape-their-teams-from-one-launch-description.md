---
title: "ADR-0067: the chief and each orchestrator shape their teams from one launch description"
status: active
type: architecture
last_verified: 2026-12-31
owner: bjoerns
id: ADR-0067
name: "The chief and each orchestrator shape their teams from one launch description"
state: decided
groups: [priority-dev, orchestration]
approved_by: bjornslib
problem: "An orchestrator starts one team lead for a goal and cannot stop it. Nothing saves or syncs the work regularly. A provider that fails can end a goal."
decision: "The chief decides how many ensembles a goal needs, and each orchestrator decides the shape of its ensemble. One launch description serves the tool call, the API, and YAML files. The host saves and pushes work, and a team lead merges it. A failed provider leads to a wait, then to a fallback model."
alternatives:
  - option: "Run ekip beside priority.dev."
    rejected_because: "It is early-stage, and it has its own orchestrator, permissions, and event log."
  - option: "Describe each step of the work in the YAML file."
    rejected_because: "That makes a workflow engine, which adapts worse than an orchestrator that can judge."
  - option: "Ask the engineer to approve each shape."
    rejected_because: "The engineer wants to overrule a shape afterwards, with no approval stage."
  - option: "Let the host merge branches by itself."
    rejected_because: "A conflict needs judgment, so a team lead does the merge."
forces:
  - "On 2026-12-31 a rate limit ended two turns of a team lead, and the page showed an empty reply as done."
  - "The start tool takes a task, a name, and a repo only, and no tool stops a team lead."
  - "Each team lead has its own clone, and nothing syncs the clones."
related_decisions:
  - {type: amends, target: ADR-0059}
  - {type: amends, target: ADR-0060}
  - {type: amends, target: ADR-0061}
  - {type: is-related-to, target: ADR-0065}
related_concerns: []
history:
  - { state: decided, date: 2026-12-31, note: "The engineer approved the plan, the free start of ensembles inside a goal, and the order over both programs." }
maps_to:
  context: cobuilder-priority
  modules: [priority-dev/hosts/durable/provider_recovery, priority-dev/hosts/durable/goal_delivery, priority-dev/hosts/durable/repo_workspace, priority-dev/hosts/durable/host_config, priority-dev/agents]
  rule: "A launch description gives no secret and no repo. The host never merges, and it never pushes to the main branch."
delivers:
  capability: "A goal gets the team that fits it, from one team lead to several ensembles."
  benefit: "Large goals run in parallel, work is never only in one folder, and a rate limit does not end a goal."
  beneficiary: [developer, operator]
related:
  - "docs/plans/ensemble-shapes/01-product.md"
  - "docs/plans/ensemble-shapes/04-slices.md"
  - "docs/plans/chief-orchestrator/04-slices.md"
---

# ADR-0067: the chief and each orchestrator shape their teams from one launch description

## Context

ADR-0061 lets a chief start other orchestrators, and ADR-0065 defines the ensemble. The
prompt of the orchestrator still gives each goal one team lead. The engineer looked at
the swarms of ekip and wants their shapes in our structure.

## Decision

**Who decides.** The chief decides how many ensembles a goal needs. Each orchestrator
decides the shape of its ensemble. The engineer sees both and can change them
afterwards. No shape waits for an approval.

**Launch description.** One set of fields names the roles, the models, the work folders,
and the access. The tool call and the API take it as JSON. A YAML file holds the same
fields for a shape, or for a swarm of several ensembles. It holds no steps, no secret,
and no repo. One call also takes a team lead or an ensemble down.

**Start with no card.** Inside a goal of the engineer, the chief starts and stops
ensembles alone. It uses approved repos and secrets only, stays in the budget, and tells
the engineer. Any other start needs the card or a rule of ADR-0061.

**Access.** The approval of a repo counts for each team lead of that goal. A secret needs
its own approval. A team lead that only reads gets no GitHub token.

**Git.** The host saves uncommitted work at each stop, and it pushes commits to the branch
of the team lead. The orchestrator names the team lead that merges. For work across
ensembles, the chief names it. Each team lead has its own copy, unless the orchestrator
chooses a shared folder.

**Provider failure.** The host waits and tries again, then goes to the next model of the
Settings list. With nothing left, the engineer gets one item.

**Order.** `ensemble-shapes` S1 to S4, `chief-orchestrator` C1 to C3, `ensemble-shapes` S5
and S6, then `chief-orchestrator` C4 to C7.

## Consequences

- **Positive:** team leads and orchestrators start in one way, so it is built once.
- **Constraint introduced:** the host never merges, and it never pushes to the main branch.
- **Negative:** more team leads cost more and reach a rate limit sooner.
- **Negative:** a misled orchestrator can give more team leads access to an approved repo.

## Value delivered

- **New capability:** a team that fits the goal.
- **Benefit:** large goals run in parallel, and a rate limit does not end one.
- **Beneficiary:** the engineer as developer and as operator.

## Maps to

The modules in the frontmatter. The two slice plans hold the work.
