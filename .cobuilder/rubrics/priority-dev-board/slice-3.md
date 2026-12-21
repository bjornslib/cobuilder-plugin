# Rubric: Slice 3 — A host kill runs no board call twice

Feature: priority-dev-board
Epic: priority-dev-board/E1
Slice goal: After SIGKILL at each point of a call, a restart leaves the post on the board once or never, and never runs the call again.
Test command: `cd priority-dev && npm test --workspace probes/board_seat`

## Criteria

### C1 — A committed post stays single [CRITICAL]
**Must be true:** After a kill between the Durable commit and the `done` write, a restart leaves exactly one copy of the post.
**Evidence to check:**
- Run the kill run for this point. Count the posts on the board after the restart and after a second restart.
**Scoring:**
- 1.0 — one copy after both restarts
- 0.5 — one copy, checked after one restart only
- 0.0 — two copies, none, or no real SIGKILL

### C2 — An interrupted call never runs later [CRITICAL]
**Must be true:** After a kill while a call is queued, or in flight before the commit, its post never appears, also after the seat conversation loads and works again.
**Evidence to check:**
- Run both kill points. Check that the test makes a new call on the same seat, then counts posts.
**Scoring:**
- 1.0 — no late post at both points
- 0.5 — one point is proven
- 0.0 — a late post, or the seat is never used again

### C3 — The states tell the truth
**Must be true:** The store shows `queued`, `in-flight`, `unknown`, and `done` at the points that the design names. Each interrupted call has one pending outcome with the right text after two restarts.
**Evidence to check:**
- Read the state output of the kill run for each point.
**Scoring:**
- 1.0 — states and texts are right
- 0.5 — a state is right and its text is wrong
- 0.0 — a call has no outcome or two

### C4 — A late queued call never posts
**Must be true:** A call that waits past the budget gets `outcome unknown`, becomes `unknown`, never posts, and gets no pending outcome at a restart. Calls of one seat never overlap.
**Evidence to check:**
- Run the budget test. Read that it ends the slow call and then checks the board.
**Scoring:**
- 1.0 — every part holds
- 0.5 — the restart part is not checked
- 0.0 — the late call posts

### C5 — The record says how Durable behaves
**Must be true:** `spike-record.md` states, with output, whether Durable resumes an open seat turn after a restart, and what the host does about it.
**Evidence to check:**
- Read the section and repeat its run.
**Scoring:**
- 1.0 — stated, with output that repeats
- 0.5 — stated with no output
- 0.0 — missing or wrong

## Regression check

- All tests that passed before this slice must still pass.
- Files outside the slice scope must remain unchanged. Scope: `priority-dev/probes/board_seat/`, `priority-dev/package.json`, and the lock file. No file under `priority-dev/hosts/` or `priority-dev/core/` changes.

## Out of scope — do not penalise

- Who receives a pending outcome, and when: slice 4
- A restart of the real host: E3
