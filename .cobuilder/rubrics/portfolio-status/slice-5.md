# Rubric: Slice 5: An invalid portfolio file exits 4 with its reason

Feature: `portfolio-status`
Epic: `portfolio-status/E2`: The portfolio rolls up tracker and merged pull request evidence
Slice goal: Four invalid files each exit 4 and print their reason: a bad shape, a name that differs from the folder, a program in two portfolios, or a `counts_as` that names no epic. An unknown member prints a warning and counts nothing.
Test command: `uv run pytest tests/test_portfolio_declaration.py -q`

Worktree: `/home/bjornschliebitz/cobuilder-plugin-work/.claude/worktrees/portfolio-status`

Run every command from the worktree root.

## Criteria

### C1: A bad shape and a name that differs from the folder each exit 4 with a reason [CRITICAL]

**Must be true:** A portfolio file with a missing key or a wrong type makes the report exit 4. A file whose `name` differs from its folder name makes the report exit 4. In both cases standard error names the defect, and the standard output holds no counts (contracts.md "Portfolio file").

**Evidence to check:**
- Run `uv run pytest tests/test_portfolio_declaration.py -q`.
- In a scratch repo, write `docs/architecture/portfolios/a/portfolio.json` with no `members` key. Run `uv run shared/portfolio_report.py a`. Read `echo $?` and the reason.
- Change the file so `name` reads `b` and keep the folder `a`. Run again and read the reason.

**Scoring:**
- 1.0 = both cases exit 4, and each reason names its own defect.
- 0.5 = both cases exit 4, but a reason is generic and does not name the key or the names.
- 0.0 = either case exits 0, or raises a traceback.

### C2: A program in two portfolios makes both files invalid [CRITICAL]

**Must be true:** When one program appears in two portfolio files, the report for each of the two files exits 4. Each reason names the program and the other portfolio.

**Evidence to check:**
- In a scratch repo, write two valid portfolio files that both list the member `x`. Run the report for each name. Read the two exit codes and the two reasons.

**Scoring:**
- 1.0 = both exit 4, and each reason names the program and the other file.
- 0.5 = only one of the two files is invalid.
- 0.0 = both files give a report.

### C3: A `counts_as` that names no epic exits 4 with a reason [CRITICAL]

**Must be true:** A member with `counts_as` set to `<program>/<epic>` makes the report exit 4 when that epic does not exist. The reason names the member and the value.

**Evidence to check:**
- In a scratch repo with a plan that holds epic `E1` only, set `counts_as` to `p/E9`. Run the report. Read the exit code and the reason.
- Set `counts_as` to `p/E1`. The report exits 0.

**Scoring:**
- 1.0 = exit 4 with the member and the value named, and exit 0 for the valid value.
- 0.5 = exit 4 with a generic reason.
- 0.0 = the report exits 0 for a `counts_as` that names no epic.

### C4: An unknown member prints a warning and counts nothing

**Must be true:** A member whose program is neither a design nor a plan folder gives one warning. It adds nothing to a count. The report still exits 0.

**Evidence to check:**
- In a scratch repo, add a member `ghost` that has no design and no plan folder. Run the report. Read the exit code, the warning, and the counts. The counts equal the counts without `ghost`.
- Read the `warnings` key of the `--json` output.

**Scoring:**
- 1.0 = exit 0, one warning that names `ghost`, and the counts are unchanged.
- 0.5 = the warning shows but `ghost` adds a row with zero counts that changes the member total.
- 0.0 = the report exits non-zero, or counts `ghost`.

### C5: Reading the files raises nothing

**Must be true:** `read_portfolio_files` returns one entry for each folder. A bad folder gives an entry with a reason. A good folder in the same repo still gives its portfolio. No call raises an exception.

**Evidence to check:**
- Run the matching test of `tests/test_portfolio_declaration.py`. It reads a repo with one good file and one bad file, and it expects two entries and no exception.

**Scoring:**
- 1.0 = two entries, the bad entry holds a reason, and no exception.
- 0.5 = no exception, but the good file is lost when the bad file exists.
- 0.0 = the call raises on a bad file.

### C6: Exit 3 never occurs for an invalid file

**Must be true:** An invalid portfolio file gives exit 4 and never exit 3. A valid portfolio gives exit 0.

**Evidence to check:**
- Read the exit codes of C1, C2, and C3. None is 3.

**Scoring:**
- 1.0 = every invalid case exits 4.
- 0.0 = any invalid case exits with a code other than 4.

## Regression check
- `uv run pytest tests -q` passes, including `tests/test_portfolio_report_counts.py`.
- The report of slice 4 prints the same counts for a valid fixture.
- Files outside the slice scope stay unchanged: the fold rules, every adapter, and the viewer.

## Out of scope: do not penalise
- The counts, the states, and the headline, which slice 4 owns.
- The evidence commands, which slices 6 and 7 own.
- The viewer view of an invalid portfolio, which slices 16 and 17 own.
- The `status: "invalid"` key of the index, which slice 11 owns.
