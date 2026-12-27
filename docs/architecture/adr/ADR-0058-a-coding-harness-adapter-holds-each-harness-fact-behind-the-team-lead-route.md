---
# --- doc-gardener required frontmatter ---
title: "ADR-0058 — A coding-harness adapter holds each harness fact behind the team lead route"
status: active
type: architecture
last_verified: 2026-12-27
owner: bjornslib
# --- 42010 decision-record index (schema: references/decision-records.md §2) ---
id: ADR-0058
name: "A coding-harness adapter holds each harness fact behind the team lead route"
state: decided
groups: [structuring]
approved_by: ""
problem: "Pi facts sit in the team lead route, the launch, the board dialog, the session parsers, and the inspector. A second coding harness would mean a change in each of those files."
decision: "One interface, the coding-harness adapter, holds each fact of a harness: its command, its lines on stdin and stdout, and its session file. The Pi adapter is the only one. The route uses the adapter and names no harness."
alternatives:
  - option: "Keep the Pi facts where they are"
    rejected_because: "The engineer does not want the program bound to Pi."
  - option: "Add only a --harness option"
    rejected_because: "The Pi parsing stays spread over several files."
  - option: "Build an adapter for OMP or Claude Code now"
    rejected_because: "It is a second product to keep, with no user yet."
  - option: "Rewrite the launch script as a general launcher"
    rejected_because: "The script guards the secrets. A general form is harder to check."
forces:
  - "Only Pi can run a team lead today."
  - "A second harness is possible, and no date exists for it."
  - "OMP, a close relative of Pi, names the stop event differently."
related_decisions:
  - { type: amends, target: ADR-0054 }
  - { type: is-related-to, target: ADR-0053 }
  - { type: is-related-to, target: ADR-0057 }
related_concerns: []
history:
  - { state: tentative, date: 2026-12-27, note: "The engineer asked for an abstraction of the coding harness and of its environment, without more than is needed. An Opus 5.6 subagent proposed the two interfaces, and the agent reviewed them." }
  - { state: decided, date: 2026-12-27, note: "The engineer approved the E8 and E9 slice plans and asked to build both." }
maps_to:
  context: cobuilder-priority
  modules: [priority-dev/hosts/durable/stop_delivery, priority-dev/hosts/durable/secret_sharing]
  rule: "A harness name, flag, event, or file format appears only in that harness's adapter folder."
delivers:
  capability: "A second coding harness needs one adapter, one transcript dialect, and one extension."
  benefit: "The program is not bound to Pi, and Pi changes stay in one folder."
  beneficiary: [developer]
  enables: ["A team with leads of more than one harness"]
  addresses_problem: P1
source_pr: null
related:
  - "docs/plans/priority-dev-board/epic-E9-design.md"
---

# ADR-0058 — A coding-harness adapter holds each harness fact behind the team lead route

## Context

ADR-0054 chose Pi in RPC mode as the route to a team lead. The code then put Pi
facts in the route, the launch, the board dialog, the session parsers, and the
inspector. ADR-0053 already keeps the reader free of its harness. The team lead
side has no such line.

## Decision

`TeamLeadRoute` stays the port to the team leads. A new interface,
`CodingHarnessAdapter`, sits behind its RPC form. `epic-E9-design.md` holds the
signatures. The Pi adapter holds the command and flags, the lines on stdin and
stdout, the session parsers, the files of the extension, and the name of the agent
folder variable.

A harness that does not speak lines on stdin and stdout implements
`TeamLeadRoute` itself, as the replay route does.

The interface is proven with a scripted adapter in the tests, which differs from
Pi in line names, session format, and steer reply.

## Consequences

- A change of Pi stays in one folder.
- A second harness still needs a transcript dialect for `priority read`, and an
  extension with the board tools.
- The interface comes from one real case. A second harness can show that it fits
  Pi too closely.
- The launch script stays one script. It takes harness values as parameters.

## Value delivered

The engineer can add a harness without a change to the route, the steer gate, or
the board.

## Maps to

`priority-dev/hosts/durable/coding_harness` (new),
`priority-dev/hosts/durable/stop_delivery`, and
`priority-dev/hosts/durable/secret_sharing`.
