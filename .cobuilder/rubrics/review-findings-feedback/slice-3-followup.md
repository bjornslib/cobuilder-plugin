# Rubric: Slice 3 follow-up - the shebang reader encoding and the record name in the scan tests

Feature: review-findings-feedback
Epic: review-findings-feedback/E1
Goal: two follow-ups of the slice 3 cleanup that the engineer chose on 2026-12-21. (1) `habit_smells.stated_interpreter` reads a non-UTF-8 tool file with `errors="replace"`, as the private reader that the cleanup removed from `scan.py` did, so `scan` writes a record instead of a traceback. (2) The scan tests name the `habit-scan-all.json` record by its glossary name, "full-tree habit record".
Test command: `uv run pytest tests -q`
`<base>` below is the follow-up base that the orchestrator gives in the spawn message.
Feedback command: `uv run /Users/theb/Documents/Windsurf/cobuilder-plugin/.pi/slice_habits.py --repo <worktree> --base 06deee29`.
Score rule: each criterion has a weight, and the weights sum to 1.0. A CRITICAL criterion below 1.0 blocks acceptance.

## Criteria

### C1 - A non-UTF-8 tool file gives a record, not a traceback [CRITICAL]
**Weight:** 0.40
**Must be true:** `habit_smells.stated_interpreter` opens the tool file with `errors="replace"`. A test calls it on a file that holds a python shebang and non-UTF-8 bytes, and gets the interpreter name, with no exception. A test of `review_findings.py scan` with a stub `habit-sensors` that does not exec and holds non-UTF-8 bytes gets a written record and no traceback on stderr.
**Evidence to check:**
- Run `git diff <base> -- shared/habit_smells.py`. Read the change.
- Run the new tests, and read them. Check that each one fails when you remove `errors="replace"` (revert the line in a scratch copy, or reason from the bytes the test writes).
**Scoring:**
- 1.0 - both tests exist, pass, and fail without the fix.
- 0.5 - one of the two tests exists and fails without the fix.
- 0.0 - no test fails without the fix, or the fix is absent.

### C2 - The scan tests use the glossary name [CRITICAL]
**Weight:** 0.30
**Must be true:** No test name, docstring, or comment in the scan test files or `tests/_review_findings_scan_support.py` calls the `habit-scan-all.json` record a "scan record" or a "full record". They say "full-tree habit record", or a name built from it. The rename changes no assertion.
**Evidence to check:**
- Run `grep -n -i "scan record\|full record" tests/test_review_findings_scan*.py tests/_review_findings_scan_support.py`. It must find nothing.
- Read the diff of each test file. Each change outside C1's new tests is a name, a docstring, or a comment.
**Scoring:**
- 1.0 - grep finds nothing, and no assertion changed.
- 0.0 - grep finds a match, or an assertion changed.

### C3 - No other behaviour changes, and the code keeps inside the habit limits
**Weight:** 0.30
**Must be true:** The full suite passes, with the scan and habit-smells tests of the base all still present. `habit_smells.py` changes only in `stated_interpreter`. The pass adds no habit finding: each finding that the feedback command reports on a file of this pass also exists at `<base>`. A test file name spells its subject correctly.
**Evidence to check:**
- Run the test command, and run `git diff <base> --stat`.
- Run the feedback command with `--base <base>`, and compare each finding with the same file at `<base>`. A finding in code that the pass did not change existed before the pass.
**Scoring:**
- 1.0 - the suite passes, the diff stays in scope, and the pass adds no habit finding.
- 0.5 - the pass adds one habit finding.
- 0.0 - a test fails, a base test is gone, or a file outside the scope changed.

## Out of scope - do not penalise
- The folder-crowding advice for `tests/` and `shared/`.
- The findings that `shared/habit_smells.py` held at `<base>`: `collect` complexity, `collect` statement count, and the file length. The engineer recorded them as a backlog item on 2026-12-21. C3 first counted them, and that wording was wrong.
- Names in files that this pass does not touch.
