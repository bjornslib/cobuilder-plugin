# Rubric: Slice 13 — Send the chosen steps

Feature: priority-dev-pi-extension
Epic: priority-dev-pi-extension/E6
Slice goal: In the pane, the engineer selects steps, reads the draft, and presses `s` to send it or `e` to edit it. The mark records `sent`, and a verdict and a note can be added. Marks and readings follow the session branch after a reload. A notify step shows above the editor, and a reading that needs the engineer raises a toast
Test command: cd priority-dev && npm test --workspace hosts/pi

Design sources: `epic-E6-design.md`, `interaction-design.md` (IxD) sections 3.2, 3.3, 4.1, 5.2, 5.3, 7.5, `ui-spec.jsonc` (`StepRow`, `OptionRow`, `DraftBlock`, `KeyRow`, `NoteRow`, `NotifyBand`, `Toast`, `HostDialog`, `HistoryRow`), `contracts.md` "Host events". Facts about `appendEntry` and `getBranch()` depend on probe record `priority-dev/probes/host-probe/probe-record.md`. Live captures go under `docs/plans/priority-dev-pi-extension/evidence-live/`.

## Criteria

### C1 — `s` sends exactly the draft, once, and only when it may [CRITICAL]
**Must be true:** with steps selected on the live card and no newer reading running, `s` calls `pi.sendUserMessage` once with the draft text that the core builds (`draftOf`). The selection clears, the pane turns stale, and the focus stays in the pane. With no step selected, the notice `Nothing to send yet` shows and nothing is sent. While stale, `s` does nothing. On an older card, `s` does nothing. A decide step sends through its answers (IxD 4.1, 5.2, 8.4; ui-spec `DraftBlock`, `KeyRow`).
**Evidence to check:**
- Run `cd priority-dev && npm test --workspace hosts/pi`.
- Read `hosts/pi/tests/send_draft.test.ts`: the expected text comes from the `expected.draft` of `core/golden_readings` files, and the tests count `sendUserMessage` calls (1, 0, 0, 0).
- Read `hosts/pi/send_draft.ts`: it calls the core for the text and builds none.
**Scoring:**
- 1.0 — send, empty, stale, and older-card cases are tested with call counts, and the text equals the golden draft.
- 0.5 — the send case is tested, but a guard case is missing.
- 0.0 — a press on stale or empty content sends, or the host builds the draft text.

### C2 — `e` fills the editor and sends nothing
**Must be true:** `e` calls `ctx.ui.setEditorText` once with the draft, never calls `sendUserMessage`, and unfocuses the pane. With no editor, the notice `The prompt box is not available` shows and nothing else happens. On a question card, Edit is dim (slice 15 owns that card) (IxD 4.1, 8.4).
**Evidence to check:**
- The `e` cases in `send_draft.test.ts`.
**Scoring:**
- 1.0 — fill, no-send, unfocus, and no-editor cases tested.
- 0.5 — the fill case only.
- 0.0 — `e` sends, or fills the wrong text.

### C3 — Selection and the mark keys work as the design says
**Must be true:** digits `1`–`9`, `space`, `enter`, and `↑`/`↓` select steps (a decide step selects through its answers, not its digit). `o` on a decide step or `n` opens `ctx.ui.input` once, and a cancel writes nothing. `r` and `w` set the verdict, and a second press of the same verdict keeps it. `m` toggles the summary and the choice holds across readings. `h` then `enter` opens an older card with no draft block, no Send, and dim steps. A step that cannot send (`interrupt`, `snooze`, `dismiss`) draws `[-]` and takes no focus. After `s`, the mark holds `sent` with `how`, `steps`, `text`, and `at`. A new reading while an older card is open leaves the older card open (IxD 3.2, 4.1, 5.3, 5.6).
**Evidence to check:**
- The added cases of `reader_pane.test.ts` and `send_draft.test.ts`. Read the assertions on the mark fields and the dialog call counts.
**Scoring:**
- 1.0 — every key listed is tested, including a cancelled dialog and the older card.
- 0.5 — the selection keys and verdict keys are tested, but the dialogs, `m`, or `h` are not.
- 0.0 — the mark has no `sent`, or the verdict keys are untested.

### C4 — Marks and readings follow the session branch after a reload [CRITICAL]
**Must be true:** `saveReading` and `saveMark` write `priority.reading` and `priority.mark` entries with `pi.appendEntry`. At `session_start` (and OMP `session_branch` and `session_tree`), `restore` rebuilds the readings and the marks from `ctx.sessionManager.getBranch()`. An entry on a branch that the engineer left does not show on the other branch. A reading that a reload cut off (a pending record with no reading) saves as a failed reading that says it was lost to a reload, and the next stop reads again (IxD 5.1 edge cases, 5.3 edge cases, 7.5).
**Evidence to check:**
- Read `hosts/pi/tests/session_marks.test.ts`: the fake `getBranch()` returns two branches, and the test asserts the restored list for each.
- Read `evidence-live/slice-13-session-entries.txt`: the `priority.reading` and `priority.mark` lines from a real session file after a reload, with the `sent` mark in it, and the host name, version, and date.
- Cross-check the entry type names against `probe-record.md` (the record says whether entries follow the branch).
**Scoring:**
- 1.0 — two-branch restore tested, lost-reading case tested, and the real session file shows the entries after a reload.
- 0.5 — the restore test passes, but the real session file is missing or has no mark.
- 0.0 — marks are kept only in memory, or a branch shows entries of another branch.

### C5 — The notify band and the toast
**Must be true:** one warning line for each `notify` step appears in the widget `priority-notify`, `placement: "aboveEditor"`, at most 3, then `+<k> more in the pane`. With the pane closed, the summary line shows too. The next submitted prompt (`input` event) removes the notify lines and the status line, and the pane turns stale. One `ctx.ui.notify(..., "warning")` toast shows for each reading that is done, not abstained, and `needs_human`, and none for an abstain or a failed reading (IxD 3.2 status, notify, toast; 3.3; ui-spec `NotifyBand`, `Toast`).
**Evidence to check:**
- The added cases of `tests/reader_status.test.ts`: widget key and placement, line count, toast count.
**Scoring:**
- 1.0 — placement, the cap, the pane-closed summary, the clear on prompt, and the toast rule are tested.
- 0.5 — the band is tested, but the toast rule or the cap is not.
- 0.0 — a toast shows for an abstain, or notify lines stay after a prompt.

### C6 — It works in a real Pi and a real OMP
**Must be true:** in each host a real reading shows, the engineer selects steps, the draft block lights with its source, `s` submits it as the user message, and the pane turns stale. A notify step or a toast shows in at least one capture. If the overlay does not draw in a host, the capture shows the fallback menu (`Send`, `Edit`, `Right`, `Wrong`, `Note`) of IxD 7.3, and a test covers it.
**Evidence to check:**
- Read `evidence-live/slice-13-pi.txt` and `evidence-live/slice-13-omp.txt`: raw `tmux capture-pane -p` output of the selected state, the lit draft block, and the state after `s`. Each starts with the host name, version, date, and command line.
**Scoring:**
- 1.0 — both files exist and show the three moments, and the sent text in the capture matches the draft block.
- 0.5 — one host only, or a moment is missing.
- 0.0 — a file is missing, or it holds no raw terminal text.

## Regression check
- Every test that passed after slice 12 still passes: `cd priority-dev && npm test --workspaces`.
- `claude plugin test priority-dev/hosts/claude-code` passes, 25 test files unchanged.
- `uv run --project priority-dev pytest priority-dev/tests -q` passes with the same count.
- Files outside the slice stay unchanged, except `priority-dev/hosts/pi/**` and `docs/plans/priority-dev-pi-extension/evidence-live/`.

## Out of scope — do not penalise
- The first install, the stop hook, the pane draw, `alt+p`, and the status line (slice 12).
- The `priority_read` tool (slice 14).
- The question card, `d` Decline, and answers on a mark (slices 15 and 16).
- Mouse input (`handleMouse`).
- The orchestrator (slices 17 to 20).
