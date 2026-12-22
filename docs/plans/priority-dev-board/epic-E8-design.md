# Epic Technical Solution Design: E8 — Board-first prompts

Feature: priority-dev-board
Epic ID: priority-dev-board/E8

## Options (not built)

The engineer asked on 2026-12-22 for three options and one recommendation, and
for no build. The live runs of E4, E5, and E7 show that a lead posts, reads, and
replies well when its task says so. E8 is about a lead that does it unasked.

| Option | What it does | For | Against |
|---|---|---|---|
| A. Prompt section and member line | A prompt section, for the lead only, says when to post and whom to name. Each board result lists the members. The orchestrator text says the same. | Smallest change. A sub agent does not get a custom section. | A model can ignore it, or post too much. The wake caps bound the cost. |
| B. The host posts for the lead | At a stop that reports a blocker, the host writes the post itself. | A post always happens. | It repeats the stop that the orchestrator already gets. The host then speaks for the lead. It helps only at a stop. |
| C. A tool `raise_blocker` | A second tool of the lead with a field `to` that lists the members. | A tool is a stronger cue than prose. | A new tool on the bridge, more code, and a list that can go stale. Its `promptSnippet` would reach sub agents. |

**Recommended: A.** It is the cheapest way to learn if a prompt is enough. Keep
the lead text in one place, so that a host can change it with a variable. Then run
one scenario three times: a lead meets a blocker and no task text names the board.
If the lead posts in fewer than two of the runs, build C.

`pi --append-system-prompt` is not a way to do A: a sub agent inherits that text.
This is from the source of pi-subagents 0.27.0, and no live run checked it.

The sections below hold the plan of option A. Slice 19 waits for the choice.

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
