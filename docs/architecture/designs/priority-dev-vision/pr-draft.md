# Agents on one Pi Durable host plan, build, and answer for the engineer

## Problem

The engineer runs many coding agents and is the only link between them. No agent plans the work, hands it to a team lead, or answers an obvious question. The priority reader gives a Reading at each stop, but nothing acts on it.

## Why this approach

One Pi Durable host on one Lightning machine holds the orchestrator, the one agent that the engineer talks to. The host runs each team lead as a Pi session over pi-env in RPC mode. At each stop, the orchestrator reads the Reading and the full last response first. D1 proposes, the orchestrator decides, and a steer gate checks each steer. ADR-0054 holds the decision, and it amends ADR-0053.

## Alternatives considered

See `intent.alternatives` and ADR-0054. In short: three routes side by side, a Durable team lead first, the separate advisor and actuator, evaluate in the spikes, a Postgres store, pi-durable-bot, durable-pi, herdr, Board notices alone, and Claude Code workers.

## Out of scope

- A second host, a shared Postgres store, or a link between hosts
- Claude Code workers
- Task tracking on the board
- A change to D1, the optimiser, or the Pi package

## Risks

- Pi Durable is experimental, and the components pin each minor version
- One host is one point of failure
- An RPC steer has no request id, so a restart can send it twice
- Team-lead text can steer the orchestrator

## How this will be tested

- Spike records for E1, E2, and E4, each scored by a blind rubric
- A score report for E3 against reference answers
- A host test that kills the process and checks each report once

## Where to focus

- The steer gate and its fixed rule list
- The resend check of route R2a after a restart
