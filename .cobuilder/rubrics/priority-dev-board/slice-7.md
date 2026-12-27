# Rubric: Slice 7 — An Allow press posts the held post

Feature: priority-dev-board
Epic: priority-dev-board/E2
Slice goal: An Allow press posts the held text once. A second press or a Deny posts nothing more.
Test command: `cd priority-dev && npm test --workspace hosts/durable --workspace core`

## Criteria

### C1 — Allow posts the held text once [CRITICAL]
**Must be true:** An Allow press saves exactly the held post as the orchestrator, and a second Allow saves nothing more.
**Evidence to check:**
- Run the press tests and count posts; also two concurrent presses.
**Scoring:**
- 1.0 — holds, proven by a test that can fail
- 0.5 — no second-press or concurrency check
- 0.0 — does not hold, or no real Board and Durable

### C2 — Deny and unknown post nothing [CRITICAL]
**Must be true:** Deny, a press on a closed item, and a press on a denied item save nothing.
**Evidence to check:**
- Run the tests.
**Scoring:**
- 1.0 — holds, proven by a test that can fail
- 0.5 — one path is untested
- 0.0 — does not hold, or no real Board and Durable

### C3 — The engineer sees what he allows
**Must be true:** The attention item on the web page and in the notice shows the full post text, the thread or channel, and who is notified.
**Evidence to check:**
- Read the web state test and the notifier test.
**Scoring:**
- 1.0 — holds, proven by a test that can fail
- 0.5 — text shown without its target
- 0.0 — does not hold, or no real Board and Durable

### C4 — Steer presses still work
**Must be true:** An Allow press on a steer item behaves as before.
**Evidence to check:**
- Run the existing press tests.
**Scoring:**
- 1.0 — holds, proven by a test that can fail
- 0.5 — -
- 0.0 — does not hold, or no real Board and Durable

## Regression check

- All tests that passed before this slice must still pass, in `hosts/durable` and `core`, and the vendored copy tests.
- No change under `priority-dev/probes/`.

## Out of scope — do not penalise

- Restart behaviour: slice 8
- New screens: none
- Wake rules
