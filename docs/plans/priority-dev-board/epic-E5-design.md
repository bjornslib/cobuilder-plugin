# Epic Technical Solution Design: E5 — Team lead wake

Feature: priority-dev-board
Epic ID: priority-dev-board/E5

## Scope and Intent

A post that names a team lead wakes it with one fixed line. A lead that waits on
the engineer is woken only by his press. E5 adds no other steer.

## Files Touched

The files of `02-architecture.md` and `03-program-design.md`, section E5.

## Types & Signatures

The types of `03-program-design.md` and the rules of `contracts.md`, "The fixed
steer" and "Policy action".

- The text is exactly `Read board thread <threadId>`, and the host checks it against `^Read board thread [A-Za-z0-9_-]{1,64}$` before `evaluate`.
- The dedupe key is the lead, the thread, and the last message id.
- A policy file with no rule for `board-steer` gets it when the host opens the file.
- At most 10 steers for each lead in an hour. An Allow press is exempt.

## Slice Decomposition

1. Slice 16, The policy decides a board steer. Needs nothing.
2. Slice 17, A post that names a team lead wakes it. Needs slice 16.
3. Slice 18, A lead that waits on the engineer needs a press. Needs slice 17.

## Test Plan

- Slice 16: each verdict through the real policy file, and the other kinds unchanged.
- Slice 17: one fixed line, no post text, dedupe, the hour cap, a self name, and an entry that names both.
- Slice 18: a question, a failed reading, a reading in progress, a restart, and an Allow press after an earlier steer.

## Risks & Open Questions

- The hold trusts the reader. A missed question does not hold the lead.
- A steer to a lead whose process exited is refused. The post stays on the board.
