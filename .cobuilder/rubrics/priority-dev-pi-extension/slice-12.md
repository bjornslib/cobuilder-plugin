# Rubric: Slice 12 — A stop gives a card in the pane

Feature: priority-dev-pi-extension
Epic: priority-dev-pi-extension/E6
Slice goal: In Pi and in OMP, `/priority-on` turns the reader on, and a turn end gives one reading, once, in the pane at the right. The status line shows the running and done states. `alt+p` focuses the pane. With the reader off, a turn end runs nothing
Test command: cd priority-dev && npm test --workspace hosts/pi

Design sources: `docs/plans/priority-dev-pi-extension/epic-E6-design.md`, `interaction-design.md` (IxD), `ui-spec.jsonc`, `contracts.md` "Host events". The slice depends on the probe record `priority-dev/probes/host-probe/probe-record.md` (slice 4). Live captures go under `docs/plans/priority-dev-pi-extension/evidence-live/`.

## Criteria

### C1 — A turn end gives one reading, once [CRITICAL]
**Must be true:** with the reader on, one turn end starts exactly one `priority read` process, also when the host fires its stop event more than once for the turn (dedupe by session id plus leaf id). A second turn gives a second reading. An aborted turn and an OMP subagent `session_stop` give none. The handler returns at once and never blocks the stop (contracts.md "Host events"; IxD 5.1, 7.2).
**Evidence to check:**
- Run `cd priority-dev && npm test --workspace hosts/pi`.
- Read `hosts/pi/tests/stop_reading.test.ts`: it counts process-port calls on the fake `pi` for repeated events with one key, for two keys, for an aborted turn, and for a subagent event.
- Read `probe-record.md`: the event count per turn that it quotes must match the repeat count the test uses (or the test must cover a larger count).
**Scoring:**
- 1.0 — all four cases tested and pass, and the test matches the probe record.
- 0.5 — the repeat case is tested, but the abort or subagent case is missing, or the repeat count ignores the record.
- 0.0 — a repeated event gives two readings, or no test counts process calls.

### C2 — With the reader off, a turn end runs nothing [CRITICAL]
**Must be true:** the reader is off in each new session. While off, a stop event makes zero process calls, zero store writes, zero status-line calls, and zero pane calls. `/priority-off` hides the pane, lets a running reading finish and save, and drops a waiting stop and its pending record (IxD 2.3, 4.1).
**Evidence to check:**
- The tests in `stop_reading.test.ts` for the fresh session, for `/priority-on` then `/priority-off`, and for a waiting stop at `/priority-off`.
- The fake `pi` in `tests/fake_pi.ts` records every call, so the zero counts are real assertions.
**Scoring:**
- 1.0 — all three cases tested, zero calls asserted.
- 0.5 — the fresh-session case only.
- 0.0 — a stop reads while off.

### C3 — The pane draws the card from the core, in the 60-column layout
**Must be true:** `paneLines` draws the card from the core's `cardView`, not from host-built text. For every file in `priority-dev/core/golden_readings`, the lines hold the rows of the expected card view in order: `PaneHeader`, `KeyRow`, `AgentSummary`, `ReadingTitleRow`, `StepRow`, `DraftBlock` (nothing chosen: dim `Provide your response`), `HistoryRow`, `NoteRow`. Every line is at most 60 columns at width 60, and the pane renders at widths 36 and 100. `ScoreUnprovenTag` shows only when `score_holds` is false. A failed reading, an abstain, and missing settings each draw their card (IxD 3.1, 6.1, 9; ui-spec components with those names).
**Evidence to check:**
- `hosts/pi/tests/reader_pane.test.ts` and `tests/golden.test.ts`: the expected rows come from the golden files, not from literals in the test.
- `grep -rn "statusName\|stepName\|priorityName" priority-dev/hosts/pi/*.ts`: the host calls core names and defines none.
**Scoring:**
- 1.0 — every golden file is checked, the width rule is checked, and no step or status name is defined in `hosts/pi`.
- 0.5 — the golden files are checked, but widths or the tag rule are not.
- 0.0 — the pane builds its own card text, or golden files are not read.

### C4 — The status line and the pane header show running and done
**Must be true:** while a reading runs, the status key `priority-reader` holds a running text with the reading number, and `PaneHeader` shows the moving indicator and `running…`, stepping once each 120 ms (`FRAME_MS`). The indicator stops on a saved reading and on a failed one. When the reading is saved, the status line shows the done text (`#<n> ready`, with `needs you` when `needs_human`). A failed reading shows `#<n> failed` and raises no toast. `StaleRow` shows `Reading stop #<n+1>…` over a dim previous card while a reading runs (IxD 3.2, 4.1, 10; ui-spec `StatusLine`, `PaneHeader`, `StaleRow`).
**Evidence to check:**
- `tests/reader_status.test.ts` and the running and stale cases of `reader_pane.test.ts`, with a fake clock.
- Note for the validator: IxD 3.2 has no running text for the status line. The epic design (risk 2) adds one. Score the key, the number, and the clear on save. Do not score exact wording.
**Scoring:**
- 1.0 — running, saved, and failed paths tested, with the indicator stopping on both end paths.
- 0.5 — the status line is tested, but the indicator or stale row is not.
- 0.0 — no running state, or the indicator keeps running after a failure.

### C5 — `alt+p` and `esc` move the focus, and the editor keeps the keyboard otherwise
**Must be true:** `/priority-on` opens the pane focused. `/priority-pane` and `alt+p` open it focused when hidden and focus it when open. A new reading does not move the focus or open a hidden pane. First `esc` unfocuses, and second `esc` hides. `PgUp` and `PgDn` scroll the body while the fixed top stays. The overlay call uses `anchor: "right-center"`, `nonCapturing: true`, and a width of 60 columns or 45% of the terminal at most (IxD 2.3, 4.1, 8.1, 11.3; ui-spec `ReaderPane`, `interactions.defaults`).
**Evidence to check:**
- `reader_pane.test.ts`: the fake `ctx.ui.custom` records its options and returns a fake handle with `focus()`. Read the assertions on the options, on `focus()` calls, and on the pane state after each key.
- If the probe record names a different shortcut key or says the host keeps `esc`, the test must use the record's key and the validator must accept it.
**Scoring:**
- 1.0 — options, focus on each entry route, no focus steal on a new reading, and `esc` twice are tested.
- 0.5 — focus on command and shortcut only.
- 0.0 — the pane takes the focus on a new reading, or `alt+p` is not tested.

### C6 — It loads and runs in a real Pi and a real OMP
**Must be true:** `pi install ./priority-dev/hosts/pi` and `omp plugin link ./priority-dev/hosts/pi` both load the package from a clean directory, with `hosts/pi/core` a real-file copy of `priority-dev/core` kept in sync by the sync test (epic-E5 Risk 1). In each host a real turn end gives one card in the pane at the right, with the status line text, and the focus shortcut focuses it: `alt+p` in Pi; in OMP, where the probe record shows the host keeps `alt+p`, the free key the slice chose (and `/priority-pane` works). If the overlay does not draw in a host, the capture shows the widget fallback of IxD 7.3 for that host, and a test covers it.
**Evidence to check:**
- Read `docs/plans/priority-dev-pi-extension/evidence-live/slice-12-install.txt`: both commands, their output, the host versions, the date.
- Read `evidence-live/slice-12-pi.txt` and `evidence-live/slice-12-omp.txt`: raw `tmux capture-pane -p` output after `/priority-on`, during a running reading, after the reading is saved, and after `alt+p`. Each file starts with the host name, version, date, and command line. The card rows must match the card of a golden-style reading (header, steps, draft block).
- Cross-check the capture against `probe-record.md`: the host behaviour must match what probe E1 found.
**Scoring:**
- 1.0 — all three files exist, tie to a host and a date, and show the four moments in both hosts.
- 0.5 — one host is complete, or the captures miss the running moment.
- 0.0 — a file is missing, or the capture is a screenshot description with no raw terminal text.

## Regression check
- `cd priority-dev && npm test --workspaces` passes: the core tests and the probe tests still pass.
- `claude plugin test priority-dev/hosts/claude-code` passes with the 25 test files unchanged.
- `uv run --project priority-dev pytest priority-dev/tests -q` passes with the same count as before.
- Files outside the slice stay unchanged, except `priority-dev/hosts/pi/**`, `priority-dev/package.json` (the `hosts/pi` workspace entry), `docs/architecture/contexts/cobuilder-priority/boundary.yaml`, and `docs/plans/priority-dev-pi-extension/evidence-live/`.
- `hosts/pi` imports only `core` and the host API, and nothing from `src/priority`.

## Out of scope — do not penalise
- Selecting steps, the draft keys `s` and `e`, marks, notes, History open, `m`, and the notify band or toast (slice 13).
- Restoring readings and marks after a reload, and the lost-reading card after a reload (slice 13).
- The `priority_read` tool (slice 14).
- The question card and the question tool (slices 15 and 16).
- Mouse input.
- The orchestrator (slices 17 to 20).
