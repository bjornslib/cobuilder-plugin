---
title: "ADR-0055 — a portfolio file groups programs, and the report folds tracker and merged pull request evidence"
status: active
type: architecture
last_verified: 2026-12-14
owner: bjornslib
id: ADR-0055
source_pr: null
name: "a portfolio file groups programs, and the report folds tracker and merged pull request evidence"
state: decided
groups: [data-model, workflow, viewer]
approved_by: ""
problem: "One client build can span five programs and three extra designs, and no record holds the whole. Each plan table keeps a hand-written State cell, and the cells drift. N29 is merged and reads planned, PACA E2 stage 1 is merged and reads pending, and two cut slices read pending. With no tracker database, build_index.py refuses to write, so the viewer cannot open."
decision: "A portfolio is an authored file under docs/architecture/portfolios/ that lists member programs. It holds no state and adds no tracker record kind. A pure fold reads the tracker and the merged pull request evidence, counts each epic and slice once, and never reads a State cell as evidence. An unreadable tracker store and an invalid portfolio file degrade the index and the report with labelled evidence, and they never stop the index build. The index gains a portfolio entity. The viewer gains the page #/portfolio/<name>, and the Kanban board gains a portfolio scope that reads the same entity."
maps_to:
  context: shared
  modules: [shared/build_index.py, shared/tracker.py, shared/tracker_port/reader.py, shared/pull-request-refresh.md, shared/_bundle_meta.py, shared/portfolio.py, shared/portfolio_report.py, shared/portfolio-report.md, shared/slice_hours.py, plugins/artifact/viewer/src/data/works.ts, plugins/artifact/viewer/src/shell/board/address.ts, plugins/artifact/viewer/src/shell/board/status.ts, plugins/artifact/viewer/src/shell/board/model.ts]
  rule: "A portfolio report reads status only from the tracker and from merged pull request evidence. A State cell sets no count, and it only raises a drift flag. An unreadable tracker store and an invalid portfolio file degrade the index build, and they never stop it. No script and no adapter calls GitHub."
forces:
  - "ADR-0047 makes the tracker the source of stage and of epic and slice status, and a plan table is a view that regenerate-status-files rewrites."
  - "The real case holds five programs, three extra designs, and slice numbers N1 to N53 in one space. One design, sn-plan-file-import-export, is epic E4 of another program."
  - "A pull request record tracks epics and not slices (ADR-0044). A merged pull request can carry one stage of a multi-stage epic, and the refresh procedure closes the whole epic on a merge."
  - "ADR-0029 and ADR-0047 keep GitHub out of the port. A session reads GitHub with gh and writes the result through tracker.py."
  - "The Linear adapter (ADR-0048) and the beads mapping (ADR-0044) both fix the record kinds. A new kind changes every adapter and the contract tests."
  - "The shared kernel rule says a script moves data and never authors judgment, and build_index.py is the only writer of data/index.json."
  - "A first-hand run on 2026-12-14 in a fresh worktree, with .beads/config.yaml and no database, gave tracker.py doctor ok true and tracker.py list-programs exit 3."
  - "The viewer board computes no status of its own and reads the index only (ADR-0050)."
alternatives:
  - option: "A part-of line in the goal.json of each member design"
    rejected_because: "It edits every member to join or leave, gives the portfolio no outcome, and a typo hides a member. One parent file shows the whole in one diff."
  - option: "A new portfolio record kind in the tracker port, with a parent edge"
    rejected_because: "It changes every adapter and the contract tests (ADR-0040, ADR-0044, ADR-0048). The grouping would also be unreadable in the no-database case."
  - option: "An append-only journal or ledger of joins, and hashed status certificates"
    rejected_because: "Git history already records each join. A certificate shows every slice as unproven when no tracker database exists, and it stores one artefact for each run."
  - option: "Git tags, commit trailers, and git notes as the status ledger"
    rejected_because: "A squash merge drops a trailer, and notes are not fetched by default. A backfill is a migration, and the ledger is a third source beside ADR-0047."
  - option: "Lens files with nesting and a committed facts ledger"
    rejected_because: "The ledger changes on each run and conflicts between branches. A selector language and nesting solve no case that this build holds."
  - option: "One script that calls gh and writes its own page, with no tracker read"
    rejected_because: "It adds a second status writer beside build_index.py. It reads GitHub inside a script that ADR-0029 keeps out of the port, and the index would still refuse to build."
  - option: "A stored portfolio stage in the tracker"
    rejected_because: "A stored stage can differ from its members, as ADR-0047 found for programs. The report derives the figure on each read, so nothing can drift."
  - option: "A portfolio key that only narrows the program board to the member programs"
    rejected_because: "It shows programs and not the epics and slices of the members. The reader would open each program in turn, as ADR-0050 set out to end."
  - option: "A board that derives the portfolio state in the browser"
    rejected_because: "ADR-0050 says the board computes no status. The page and the board could then show two states for one epic, so the fold stays in shared/ and the board reads its rows."
delivers:
  capability: "A person asks for the status of a portfolio and gets one view of every epic and slice of its member programs, as a page and as a Kanban board, with the evidence of each figure."
  benefit: "The status no longer depends on a hand-written cell. A repo with no tracker database still opens the viewer and still reports, and it says what it does not know."
  beneficiary: [developer, reviewer, the-business]
  enables: ["A client status report built from one source", "A later portfolio stage rule, if a real case needs one"]
provenance: authored
history:
  - { state: decided, date: 2026-12-14, by: agent, note: "Drafted in a non-interactive design run from the engineer answers of 14 December 2026. The engineer has not approved it." }
related_decisions:
  - { type: amends, target: ADR-0047 }
  - { type: amends, target: ADR-0040 }
  - { type: is-related-to, target: ADR-0044 }
  - { type: is-related-to, target: ADR-0048 }
  - { type: is-related-to, target: ADR-0029 }
  - { type: amends, target: ADR-0050 }
  - { type: is-related-to, target: ADR-0018 }
related:
  - "docs/architecture/designs/portfolio-status/goal.json"
  - "docs/architecture/contexts/shared/boundary.yaml"
---

# ADR-0055 — a portfolio file groups programs, and the report folds tracker and merged pull request evidence

## Context

The AWAMS proof of value is one build with five programs: `awams-pov-common`, `paca-pov-programs`, `awams-pov-servicenow`, `sn-look-and-feel`, and `sn-edit-views`. Three more designs have no program of their own. `sn-plan-file-import-export` is epic E4 of `awams-pov-servicenow`. `sn-n27-reader-published-version` and `sn-n28-review-and-publish` were cut from the build.

The State cells of the plan tables drift from the code. N29 is merged and its row reads planned. PACA E2 stage 1 is merged in pull request 6 and its row reads pending. N27 and N28 are cut and read pending.

The tracker is the source of status since ADR-0047. That repo holds `.beads/config.yaml` and no database. A read gives exit 3, and `build_index.py` ends with "the tracker is unreadable ... Nothing was written". The viewer cannot open. A fresh worktree of this repo shows the same state. There, `tracker.py doctor` answers `ok: true` and `list-programs` exits 3. The index build then names 29 of the 30 designs as having no resolvable stage, and it writes nothing.

The slice numbers N1 to N53 form one space across the five programs. A parent scope exists in practice. No record names it.

## Options considered

1. **A `part-of` line in each member design.** Rejected. It edits every member to join or leave, gives the portfolio no outcome, and a typo hides a member.
2. **A portfolio record kind in the tracker port.** Rejected. It changes every adapter and the contract tests, and it is unreadable in the no-database case.
3. **An append-only journal, or hashed certificates.** Rejected. Git history already records each join, and a certificate is unproven when no tracker database exists.
4. **Git tags, trailers, and notes as the ledger.** Rejected. A squash merge drops a trailer, notes are not fetched by default, and a backfill is a migration.
5. **Lens files with nesting and a facts ledger.** Rejected. The ledger conflicts between branches, and no real case needs nesting.
6. **A script that calls gh and writes its own page.** Rejected. It adds a second status writer and reads GitHub outside the session procedure.
7. **A stored portfolio stage.** Rejected. A stored value drifts from its members, as ADR-0047 found for programs.
8. **A portfolio key that only narrows the program board.** Rejected. It shows programs, and the reader still opens each program to see epics and slices.
9. **A board that derives the portfolio state in the browser.** Rejected. ADR-0050 says the board computes no status, and the page and the board could differ.
10. **A portfolio file, a pure fold, and a scoped board (chosen).** It adds one authored file, one fold, one index entity, one page, and a portfolio scope on the board. It changes no adapter.

## Decision

### 1. Declare a portfolio by file

A portfolio is the file `docs/architecture/portfolios/<name>/portfolio.json`. The folder name equals `name`.

```json
{
  "name": "awams-pov",
  "title": "AWAMS proof of value",
  "outcome": "<a state that a reader can check>",
  "members": [
    { "program": "awams-pov-common" },
    { "program": "paca-pov-programs" },
    { "program": "awams-pov-servicenow" },
    { "program": "sn-look-and-feel" },
    { "program": "sn-edit-views" },
    { "program": "sn-plan-file-import-export", "counts_as": "awams-pov-servicenow/E4" },
    { "program": "sn-n27-reader-published-version" },
    { "program": "sn-n28-review-and-publish" }
  ]
}
```

The file holds no stage, no status, and no count. A member is a program id. A program id is a design name or a plan folder name, and the tracker program record uses the same id.

### 2. Join and leave

- A program joins when an engineer adds a member entry in a pull request. The diff shows the join.
- A program leaves when the entry gains `"left": { "date": "<date>", "reason": "<text>" }`. A left member counts for nothing, and the page lists it under Left. A design that was cut from the whole build, such as N27 and N28 in the AWAMS repo, leaves this way.
- A program belongs to one portfolio. A portfolio does not nest.
- `counts_as: "<program>/<epic>"` names an epic that this member delivers for another member. The report skips the named epic and all of its slices. It counts the epics and slices of the delivering member under the row of that member. So no epic and no slice counts twice, and the slice clash check reads only the counted slices.
- A member that no design, plan, or tracker record holds is an unknown member. The report shows it as a warning and counts nothing for it. A member that is a plan folder with no design shows its epics with no link to an epic page.

An error in the portfolio file never stops the index build. The index holds the portfolio with `status: "invalid"` and the reason, and it adds a warning. The report prints the reason and exits 4, which has the meaning that `tracker.py` gives it: the input is not valid. The errors are a bad JSON shape, a name that differs from the folder, a program in two portfolios, and a `counts_as` that names no epic of a member. A program in two portfolios makes both portfolios invalid, so no program counts twice.

### 3. Status comes from the tracker and merged pull requests

The fold reads these inputs and no others:

- The program, epic, and slice records of the tracker, through `reader.snapshot`. A slice gives its lifecycle, its `outcome`, and its `score`.
- The merged pull request evidence file, `.cobuilder/merged-pull-requests.json`.
- The slice report files, for hours only (`slice_hours.py`).

The structure of a portfolio comes from the plan tables and the design `goal.json` files: the ids, the names, and the order. The fold reads that structure through the files adapter, and it reads it whether or not the tracker store opens. The fold drops the lifecycle that the files adapter derives from a State cell. A tracker record then gives the state of a slice. A slice that the plan names and the tracker does not hold is `unknown`.

A slice reads one of six states. The rules run in this order:

| Order | State | Rule |
|---|---|---|
| 1 | `cut` | The program stage is `superseded`, or the slice closed with the outcome `skipped`. |
| 2 | `in progress` | The slice is `in_progress`, or it closed with the outcome `escalated`. The second kind carries an escalated mark, because it did not pass. |
| 3 | `merged` | The slice is closed, and a merged pull request carries it (the next paragraph). |
| 4 | `validated` | The slice is closed, and no merged pull request carries it. |
| 5 | `planned` | The slice is open. |
| 6 | `unknown` | The tracker holds no record of the slice, or the tracker cannot be read. |

A merged pull request carries a slice when it tracks the epic of the slice and one of two facts holds. First, its body names the slice in a line `Slices: <program>/<n>, ...`. Second, its body has no `Slices` line, and every slice of the epic that is not cut is closed. A pull request that tracks an epic with an open slice and has no `Slices` line carries no slice. The closed slices then read `validated`, and the epic carries the mark `partial merge`. This rule needs no close time. It reads `validated` when the evidence is thin, and it never reads `merged` on a guess.

An epic reads its state from its slices. The first rule that holds sets the state:

1. The epic has no slice that is not cut, and it has a cut slice: `cut`.
2. Every slice that is not cut is `merged`: `merged`.
3. Every slice that is not cut is `validated` or `merged`: `validated`.
4. Any slice is `in progress`, `validated`, or `merged`: `in progress`.
5. Any slice is `unknown`: `unknown`.
6. Otherwise: `planned`.

An epic that the tracker holds as closed, with a slice that is not merged or cut, carries the mark `closed early`. An epic with no slice records reads from its own lifecycle and the pull request evidence, and it reads `unknown` when the files adapter is the only source of that lifecycle.

A merged pull request reaches an epic in this order: the `tracks` list of a tracker record, a line `Tracks: <program>/<epic>` in the pull request body, and a head branch `design/<program>/<epic slug>`. A title never matches. The report lists each merged pull request that matched no epic, so no evidence disappears.

A State cell maps to done, in progress, planned, or cut. When that word differs from the derived state, the report shows a drift line with one repair command. A table behind the tracker gets `tracker.py regenerate-status-files <program> --plans-dir docs/plans`. A tracker behind the evidence gets the `set-slice-state` or `set-epic-state` call, with the arguments filled in. The fold finds a tracker behind the evidence when a merged pull request names a slice in a `Slices` line and the tracker holds that slice as not closed. A drift line changes no count.

### 4. Roll-up

- **State.** The report counts slices and epics in each state, for each member and for the portfolio. It states no percentage. A cut slice leaves the total and shows beside it. The headline line reads, for example, "31 of 45 slices merged, 6 validated, 2 in progress, 6 planned, and 4 cut outside the total".
- **Stage.** A member shows its own stage. The portfolio has no stage, so no stage can drift.
- **Score.** The report shows the mean and the lowest score of the slices that are validated or merged. It names the slice of the lowest score. It counts the slices with no score and the slices with an escalated mark.
- **Hours.** The report sums human hours and AI hours as two figures and never adds them. It sums only the figures that a slice report holds, and it states "known for k of m closed slices". It never estimates a missing figure.
- **Clash.** When two counted members hold a slice with the same number, the report warns. The ids differ, so the counts stay separate.

### 5. No tracker database: degrade, do not refuse

The rule is: no unreadable input stops the index build. A missing store or an invalid portfolio file degrades one part and labels it.

1. `tracker.py doctor` reports `store: ok` or `store: unreadable` with the reason, and it still exits 0. The adapter note names the repair, and the repair needs the engineer to say yes.
2. `reader.snapshot` already returns an error and an empty read. `build_index.py` then writes the index. A design with no stage in the unreadable tracker gets `stage: null` and `stage_source: "unread"`, and the index gains one warning. The Work board shows these designs on one card above the stage columns, as the No program card does. A design with no stage in a readable tracker still stops the build.
3. The fold labels each record with its evidence: `tracker`, `tracker and merged pull request`, `merged pull request`, or `none`. The header names the tracker as `ok`, `unreadable`, or `none`. The value `none` means that no adapter is configured, or that the files adapter is the only adapter. In that case the State cells carry no evidence either.
4. With the tracker unreadable or `none`, every slice is `unknown`, except a slice that a merged pull request names in a `Slices` line. That slice reads `merged`, with the label `merged pull request`. An epic that a merged pull request tracks reads `merged by pull request`. This label is its own, and it does not claim that every slice merged. The rule that an epic reads from its slices holds only where the tracker gives slice states.
5. A slice reads `unknown` and shows the State cell word in a separate column headed "table says". The column carries no count.
6. The header names the evidence. It reads "Evidence: tracker unreadable (no database). Merged pull requests: file dated 2026-12-14". It prints the repair steps below it.
7. The session writes the evidence file with one command: `gh pr list --state merged --limit 500 --json number,title,headRefName,body,mergedAt | uv run shared/portfolio_report.py evidence`. The script reads the JSON from standard input, adds `fetched`, and writes the file. It warns when the list holds as many pull requests as the limit, because the list may be cut. No script and no adapter calls `gh`. A line `.cobuilder/merged-pull-requests.json` joins `.cobuilder/.gitignore`.

### 6. Report, page, and board

- The chat report is `uv run shared/portfolio_report.py <name>`. A session procedure, `shared/portfolio-report.md`, tells the session the steps: run `doctor`, run the pull request refresh when the store is readable, write the evidence file when it is not, run the script, print the result, and give the viewer link.
- The index gains the entity kind `portfolio`, and `INDEX_SCHEMA_VERSION` becomes 1.7. `build_index.py` calls the fold and stays the only writer of the index. The entity holds the derived state of each counted epic and each counted slice once.
- `build_index.py` also writes the epic state of the fold into `joins.epic_status` for each epic that a portfolio counts. The program board, the epic page, and the portfolio views then read one state for one epic. No surface derives its own.
- The viewer page `#/portfolio/<name>` shows the outcome, the evidence line, a member table, the epic rows of each member, the drift lines, and the programs in no portfolio. Each epic row opens `#/<program>/build/epics/<epic>`. `#/portfolio` lists the portfolios, and a link in the top bar opens it. The page reads the index and computes no status.
- The Kanban board of ADR-0050 gains the address key `portfolio=<name>`, and the key `member=<program>` narrows it to one member. The board then shows every epic of every member as a card in a status column. Each card carries a tag with its member program. An epic card expands to its slices, and `cards=slices` shows every counted slice, grouped by epic.
- The columns are Planned, In progress, Done, Unknown, and Cut. The board always shows the five columns, also when Unknown or Cut is empty, so a reader sees that no epic is unknown or cut. A card shows a chip for each mark: `table drift`, `tracker unreadable`, `closed early`, `partial merge`, and `escalated`. The header shows the evidence line.
- The board reads only the entity `portfolio` through `src/data/`, and it computes no state. This keeps the rule of ADR-0050 and adds the scope to its address scheme.
- The amended refresh closes an epic only when every slice of it is closed or skipped. Otherwise it adds the note `partial merge` and leaves the epic in progress.

### 7. Migration

- A repo with programs and no portfolio file changes nothing. The index schema step to 1.7 reseals with no tracker call.
- The engineer writes the portfolio file. The design above shows the file for the AWAMS repo.
- A repo with no database follows the adapter note, with consent. A seed from the plan files copies the State cells into a new tracker, and those records then read as `tracker` evidence. So the engineer runs the pull request refresh and the report next. A pull request that names its slices in a `Slices` line shows each tracker record that is behind it, and the report prints the command to settle it. The engineer reads the dry run of the seed before the write.
- Nothing in the tracker, the plan files, or the design files needs a rewrite.

## Consequences

- **Positive:** One report gives one status across programs. A State cell can no longer set a count. The viewer opens with no database, and a bad portfolio file does not close it. No adapter changes.
- **Constraint introduced:** A portfolio report reads status only from the tracker and from merged pull request evidence. A State cell sets no count, and it only raises a drift flag. An unreadable tracker store and an invalid portfolio file degrade the index build, and they never stop it. No script and no adapter calls GitHub.
- **Negative / accepted:** The epic status words of the board grow by five words, so the status map and its test change, and ADR-0050 needs an amendment. A merge reads `validated` when a pull request does not name its slices, so a plain pull request body under-counts merged work. A degraded report matches few pull requests when branch names do not follow the design pattern and the body has no `Tracks` line. A design named `portfolio` takes the address of the page, as a design named `board` takes the board address.

## Value delivered

- **New capability:** A person asks for the status of a portfolio and gets one view of every epic and slice of its member programs, with the evidence of each figure.
- **Benefit:** The status no longer depends on a hand-written cell. A repo with no tracker database still opens the viewer and still reports, and it says what it does not know.
- **Beneficiary:** Developer, reviewer, and the business that reads the status.

## Maps to

Context `shared`, modules `shared/build_index.py`, `shared/tracker.py`, `shared/tracker_port/reader.py`, `shared/pull-request-refresh.md`, and `shared/_bundle_meta.py`. The viewer page and the board scope sit in context `artifact`. See the boundary record of `shared` and the design `portfolio-status`.
