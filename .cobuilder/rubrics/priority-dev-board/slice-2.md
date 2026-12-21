# Rubric: Slice 2 — A sandboxed team lead posts from Pi

Feature: priority-dev-board
Epic: priority-dev-board/E1
Slice goal: The record shows a live Pi team lead in its sandbox post and read a reply through the dialog.
Test command: `cd priority-dev && npm test --workspace probes/board_seat`

## Criteria

### C1 — The live round trip works [CRITICAL]
**Must be true:** A real Pi 1.8.0 team lead in bubblewrap calls `board`, the post reaches the real board with that lead as author, and the lead reads a reply.
**Evidence to check:**
- Read the live output in the record and the saved log that it names.
- Match the request id, thread id, and author across the log lines.
**Scoring:**
- 1.0 — one linked trace from the tool call to the reply
- 0.5 — the post is shown and the reply is not
- 0.0 — no live run, or ids that do not match

### C2 — The sandbox gains nothing [CRITICAL]
**Must be true:** The team lead gets no new network path, folder, or secret. Only the extension file is added inside its agent folder.
**Evidence to check:**
- Compare the bwrap arguments in the log with those of `teamLeadArgv` before the slice.
- `grep -inE 'sk-|api[_-]?key=|bearer|BEGIN .*PRIVATE'` over the record and the logs finds no secret value.
**Scoring:**
- 1.0 — same binds and variables, and no secret
- 0.5 — the comparison is stated with no output
- 0.0 — a new bind, variable, or a leaked value

### C3 — The extension keeps to its contract
**Must be true:** The extension sends one `editor` dialog with the title `priority-board`, returns the host text as data, shows pending outcomes, and gives an error for a cancelled or broken answer.
**Evidence to check:**
- Run the test command and read the extension tests.
**Scoring:**
- 1.0 — each case is tested
- 0.5 — one case is missing
- 0.0 — the tool fails or hides an error

### C4 — Dialogs and steers do not disturb each other
**Must be true:** The record shows a steer sent during an open dialog. The dialog still gets its own answer, and the stop event still arrives.
**Evidence to check:**
- Read that part of the live log.
**Scoring:**
- 1.0 — all three events are shown in order
- 0.5 — the steer is shown with no stop event
- 0.0 — not run, or an answer is lost with no note

### C5 — The record is honest about the limits
**Must be true:** The record states the largest post, the time of a call, whether a sub agent sees `board`, and what Pi does when the host dies during a dialog. Each has quoted live output, and a failure is stated as a failure.
**Evidence to check:**
- Read the record against the logs.
**Scoring:**
- 1.0 — all four have output
- 0.5 — one has no output
- 0.0 — two or more are missing, or a claim differs from its log

## Regression check

- All tests that passed before this slice must still pass.
- Files outside the slice scope must remain unchanged. Scope: `priority-dev/team_lead_extension/`, `priority-dev/probes/board_seat/`, `priority-dev/package.json`, and the lock file. No file under `priority-dev/hosts/` or `priority-dev/core/` changes.

## Out of scope — do not penalise

- Host restart and pending outcome delivery: slices 3 and 4
- Installing the extension in the real host: E3
- A fix for sub agent access: E3
