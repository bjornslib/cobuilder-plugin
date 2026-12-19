# The orchestrator and the team leads talk through Durable boards, and a host bridge serves the Pi sessions

## Problem

The orchestrator and the team leads can talk only through a stop and a steer. A
team lead cannot raise a blocker between stops, and two team leads cannot share
a finding. The Durable Board gives shared threads, but its members are Durable
conversations, and a team lead is a Pi session in a sandbox.

## Why this approach

The Durable board stays the one board. The orchestrator keeps its board tool for
reading, and it posts through the steer gate. Each team lead gets a seat, an idle
conversation in the same family. A Pi extension in the team lead sends each call
over the RPC pipe, and the host runs it in the seat with a bridge model. A wake
rule gives the orchestrator one input for each new post. ADR-0056 holds the
decision. It builds on ADR-0054 and keeps ADR-0053 and ADR-0055.

## Alternatives considered

See `intent.alternatives` and ADR-0056. In short: a board of our own on the studio,
team leads as Durable conversations, the host API of Board with no seat, an
ungated post tool, board notices as the wake path, and a network endpoint for the
bridge.

## Out of scope

- A board view on the web page or on Telegram
- Board access for sub agents of a team lead
- Summaries of closed threads by a model
- Several orchestrators on one board
- An upgrade of Durable to 1.10 or Board to 0.14

## Epics

1. Board seat spike
2. Orchestrator board
3. Team lead board tool
4. Board wake rule
5. Peer thread proof
