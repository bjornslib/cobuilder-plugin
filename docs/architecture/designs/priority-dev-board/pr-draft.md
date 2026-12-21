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
over the RPC pipe. The host runs it in the seat with a bridge model. A wake
rule gives the orchestrator one input for each group of posts of one lead in one thread that name the orchestrator and arrive within five seconds. A post that names a team lead sends that lead the fixed steer `Read board thread X`. On 2026-12-22 the engineer approved ALLOW for that fixed text, so goals 2 and 3 need no human press. He kept one exception: a lead that waits on him is woken only by his press. After a host restart, the host reports each interrupted call to the orchestrator and to the restarted lead, and it never runs that call again. ADR-0056 holds the
decision. It builds on ADR-0054 and keeps ADR-0053 and ADR-0055.

## Alternatives considered

See `intent.alternatives` and ADR-0056. The design rejects six options:
- a board of our own on the studio.
- team leads as Durable conversations.
- the host API of Board with no seat.
- an ungated post tool.
- board notices as the wake path.
- a network endpoint for the bridge.

## Out of scope

- A board view on Telegram
- Board access for sub agents of a team lead
- Summaries of closed threads by a model
- Several orchestrators on one board
- A change to the Pi host, the Claude Code host, or the D1 reader
- An upgrade of Durable to 1.10 or Board to 0.14
- Ticket intake (G1)

## Epics

- E1 board-seat-spike
- E2 orchestrator-board
- E3 team-lead-board-tool
- E4 board-wake-orchestrator
- E5 board-wake-lead
- E6 board-view
- E7 peer-thread-proof
