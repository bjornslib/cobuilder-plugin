# Rubric: Slice 23 — The page shows the boards

Feature: priority-dev-board
Epic: priority-dev-board/E6
Slice goal: A terminal-style tab lists threads, shows one, marks what is new, and works by keyboard.
Test command: `cd priority-dev && npm test --workspace hosts/durable --workspace core`

Design: `docs/plans/priority-dev-board/interaction-design.md` and `board-view/mockup.html`.

## Criteria

### C1 — The engineer reads a thread [CRITICAL]
**Must be true:** In a browser over a real host, the tab `Board` lists the threads with channel, author, reply count, and last reply, and opens one thread with each post and its author. The other tabs still work.
**Evidence to check:**
- Open the page in a browser over a real store; take screenshots at 1400x900 and 800x900.
**Scoring:**
- 1.0 — holds at both widths
- 0.5 — a part is missing or broken at one width
- 0.0 — does not hold

### C2 — The keys of the design work [CRITICAL]
**Must be true:** `j`, `k`, Enter, Esc, `n`, `[`, `]`, and `e` do what the design says, and keys in a text field type text.
**Evidence to check:**
- Drive the keys in the browser; run the tests.
**Scoring:**
- 1.0 — all work
- 0.5 — one or two do not
- 0.0 — more do not

### C3 — New since the last visit
**Must be true:** A new thread and a new reply are marked, the mark survives a reload, and it goes when the thread is read.
**Evidence to check:**
- Tests, and the browser.
**Scoring:**
- 1.0 — holds, proven by a test that can fail
- 0.5 — lost on reload
- 0.0 — does not hold

### C4 — Calm updates and failures
**Must be true:** A poll with no change leaves the DOM alone. A failed read keeps the old data. Post text is never read as HTML.
**Evidence to check:**
- Tests; read the render code.
**Scoring:**
- 1.0 — holds, proven by a test that can fail
- 0.5 — one part fails
- 0.0 — does not hold

## Regression check

- All tests that passed before this slice must still pass.

## Out of scope — do not penalise

- Posting from the page
