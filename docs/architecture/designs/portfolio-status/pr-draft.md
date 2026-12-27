# envisioned PR: portfolio-status

Four pull requests follow this design, one for each epic. This file describes them as one change.

## Summary

A portfolio file groups the member programs of one build (ADR-0055). A pure fold reads the tracker, the merged pull requests, and the branch refs of an integration branch. It counts each epic and slice once. The index gains a portfolio entity. The viewer gains the page `#/portfolio/<name>`, and the Kanban board gains a portfolio scope that reads the same entity. An unreadable tracker store and an invalid portfolio file degrade the build and label each figure with its evidence.

## Motivation

The AWAMS proof of value has five programs and three extra designs. The State cells of the plan tables drift. N29 merged and reads planned. PACA E2 stage 1 merged and reads pending. N27 and N28 are cut and read pending. That repo holds no tracker database, so `build_index.py` refuses to write and the viewer cannot open.

## Changes

1. **E1, the unreadable tracker degrades.** `tracker.py doctor` gains the keys `store` and `store_reason`. `build_index.py` writes the index when it cannot read the tracker, adds a warning, and gives a design with no stage `stage: null` and `stage_source: "unread"`. The Work board shows such designs on one card above the stage columns. A design with no stage in a readable tracker still stops the build.
2. **E2, the portfolio roll-up.** `shared/portfolio.py` reads and checks the portfolio file. `shared/portfolio_report.py` holds the fold and the text report. `portfolio_report.py evidence` writes the evidence file from `gh` output on standard input. `portfolio_report.py integration` adds the branch refs that the integration branch contains, from local git. `.cobuilder/.gitignore` names that file. A new slice state, `integrated`, sits between `validated` and `merged`. `build_index.py` adds the entity kind `portfolio`, and `INDEX_SCHEMA_VERSION` becomes 1.7. `shared/portfolio-report.md` gives the session steps. `shared/pull-request-refresh.md` step 5 closes an epic only when every slice of it reads closed or skipped. No code reads the text of a pull request.
3. **E3, the portfolio status page.** The viewer gains `#/portfolio` and `#/portfolio/<name>` and a link in the top bar. The epic rows open the existing epic page. The built `index.html` and the plugin versions change.
4. **E4, the portfolio Kanban board.** The address `#/board` gains the keys `portfolio` and `member`. The board shows every epic of every member as a card in a status column, with a member tag. Each card expands to its slices. `cards=slices` lists every counted slice. The status map gains six words and the columns Unknown and Cut. The word `integrated` sits in In progress, so the board keeps five columns. A card shows a chip for table drift, tracker unreadable, closed early, partial merge, integrated, and escalated. `build_index.py` writes the epic state of the fold into `joins.epic_status`, so the program board, the epic page, and the scoped board show one state. ADR-0055 amends ADR-0050.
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

- The integration evidence reads branch refs. A deleted slice branch gives no evidence, and a shallow clone can hide a merge. The report states both limits.
- The integration branch and the slice branch pattern of each AWAMS member are not confirmed. The real branches may match few epics by pull request.
- A status word that the board map does not name reads In progress. A test lists each emitted word.
- The boundary records of `shared`, `artifact`, and `implement` are stale and need a describe pass before the build.
- A slice reads merged only when its whole epic closes, so a multi-stage epic under-counts merged work until its last slice closes.
- D4, the folder of the portfolio file: decided by Bjorn on 14 December 2026, option A. The file stays at `docs/architecture/portfolios/<name>/portfolio.json`. Each folder holds only that file. Program plans stay in `docs/plans/<program>/`. No folder moves.
- No code exists, so every statement here is a prediction.

## Decided by the engineer on 14 December 2026

- The term is Portfolio.
- Step 5 of the pull request refresh closes an epic only when every slice reads closed or skipped.
- No code relies on text in a pull request body, because not every pull request comes from pr:generate.
- A merge with no pull request gives the slice state `integrated`, from a merge on a named integration branch.
- The questions Q3, Q4, and Q6 have answers. This file states no value for Q3.
- The engineer confirmed the removal of the `Tracks:` body line as a link from a pull request to an epic. The link uses the tracker `tracks` list and the head branch.

## Test plan

- Fold tests on fixtures: the seven slice states, a cut program, and a left member. Add an epic that a member delivers for another member, and a State cell that disagrees with the tracker.
- A test that a State cell never changes a count, with the beads adapter, the files adapter, and no adapter.
- Tests of a pull request that merges on a multi-stage epic: the epic reads merged only when every slice reads closed. Add a closed escalated slice, a truncated evidence file, and a pull request body with a misleading `Tracks` line that the fold ignores.
- Integration tests on a temporary git repository cover six cases. A merged slice branch reads `integrated`, and a deleted ref reads `validated`. A remote prefix drops, `07` matches 7, and a shallow clone warns. A custom merge subject changes nothing.
- A `build_index.py` test with an unreadable tracker: the build writes the index, the warning appears, and no failure line appears.
- A declaration test for each error. The errors are a bad shape, a name that differs from the folder, a program in two portfolios, and a `counts_as` that names no epic.
- A `doctor` test: an adapter with no database answers `store: unreadable` and exit 0.
- A refresh test: a merged pull request on an epic with an open slice leaves the epic in progress and adds the note.
- A viewer test: the page opens from the index only, and an epic row opens the epic page.
- Board tests: the portfolio address opens the scoped board, and each epic card shows its member tag and its marks. The slices switch lists every counted slice. The program board and the epic page show the same state for one epic.
- A check that the golden index tests and the bundle migration pass with no tracker.
