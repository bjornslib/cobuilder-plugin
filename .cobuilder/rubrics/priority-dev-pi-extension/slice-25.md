# Rubric: Slice 25 — A click focuses the pane, and the border names the move

Feature: priority-dev-pi-extension
Epic: priority-dev-pi-extension/E6
Slice goal: In Pi, a left mouse press on the pane moves the focus to it, and a click in the editor gives it back. The pane follows each focus change through the `focused` property that Pi sets. The bottom border of the pane shows the one move that applies now: `alt+p or click: focus`, or `esc: back to editor`. In OMP the widget border shows `alt+shift+r: open card` and the card modal shows `esc: close`. Live captures in Pi and OMP
Test command: cd priority-dev && npm test --workspace hosts/pi

Design sources: `epic-E6-design.md` (slice 25 detail, test plan row 25, risk 12), `interaction-design.md` (IxD) settings row "Focus hint in the bottom border", the transition row "Left mouse press on the pane", and the keyboard-navigation note on the mouse, as amended on 2026-12-04. ADR-0053 (the pane imports no pi-tui). Live captures go under `docs/plans/priority-dev-pi-extension/evidence-live/`.

## Criteria

### C1 — A left press focuses the pane, and nothing else does [CRITICAL]
**Must be true:** the pane component has a `handleMouse(event)` method. A left `press` on the pane returns an object with `focus: true`, and the pane state reads as focused. A `click`, a `release`, a `wheel`, a `move`, a `drag`, and a press of the `middle` or `right` button return `undefined` and change no state. The method selects no row. The pane imports no pi-tui.
**Evidence to check:**
- Run `cd priority-dev && npm test --workspace hosts/pi`.
- Read `hosts/pi/tests/pane_mouse.test.ts`: the left-press case and each of the ignored events.
- Read `hosts/pi/reader_pane.ts`: `handleMouse`, and `grep -n "pi-tui" priority-dev/hosts/pi/*.ts` shows no import.
**Scoring:**
- 1.0 — the left press and every listed ignored event are tested, and no pi-tui import exists.
- 0.5 — the left press is tested, but an ignored event is missing.
- 0.0 — no `handleMouse`, a press selects a row, or another event takes the focus.

### C2 — The pane follows every focus change through `focused` [CRITICAL]
**Must be true:** the component exposes `focused` as a property that the host can set. Setting it to `false` unfocuses the pane state, and setting it to `true` focuses it. The border colour and the hint follow the state. A focus change by the shortcut, by `esc`, or by a click in the editor therefore leaves one source of truth.
**Evidence to check:**
- Read `pane_mouse.test.ts`: the cases that set `focused` and then read the pane lines.
- Read `reader_pane.ts`: the getter and the setter, and that they read and write the same state the keys use.
**Scoring:**
- 1.0 — both directions are tested, and the rendered border follows.
- 0.5 — one direction is tested.
- 0.0 — the property is missing, or it keeps a second focus flag beside the pane state.

### C3 — The bottom border names the move that applies now [CRITICAL]
**Must be true:** the last line of the Pi pane holds `alt+p or click: focus` while unfocused and `esc: back to editor` while focused. A focused held question card holds `esc: back to editor`. In OMP the widget border holds `alt+shift+r: open card`, and the card modal border holds `esc: close`. At width 36 the hint is cut and every line keeps the pane width.
**Evidence to check:**
- Read `pane_mouse.test.ts`: the hint for each surface and state, and the width-36 case.
- Read `reader_pane.ts` and `index.ts`: which caller passes which hint.
**Scoring:**
- 1.0 — every surface and state is tested, and the narrow case keeps the width.
- 0.5 — the Pi hints are tested, but an OMP hint or the narrow case is not.
- 0.0 — the border shows no hint, or shows a hint for the wrong state.

### C4 — Earlier behaviour holds
**Must be true:** every test that passed before this slice still passes. No earlier test file changes, except where the new last border line changes an exact expected line of the pane, and then only that line.
**Evidence to check:**
- Run `cd priority-dev && npm test --workspaces --if-present` and `claude plugin test priority-dev/hosts/claude-code`.
- `git diff <slice base>..HEAD -- priority-dev/hosts/pi/tests`: each earlier change is an expected bottom border line.
**Scoring:**
- 1.0 — all suites pass, and earlier changes are only border lines.
- 0.5 — all pass, but an earlier change is wider than the border line and is explained.
- 0.0 — a suite fails, or an earlier assertion changed for another reason.

### C5 — It works in a real Pi and a real OMP
**Must be true:** in Pi, the capture shows the unfocused hint, then a left click sent as raw SGR bytes inside the pane focuses it (accent border, focused hint), typed text then goes to the pane and not the editor, and a click in the editor area gives the focus back (editor takes typed text, unfocused hint). In OMP, the capture shows the widget hint, and the modal hint after `alt+shift+r`.
**Evidence to check:**
- Read `evidence-live/slice-25-pi.txt` and `evidence-live/slice-25-omp.txt`. Each starts with the host name, version, date, and command line, and holds raw `tmux capture-pane -p` output for each moment, with the bytes sent for each click.
**Scoring:**
- 1.0 — both files exist and show each moment.
- 0.5 — one host only, or a moment is missing.
- 0.0 — a file is missing, or it holds no raw terminal text.

## Regression check
- `cd priority-dev && npm test --workspaces --if-present` passes: core, `hosts/pi`, and `probes/host-probe`.
- `claude plugin test priority-dev/hosts/claude-code` passes. This slice changes no file under `hosts/claude-code`.
