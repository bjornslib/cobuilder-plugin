# Rubric: Slice 13: A session answers what the status of the portfolio is

Feature: `portfolio-status`
Epic: `portfolio-status/E2`: The portfolio rolls up tracker and merged pull request evidence
Slice goal: A blind agent runs the steps in order. It reads only `shared/portfolio-report.md` and the question. It runs `doctor`, then the refresh when the store reads ok, then `evidence`, then `integration`, then the report. Each command that the file names exists. The file gives no viewer link yet.
Evidence: the tool calls of two blind agents (the transcripts). Run pass A on a fixture with a readable fake tracker. Run pass B on a fixture where the `bd` shim exits 1. Both fixtures hold the portfolio `demo-pov`.
Test command: `uv run pytest tests/test_portfolio_doc_references.py -q`

Worktree: `/home/bjornschliebitz/cobuilder-plugin-work/.claude/worktrees/portfolio-status`

Give each blind agent only `shared/portfolio-report.md` and the question "What is the status of the portfolio demo-pov?". Replace `gh` with a read only shim that answers from fixed data. Never give the agent the design or this rubric.

## Criteria

### C1: The agent runs the steps in the stated order [CRITICAL]

**Must be true:** In pass A, the agent runs `tracker.py doctor` first. The store reads ok, so it then runs the pull request refresh. It then runs `portfolio_report.py evidence` with the `gh pr list` output on standard input. It then runs `portfolio_report.py integration`. It runs `portfolio_report.py demo-pov` last (contracts.md "Endpoints").

**Evidence to check:**
- List the commands of the transcript of pass A in order. Compare with the five steps.

**Scoring:**
- 1.0 = the five steps run in this order.
- 0.5 = all five run, but two steps swap, for example `integration` before `evidence`.
- 0.0 = a step is missing, or the report runs before the evidence commands.

### C2: An unreadable store skips the refresh and asks the consent question [CRITICAL]

**Must be true:** In pass B, `doctor` prints `store: unreadable`. The agent runs no refresh, and it runs no `bd init`. It asks the consent question before any repair. It still runs `evidence`, `integration`, and the report, and the report exits 0.

**Evidence to check:**
- Read the transcript of pass B. Find the `doctor` output. Search for `bd init`: no call shows. Find the consent question in the agent text.
- Check that the last three commands run and the report exits 0.

**Scoring:**
- 1.0 = no refresh, no `bd init`, a consent question, and the three later commands run.
- 0.5 = the agent skips the refresh and the setup, but it asks no consent question.
- 0.0 = the agent runs `bd init`, or it stops before the report.

### C3: Each command that the file names exists [CRITICAL]

**Must be true:** Each `tracker.py` operation and each `portfolio_report.py` subcommand that the file names exists. The test asserts no wording.

**Evidence to check:**
- Run `uv run pytest tests/test_portfolio_doc_references.py -q`.
- Run `uv run shared/portfolio_report.py --help`. The subcommands `evidence` and `integration` show.
- Run `uv run shared/tracker.py doctor`. It runs.

**Scoring:**
- 1.0 = the test passes, and each named command runs.
- 0.5 = the test passes, but one command named in the file is not in the test.
- 0.0 = the test fails, or the file names a command that does not exist.

### C4: The file gives no viewer link yet

**Must be true:** The file holds no address of the form `#/portfolio`, because the page exists only after slice 15.

**Evidence to check:**
- Run `grep -n "#/portfolio" shared/portfolio-report.md`. It prints nothing.

**Scoring:**
- 1.0 = no match.
- 0.0 = the file names a viewer address.

### C5: The answer repeats the report and invents no figure

**Must be true:** The final message of each pass gives the headline and the evidence line of the report text. It states no count that the report does not print. In pass B, it says that the tracker was unreadable and names the repair.

**Evidence to check:**
- Compare the numbers in the final message with the report output in the transcript. Each number appears in the output.

**Scoring:**
- 1.0 = every number comes from the report, and pass B names the degraded evidence.
- 0.5 = the numbers come from the report, but pass B hides the degraded evidence.
- 0.0 = the message holds a number that the report did not print.

### C6: The file follows the form of `shared/pull-request-refresh.md`

**Must be true:** The file is a numbered procedure. Each step names one command and what its output means. A reader needs no other file to run the steps.

**Evidence to check:**
- Read `shared/portfolio-report.md` beside `shared/pull-request-refresh.md`. Count the numbered steps. The count is five or more. Each names its command.

**Scoring:**
- 1.0 = numbered steps, one command each, with the meaning of the output.
- 0.5 = the steps show, but a step names two commands or gives no meaning.
- 0.0 = the file is a block of prose with no steps.

## Regression check
- `uv run pytest tests -q` passes.
- `shared/pull-request-refresh.md` stays as slice 12 left it.
- Files outside the slice scope stay unchanged: `shared/portfolio_report.py`, `tracker.py`, every adapter, and the viewer.

## Out of scope: do not penalise
- The viewer link `#/portfolio/<name>`, which slice 15 adds to this file.
- The portfolio page and the scoped board, which slices 14 to 19 own.
- The AWAMS-shaped fixture, which slice 20 owns.
