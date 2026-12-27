# Rubric: Slice 6: A merged pull request reads merged only for a whole closed epic

Feature: `portfolio-status`
Epic: `portfolio-status/E2`: The portfolio rolls up tracker and merged pull request evidence
Slice goal: A slice reads merged or validated. `portfolio_report.py evidence` reads the `gh pr list` output on standard input and writes the evidence file. A slice reads merged when a matched merged pull request covers its epic and every slice that is not cut is closed. Otherwise it reads validated. The epic then carries `partial merge`.
Test command: `uv run pytest tests/test_portfolio_report_merged_pull_requests.py tests/test_portfolio_report_counts.py -q`

Worktree: `/home/bjornschliebitz/cobuilder-plugin-work/.claude/worktrees/portfolio-status`

Run every command from the worktree root. No test and no command calls `gh` or the network.

## Criteria

### C1: Merged means a matched merged pull request on a whole closed epic [CRITICAL]

**Must be true:** A closed slice reads `merged` only when two facts hold. A merged pull request matches its epic. Every slice of the epic that is not cut is closed. When the epic holds an open slice, the closed slices read `validated`. The epic then carries the mark `partial merge` (contracts.md "Evidence file", epic-E2-design.md "The seven slice states").

**Evidence to check:**
- Run `uv run pytest tests/test_portfolio_report_merged_pull_requests.py -q`.
- Build two fixtures: one epic with every slice closed, and one with an open slice. Give each a matched merged pull request. Read the slice states and the epic marks in `--json`.

**Scoring:**
- 1.0 = the closed epic reads merged, the other reads validated with `partial merge`, and no slice reads merged in the second.
- 0.5 = the states are right but the mark `partial merge` is missing.
- 0.0 = a slice of an epic with an open slice reads merged.

### C2: The evidence command reads standard input and writes only its own section [CRITICAL]

**Must be true:** `portfolio_report.py evidence` reads the JSON on standard input. It adds the key `fetched` and writes the `pull_requests` section of `.cobuilder/merged-pull-requests.json`, with the limit 500. It never calls `gh`. It keeps an `integration` section that is already in the file.

**Evidence to check:**
- Put a `gh` shim that exits 1 first on the PATH. Pipe a JSON list of three pull requests into `uv run shared/portfolio_report.py evidence`. The command exits 0, and the shim logs no call.
- Read the file. It holds `fetched`, `limit`, and three entries.
- Write a file with an `integration` section. Run the command again. The `integration` section is still there.

**Scoring:**
- 1.0 = the file holds `fetched`, `limit`, and the entries, the shim logs no call, and the other section survives.
- 0.5 = the file is right but the other section is lost.
- 0.0 = the command calls `gh`, or it writes no file.

### C3: A pull request reaches an epic only by the three rules, in order [CRITICAL]

**Must be true:** The match tries three rules in order. First, the `tracks` list of a tracker record. Second, a head branch that equals the epic branch. Third, a head branch `design/<program>/<epic slug>`. A title or a body never matches. The file holds only `number`, `headRefName`, and `mergedAt` for each entry.

**Evidence to check:**
- Read the four cases of the test file: a `tracks` match, a branch match, a `design/<program>/<slug>` match, and no match.
- Pipe a JSON list whose entries also hold a `title` and a `body` that name an epic. Read that the written file drops both keys and that the epic is not matched.

**Scoring:**
- 1.0 = all three rules match, the file drops the text keys, and the text never matches.
- 0.5 = the three rules match, but the written file keeps a `title` or a `body`.
- 0.0 = a pull request matches by its title or body.

### C4: Pull requests that reach no epic are listed, and a full list warns

**Must be true:** A merged pull request that reaches no epic appears in `unmatched_pull_requests`. A list as long as the limit adds a warning. A missing evidence file gives no merge and one warning.

**Evidence to check:**
- Read `unmatched_pull_requests` in `--json` for a fixture with an unmatched pull request.
- Pipe a list of 500 entries into the evidence command. Read the warning on standard error or in `warnings`.
- Run the report with no evidence file. Read the exit code (0), the warning, and the slice states (none merged).

**Scoring:**
- 1.0 = all three behaviours show.
- 0.5 = two of the three show.
- 0.0 = one or none show.

### C5: The evidence file is ignored by git

**Must be true:** `.cobuilder/.gitignore` names `merged-pull-requests.json`.

**Evidence to check:**
- Run `git check-ignore -v .cobuilder/merged-pull-requests.json`. It prints a match.

**Scoring:**
- 1.0 = the command prints a match from `.cobuilder/.gitignore`.
- 0.0 = no match.

## Regression check
- `uv run pytest tests -q` passes, including the tests of slices 4 and 5.
- A fixture with no evidence file prints the counts of slice 4.
- Files outside the slice scope stay unchanged: every adapter, `tracker.py` operations, and the viewer.

## Out of scope: do not penalise
- The `integrated` state and the `integration` command, which slice 7 owns.
- Drift lines, score, and hours, which slices 8 and 9 own.
- The labels for a report with no tracker database, which slice 10 owns.
- The `merged by pull request` word, which slice 10 owns.
- The refresh procedure that closes an epic, which slice 12 owns.
