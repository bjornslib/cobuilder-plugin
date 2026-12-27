# Epic Technical Solution Design: E3 — Team lead board tool

Feature: priority-dev-board
Epic ID: priority-dev-board/E3

## Scope and Intent

A team lead on route R2a posts and reads on the board through the live host. Only
the team lead has the `board` tool. E3 builds no wake rule and no `board-pending`
input.

## Files Touched

The files of `02-architecture.md` and `03-program-design.md`, section E3.

## Types & Signatures

The types of `contracts.md`, "Data models", and the interface of `03-program-design.md`.

- The host refuses `set_status`, `create_channel`, `attach`, `detach`, and `list_boards`. It refuses any `board_id`, a foreign `target_agent`, and a text over 8000 characters.
- At most 30 calls a minute for each team lead. Over the cap, the reason is `rate limited`.
- A result is one quoted data block. The host redacts vault values before it saves a post.
- Call states are `queued`, `in-flight`, `unknown`, and `done`, with a 90 second budget.
- The seat keeps the last read message id of each thread in the store.
- The write refusal of the orchestrator applies to the orchestrator conversation only.

## Slice Decomposition

1. Slice 9, A team lead's board call runs in its own seat. Needs nothing.
2. Slice 10, A team lead process is answered over its pipe. Needs the interface.
3. Slice 11, A sub agent gets no board tool. Needs slices 9 and 10.
4. Slice 12, A host restart runs no call twice and reports it. Needs slice 9.

## Test Plan

- Slice 9: two seats and the orchestrator on the live host, each refusal, the rate cap, redaction, and reuse of a seat by team lead id.
- Slice 10: a fake team lead process sends dialogs. The launch holds the extension and adds no bind.
- Slice 11: offline tests of the extension, and one live run with a sub agent.
- Slice 12: `SIGKILL` at each point of a call, and the budget.

## Risks & Open Questions

- Sub agents may load the extension in the same process. The probe must find a reliable mark.
- The host must cancel a seat turn that Durable resumes, before scheduling starts.
