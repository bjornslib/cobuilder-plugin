# Rubric: Slice 16 — An OMP question

Feature: priority-dev-pi-extension
Epic: priority-dev-pi-extension/E7
Slice goal: When probe E1 shows that OMP's `ask` call can be held, an `ask` call with `questions[]` opens the question card and Send answers it, and an HTML-only call gets no reading. When the probe shows it cannot, the OMP dialog opens as usual and the reader adds nothing. A test covers the branch that the probe chose
Test command: cd priority-dev && npm test --workspace hosts/pi

Design sources: `epic-E7-design.md` (slice 16 detail), `interaction-design.md` (IxD) section 5.5 and the decision of 2026-11-25 (no read-only card beside the OMP dialog), `contracts.md` "Host events" question row, `ui-spec.jsonc` (`QuestionCard`, `HostDialog`). This slice is a branch on `priority-dev/probes/host-probe/probe-record.md`. The validator scores the branch that the record chose, and only that branch. Live captures go under `docs/plans/priority-dev-pi-extension/evidence-live/`.

## Criteria

### C1 — The code follows the branch that the probe record chose [CRITICAL]
**Must be true:** `probe-record.md` states one answer to "can the OMP `ask` call be held and answered": hold works, or hold does not work. The code names the same branch in one constant (`OMP_ASK_BRANCH`: `hold` or `dialog-only`), and a comment above it names the record. The code builds that branch and not the other.
**Evidence to check:**
- Read the "ask" answer in `priority-dev/probes/host-probe/probe-record.md` and its quoted `probe.jsonl` lines.
- Read `priority-dev/hosts/pi/question_hold.ts`: the constant and its comment. Compare it with the record. If they differ, score 0.0 and stop.
- `grep -n "OMP_ASK_BRANCH" priority-dev/hosts/pi/`: the tests use the same constant.
**Scoring:**
- 1.0 — the record, the constant, and the built behaviour agree.
- 0.5 — they agree, but the comment does not name the record, or both branches are built.
- 0.0 — they disagree, or the record gives no clear answer and the slice went on anyway (it should have stopped and reported to the main agent).

### C2 — If the record chose `hold`: an `ask` call with `questions[]` opens the card and Send answers it [CRITICAL]
Score this criterion only when the record chose `hold`. When it chose `dialog-only`, score this criterion 1.0 and note "not applicable".
**Must be true:** a main-loop OMP `ask` call with `questions[]` enqueues one question reading with `--open-question`, opens the question card focused (the card of slice 15, same rows), and stays held. `s` with every question answered resolves the `ask` call in the result shape that the record quotes. `d` declines. A subagent call passes through with no card (IxD 5.5, 4.1; ui-spec `QuestionCard`).
**Evidence to check:**
- Run `cd priority-dev && npm test --workspace hosts/pi`.
- Read the hold-branch cases in `tests/question_hold.test.ts`: enqueue count, card open, pending call, send result shape (compared with the shape in the record), decline, and the subagent pass-through.
- Read `tests/question_file.test.ts`: the OMP `ask` input shape from the record maps to `Question[]`.
**Scoring:**
- 1.0 — all listed cases tested, and the result shape equals the record's quoted shape.
- 0.5 — the hold and send are tested, but the shape is not compared with the record, or the subagent case is missing.
- 0.0 — no hold-branch test, or the result shape differs from the record.

### C3 — If the record chose `hold`: an HTML-only call gets no card and no reading
Score this criterion only when the record chose `hold`. When it chose `dialog-only`, score it 1.0 and note "not applicable".
**Must be true:** an `ask` call with no `questions[]` (an HTML form only) enqueues nothing, writes no question file, opens no card, and passes through to OMP unchanged. This also holds when the call has a form and `questions[]` is empty (IxD 5.5 edge cases).
**Evidence to check:**
- The HTML-only cases in `question_hold.test.ts` and the `null` case in `question_file.test.ts`: zero counts for enqueue, file write, and `ui.custom`.
**Scoring:**
- 1.0 — tested with zero counts.
- 0.5 — the file or the queue is checked, but not both with the card.
- 0.0 — an HTML-only call gets a reading or a card.

### C4 — If the record chose `dialog-only`: the reader adds nothing to an `ask` call [CRITICAL]
Score this criterion only when the record chose `dialog-only`. When it chose `hold`, score it 1.0 and note "not applicable".
**Must be true:** an `ask` call in OMP leaves the fake `pi` with zero queue calls, zero `ui.custom` calls, zero question-file writes, and zero store writes. The reader registers no hook for `ask`. OMP's own dialog opens as usual. The next turn-end stop still reads (IxD 5.5 branch 2). No read-only card exists.
**Evidence to check:**
- The dialog-only test in `question_hold.test.ts`: an `ask` event followed by a turn-end stop, with the counts above for the first and one process call for the second.
- `grep -n "ask" priority-dev/hosts/pi/index.ts`: no registration for the OMP `ask` call in this branch.
**Scoring:**
- 1.0 — all four zero counts and the later stop are tested.
- 0.5 — the zero counts are tested, but the later stop is not.
- 0.0 — the reader shows a card, a reading, or a mark for an `ask` call.

### C5 — A test names and covers the chosen branch
**Must be true:** at least one test is named for the chosen branch, uses `OMP_ASK_BRANCH`, and fails if the code takes the other branch. It does not pass for both branches.
**Evidence to check:**
- Read the tests in `question_hold.test.ts`. Change the constant by hand to the other value in a scratch copy and run the tests: at least one test must fail. Restore the file after the check.
**Scoring:**
- 1.0 — the other value makes a test fail.
- 0.5 — a test exists for the branch, but it also passes with the other value.
- 0.0 — no test names the branch.

### C6 — It matches the live behaviour in a real OMP
**Must be true:** in a real OMP session with the reader on, a real `ask` call behaves as the chosen branch says. Hold branch: the card is on screen, and the answered call shows its answer in the agent's next message. Dialog-only branch: OMP's own dialog is on screen and the pane is absent.
**Evidence to check:**
- Read `docs/plans/priority-dev-pi-extension/evidence-live/slice-16-omp.txt`: raw `tmux capture-pane -p` output of the branch, the host name, version, date, and command line, and the quoted `probe.jsonl` line from the record that shows the branch.
**Scoring:**
- 1.0 — the capture shows the chosen branch and the quoted line matches `probe-record.md`.
- 0.5 — the capture exists, but shows only the start (the card or the dialog) with no outcome.
- 0.0 — the file is missing, or it shows the other branch.

## Regression check
- `cd priority-dev && npm test --workspaces` passes: all E6 tests and the slice 15 tests still pass.
- The Pi `AskUserQuestion` behaviour of slice 15 is unchanged.
- `claude plugin test priority-dev/hosts/claude-code` passes with the 25 test files unchanged.
- Files outside the slice stay unchanged, except `priority-dev/hosts/pi/**` and `docs/plans/priority-dev-pi-extension/evidence-live/`.

## Out of scope — do not penalise
- The Pi `AskUserQuestion` tool, its card, and its dialog fallback (slice 15).
- A read-only card beside the OMP dialog. The engineer refused it.
- The code of the branch that the record did not choose.
- The `priority_read` tool (slice 14).
- The orchestrator and `child.question` (slices 17 to 20).
