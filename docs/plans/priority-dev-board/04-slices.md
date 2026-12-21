# Slices: priority-dev-board

Gate 4a for epic E1 only. E2 to E7 get their slices after the engineer reviews
the outcome of E1. Slices 2 and 3 need slice 1. Slice 4 needs slice 3.

Test command: `cd priority-dev && npm test --workspace probes/board_seat`

Rubrics path: `.cobuilder/rubrics/priority-dev-board/`.

## Program slices

| # | Epic | Slice | Ends with | Score | State |
|---|---|---|---|---|---|
| | **`priority-dev-board/E1` — Board seat spike.** A board call runs as a team lead, from a sandbox and across a host kill. | | | | |
| 1 | `priority-dev-board/E1` | **A seat posts with no model call** | The record shows a post by a team lead's seat that the orchestrator reads, with zero calls to a model provider. It states the author address, the thread id characters, the unread count, and the time of 20 calls |  | pending |
| 2 | `priority-dev-board/E1` | **A sandboxed team lead posts from Pi** | The record shows a live Pi team lead in its sandbox post and read a reply through the dialog. It states the size limit, the steer during a dialog, sub agent access, the time of a call, and what Pi does when the host dies |  | pending |
| 3 | `priority-dev-board/E1` | **A host kill runs no board call twice** | After `SIGKILL` at each point of a call, a restart leaves the post on the board once or never, and never runs the call again. A call that waits over its budget never posts |  | pending |
| 4 | `priority-dev-board/E1` | **Each interrupted call is reported** | After a kill, the orchestrator and the restarted team lead each get the outcome of the call. The only repeats are the ones that the design states |  | pending |
