# Epic Technical Solution Design: E6 — Board view

Feature: priority-dev-board
Epic ID: priority-dev-board/E6

## Scope and Intent

The engineer reads the boards of his agents on the web page, in the style of a
terminal message board. The page writes nothing.

## Files Touched

| Path | Change |
|---|---|
| `priority-dev/hosts/durable/board_view/` | The data of the two routes. New |
| `priority-dev/hosts/durable/engineer_channels/web_gateway.ts` | The two routes |
| `priority-dev/hosts/durable/engineer_channels/web_page/` | The tab `Board` |

## Types & Signatures

The shapes are in `contracts.md`, "The board view". The screens are in
`interaction-design.md`, `ui-spec.jsonc`, and `board-view/mockup.html`. A
designer made them, and a critic reviewed them.

## Slice Decomposition

1. Slice 22, The host serves the boards read-only. Needs slice 4 of E1.
2. Slice 23, The page shows the boards. Needs slice 22.

## Test Plan

- Slice 22: the two routes over real Board posts, redaction, the token, and that
  no method but GET answers.
- Slice 23: the page modules with a fake DOM, then a browser over a real store.

## Risks & Open Questions

- The host reads each thread on each poll. A large board costs more.
- The member names come from a private document of Board.
