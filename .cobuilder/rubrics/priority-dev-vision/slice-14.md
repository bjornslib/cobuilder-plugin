# Rubric: Slice 14 — A blocker gets an answer

Feature: priority-dev-vision
Epic: priority-dev-vision/E7
Slice goal: A team lead posts a blocker, the wake rule wakes the receiver, the receiver replies, and the thread holds both posts
Test command: `cd priority-dev && npm test --workspace hosts/durable`

## Criteria

### C1 — A post wakes the receiver [CRITICAL]
**Must be true:** A team lead posts a blocker on a Board thread. The wake rule admits one input to the receiver, the receiver replies in the thread, and the thread holds both posts.
**Evidence to check:**
- Run `cd priority-dev && npm test --workspace hosts/durable`. Read `blockers_get_answered/agent_board_thread.test.ts`.
**Scoring:**
- 1.0 — the wake, the reply, and both posts
- 0.5 — the post and the wake
- 0.0 — no test

### C2 — Task state stays out
**Must be true:** The Board code calls no `tracker.py` operation and stores no slice state.
**Evidence to check:**
- `grep -n 'tracker' priority-dev/hosts/durable/blockers_get_answered/agent_board_thread.ts` finds none.
**Scoring:**
- 1.0 — none
- 0.5 — —
- 0.0 — a tracker call

## Regression check

- All tests that passed before this slice must still pass.
- Files outside the slice scope must remain unchanged. Scope: priority-dev/hosts/durable/, and the evidence file of this slice.

## Out of scope — do not penalise

- Peer threads between orchestrators: E9
