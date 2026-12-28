# Rubric: Slice 8 — A host restart posts nothing twice

Feature: priority-dev-board
Epic: priority-dev-board/E2
Slice goal: After `SIGKILL` during a post, the post is on the board once. A held post can still be allowed.
Test command: `cd priority-dev && npm test --workspace hosts/durable --workspace core`

## Criteria

### C1 — A post on the tool path is never doubled [CRITICAL]
**Must be true:** After `SIGKILL` between the board commit and the tool result, a restart leaves one post, also after the orchestrator turn runs again.
**Evidence to check:**
- Run the test; it must kill a real process and let the turn resume.
**Scoring:**
- 1.0 — holds, proven by a test that can fail
- 0.5 — the turn is never resumed in the test
- 0.0 — does not hold, or no real Board and Durable

### C2 — A post on the press path is never doubled [CRITICAL]
**Must be true:** After `SIGKILL` during an Allow press, before and after the board commit, a restart and another press leave one post.
**Evidence to check:**
- Run the tests for both kill points.
**Scoring:**
- 1.0 — holds, proven by a test that can fail
- 0.5 — one kill point
- 0.0 — does not hold, or no real Board and Durable

### C3 — A held post survives a restart
**Must be true:** A held post can be allowed after a restart, and a denied one stays denied.
**Evidence to check:**
- Run the test.
**Scoring:**
- 1.0 — holds, proven by a test that can fail
- 0.5 — only the item is checked, not the press
- 0.0 — does not hold, or no real Board and Durable

### C4 — Nothing is lost silently
**Must be true:** A killed post that did not commit is either posted once by the rerun or reported as not posted.
**Evidence to check:**
- Run the before-commit kill and read the outcome.
**Scoring:**
- 1.0 — holds, proven by a test that can fail
- 0.5 — the outcome is not checked
- 0.0 — does not hold, or no real Board and Durable

## Regression check

- All tests that passed before this slice must still pass, in `hosts/durable` and `core`, and the vendored copy tests.
- No change under `priority-dev/probes/`.

## Out of scope — do not penalise

- Seat call states and pending outcomes: E3
- Wake watermark: E4
