# Rubric: Slice 1 — A seat posts with no model call

Feature: priority-dev-board
Epic: priority-dev-board/E1
Slice goal: The record shows a post by a team lead's seat that the orchestrator reads, with zero calls to a model provider.
Test command: `cd priority-dev && npm test --workspace probes/board_seat`

## Criteria

### C1 — The real board runs the call [CRITICAL]
**Must be true:** A post by a seat appears in a thread that the orchestrator reads with its own board tool, on Durable 1.8.0 and Board 0.13.0.
**Evidence to check:**
- Run the test command.
- `npm ls @howaboua/pi-durable-board @earendil-works/pi-durable` in `priority-dev` shows 0.13.0 and 1.8.0.
- Read the tests: no fake replaces the board or the store.
**Scoring:**
- 1.0 — the post is read back through the real board tool
- 0.5 — the post is checked only in the store
- 0.0 — a fake board, a wrong version, or a failed test

### C2 — No model provider is called [CRITICAL]
**Must be true:** A board call of a seat makes no network request and needs no key.
**Evidence to check:**
- Unset every `*_API_KEY` variable and run the seat run of `run.md`.
- Find the test that fails on any `fetch` call, and break it once by hand to see it fail.
**Scoring:**
- 1.0 — zero requests, proven by a trap that can fail
- 0.5 — zero requests, with a trap that cannot fail
- 0.0 — a request, or no check

### C3 — Each post has the right author
**Must be true:** Posts of two seats and of the orchestrator show three different authors, and each maps to its member.
**Evidence to check:**
- Run the seat run and read the authors that it prints.
**Scoring:**
- 1.0 — all three are right
- 0.5 — two are right
- 0.0 — authors are mixed or missing

### C4 — Unsafe calls are refused
**Must be true:** The host refuses a status change, a foreign subscribe target, a `board_id`, and a post of 8001 characters. It accepts 8000. A refused call leaves the board unchanged.
**Evidence to check:**
- Read and run the refusal tests.
**Scoring:**
- 1.0 — every case holds
- 0.5 — one case is missing
- 0.0 — a refused call changes the board

### C5 — The record answers the open questions
**Must be true:** `spike-record.md` states the thread id characters against the steer pattern, the unread count, the board hooks of an idle seat, the address, and the time of 20 calls, each with quoted output.
**Evidence to check:**
- Read the record. Run the seat run again and compare the facts, not the times.
**Scoring:**
- 1.0 — each answer has output that a new run repeats
- 0.5 — one answer has no output
- 0.0 — two or more answers are missing or wrong

## Regression check

- All tests that passed before this slice must still pass.
- Files outside the slice scope must remain unchanged. Scope: `priority-dev/probes/board_seat/`, `priority-dev/package.json`, and the lock file. No file under `priority-dev/hosts/` or `priority-dev/core/` changes.

## Out of scope — do not penalise

- The Pi extension and the sandbox: slice 2
- Host kills: slices 3 and 4
- The steer gate and the wake rules: E2, E4, E5
