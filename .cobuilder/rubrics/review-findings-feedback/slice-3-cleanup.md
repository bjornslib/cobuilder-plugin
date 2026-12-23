# Rubric: Slice 3 cleanup - the habit findings on the slice 3 files

Feature: review-findings-feedback
Epic: review-findings-feedback/E1
Goal: clear the habit findings that the slice 3 files drew once `jscpd` ran, with no change of behaviour. The engineer asked for this pass on 2026-12-21. It is a refactor of slice 3, not a new slice.
Test command: `uv run pytest tests -q`
`<base>` below is the cleanup base that the orchestrator gives in the spawn message.
Feedback command: `uv run /Users/theb/Documents/Windsurf/cobuilder-plugin/.pi/slice_habits.py --repo <worktree> --base 06deee29`. It lists the habit findings on every file changed since slice 2, which covers all the slice 3 files.
Score rule: each criterion has a weight, and the weights sum to 1.0. A CRITICAL criterion below 1.0 blocks acceptance.

## Criteria

### C1 - No behaviour changes [CRITICAL]
**Weight:** 0.30
**Must be true:** The full suite passes. The scan tests still hold at least the 16 test functions of the base, and each case of the base is still asserted: the same exit codes, the same record keys and values, and the same join results. No assertion is removed or made weaker. No source file outside `shared/review_findings_lib/scan.py` changes.
**Evidence to check:**
- Run the test command.
- Run `git diff <base> --stat`, and read the diff of each test file. Map each test function of the base to the test that now holds its assertions.
**Scoring:**
- 1.0 - the suite passes, and each base case keeps every assertion.
- 0.0 - a test fails, a case is lost, or an assertion is weaker.

### C2 - The test file keeps inside the file limit [CRITICAL]
**Weight:** 0.25
**Must be true:** The feedback command reports no `oversized-file` finding for a scan test file. The scan tests split along a seam that a one-sentence responsibility can name for each file, such as the scan record and the exit codes. A shared stub or helper goes in a `tests/_*_support.py` module, as `tests/_review_findings_support.py` does. A mechanical split, such as a `_2` file or a split at a line number, is not a seam.
**Evidence to check:**
- Run the feedback command, and run `wc -l` on each scan test file and support module.
- Read each new file, and write its one-sentence responsibility.
**Scoring:**
- 1.0 - no file is over 200 lines, and each file has a clear responsibility.
- 0.5 - no file is over 200 lines, but one split is mechanical.
- 0.0 - a scan test file is still over 200 lines.

### C3 - The duplicated blocks are gone [CRITICAL]
**Weight:** 0.25
**Must be true:** The feedback command reports no `duplicated-code` finding on a scan test file, a scan support module, or `shared/review_findings_lib/scan.py`. `shared/habit_smells.py` does not change. A copy that scan.py removes comes from an import of the shared function.
**Evidence to check:**
- Run the feedback command, and read each `duplicated-code` line.
- Run `git diff <base> -- shared/habit_smells.py`. It must be empty.
**Scoring:**
- 1.0 - no such finding, and habit_smells.py is unchanged.
- 0.5 - one finding stays, and the GREEN report gives a reason that the code supports.
- 0.0 - more than one finding stays, or habit_smells.py changed.

### C4 - The code keeps inside the habit limits
**Weight:** 0.20
**Must be true:** Each changed file has about 200 lines or fewer. Each function has about 50 lines or fewer, a complexity of 10 or less, and 5 parameters or fewer. The code imports the standard library and the repo's own modules only.
**Evidence to check:**
- Run the feedback command, and read its `oversized-function` and `complex-function` lines.
- Read the imports of each changed file.
**Scoring:**
- 1.0 - no breach.
- 0.5 - one breach by less than 20 percent.
- 0.0 - a larger breach, more than one, or a third-party import.

## Regression check
- All tests that passed at `<base>` still pass.
- Files outside the cleanup scope stay the same: the scan test files, a new scan support module, and `shared/review_findings_lib/scan.py`.

## Out of scope - do not penalise
- The folder-crowding advice for `tests/` and `shared/`. The engineer kept both folders under watch, and this pass does not move them.
- Findings in files that slice 3 did not change.
