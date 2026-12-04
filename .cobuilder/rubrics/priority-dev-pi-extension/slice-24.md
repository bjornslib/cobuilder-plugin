# Rubric: Slice 24 — The editor keeps the keyboard

Feature: priority-dev-pi-extension
Epic: priority-dev-pi-extension/E6
Slice goal: In Pi and in OMP, `/priority-on` and `/priority-pane` leave the focus in the editor, so typed text reaches the prompt. Only `alt+p` (`alt+shift+r` in OMP) and a held question move the focus to the pane. `esc` gives the focus back in the legacy, kitty, and modifyOtherKeys encodings, and a release or repeat of `esc` never hides the pane. Live captures in Pi and OMP send the kitty `esc`
Test command: cd priority-dev && npm test --workspace hosts/pi

Design sources: `epic-E6-design.md` (slice 24 detail, test plan rows 24, risk 11), `interaction-design.md` (IxD) principle 3, the settings row "Pane on `/priority-on`", the focus states, and the `/priority-on`, `/priority-pane`, `alt+p`, and `esc` transition rows, as amended on 2026-12-04. `epic-E7-design.md` risk 8 (a held question card takes the focus on purpose). ADR-0053 (the pane imports no pi-tui). Live captures go under `docs/plans/priority-dev-pi-extension/evidence-live/`.

## Criteria

### C1 — `/priority-on` and `/priority-pane` leave the focus in the editor [CRITICAL]
**Must be true:** in Pi, `/priority-on` opens the pane and makes no focus call on the overlay handle. `/priority-pane` from a hidden pane opens it with no focus call. A letter typed after either command reaches the editor, not the pane. `alt+p` makes exactly one focus call. A new reading makes no focus call (IxD principle 3).
**Evidence to check:**
- Run `cd priority-dev && npm test --workspace hosts/pi`.
- Read `hosts/pi/tests/pane_focus.test.ts`: the focus-call counts for `/priority-on`, `/priority-pane`, `alt+p`, and a saved reading, and the typed-letter case.
- Read `hosts/pi/index.ts` and `hosts/pi/reader_pane.ts`: the open path of each command, and where `focus()` is called.
**Scoring:**
- 1.0 — all four counts are tested, and the typed letter reaches the editor in a test.
- 0.5 — the counts are tested, but no test shows where a typed letter goes.
- 0.0 — `/priority-on` or `/priority-pane` still focuses the pane.

### C2 — `esc` works in every key encoding the host sends [CRITICAL]
**Must be true:** a focused pane unfocuses on `esc` sent as `\x1b`, `\x1b[27u`, `\x1b[27;1u`, `\x1b[27;1:1u`, or the modifyOtherKeys form `\x1b[27;1;27~`, and the pane stays visible. The key reader imports no pi-tui (ADR-0053).
**Evidence to check:**
- Read `hosts/pi/tests/key_input.test.ts`: each form above reads as an `esc` press.
- Read `hosts/pi/tests/pane_focus.test.ts`: a focused pane given `\x1b[27u` is unfocused and still visible.
- `grep -rn "pi-tui" priority-dev/hosts/pi/*.ts`: no import from the pane or the key reader.
**Scoring:**
- 1.0 — every listed form is tested, the pane case is tested, and no pi-tui import exists.
- 0.5 — the kitty press is handled, but a listed form is missing from the tests.
- 0.0 — `\x1b[27u` does not unfocus the pane, or the key reader imports pi-tui.

### C3 — A release or a repeat never acts as a second press [CRITICAL]
**Must be true:** the key reader reports the kitty event type: none or `:1` is a press, `:2` a repeat, `:3` a release. The pane acts on `esc` only for a press. A press of `\x1b[27u` followed by the release `\x1b[27;1:3u` leaves the pane visible and unfocused. A repeat `\x1b[27;1:2u` on a focused pane leaves it focused. Arrows and page keys act on a press or a repeat and never on a release: `↑` then `\x1b[1;1:3A` moves the focused row once.
**Evidence to check:**
- Read `hosts/pi/tests/key_input.test.ts`: the event type for `\x1b[27;1:2u`, `\x1b[27;1:3u`, `\x1b[1;1:2A`, and `\x1b[1;1:3A`.
- Read `hosts/pi/tests/pane_focus.test.ts`: the press-then-release sequence for `esc` and for `↑`, and the `esc` repeat case.
**Scoring:**
- 1.0 — all the sequences are tested with the outcomes above.
- 0.5 — the `esc` press-then-release case is tested, but the arrow release or the `esc` repeat is not.
- 0.0 — no sequence test exists, or one `esc` press followed by its release hides the pane.

### C4 — The held question and OMP keep their behaviour
**Must be true:** a held question still opens the question card with the focus (E7 risk 8). In OMP, the card modal opens on `alt+shift+r` or `/priority-pane`, closes on `\x1b[27u`, and stays open on the release `\x1b[27;1:3u` alone. Every test that passed before this slice still passes, unchanged, except tests whose expected focus on `/priority-on` or `/priority-pane` the amended IxD changes.
**Evidence to check:**
- Run `cd priority-dev && npm test --workspaces --if-present` and `claude plugin test priority-dev/hosts/claude-code`.
- Read `pane_focus.test.ts`: the held-question case and the OMP modal cases.
- `git diff <slice base>..HEAD -- priority-dev/hosts/pi/tests`: each changed earlier assertion is about the focus on `/priority-on` or `/priority-pane`, and nothing else.
**Scoring:**
- 1.0 — the held question and OMP cases are tested, and only focus assertions of the two commands changed.
- 0.5 — one of the two cases is not tested.
- 0.0 — the held question no longer focuses, or an earlier assertion outside the two commands changed.

### C5 — It works in a real Pi and a real OMP
**Must be true:** in each host, after `/priority-on`, text typed shows in the editor. After the focus shortcut and a kitty `esc` sent as raw bytes (`tmux send-keys -H 1b 5b 32 37 75`), text typed shows in the editor and the pane stays open. In OMP, the card modal closes on the kitty `esc`.
**Evidence to check:**
- Read `evidence-live/slice-24-pi.txt` and `evidence-live/slice-24-omp.txt`. Each starts with the host name, version, date, and command line, and holds raw `tmux capture-pane -p` output for each moment.
**Scoring:**
- 1.0 — both files exist and show each moment.
- 0.5 — one host only, or a moment is missing.
- 0.0 — a file is missing, or it holds no raw terminal text.

## Regression check
- `cd priority-dev && npm test --workspaces --if-present` passes: core, `hosts/pi`, and `probes/host-probe`.
- `claude plugin test priority-dev/hosts/claude-code` passes. This slice changes no file under `hosts/claude-code`.
