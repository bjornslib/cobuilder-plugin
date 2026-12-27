# Rubric: Slice 9: The report rolls up score and hours

Feature: `portfolio-status`
Epic: `portfolio-status/E2`: The portfolio rolls up tracker and merged pull request evidence
Slice goal: The report prints two lines. The first line gives the mean and the lowest score, with the slice that holds it, and the number of unscored and escalated slices. The second line gives two hours figures that stay apart. It reads "known for k of m closed slices".
Test command: `uv run pytest tests/test_portfolio_report_rollup.py -q`

Worktree: `/home/bjornschliebitz/cobuilder-plugin-work/.claude/worktrees/portfolio-status`

Run every command from the worktree root.

## Criteria

### C1: The score line gives the mean, the lowest, and the counts [CRITICAL]

**Must be true:** The first line gives the mean score, the lowest score with the slice that holds it, the number of unscored slices, and the number of escalated slices. The mean leaves out an unscored slice. It does not count that slice as zero.

**Evidence to check:**
- Run `uv run pytest tests/test_portfolio_report_rollup.py -q`.
- Build a fixture with scores 1.0, 0.9, and 0.8, one slice with no score, and one escalated slice. Run the report and read the first line. The mean reads 0.90. The lowest reads 0.8 with its slice id. The unscored count reads 1 and the escalated count reads 1.

**Scoring:**
- 1.0 = every number equals the fixture, and the mean excludes the unscored slice.
- 0.5 = the numbers show, but the mean counts the unscored slice as zero or the slice id is missing.
- 0.0 = no score line shows.

### C2: Two hours figures stay apart [CRITICAL]

**Must be true:** The second line gives the human hours and the AI hours as two figures. No figure adds them. The line reads "known for k of m closed slices", with k and m as numbers.

**Evidence to check:**
- Build a fixture where three of five closed slices have a slice report with hours. Run the report and read the second line. It holds two figures and the words "known for 3 of 5 closed slices".
- Add the two figures by hand. The report shows no such sum anywhere.

**Scoring:**
- 1.0 = two figures, no sum, and the k of m text equals the fixture.
- 0.5 = two figures show, but the k of m text is missing or wrong.
- 0.0 = one figure shows the sum of both.

### C3: A slice with no report reads unknown, never zero

**Must be true:** A closed slice with no slice report counts as unknown hours, and it adds no hours. A member that is a design with no plan folder also reads unknown.

**Evidence to check:**
- In the fixture, remove one slice report. The `known` count falls by one, and the hours do not fall by a made-up amount.
- Read the case for a design with no plan folder in the test file.

**Scoring:**
- 1.0 = the slice reads unknown, and the member with no plan folder reads unknown.
- 0.5 = the slice reads unknown, but the member with no plan folder adds zero hours.
- 0.0 = a missing report adds zero hours and counts as known.

### C4: The `--json` output holds the score and hours keys

**Must be true:** The key `score` holds `mean`, `lowest`, `lowest_slice`, `unscored`, and `escalated`. The key `hours` holds `human`, `ai`, `known`, and `closed` (contracts.md "Index entity portfolio").

**Evidence to check:**
- Run the report with `--json` on the fixture. Parse the output and list the keys under `score` and `hours`.

**Scoring:**
- 1.0 = both objects hold exactly those keys with the values of C1 and C2.
- 0.5 = one key is missing or renamed.
- 0.0 = `score` or `hours` is absent.

### C5: The report adds these two lines and changes no earlier line

**Must be true:** The headline, the member rows, and the drift part print as in slice 8. The two new lines come after them.

**Evidence to check:**
- Run the report on the fixture of slice 8 before and after the change. Compare with `diff`. Only the two lines differ.

**Scoring:**
- 1.0 = only the two new lines differ.
- 0.5 = the two lines show, but an earlier line changes in wording.
- 0.0 = an earlier count changes.

## Regression check
- `uv run pytest tests -q` passes, including the tests of slices 4 to 8.
- `uv run shared/habit_smells.py` names no new file over about 200 lines and no new function over about 50 lines.
- Files outside the slice scope stay unchanged: `shared/slice_hours.py` reads its own folder and stays as it was, and so do the adapters and the viewer.

## Out of scope: do not penalise
- The labels of a report with no tracker database, which slice 10 owns.
- The index entity and the viewer, which slice 11 and later own.
- Any chart. The design carries none.
