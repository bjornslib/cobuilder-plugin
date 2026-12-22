# Epic Technical Solution Design: E4 — Orchestrator wake

Feature: priority-dev-board
Epic ID: priority-dev-board/E4

## Scope and Intent

The orchestrator wakes for board posts that name it, learns of interrupted calls
after a restart, and can start a stopped team lead again. E4 sends no steer to a
team lead for a post. That is E5.

## Files Touched

The files of `02-architecture.md` and `03-program-design.md`, section E4.

## Types & Signatures

The types of `03-program-design.md`, with the rules of `contracts.md`, "The wake
input" and "Restart of a team lead".

## Slice Decomposition

1. Slice 13, The orchestrator starts a stopped team lead again. Needs nothing.
2. Slice 14, A post that names the orchestrator wakes it once. Needs nothing.
3. Slice 15, A restart reports each interrupted call. Needs slice 14.

## Test Plan

- Slice 13: a host restart, then the tool; the same session file and folders; the steer gate knows the lead; a pending outcome reaches its next call.
- Slice 14: one input for each group, the outbox, the 5 second join, the cap of 50, no wake for an own post, and a kill before the outbox removal.
- Slice 15: the input after a restart, its request id, the mark, and no copy on a further restart.

## Risks & Open Questions

- A lost wake is worse than a repeated one. The design allows at most one repeat.
- A restarted Pi may continue a turn by itself. The tool sends no task.
