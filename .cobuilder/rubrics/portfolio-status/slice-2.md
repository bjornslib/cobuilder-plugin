# Rubric: Slice 2: The index build writes with an unreadable tracker

Feature: `portfolio-status`
Epic: `portfolio-status/E1`: An unreadable tracker degrades the build and never stops it
Slice goal: On a repo whose tracker fails, `build_index.py` exits 0 and writes `index.json` with one warning. Each design with no stage reads `stage: null` and `stage_source: "unread"`. A design with no stage in a readable tracker still stops the build.
Test command: `uv run pytest tests/test_build_index_unreadable_tracker.py tests/test_verify_bundle_unread_stage.py tests/test_index_stage_source.py tests/test_build_index_design_tracker.py tests/test_build_index_port.py tests/test_migrate_bundle.py -q`

Worktree: `/home/bjornschliebitz/cobuilder-plugin-work/.claude/worktrees/portfolio-status`

Run every command from the worktree root. Never run `bd init` while you score this slice.

## Criteria

### C1: An unreadable tracker no longer stops the build [CRITICAL]

**Must be true:** On a copy of `tests/fixtures/tracker/stage/repo` with `adapter: beads` and a `bd` shim that exits 1, `build_index.py` exits 0 and writes `index.json`. The standard error holds one line that names the unreadable tracker (epic-E1-design.md "Slice 2, the stage of a design").

**Evidence to check:**
- Run `uv run pytest tests/test_build_index_unreadable_tracker.py -q`.
- Build the same repo by hand. Run `uv run shared/build_index.py --repo <copy>`, read `echo $?`, and count the lines about the tracker on standard error. Read that the file `index.json` exists and parses as JSON.

**Scoring:**
- 1.0 = exit 0, a parsed `index.json`, and exactly one warning line about the tracker.
- 0.5 = exit 0 and a written index, but the warning repeats for each design or names no cause.
- 0.0 = the exit code is not 0, or no index is written.

### C2: A design with no stage reads null and unread, and a design with a goal stage keeps it [CRITICAL]

**Must be true:** In the written index, each design that has no goal stage holds `stage` null and `stage_source` `"unread"`. A design with a goal stage keeps that stage and its older `stage_source`.

**Evidence to check:**
- Read `entities.design` and `joins.design_tracker` of the index from C1. List each design, its `stage`, and its `stage_source`.
- Compare against the fixture: the designs with a `goal.json` stage and the designs without one.

**Scoring:**
- 1.0 = every unread design shows null and `"unread"`, and every design with a goal stage is unchanged.
- 0.5 = the unread designs are right, but one design with a goal stage loses its stage or its source.
- 0.0 = an unread design holds a guessed stage, or the key `stage_source` has no `"unread"` case.

### C3: A readable tracker with a design that has no stage still stops the build [CRITICAL]

**Must be true:** The new case holds only for an unreadable tracker. With a readable tracker, a design that has no stage in the tracker and none in `goal.json` fails the build. The exit code is 1, and the failure names the design.

**Evidence to check:**
- Run the second case of `tests/test_build_index_unreadable_tracker.py`. It uses the fixture `corpus-nothing` with a readable tracker.
- Run `uv run shared/build_index.py --repo <copy of corpus-nothing>`. Read the exit code and the failure text.

**Scoring:**
- 1.0 = exit 1, the failure names the design, and no `index.json` is written.
- 0.5 = exit 1, but the failure does not name the design.
- 0.0 = the build writes an index, or exits 0.

### C4: `verify_bundle.py` names an unread design and does not call it invalid

**Must be true:** `check_design_stages` gives a third result for a bundle with one unread design. The result starts with `unread:` and lists the design id. A stage outside the stage ladder, such as `weird`, still gives `invalid:`. The verify command, run on the bundle of C1, does not report the unread design as invalid.

**Evidence to check:**
- Run `uv run pytest tests/test_verify_bundle_unread_stage.py -q`.
- Run `uv run shared/verify_bundle.py` on the bundle that C1 wrote. Read the output for the unread design. Then read that no line calls it invalid.

**Scoring:**
- 1.0 = the `unread:` result lists the design, the `weird` stage still gives `invalid:`, and the command output does not call the design invalid.
- 0.5 = the function gives `unread:` but the command output still shows the design under an invalid count.
- 0.0 = the unread design gives `invalid:`, or a `weird` stage passes.

### C5: The warning names the repair

**Must be true:** The warning line from C1 names the section "Unreadable store" of `shared/tracker-adapter-beads.md`. A reader knows where to find the repair. The warning gives no command that runs setup.

**Evidence to check:**
- Read the warning line from C1.
- Run `grep -n "Unreadable store" shared/tracker-adapter-beads.md` and confirm the section exists.

**Scoring:**
- 1.0 = the warning names the section, and the section exists.
- 0.5 = the warning names the cause but not the section.
- 0.0 = the warning names no cause, or it tells the reader to run `bd init`.

### C6: The older index tests stay green

**Must be true:** A build with a readable tracker gives the same index as before. The guard tests pass.

**Evidence to check:**
- Run `uv run pytest tests/test_index_stage_source.py tests/test_build_index_design_tracker.py tests/test_build_index_port.py tests/test_migrate_bundle.py -q`.

**Scoring:**
- 1.0 = all four files pass with no skip added.
- 0.5 = one test changed its expected value, and the slice record gives the reason.
- 0.0 = any of the four files fails.

## Regression check
- `uv run pytest tests -q` passes.
- Files outside the slice scope stay unchanged: the stage ladder `DESIGN_STAGES`, the tracker adapters, and the viewer source.

## Out of scope: do not penalise
- The `store` key of `tracker.py doctor`, which slice 1 owns.
- The card that shows the unread designs, which slice 3 owns.
- The portfolio entity, the epic state, and the schema step to 1.7, which slice 11 owns.
