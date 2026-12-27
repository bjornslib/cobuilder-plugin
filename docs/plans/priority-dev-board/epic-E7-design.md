# Epic Technical Solution Design: E7 — Peer thread proof

Feature: priority-dev-board
Epic ID: priority-dev-board/E7

## Scope and Intent

A live run shows two team leads on one repo. One posts a blocker, the other
replies in the same thread, and the first reads the reply. A scenario repeats it.
E7 adds no product behaviour.

## Files Touched

| Path | Change |
|---|---|
| `priority-dev/hosts/durable/scenario_run/` | The check `peerReply`; `PRIORITY_VAULT_DIR` |
| `priority-dev/scenarios/peer-thread.json` | New |

## Types & Signatures

- Check `{ "peerReply": "<marker>" }`: a `board` result of the run shows a thread
  whose root post is by one team lead, and a reply with the marker by another.
  `/root` is not a team lead.
- `PRIORITY_VAULT_DIR`: the vault folder on the studio that the runner and its
  host use. The `.env` beside it holds the keys. Default: the folder of today.

## Slice Decomposition

1. Slice 21, A scenario proves a peer thread. Needs slice 20.

## Test Plan

- The check over fabricated board results: peer reply, own reply, orchestrator
  reply, no marker, and a result that is not JSON.
- The variable: the host arguments and the key file.
- The live run of the scenario.

## Risks & Open Questions

- The addresses reach the first lead through the task that the orchestrator
  writes. E8 holds the other ways.
