# Rubric: Slice 15 — A Pi question in the pane

Feature: priority-dev-pi-extension
Epic: priority-dev-pi-extension/E7
Slice goal: With the reader on, an `AskUserQuestion` call in Pi opens the question card in the pane, holds the call, and Send returns the answers. The reading fills in under the card with `stop_kind: question`. When the hold fails, the host dialog opens and the reading shows beside it
Test command: cd priority-dev && npm test --workspace hosts/pi

Design sources: `epic-E7-design.md`, `interaction-design.md` (IxD) sections 3.3, 4.1, 5.4, 6.2, 7.4, `ui-spec.jsonc` (`QuestionCard`, `OptionRow`, `DraftBlock`, `HostDialog`), ADR-0052 (answer shape, Send never waits). The slice depends on the probe record `priority-dev/probes/host-probe/probe-record.md` (slice 4): the hold must last as long as the engineer needs, and the record names how the package tells a main-loop call from a subagent call. Also `npm test --workspace core` covers the core file this slice adds. Live captures go under `docs/plans/priority-dev-pi-extension/evidence-live/`.

## Criteria

### C1 — The call is held, and Send returns the answers in the Claude Code shape [CRITICAL]
**Must be true:** with the reader on, in the main loop, `execute()` of the package's `AskUserQuestion` tool writes the open-question file, enqueues one question reading, opens the pane focused on the question card, and stays pending. `s` with every question answered resolves the call with `details.answers` keyed by the question text, a multi-select answer comma-joined, and Other text replacing the picks of its question. `s` before every question has an answer leaves the call pending and shows the notice `Answer each question first`. `d` resolves with `The user declined to answer these questions.` and no answers. The card goes after Send and after Decline (IxD 4.1, 5.4; ADR-0052).
**Evidence to check:**
- Run `cd priority-dev && npm test --workspace hosts/pi && npm test --workspace core`.
- Read `hosts/pi/tests/question_hold.test.ts` (pending check, send, early send, decline, card removal) and `core/cards_generation/held_question.test.ts` (`answerOf`, `allAnswered`, comma-join, Other replaces picks).
- Read `probe-record.md`: the hold time it shows must cover a long wait, and the test must use the hold mechanism it names.
**Scoring:**
- 1.0 — all listed cases tested and pass, and the hold matches the probe record.
- 0.5 — send and decline work, but the early-send guard, comma-join, or Other rule is untested.
- 0.0 — the call resolves without a press, or the answers use another shape.

### C2 — The question card shows what the design says
**Must be true:** `paneLines` draws the card from the core's `questionView`, not from host text: each question with its number, header chip, and `(several)` when multi-select; options with `[•]` (one answer) or `[x]` (several) and their descriptions dim; an `Other: o to type` row; the `DraftBlock` lit only when every question has an answer, with `Source: <n> answers`; the key row `s Send   d Decline to answer`. `Edit` is dim on this card. The focus starts on the first option of question 1. `o` opens `ctx.ui.input` once, and a cancel writes nothing. `esc` only unfocuses and declines nothing. The header shows `ready` while the question reading runs, and no stale row shows for it (IxD 3.3, 6.2, 8.4; ui-spec `QuestionCard`).
**Evidence to check:**
- The added cases of `tests/reader_pane.test.ts`: expected rows come from `questionView` of the golden `question` file in `priority-dev/core/golden_readings`, not from literals.
- `grep -n "\[•\]\|\[x\]" priority-dev/hosts/pi/*.ts`: no marker string is built in the host.
**Scoring:**
- 1.0 — rows, markers, lit rule, dim Edit, start focus, `o`, and `esc` are tested against `questionView`.
- 0.5 — the rows are tested, but the key states or `o` are not.
- 0.0 — the host builds the card text itself.

### C3 — The reading fills in under the card and never changes the picks [CRITICAL]
**Must be true:** the question job runs `priority read --open-question <file>`, and the saved Reading has `stop_kind: question` and the questions. It appears under the card when it lands. It never changes `picks` or `other`. Send works before the reading arrives. The answers reach the mark whether Send or the reading comes first (`Mark.answers`). A failed question reading leaves the card in place and saves a failed reading (IxD 5.4, 7.1; ADR-0052).
**Evidence to check:**
- The tests in `question_hold.test.ts`: both orders (answers first, reading first), a deep-equality check of `picks` before and after the reading, a failed process case, and the argv check for `--open-question`.
- Read `hosts/pi/question_file.ts` and its test: the path ends `reports/logs/live/ask/<id>.questions.json`.
**Scoring:**
- 1.0 — both orders, the picks check, the failed case, and the argv check pass.
- 0.5 — one order only, or no failed case.
- 0.0 — Send waits for the reading, or the reading overwrites a pick.

### C4 — A call that cannot be held opens the host dialog, and the reading shows beside it
**Must be true:** when the reader is off, when a subagent calls the tool, or when settings are missing, the tool opens `ctx.ui.select` for each question and `ctx.ui.input` for Other, enqueues no reading, and draws no card. When the hold fails (the overlay handle is null, or the enqueue throws), the dialogs open, and the reading still runs and shows in the notify band summary when it lands. With no UI (`ctx.hasUI` false), the tool returns an error result that says no person can answer, and opens no dialog. A multi-select question in the dialog path has a way to pick several answers (IxD 5.4 edge cases, 7.3, 7.4; ui-spec `FallbackWidget`, `HostDialog`).
**Evidence to check:**
- The cases of `question_hold.test.ts` for each condition above: counts of `ctx.ui.select`, `ctx.ui.input`, `enqueue`, and `ui.custom`.
- The main-loop test must use the field that `probe-record.md` names for a main-loop call.
**Scoring:**
- 1.0 — every condition is tested with counts, and the dialog answers return in the same shape as a held answer.
- 0.5 — the switch-off and subagent cases only.
- 0.0 — a subagent question appears in the engineer's pane, or a hold failure leaves the call stuck.

### C5 — An interrupt removes the card
**Must be true:** when the person interrupts the turn during a held question, the card is removed (by the abort signal, or at the next prompt when the host gives no signal) and the call does not hang the next turn (IxD 4.1, last row; the core's `dropHeld`).
**Evidence to check:**
- The abort test in `question_hold.test.ts`, and the `input` event case.
**Scoring:**
- 1.0 — both paths tested, as far as the host gives them (the probe record says which exist).
- 0.5 — one path only.
- 0.0 — the card stays after an interrupt.

### C6 — It works in a real Pi
**Must be true:** in a real Pi session with the reader on, a real `AskUserQuestion` call opens the card, a press of `s` answers it, the agent's next message shows it got the answers, and the reading shows under the card. With the reader off, the host dialog opens instead.
**Evidence to check:**
- Read `docs/plans/priority-dev-pi-extension/evidence-live/slice-15-pi.txt`: raw `tmux capture-pane -p` output of the card on screen, of the state after Send with the agent's next message, of the reading under the card, and of the reader-off dialog. It starts with the host name, version, date, and command line.
**Scoring:**
- 1.0 — all four moments are present in raw terminal text, and the answer in the agent's message matches the picks.
- 0.5 — the card and Send are present, but the reading or the fallback is missing.
- 0.0 — the file is missing, or holds a description in place of a capture.

## Regression check
- `cd priority-dev && npm test --workspaces` passes: the E6 tests and the core tests still pass.
- `claude plugin test priority-dev/hosts/claude-code` passes with the 25 test files unchanged. This slice does not edit the plugin.
- `uv run --project priority-dev pytest priority-dev/tests -q` passes.
- Files outside the slice stay unchanged, except `priority-dev/hosts/pi/**`, `priority-dev/core/cards_generation/held_question.ts` and its test, and `docs/plans/priority-dev-pi-extension/evidence-live/`.

## Out of scope — do not penalise
- The OMP `ask` tool and any OMP hold (slice 16).
- The `priority_read` tool (slice 14), including `open_question` through that tool.
- Moving the Claude Code plugin onto the new core file.
- Mouse input.
- The orchestrator and its `child.question` message (slices 17 to 20).
