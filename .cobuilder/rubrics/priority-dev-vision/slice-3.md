# Rubric: Slice 3 — Waiting-work report

Feature: priority-dev-vision
Epic: priority-dev-vision/E1
Slice goal: `waiting_work_report.ts` prints the conversations, the pending steers, and the attention items of a store as JSON, and it opens the store read-only beside a running host
Test command: `cd priority-dev && npm test --workspace hosts/durable`

## Criteria

### C1 — The status JSON lists what waits [CRITICAL]
**Must be true:** `waiting_work_report.ts --store <file>` prints JSON with `conversations` (id, role, busy), `pendingSteers`, and `attention`.
**Evidence to check:**
- Run `cd priority-dev && npm test --workspace hosts/durable`. Read `engineer_sees_waiting_work/waiting_work_report.test.ts` for the shape assertions.
**Scoring:**
- 1.0 — all three keys tested on a fixture
- 0.5 — one or two keys
- 0.0 — no test, or the test fails

### C2 — The command never writes the store [CRITICAL]
**Must be true:** The command opens the store read-only. A test checks that the file bytes do not change, and that the command runs while another process holds the store open.
**Evidence to check:**
- Read `engineer_sees_waiting_work/waiting_work_report.test.ts` for the byte check and the second open.
**Scoring:**
- 1.0 — both tested
- 0.5 — only the byte check
- 0.0 — neither

## Regression check

- All tests that passed before this slice must still pass.
- Files outside the slice scope must remain unchanged. Scope: priority-dev/hosts/durable/, and the evidence file of this slice.

## Out of scope — do not penalise

- Pending steers that a real steer tool writes: slice 9
- Attention items that a real gate opens: slice 12
