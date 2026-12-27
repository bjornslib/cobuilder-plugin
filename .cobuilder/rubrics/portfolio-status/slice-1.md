# Rubric: Slice 1: `tracker.py doctor` names an unreadable store

Feature: `portfolio-status`
Epic: `portfolio-status/E1`: An unreadable tracker degrades the build and never stops it
Slice goal: In a repo with `.beads/config.yaml` and no database, `tracker.py doctor` prints `store: unreadable` with `store_reason`. With a readable store, it prints `store: ok`. Both reference files name the keys and the repair.
Test command: `uv run pytest tests/test_tracker_doctor_store.py tests/test_tracker_beads_foreign_doctor.py -q`

Worktree: `/home/bjornschliebitz/cobuilder-plugin-work/.claude/worktrees/portfolio-status`

Run every command from the worktree root. Never run `bd init` while you score this slice.

## Criteria

### C1: An unreadable store prints `store: unreadable` with a reason, and the exit code is 0 [CRITICAL]

**Must be true:** When the `bd` command fails, `tracker.py doctor` still exits 0. Its output holds the key `store` with the value `unreadable`. It also holds the key `store_reason` with the error text of `bd`, and the text is not empty (epic-E1-design.md "Slice 1, the doctor result").

**Evidence to check:**
- Run `uv run pytest tests/test_tracker_doctor_store.py -q`. The test uses a `bd` shim that exits 1, named by the key `bd` of `.cobuilder/tracker.yaml`.
- In a scratch folder, write `.beads/config.yaml` and a `tracker.yaml` that names a shim which exits 1. Run `uv run shared/tracker.py doctor` there. Read the output and `echo $?`.

**Scoring:**
- 1.0 = the output shows `store: unreadable` and a non-empty `store_reason`, and the exit code is 0.
- 0.5 = the output shows `store: unreadable` with an empty reason, or the exit code is not 0.
- 0.0 = the output names no `store` key, or the command raises a traceback.

### C2: A readable store prints `store: ok` and no reason [CRITICAL]

**Must be true:** When `bd` answers, the doctor output holds `store` with the value `ok`. It holds no `store_reason` key.

**Evidence to check:**
- Run the test of C1 and read the case for a shim that returns an empty list.
- Run the shim case by hand as in C1, with a shim that prints `[]` and exits 0. Read the output.

**Scoring:**
- 1.0 = `store: ok`, and no `store_reason` key.
- 0.5 = `store: ok`, and a `store_reason` key with an empty value.
- 0.0 = the shim case prints `unreadable`, or prints no `store` key.

### C3: A missing `bd` binary reads as unreadable, and the reason says so

**Must be true:** When the path of the `bd` binary does not exist, the doctor output reads `store: unreadable`. The reason tells the reader that the binary is missing.

**Evidence to check:**
- Run the same scratch folder with a `bd` key that points to a path that does not exist. Read the `store_reason`.
- Read the matching case of `tests/test_tracker_doctor_store.py`.

**Scoring:**
- 1.0 = `unreadable`, and the reason names a missing binary or an unknown command.
- 0.5 = `unreadable`, and the reason is a generic text that does not name the cause.
- 0.0 = the command exits non-zero or prints `store: ok`.

### C4: The fake and files adapters keep their two keys

**Must be true:** The doctor result of the fake adapter and of the files adapter holds the keys `adapter` and `capabilities` and no other key. A reader treats a missing `store` key as ok (contracts.md, `tracker.py doctor`).

**Evidence to check:**
- Run `uv run pytest tests/test_tracker_beads_foreign_doctor.py -q`. The key set of the beads case gains `store`. The key sets of the other two stay as they were.
- Run `uv run shared/tracker.py doctor` with the fake adapter and with the files adapter. Count the keys.

**Scoring:**
- 1.0 = the two adapters print two keys each, and the test passes.
- 0.5 = the two adapters print two keys each, but the test of the beads key set is not updated.
- 0.0 = either adapter prints a `store` key.

### C5: The two reference files name both keys and the repair, and the repair asks the consent question first

**Must be true:** `shared/tracker-usage.md`, in its `doctor` section, names `store` and `store_reason`. `shared/tracker-adapter-beads.md` holds a section "Unreadable store". That section names the repair. The repair asks the consent question before any setup command. The doctor command itself runs no setup command.

**Evidence to check:**
- Run `grep -n "store_reason" shared/tracker-usage.md shared/tracker-adapter-beads.md`. Both files show a match.
- Run `grep -n "Unreadable store" shared/tracker-adapter-beads.md`, then read that section. Find the sentence that asks for consent. It comes before any `bd init` text.
- Run `doctor` with a shim that appends each call to a log file. Read the log. It holds no `init` call.
- Run `uv run pytest tests/test_tracker_docs.py tests/test_tracker_usage_doc.py -q`.

**Scoring:**
- 1.0 = both files name both keys, the section exists, the consent question comes first, the log holds no `init`, and the doc tests pass.
- 0.5 = the files name the keys but the repair gives no consent question, or one doc test fails.
- 0.0 = the section is missing, or the doctor command runs `bd init`.

### C6: The real `bd` reads an empty store folder as unreadable

**Must be true:** On a temporary folder with `.beads/config.yaml` and no database, the real `bd` gives `store: unreadable`. The test skips when `bd` is not on the PATH.

**Evidence to check:**
- Run `uv run pytest tests/test_tracker_doctor_store_real.py -q -m slow`. Read the result. A skip with the reason "bd absent" is a full pass only when `which bd` finds nothing.
- Read the test. It runs no `bd init`.

**Scoring:**
- 1.0 = the test passes, or it skips because `bd` is absent, and it runs no `bd init`.
- 0.5 = the test passes but it runs a setup command in the temporary folder.
- 0.0 = the test fails, or the file is missing.

## Regression check
- The tracker contract tests pass: `uv run pytest tests -q -k tracker`.
- The doctor of the fake and files adapters prints what it printed before.
- Files outside the slice scope stay unchanged: every file except `shared/tracker_port/beads_lookup.py`, `shared/tracker-usage.md`, `shared/tracker-adapter-beads.md`, and the three test files that the design names.

## Out of scope: do not penalise
- The index build with an unreadable tracker, which slice 2 owns.
- The warning text of `build_index.py`, which slice 2 owns.
- The card in the viewer, which slice 3 owns.
- The portfolio report and its repair steps, which slices 4 to 10 own.
