# Rubric: Slice 7: A slice branch in the integration branch reads integrated

Feature: `portfolio-status`
Epic: `portfolio-status/E2`: The portfolio rolls up tracker and merged pull request evidence
Slice goal: On a temporary git repo, `portfolio_report.py integration` writes the refs that `claude/sn-pov-build` holds. A merged slice branch reads integrated, and a deleted ref reads validated. The report prints the merge count beside the matched count. A tracker slice that is behind the branch shows one drift line.
Test command: `uv run pytest tests/test_portfolio_integration_evidence.py tests/test_portfolio_report_merged_pull_requests.py tests/test_portfolio_report_counts.py -q`

Worktree: `/home/bjornschliebitz/cobuilder-plugin-work/.claude/worktrees/portfolio-status`

Run every command from the worktree root. The tests build git repos in a temporary folder.

## Criteria

### C1: The integration command writes the merged refs of the branch [CRITICAL]

**Must be true:** On a repo with the branch `claude/sn-pov-build` and a merge of `claude/sn-w3-n29`, `portfolio_report.py integration` writes the `integration` section of the evidence file. The section holds the branch, the tip, the date, the merge count, and `merged_refs` with the merged branch. The fold reads slice 29 as `integrated` (contracts.md "Endpoints", "Evidence file").

**Evidence to check:**
- Run `uv run pytest tests/test_portfolio_integration_evidence.py -q`.
- Build the temporary repo of the test. Run the `integration` command and read the file. Then run the report and read the state of slice 29.

**Scoring:**
- 1.0 = the section holds every key, `merged_refs` names the branch, and slice 29 reads integrated.
- 0.5 = the section is right, but the merge count or the tip is missing.
- 0.0 = the command writes no section, or slice 29 reads another state.

### C2: The ref match follows the pattern, and a commit subject changes nothing [CRITICAL]

**Must be true:** A leading remote segment such as `origin/` drops before the match. The `{n}` of the pattern reads as an integer, so `n07` and `n7` both match 7. A deleted ref gives `validated`. A merge commit subject that differs gives the same result, because no code reads a subject.

**Evidence to check:**
- Read the cases of the test file for `origin/claude/sn-w3-n30`, `n07`, a deleted ref, and a changed subject.
- Run the `integration` command on a repo where the merge subject reads "Merge something else". Compare the `merged_refs` with the run that has the usual subject. They are equal.
- Delete the ref of slice 29 with `git branch -d`. Run the report. Slice 29 reads validated.

**Scoring:**
- 1.0 = all four cases give the stated result.
- 0.5 = three cases pass, and one differs.
- 0.0 = a changed subject changes the result, or a deleted ref still reads integrated.

### C3: A slice is integrated only for a closed tracker record, and an open record shows one drift line [CRITICAL]

**Must be true:** With a readable tracker, a slice reads `integrated` only when its record is closed. A record that is open, with a merged slice branch, keeps its own state and adds one drift line. The counts do not change.

**Evidence to check:**
- In the fixture, find a slice whose record is open and whose branch the integration branch holds. Read its state in `--json`. It reads planned or in progress.
- Count the drift lines for that slice. The count is 1.

**Scoring:**
- 1.0 = the state follows the tracker, and one drift line shows.
- 0.5 = the state follows the tracker, but the drift line is missing or repeats.
- 0.0 = the slice reads integrated while its record is open.

### C4: Merged outranks integrated

**Must be true:** A slice that a merged pull request covers, and whose branch the integration branch also holds, reads `merged`. Rule 3 comes before rule 4 (epic-E2-design.md "The seven slice states").

**Evidence to check:**
- Build a fixture where one closed epic has a matched merged pull request and merged slice branches. Read the slice states in `--json`.

**Scoring:**
- 1.0 = the slices read merged.
- 0.0 = the slices read integrated.

### C5: The report prints the merge count beside the matched count

**Must be true:** The report prints the number of merge commits and the number of refs that matched a slice, side by side, so a gap shows.

**Evidence to check:**
- Run the report on the fixture of C1. Find the line. It holds both numbers.
- Add a merge for a branch that matches no slice. Read that the merge count grows and the matched count does not.

**Scoring:**
- 1.0 = both numbers show on one line, and a gap shows.
- 0.5 = the report prints only one of the two numbers.
- 0.0 = neither number shows.

### C6: A shallow clone warns, and the command runs local git only

**Must be true:** When `git rev-parse --is-shallow-repository` answers true, the command adds a warning. The command runs no network call and no `gh` call.

**Evidence to check:**
- Read the shallow case of the test file.
- Put a `gh` shim that exits 1 first on the PATH. Run the `integration` command. The shim logs no call.

**Scoring:**
- 1.0 = the warning shows for a shallow repo, and the shim logs no call.
- 0.5 = the warning shows, but the command calls a remote.
- 0.0 = no warning shows.

## Regression check
- `uv run pytest tests -q` passes, including the tests of slices 4, 5, and 6.
- Files outside the slice scope stay unchanged: every adapter, `tracker.py` operations, and the viewer.

## Out of scope: do not penalise
- The pull request match and the `partial merge` mark, which slice 6 owns.
- A drift line for a State cell, which slice 8 owns.
- The score line and the hours line, which slice 9 owns.
- The report with no tracker database, where an integration slice reads `integrated` with the label `integration branch`, which slice 10 owns.
