# Rubric: Slice 4: The report counts each epic and slice once from the tracker

Feature: `portfolio-status`
Epic: `portfolio-status/E2`: The portfolio rolls up tracker and merged pull request evidence
Slice goal: `uv run shared/portfolio_report.py <name>` on a fixture with a fake tracker prints one headline and one row for each member. Slices count as cut, in progress, validated, planned, and unknown. An epic that a member delivers for another counts once. A left member counts nothing.
Test command: `uv run pytest tests/test_portfolio_report_counts.py -q`

Worktree: `/home/bjornschliebitz/cobuilder-plugin-work/.claude/worktrees/portfolio-status`

Run every command from the worktree root. The tests build their repos in a temporary folder.

## Criteria

### C1: The report prints one headline and one row for each member [CRITICAL]

**Must be true:** On a fixture with two members and one portfolio, the command prints one headline and one row for each member. Each row shows the member name and its counts. The counts for the fixed corpus equal the literal table in the test (contracts.md "Endpoints", ADR-0055 section 3).

**Evidence to check:**
- Run `uv run pytest tests/test_portfolio_report_counts.py -q`.
- Build the fixture through the corpus builder of the test. Run `uv run shared/portfolio_report.py <name>` and read the output. Count the headline lines and the member rows. Compare each count with the literal table in the test file.

**Scoring:**
- 1.0 = one headline, one row for each member, and every count equals the table.
- 0.5 = the rows show, but one count is wrong or the headline repeats.
- 0.0 = the command prints no headline, or exits non-zero on a valid portfolio.

### C2: Each epic and slice counts once, and a left member counts nothing [CRITICAL]

**Must be true:** A member with `counts_as` delivers an epic of another member. That epic shows once in the totals. A member with a `left` value shows under Left and adds nothing to any count.

**Evidence to check:**
- In the fixture, find the member with `counts_as`. Read the epic rows in `--json` output and count the rows for that epic id. The count is 1.
- Read the totals with and without the left member. They are equal.
- Read the "Left" part of the text output. It names the left member and its reason.

**Scoring:**
- 1.0 = the shared epic shows once, the left member sits under Left, and the totals ignore it.
- 0.5 = the shared epic shows once but the left member adds to a count.
- 0.0 = the shared epic counts twice.

### C3: The tracker sets the state and a State cell sets none [CRITICAL]

**Must be true:** The report reads the lifecycle of a slice from the tracker. A State cell in a plan table gives no evidence. A slice with the cell `done` and an open tracker record reads planned. A slice with no tracker record reads unknown.

**Evidence to check:**
- In the fixture, find a slice whose cell disagrees with its tracker record. Read its state in `--json`. It follows the tracker.
- Run the test that uses the files adapter as the only source. The report reads the tracker as none, so no slice takes its state from a cell.
- Run `uv run pytest tests/test_portfolio_report_counts.py -q -k "cell or table"`.

**Scoring:**
- 1.0 = every state follows the tracker, and a cell changes nothing.
- 0.5 = the tracker rules the open and closed cases, but one cell word still changes a state.
- 0.0 = the report counts a State cell as proof.

### C4: A program with the stage `superseded` shows every slice as cut and outside the total

**Must be true:** When a member program has the stage `superseded`, each of its slices reads `cut`. The cut slices stay outside the total of the headline. A slice that the tracker closed with the outcome `skipped` also reads `cut`.

**Evidence to check:**
- In the fixture, find the superseded program. Read each of its slices in `--json`. Read `totals`: the cut count shows, and the total of the headline leaves it out.

**Scoring:**
- 1.0 = every slice reads cut, and the total excludes them.
- 0.5 = the slices read cut, but the total includes them.
- 0.0 = a slice of the superseded program reads another state.

### C5: The epic reads its state from its slices, in the seven rules

**Must be true:** For this slice, an epic reads `cut` when every slice is cut, `validated` when every slice that is not cut is validated, `in progress` when any slice moves, `unknown` when any slice is unknown, and `planned` otherwise. The words `merged` and `integrated` appear for no epic yet.

**Evidence to check:**
- List each epic of the fixture in `--json` with its slice states. Apply the rule order of epic-E2-design.md "The seven epic rules, in order". Compare.

**Scoring:**
- 1.0 = every epic equals the rule.
- 0.5 = one epic differs because of a tie between two rules.
- 0.0 = two or more epics differ, or an epic reads `merged`.

### C6: The `--json` output holds only the keys of the entity

**Must be true:** The `--json` output holds the keys that contracts.md names for the entity, such as `members`, `slices`, `epics`, `totals`, and `warnings`. A key that a later slice fills, such as `score`, `hours`, `drift`, or `unmatched_pull_requests`, may be absent or empty. No other key appears.

**Evidence to check:**
- Run the command with `--json`. Parse the output and list the top-level keys. Compare with the table "Index entity portfolio" of `docs/architecture/designs/portfolio-status/contracts.md`.

**Scoring:**
- 1.0 = every key is in the contracts table, and the filled keys carry real values.
- 0.5 = one key is not in the contracts table.
- 0.0 = the output is not JSON, or two or more keys are not in the contracts table.

### C7: A slice id of the plan matches a record of the tracker

**Must be true:** A slice named `<program>/<n>` in a plan matches the record of the same slice in the beads fixture of `tests/fixtures/tracker/beads`. When the record uses another id, the plan reader maps it before the fold runs.

**Evidence to check:**
- Run the id test of the slice against `tests/fixtures/tracker/beads`. Read the result.

**Scoring:**
- 1.0 = the test passes, and each fixture slice finds its record.
- 0.5 = the test passes only with the fake adapter.
- 0.0 = the slices read unknown for a tracker that holds their records.

## Regression check
- `uv run pytest tests -q` passes, including `tests/test_tracker_docs.py` and `tests/test_habit_smells.py`.
- `uv run shared/habit_smells.py` names no new file over about 200 lines and no new function over about 50 lines.
- Files outside the slice scope stay unchanged: `tracker.py` operations, every adapter, and the viewer.

## Out of scope: do not penalise
- The `merged` and `integrated` states, which slices 6 and 7 own.
- The exit code 4 for an invalid file, which slice 5 owns.
- Drift lines, the score line, and the hours line, which slices 8 and 9 own.
- The report with no tracker database, which slice 10 owns.
- The index entity and the viewer, which slice 11 and later own.
