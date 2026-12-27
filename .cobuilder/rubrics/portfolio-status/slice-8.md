# Rubric: Slice 8: Table drift shows as a line and changes no count

Feature: `portfolio-status`
Epic: `portfolio-status/E2`: The portfolio rolls up tracker and merged pull request evidence
Slice goal: A State cell that disagrees with the tracker gives one drift line with its repair command. The counts equal the counts with the cell removed. This holds with the fake adapter, the files adapter, and no adapter.
Test command: `uv run pytest tests/test_portfolio_table_drift.py tests/test_portfolio_report_counts.py -q`

Worktree: `/home/bjornschliebitz/cobuilder-plugin-work/.claude/worktrees/portfolio-status`

Run every command from the worktree root.

## Criteria

### C1: A disagreeing cell gives one drift line with its repair command [CRITICAL]

**Must be true:** A slice with the cell `planned` and a closed tracker record gives exactly one drift line. The line shows the slice id, what the table says, the derived state, and the repair command `tracker.py regenerate-status-files <program> --plans-dir docs/plans`. The slice carries the mark `table drift` (contracts.md "Index entity portfolio", `drift[]`).

**Evidence to check:**
- Run `uv run pytest tests/test_portfolio_table_drift.py -q`.
- Run the report on the fixture and read the drift part of the text output. Run it again with `--json` and read `drift[]`. Each entry holds `id`, `table_says`, `derived`, and `repair`.

**Scoring:**
- 1.0 = one line for the slice, all four fields, the exact repair command, and the mark.
- 0.5 = the line shows, but one field or the mark is missing.
- 0.0 = no drift line shows for a disagreeing cell.

### C2: Drift changes no count [CRITICAL]

**Must be true:** The counts with the cell in place equal the counts with the cell removed. This holds for the fake adapter, the files adapter, and no adapter.

**Evidence to check:**
- For each of the three adapters, run the report with `--json` twice: once with the cell and once with the cell removed from the plan table. Compare `totals`, the member counts, and the epic states. They are equal.
- Read the three matching cases of the test file.

**Scoring:**
- 1.0 = all three adapters give equal counts.
- 0.5 = two adapters give equal counts.
- 0.0 = a cell changes a count for any adapter.

### C3: A cell that agrees gives no line, and each disagreeing slice gives one line

**Must be true:** A slice whose cell agrees with the derived state adds no drift line. With three disagreeing slices, the report shows three lines, one for each.

**Evidence to check:**
- In the fixture, set the cell `planned` on an open slice, and the cell `done` on a merged slice. Read the drift part: it holds no line for either.
- Set three cells that disagree. Count the lines. The count is 3.

**Scoring:**
- 1.0 = no line for an agreeing cell, and one line for each disagreeing cell.
- 0.5 = a line shows for an agreeing cell, or a slice shows two lines.
- 0.0 = the drift part is empty for disagreeing cells.

### C4: The drift line is a statement, never a repair

**Must be true:** The report prints the repair command as text. It does not run it. The plan table stays unchanged after a report run.

**Evidence to check:**
- Run `git status --short` before and after a report run on the fixture repo. Both show the same files.

**Scoring:**
- 1.0 = the table and the tracker stay unchanged.
- 0.0 = the report changes any file.

## Regression check
- `uv run pytest tests -q` passes, including the tests of slices 4 to 7.
- Files outside the slice scope stay unchanged: every adapter, `tracker.py` operations, and the viewer.

## Out of scope: do not penalise
- The drift of an open tracker record behind an integrated branch, which slice 7 owns.
- The drift list on the page, which slice 16 owns.
- The drift chip on the board, which slice 19 owns.
- The score line and the hours line, which slice 9 owns.
