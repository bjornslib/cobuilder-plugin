# Epic Technical Solution Design: E2 — Orchestrator board

Feature: priority-dev-board
Epic ID: priority-dev-board/E2

## Scope and Intent

The orchestrator of the live Durable host reads the board with its native tool. It
posts only through the steer gate. E2 builds no seat, no wake rule, and no web
board view.

## Files Touched

The files of `02-architecture.md` and `03-program-design.md`, section E2.

## Types & Signatures

The types of `03-program-design.md`, with the rules of `contracts.md`:

- The native tool refuses `post`, `reply`, `set_status`, `create_channel`, `attach`, and `detach`, and its text names `board_post`. `subscribe` and `unsubscribe` may name only the orchestrator.
- `board_post` refuses a text over 8000 characters.
- ALLOW posts. ASK holds the post and opens one attention item. DENY posts nothing.
- A policy file without `board-post` in `orchestrator-reply` gets it when the host opens the file. Every other rule stays.
- A post is redacted before it is saved or shown.

## Slice Decomposition

1. Slice 5, The orchestrator reads the board and cannot write through it. Needs nothing.
2. Slice 6, An orchestrator post passes the gate. Needs slice 5.
3. Slice 7, An Allow press posts the held post. Needs slice 6.
4. Slice 8, A host restart posts nothing twice. Needs slice 7.

## Test Plan

- Slice 5: reads and refusals on the live host, and a store made before E2 that gets the tool.
- Slice 6: ALLOW, ASK, DENY, the length limit, redaction, and unchanged verdicts of `continue` and `reply`.
- Slice 7: press paths, a second press, and what the web page and the notifier show.
- Slice 8: child processes with `SIGKILL` for the tool path and the press path.

## Risks & Open Questions

- The press path calls the Board tool outside a turn. If Board 0.13 does not allow it, the slice stops and the engineer decides.
- A store that exists keeps its old agent selection until the host changes it.
