# envisioned PR: portfolio-status

Four pull requests follow this design, one for each epic. This file describes them as one change.

## Summary

A portfolio file groups the member programs of one build (ADR-0055). A pure fold reads the tracker and the merged pull requests, and it counts each epic and slice once. The index gains a portfolio entity. The viewer gains the page `#/portfolio/<name>`, and the Kanban board gains a portfolio scope that reads the same entity. An unreadable tracker store and an invalid portfolio file degrade the build and label each figure with its evidence.

## Motivation

The AWAMS proof of value has five programs and three extra designs. The State cells of the plan tables drift. N29 is merged and reads planned. PACA E2 stage 1 is merged and reads pending. N27 and N28 are cut and read pending. That repo holds no tracker database, so `build_index.py` refuses to write and the viewer cannot open.

## Changes

1. **E1, the unreadable tracker degrades.** `tracker.py doctor` gains the keys `store` and `store_reason`. `build_index.py` writes the index when the tracker cannot be read, adds a warning, and gives a design with no stage `stage: null` and `stage_source: "unread"`. The Work board shows such designs on one card above the stage columns. A design with no stage in a readable tracker still stops the build.
2. **E2, the portfolio roll-up.** `shared/portfolio.py` reads and checks the portfolio file. `shared/portfolio_report.py` holds the fold and the text report. `portfolio_report.py evidence` writes the evidence file from `gh` output on standard input, and `.cobuilder/.gitignore` names that file. `build_index.py` adds the entity kind `portfolio`, and `INDEX_SCHEMA_VERSION` becomes 1.7. `shared/portfolio-report.md` gives the session steps. `shared/pull-request-refresh.md` step 5 closes an epic only when every slice of it is closed or skipped.
3. **E3, the portfolio status page.** The viewer gains `#/portfolio` and `#/portfolio/<name>` and a link in the top bar. The epic rows open the existing epic page. The built `index.html` and the plugin versions change.
4. **E4, the portfolio Kanban board.** The address `#/board` gains the keys `portfolio` and `member`. The board shows every epic of every member as a card in a status column, with a member tag, and each card expands to its slices. `cards=slices` lists every counted slice. The status map gains five words and the columns Unknown and Cut. A card shows a chip for table drift, tracker unreadable, closed early, partial merge, and escalated. `build_index.py` writes the epic state of the fold into `joins.epic_status`, so the program board, the epic page, and the scoped board show one state. ADR-0055 amends ADR-0050.
5. **The records.** The AWAMS repo gets one `portfolio.json`. The glossary gains the terms Portfolio, Member, Portfolio report, and Table drift.

## Out of scope

- A change of workflow state from the report or the page.
- A nested portfolio, a program in two portfolios, and a stored portfolio stage.
- A new tracker record kind, and a change to any adapter or contract test.
- A cost in money, and an hour estimate for a slice with no report.
- A change to design mode.
- A change to the Work drawer. One card for designs with an unread stage is the only change.
- A board that writes state, drag and drop, and a board for a nested portfolio.

## Open and unverified

- Whether a direct merge commit with no pull request should count as merge evidence is not settled.
- Whether the real branches of the AWAMS repo match enough pull requests for a degraded report is not measured.
- A status word that the board map does not name reads In progress. A test lists each emitted word.
- The boundary records of `shared`, `artifact`, and `implement` are stale and need a describe pass before the build.
- A plain pull request body under-counts merged work, because a slice reads merged only with a `Slices` line or a closed epic.
- No code exists, so every statement here is a prediction.

## Test plan

- Fold tests on fixtures: the six slice states, a cut program, and a left member. Add an epic that a member delivers for another member, and a State cell that disagrees with the tracker.
- A test that a State cell never changes a count, with the beads adapter, the files adapter, and no adapter.
- Tests of a merged pull request on a multi-stage epic, with and without a `Slices` line. Add a closed escalated slice and a truncated evidence file.
- A `build_index.py` test with an unreadable tracker: the index is written, the warning is present, and no failure line appears.
- A declaration test for each error. The errors are a bad shape, a name that differs from the folder, a program in two portfolios, and a `counts_as` that names no epic.
- A `doctor` test: an adapter with no database answers `store: unreadable` and exit 0.
- A refresh test: a merged pull request on an epic with an open slice leaves the epic in progress and adds the note.
- A viewer test: the page opens from the index only, and an epic row opens the epic page.
- Board tests: the portfolio address opens the scoped board, each epic card shows its member tag and its marks, the slices switch lists every counted slice, and the program board and the epic page show the same state for one epic.
- A check that the golden index tests and the bundle migration pass with no tracker.
