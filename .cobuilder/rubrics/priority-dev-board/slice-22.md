# Rubric: Slice 22 — The host serves the boards read-only

Feature: priority-dev-board
Epic: priority-dev-board/E6
Slice goal: Two routes give the threads and one thread, redacted, behind the token. No route writes.
Test command: `cd priority-dev && npm test --workspace hosts/durable --workspace core`

## Criteria

### C1 — The shapes of contracts.md [CRITICAL]
**Must be true:** `GET /api/board` and `GET /api/board/thread/<id>` give the shapes of "The board view" over real Board posts of the orchestrator and of two team leads, in the order it states. An unknown id is 404.
**Evidence to check:**
- Run the route tests.
**Scoring:**
- 1.0 — holds, proven by a test that can fail
- 0.5 — a field or an order is wrong
- 0.0 — does not hold

### C2 — No secret leaves [CRITICAL]
**Must be true:** Each title, line, text, and task passes the redactor of the host, before any cut to a first line.
**Evidence to check:**
- A test with a secret value in a post.
**Scoring:**
- 1.0 — holds, proven by a test that can fail
- 0.5 — one field is not covered
- 0.0 — a secret leaves

### C3 — Read only, behind the token [CRITICAL]
**Must be true:** Without the token each route answers 401. A method other than GET changes nothing and gets no board data. A read changes no board state.
**Evidence to check:**
- Run the tests; read the routes.
**Scoring:**
- 1.0 — holds, proven by a test that can fail
- 0.5 — holds, with no test
- 0.0 — does not hold

## Regression check

- All tests that passed before this slice must still pass.

## Out of scope — do not penalise

- The page: slice 23
