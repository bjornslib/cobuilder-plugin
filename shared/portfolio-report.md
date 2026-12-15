# Portfolio report

A person asks "what is the status of the portfolio". The tracker holds the state of each slice, and GitHub holds the merges. The report folds both into one headline and one row for each member. This procedure collects the evidence, then prints the report. Run it in order.

Call each tracker operation as `uv run "${CLAUDE_PLUGIN_ROOT}/shared/tracker.py" <operation>`, written `tracker.py` below. Call the report as `uv run "${CLAUDE_PLUGIN_ROOT}/shared/portfolio_report.py"`, written `portfolio_report.py` below. Run both from the root of the repo.

The portfolio name is the folder name under `docs/architecture/portfolios/`. The question gives the name. If it gives none, list that folder. If one folder exists, use it. If more exist, ask which one.

## Steps

1. Run `tracker.py doctor`. Read the key `store` in its output.
   - When `store` is `ok`, or the output has no `store` key, the store is readable. Go to step 2.
   - When `store` is `unreadable`, the store is unreadable. Do not run step 2. Go to step 3. Tell the person that the report will read every slice as `unknown`, and name `store_reason`. To repair the store, follow ["Unreadable store"](tracker-adapter-beads.md#unreadable-store). It asks the consent question first. Put the three changes of ["Consent before setup"](tracker-adapter-beads.md#consent-before-setup) in that question: one commit, `.beads/` files, and `.gitignore` lines. Do not run any setup command before the person answers.
   - When `doctor` exits 2, no tracker is configured. Do not run step 2. Go to step 3.
2. Run the refresh in [pull-request-refresh.md](pull-request-refresh.md). It records each merge that GitHub shows, so the tracker is not stale. Do not run it again in the same session.
3. Run `gh pr list --state merged --limit 500 --json number,headRefName,mergedAt | portfolio_report.py evidence`. It writes the section `pull_requests` of `.cobuilder/merged-pull-requests.json`. A list as long as the limit prints a warning. Include the warning in the answer. When `gh` fails, run the next step and say that the merged pull requests are not known.
4. Run `portfolio_report.py integration`. It runs local git only. It writes the section `integration` of the same file. The branch comes from `integration_branch` in the portfolio file. To name another branch, add `--branch <name>`. Exit 2 means that no integration branch is set, or that git cannot read it. Then add `--branch <name>` if the person names a branch. If not, run the next step and say that the integration count is not known.
5. Run `portfolio_report.py <name>`. It prints the report. Exit 0 gives a report, also a degraded one. Exit 4 means the portfolio file is missing or invalid. Then read the message, say what it names, and stop.
6. Give the viewer link `#/portfolio/<name>` for the portfolio, with the folder name in place of `<name>`. The viewer page shows the same members and epic rows. A row opens its epic page.
7. Answer the question from the report. Give the headline first, then the evidence line, then any drift line with its repair. Say which slices read `unknown`, and why. State only a number that the report prints. Do not count the lines of a list. For the drift lines, the table of unknown slices, and the unmatched pull requests, say "the report lists these", and name each item.

## Rules

- This procedure reads the plans, the tracker, GitHub, and local git. It writes the file `.cobuilder/merged-pull-requests.json` and nothing else. Do not edit a plan table to match the report.
- Report the numbers as printed. Do not add up, round, or reword a count.
- Do not count the lines of a list. This covers the drift lines, the table of unknown slices, and the unmatched pull requests. The report prints no total for them, so give none. Name the items, or say "the report lists these".
- A slice that reads `unknown` is not a failure. Say it as `unknown`, and do not count it as zero.
- Branch on the exit code of each `tracker.py` call, as [tracker-usage.md](tracker-usage.md#failure-and-refusal) says.
- Do not open, edit, comment on, or close a pull request on GitHub.
