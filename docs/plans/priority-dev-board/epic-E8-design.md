# Epic Technical Solution Design: E8 — Board-first prompts

Feature: priority-dev-board
Epic ID: priority-dev-board/E8

## Scope and Intent

Team leads and the orchestrator are told to talk on the board between stops. A
lead learns the addresses that it can name. E8 adds no tool, route, or cap.

## Files Touched

The files of `02-architecture.md`, section E8.

## Types & Signatures

The rules of `contracts.md`, "Board-first prompts".

- Each ok board result of a team lead ends its data block with one line:
  `members: /root (orchestrator), <other leads>; you: <own address>`.
- The Pi extension sets `systemPromptOptions.sections.board_guidance` in mode rpc
  only. It sets no `promptSnippet` and no `promptGuidelines`.
- The orchestrator text is part of `ORCHESTRATOR_INSTRUCTIONS`.

## Slice Decomposition

1. Slice 19, Leads and the orchestrator talk on the board. Needs slice 18.

## Test Plan

- The member line with two leads, with one lead, and after a host restart. A
  refused call has none.
- The prompt section in mode rpc and in mode print.
- A blind pass of the two texts. The live run is separate evidence.

## Risks & Open Questions

- A prompt does not force a model to post. Only a live run shows the habit.
- A stopped lead stays in the list. A post that names it is refused at the wake.
