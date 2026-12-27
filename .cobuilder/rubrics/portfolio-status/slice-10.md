# Rubric: Slice 10: With no tracker database, the report labels every figure

Feature: `portfolio-status`
Epic: `portfolio-status/E2`: The portfolio rolls up tracker and merged pull request evidence
Slice goal: On a repo whose tracker fails, the report exits 0 and the header names the evidence and the repair steps. Every slice reads unknown, except a slice that the integration branch names. That slice reads integrated with the label `integration branch`. An epic that a merged pull request tracks reads `merged by pull request`.
Test command: `uv run pytest tests/test_portfolio_report_degraded.py tests/test_portfolio_report_counts.py -q`

Worktree: `/home/bjornschliebitz/cobuilder-plugin-work/.claude/worktrees/portfolio-status`

Run every command from the worktree root. Name the failing tracker through a shell shim that exits 1, set by the key `bd` of `.cobuilder/tracker.yaml`. Never run `bd init`.

## Criteria

### C1: The report exits 0 and the header names the evidence and the repair steps [CRITICAL]

**Must be true:** With the failing shim, the report exits 0. The header says that the tracker is unreadable and gives the reason. It lists the repair steps and points to the section "Unreadable store" of `shared/tracker-adapter-beads.md`. It runs no setup command (epic-E2-design.md "The seven slice states", interaction-design.md 3.2 "Evidence header").

**Evidence to check:**
- Run `uv run pytest tests/test_portfolio_report_degraded.py -q`.
- Build the fixture with the failing shim. Run the report and read `echo $?` and the first lines.
- Read that the shim log shows only the calls that read the store, and no `init` call.

**Scoring:**
- 1.0 = exit 0, the header names the cause and the repair steps, and no setup runs.
- 0.5 = exit 0 and the header names the cause, but the repair steps are missing.
- 0.0 = the report exits non-zero, or runs a setup command.

### C2: Every slice reads unknown except a slice that the integration branch names [CRITICAL]

**Must be true:** With no readable tracker, each slice reads `unknown`. A slice whose branch the integration branch holds reads `integrated`, and its evidence label is `integration branch`. No other slice takes a state from a State cell.

**Evidence to check:**
- Write the integration evidence for two slices of the fixture. Run the report with `--json`. Read the state and the evidence label of every slice. Two read integrated with the label `integration branch`. All others read unknown.
- Set a State cell to `done` on an unknown slice. Read that the slice still reads unknown.

**Scoring:**
- 1.0 = the two slices read integrated with the label, all others read unknown, and a cell changes nothing.
- 0.5 = the states are right, but the label is missing or wrong.
- 0.0 = a slice reads a state from a cell, or no slice reads integrated.

### C3: An epic that a merged pull request tracks reads `merged by pull request` [CRITICAL]

**Must be true:** With an unreadable or absent tracker, an epic that a merged pull request matches reads `merged by pull request`. Its slices stay unknown. The evidence label of the epic is `merged pull request`.

**Evidence to check:**
- Write the pull request evidence for one epic of the fixture. Run the report with `--json`. Read the epic state and its label. Read its slices: all read unknown.

**Scoring:**
- 1.0 = the epic word and the label are right, and the slices stay unknown.
- 0.5 = the epic word is right, but the slices read merged.
- 0.0 = the epic reads unknown, or the word is not used.

### C4: Every figure carries one label from the list of five

**Must be true:** Each slice row and each epic row shows an evidence label. The label is one of `tracker`, `tracker and merged pull request`, `merged pull request`, `integration branch`, or `none`. A figure with no label is a defect.

**Evidence to check:**
- Run the report with `--json` on the degraded fixture and on a fixture with a readable fake tracker. List the distinct values of `evidence` on the slice rows and the epic rows. Each value is in the list. No row holds an empty value.

**Scoring:**
- 1.0 = every row of both runs carries a label from the list.
- 0.5 = one row has no label, or one label is outside the list.
- 0.0 = the rows carry no labels.

### C5: The "table says" column carries no count

**Must be true:** The report may show what a State cell says. That text is a label. It adds nothing to a count. The counts of the degraded run do not move when the cells change.

**Evidence to check:**
- Change every State cell of the fixture. Run the report with `--json` twice. The `totals` and the member counts are equal.

**Scoring:**
- 1.0 = the counts are equal.
- 0.0 = a cell changes a count.

## Regression check
- `uv run pytest tests -q` passes, including the tests of slices 4 to 9.
- With a readable tracker the report prints what it printed before this slice.
- Files outside the slice scope stay unchanged: every adapter, `tracker.py` operations, and the viewer.

## Out of scope: do not penalise
- The `store` key and the repair text of the doctor, which slice 1 owns.
- The index with an unreadable tracker, which slice 2 owns.
- The evidence header in the viewer, which slices 16 and 19 own.
- The index entity, which slice 11 owns.
