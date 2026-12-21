# Epic Technical Solution Design: E1 — Board seat spike

Feature: priority-dev-board
Epic ID: priority-dev-board/E1

## Scope and Intent

E1 answers the open questions of ADR-0056 with real runs, before the host changes.
The build stops after E1, pass or fail, and the engineer reviews `spike-record.md`.
E1 changes no file under `priority-dev/hosts/` or `priority-dev/core/`.

The program stops if a seat cannot run the board tool of Board 0.13 on Durable 1.8
without a model call (`goal.json`, `abort_if`).

## Files Touched

The files of `03-program-design.md`, section Files.

## Types & Signatures

The types of `03-program-design.md`, with these rules:

- `requestId` is the id of the dialog. The host stores a call before it runs it.
- `BoardArgs` holds the allowed actions of `contracts.md`. The host refuses the others, a foreign `target_agent`, and a post over 8000 characters.
- The restart write runs before the Durable scheduler starts. It sets each `queued` or `in-flight` call to `unknown`, and it adds one pending outcome in the same store write.
- A `queued` call gets `not run: the host restarted`. An `in-flight` call gets `outcome unknown: the host restarted during the call`.
- `budgetMs` is 90000. A test gives a shorter value.
- The orchestrator runs on a scripted model in slices 1, 3, and 4.

## Slice Decomposition

1. Slice 1, A seat posts with no model call. Needs nothing. A failure here is the abort gate.
2. Slice 2, A sandboxed team lead posts from Pi. Needs slice 1.
3. Slice 3, A host kill runs no board call twice. Needs slice 1.
4. Slice 4, Each interrupted call is reported. Needs slice 3.

## Test Plan

- Slice 1: a post and a read by two seats, the author of each post, the refusals, and a fetch trap that fails on any network call. The run prints the thread ids against `^[A-Za-z0-9_-]{1,64}$`, the unread count, and the minimum, median, and maximum time of 20 calls.
- Slice 2: offline tests of the extension with a fake `ctx.ui.editor`. One live run on the studio: a post, a read, a post of 8000 characters, a steer during an open dialog, a sub agent that looks for `board`, and a host death during a dialog. The sandbox arguments are compared with the ones of today.
- Slice 3: a kill while queued, before the Durable commit, and after it. After each restart, the test waits for the seat to load, then counts the posts. A slow call holds the seat past the budget of the next one.
- Slice 4: a kill after the restart write, after the orchestrator send, before the response, and after the response. A second restart with no new post adds no copy. The next board call of the lead keeps its own result. A late post does not name the outcome again.

## Risks & Open Questions

- If Durable resumes an open seat turn before the restart write, the spike cancels that turn and records how.
- The live run depends on the studio and its model key. If the model refuses to call the tool, the record says so.
- The spike proves the restart with a scripted team lead. Slice 2 covers one real Pi process.
- The record states each failure as it happened. A failed check is a result, not a reason to change the check.
