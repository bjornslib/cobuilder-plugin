# Rubric: Slice 14 — The priority_read tool

Feature: priority-dev-pi-extension
Epic: priority-dev-pi-extension/E6
Slice goal: A coding agent in Pi or OMP calls `priority_read` and gets one Reading in `details`, with no pane drawn. With no `session_file`, it reads the current session. The next brief of that session leaves the call out
Test command: cd priority-dev && npm test --workspace hosts/pi && cd .. && uv run --project priority-dev pytest priority-dev/tests -q

Design sources: `epic-E6-design.md` (slice 14 detail), `contracts.md` "The `priority_read` tool", `02-architecture.md` "Endpoints". The tool has no screen, so the interaction design applies only as "draws nothing" (IxD 1, scope). Live captures go under `docs/plans/priority-dev-pi-extension/evidence-live/`.

## Criteria

### C1 — The tool returns one Reading in `details` [CRITICAL]
**Must be true:** the tool is named `priority_read`. `execute()` runs `uv run priority read <file>` through the process port in the `priority_dev_dir` checkout, and returns `{ content: [one text item: a summary line, then the Reading as JSON], details: Reading }` (engineer decision 2026-12-03: the host sends only `content` to the model). `details` equals the Reading that the process printed, with the fields `host`, `dialect`, and `score_holds`. An abstain is a Reading, not an error.
**Evidence to check:**
- Run `cd priority-dev && npm test --workspace hosts/pi`.
- Read `hosts/pi/tests/priority_read_tool.test.ts`: the fake process port prints a golden Reading (and an abstain), and the test compares `details` to it with deep equality, checks the `content` length, that its first line is a summary and its second line parses to the same Reading, and checks the argv.
**Scoring:**
- 1.0 — deep equality for a Reading and for an abstain, `content` checked as summary line plus the Reading JSON, and the argv checked.
- 0.5 — `details` is checked by field presence only, or the abstain is not tested.
- 0.0 — `details` is a string, a wrapped object, or the test does not exist.

### C2 — No pane, no queue, no store, with the reader off or on [CRITICAL]
**Must be true:** a tool call draws nothing: zero calls to `ctx.ui.custom`, `setWidget`, `setStatus`, `notify`, `select`, and `input`. It does not touch the reader queue or the store port, so it writes no `priority.reading` entry and no mark. It works when the reader switch is off, because the switch gates only the host hooks (contracts.md).
**Evidence to check:**
- The fake `pi` and `ctx` in `tests/fake_pi.ts` record every call. Read the test that asserts the zero counts, for switch off and switch on.
- `grep -n "queue\|saveReading\|ctx.ui" priority-dev/hosts/pi/priority_read_tool.ts`: no hit that calls them.
**Scoring:**
- 1.0 — zero counts asserted for both switch states.
- 0.5 — asserted for one switch state only.
- 0.0 — the tool opens the pane, writes an entry, or needs the switch on.

### C3 — The default is the current session
**Must be true:** with no `session_file`, the argv holds `ctx.sessionManager.getSessionFile()`. A given `session_file` wins. An `open_question` list is written to a question file and passed as `--open-question <file>`. With no session file available and no parameter, the tool returns a tool error that says so, and runs no process. A failed process (exit 1 with a stderr line, or a timeout) gives a tool error that holds that line, and no Reading. Missing settings give a tool error that names the settings file.
**Evidence to check:**
- The test cases of `priority_read_tool.test.ts` for each of these inputs, with argv and error assertions.
**Scoring:**
- 1.0 — default, override, question file, no-file error, process failure, and missing settings are all tested.
- 0.5 — default and override only.
- 0.0 — the default is not the current session, or a failure throws an untyped crash into the host.

### C4 — The next brief leaves the call out, on both sides of the name [CRITICAL]
**Must be true:** after a session holds a `priority_read` call and its result, the next stop brief of that session has no item for either. The brief equals the brief of the same session file with those two records removed. The tool name that the package registers is the same string that the Python adapter drops.
**Evidence to check:**
- Run `uv run --project priority-dev pytest priority-dev/tests/reading/test_priority_read_fixture.py -q` (the Python half). It builds the brief from `priority-dev/fixtures/made-up/pi/priority-read-call.jsonl` and compares it with the brief of the file without the two records.
- Read `priority_read_tool.test.ts`: it reads the same fixture file and asserts that the fixture's `toolName` equals the exported `PRIORITY_READ_TOOL`. A rename on either side must fail one test.
- Check that the fixture has one `toolCall` and one `toolResult` for `priority_read`, and at least one record around them, so the check can fail.
**Scoring:**
- 1.0 — both halves read the same fixture and both pass.
- 0.5 — the Python test passes, but the TypeScript test uses its own literal.
- 0.0 — no brief comparison, or the name differs between the tool and the adapter.

### C5 — It works in a real Pi and a real OMP
**Must be true:** in each host a coding agent, asked to read a session, calls `priority_read` and the turn shows the summary line and the Reading JSON as the tool result, with no pane drawn. The Reading in `details` is in the session file. The brief of the next stop, built with `uv run priority brief <that session file>`, holds no `priority_read` line.
**Evidence to check:**
- Read `docs/plans/priority-dev-pi-extension/evidence-live/slice-14-pi.txt` and `slice-14-omp.txt`. Each starts with the host name, version, date, and command line. Each holds a raw `tmux capture-pane -p` of the tool call turn with no overlay, a `grep priority_read` of the session file that shows the call and result, and the output of `uv run priority brief <session file>` with no `priority_read` line.
**Scoring:**
- 1.0 — both files exist and hold the three parts.
- 0.5 — one host, or the brief output is missing.
- 0.0 — a file is missing, or the capture shows a pane.

## Regression check
- `cd priority-dev && npm test --workspaces` passes.
- `uv run --project priority-dev pytest priority-dev/tests -q` passes, and the test count rises only by the new fixture test.
- The 56-brief hash test of slice 5 still passes where `fixtures/real/` exists (it skips elsewhere; the validator must say which).
- `claude plugin test priority-dev/hosts/claude-code` passes.
- Files outside the slice stay unchanged, except `priority-dev/hosts/pi/**`, `priority-dev/tests/reading/test_priority_read_fixture.py`, `priority-dev/fixtures/made-up/pi/priority-read-call.jsonl`, and `docs/plans/priority-dev-pi-extension/evidence-live/`.

## Out of scope — do not penalise
- The pane, the status line, and the stop hook (slice 12).
- Send, marks, and reload restore (slice 13).
- The question tools (slices 15 and 16), including a Reading with `stop_kind: question` from `open_question` on a held call.
- The Python `from_pi` adapter itself (slice 6) and `priority read` (slice 7). This slice only calls them.
- The score of the Reading (slices 8 and 9).
- The orchestrator (slices 17 to 20).
