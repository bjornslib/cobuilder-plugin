# DDD Vocabulary

This file is the one glossary for this repository. Code, districts, files, classes, methods, and prose must use the names defined here.

This glossary follows the format of Matt Pocock's `domain-modeling` skill (https://github.com/mattpocock/skills). It also includes the bounded-context canvases under `docs/architecture/contexts/`.

How to use this glossary:

- Use one name for one concept. Do not make a second name for a term that this file defines.
- A term belongs to exactly one bounded context or district. Find the right section before you add an entry.
- Add a term when an interview or a design settles it. Do not add it earlier.
- List a rejected synonym under `_Avoid_` in the entry that keeps the name.
- A homonym gets one entry for each context. Each entry names the other context.

## cobuilder-packaging

<a id="plugin"></a>
**Plugin** (`cobuilder-packaging`):
The single installable unit, declared in a `.claude-plugin/plugin.json` manifest. Six plugins exist today under `plugins/`.

They are `architect`, `pr`, `artifact`, `implement`, the umbrella `cobuilder-full-lifecycle`, and the opt-in mod `cobuilder-memory`. The separate `priority-dev` marketplace ships `cobuilder-priority`.

<a id="command"></a>
**Command** (`cobuilder-packaging`):
A thin dispatcher file under a plugin's `commands/*.md`. Its only job is one `Skill(...)` call into the same plugin.

A script such as `tracker.py` or `review_findings.py` has subcommands, and a subcommand is not a Command.

<a id="skill"></a>
**Skill** (`cobuilder-packaging`):
An auto-discovered directory under a plugin's `skills/`. The shared skills `mermaid` and `ste-writing` reach each plugin that needs them through a symlink.

<a id="script"></a>
**Script** (`cobuilder-packaging`):
A standalone PEP-723 `uv run` Python file. It sits under a plugin's `scripts/` or under the marketplace-root `shared/` directory.

It runs with no `venv` and no `requirements.txt`.

<a id="bundle"></a>
**Bundle** (`cobuilder-packaging`):
The derived output directory tree for one target repo. Scripts write the bundle, and the viewer reads it.
_Avoid_: docs/ (authored source, never derived), story.json (one file inside the bundle, not the bundle itself)

Its path is either `<target>/.cobuilder-architect/self/` or `<hub>/.cobuilder-architect/<repo-slug>/`.

<a id="vendoring"></a>
**Vendoring** (`cobuilder-packaging`):
The mechanism that shares code between the seven plugins. ADR-0017 decides it.

A `shared/` directory at the marketplace root links into each plugin root. The install cache stores the real files, not the links.

<a id="envelope"></a>
**Envelope** (`cobuilder-packaging`):
The `envelope` map of a tracker record. It has version `v` and sorts by `kind`: `program`, `epic`, `slice`, or `pr`.
_Avoid_: metadata blob (the envelope is one named, versioned key, and it holds no prose)

It holds scalars, paths, and lists of paths only. The beads adapter stores it as `metadata.cb` on an issue (ADR-0031).

<a id="pull-request-issue"></a>
**Pull request issue** (`cobuilder-packaging`):
In the beads adapter, an issue of type `task` with `cb.kind` set to `pr` and `external_ref` set to `gh-<n>`. It blocks each epic that it holds.
_Avoid_: merge gate (the pull request issue replaces it), gate issue (no `gate` type exists), slice (also a `task`, told apart by `cb.kind`)

It closes on merge. GitHub stays the source of every other pull request fact (ADR-0029).

<a id="gate-field"></a>
**Gate field** (`cobuilder-packaging`):
A flat scalar in the envelope of a program record: `gate1`, `gate2`, `gate2b`, `gate3`, `gate4`, `gate4a`, `gate4b`, or `gate4c`.
_Avoid_: gate issue (the approval is a field on the program issue, and no gate issue exists)

It holds an approval date or `n/a`. A `gate<n>_view` field holds the view route.

<a id="tracker-port"></a>
**Tracker port** (`cobuilder-packaging`):
The interface in `shared/tracker_port/` that every reader and writer of workflow state uses to reach the task system (ADR-0040). It reports `capabilities()`, and no caller names a tracker.
_Avoid_: storage layer (ADR-0031 used it for beads, now one adapter), bridge (a `bd jira sync` command does not push the envelope)

<a id="tracker-record"></a>
**Tracker record** (`cobuilder-packaging`):
The neutral record of the port. It holds `id`, `kind`, `parent`, `blocked_by`, `lifecycle`, `assignee` (a GitHub login), `envelope`, and `external_ref`.
_Avoid_: issue (an issue is a beads, Linear, or Jira record, and the tracker record is not tied to one tracker)

An adapter maps the tracker record to the record of its own tracker.

<a id="tracker-adapter"></a>
**Tracker adapter** (`cobuilder-packaging`):
One implementation of the tracker port for one tracker. The `beads` adapter comes first, and `fake` keeps records in memory.
_Avoid_: connector (a loose word for any tool that moves data, and an adapter must pass the contract test)

`files` reads today's files. ADR-0048 designs the `linear` adapter, and the `jira` adapter is a later program.

<a id="projector"></a>
**Projector** (`cobuilder-packaging`):
The one shared function that turns a list of tracker records into the entities, the joins, and `data/index.json`. It replaces the state parsing that the readers spread out.
_Avoid_: reader (a reader gets records from the port and feeds the projector, and the projector holds the projection only)

<a id="tracker-cli"></a>
**Tracker CLI** (`cobuilder-packaging`):
The one command, `shared/tracker.py`, that an agent calls to read or write workflow state (ADR-0040). It has one subcommand for each port operation.
_Avoid_: bd, gh (the native CLI of a tracker, which only an adapter calls), the `bd` bridges (a different tool with its own sync)

It prints JSON on stdout. It exits 2 when the config names no adapter.

<a id="plan-change"></a>
**Plan change** (`cobuilder-packaging`):
A difference between the plan fields of a tracker issue now and the values that the last sync stored. The `linear` adapter lists each one in `plan_changes` (ADR-0048).
_Avoid_: conflict (a conflict is a difference between a plan file and the tracker that a seed reports, and a plan change is an edit by a person)

<a id="unplanned-issue"></a>
**Unplanned issue** (`cobuilder-packaging`):
An issue that a person creates in the tracker with no envelope. It lists with the state `unplanned`, the projector skips it, and it is never ready until a gate links its plan row (ADR-0048).
_Avoid_: foreign issue (the beads adapter ignores a foreign issue and the `linear` adapter lists an unplanned one), backlog item (backlog is a design stage)

<a id="portfolio"></a>
**Portfolio** (`cobuilder-packaging`):
The group of member programs that one build spans, declared in `docs/architecture/portfolios/<name>/portfolio.json`. It holds no stage, no status, and no count, and the tracker holds no record of it (ADR-0055).
_Avoid_: uber-program (the working word of the design), parent program (a program holds epics, and a portfolio holds programs), initiative, project

<a id="invalid-portfolio"></a>
**Invalid portfolio** (`cobuilder-packaging`):
A portfolio file that fails its shape or membership check. The index holds an entity with `status: "invalid"` and a reason, the build prints a warning, and the portfolio counts no epic.
_Avoid_: broken portfolio

<a id="member"></a>
**Member** (`cobuilder-packaging`):
One program that a portfolio lists. It joins by an added entry and leaves by a `left` date, and a member that delivers an epic of another member names it in `counts_as`, so the report counts the epic once.
_Avoid_: child (a child is a record under a parent in the tracker, and a member is a file entry)

<a id="portfolio-report"></a>
**Portfolio report** (`cobuilder-packaging`):
The fold of the tracker records, the merged pull request evidence, and the integration evidence over the members of one portfolio. It counts each slice as merged, integrated, validated, in progress, planned, cut, or unknown, and it names the evidence of each figure.
_Avoid_: status table (a plan table holds hand-written State cells, and the report never reads one as evidence), roll-up (the act of folding, not the report)

<a id="mark"></a>
**Mark** (`cobuilder-packaging`):
A short word that the portfolio report puts beside the state of a slice or an epic when the tracker shows a special case, such as `escalated`, `closed early`, or `partial merge`. A mark never changes a count of the report, but on the scoped board the mark `escalated` moves a slice to In progress.
_Avoid_: flag, badge (a badge is a label on a card of the viewer)

<a id="merged-pull-request-evidence"></a>
**Merged pull request evidence** (`cobuilder-packaging`):
The `pull_requests` section of `.cobuilder/merged-pull-requests.json`, which `portfolio_report.py evidence` writes from `gh pr list` JSON and which holds only the number, the head branch, and the merge date of each merged pull request. The portfolio report reads it to find the epics that a merged pull request reaches.
_Avoid_: pull request cache (the file holds evidence for one report, and the report never reads a title or a body)

<a id="partial-merge"></a>
**Partial merge** (`cobuilder-packaging`):
A mark on an epic when a merged pull request matches the epic but a slice of the epic that is not cut has not closed, so the epic does not read `merged`. It never changes a count.
_Avoid_: half merge

<a id="epic-state"></a>
**Epic state** (`cobuilder-packaging`):
The state of one epic in the portfolio report, read from its slices that are not cut, so an epic with only cut slices reads `cut`. The `board_state` field maps it to a column of the Epic board (`artifact`), and the scoped board maps the state word to one of its five columns.
_Avoid_: epic status (the status of a design is a stage)

<a id="merged-by-pull-request"></a>
**Merged by pull request** (`cobuilder-packaging`):
The epic state that the portfolio report uses when the tracker is unreadable and a merged pull request in the evidence file matches the epic. The epic board and the scoped board map it to Done.
_Avoid_: merged alone (the state `merged` comes from the slices that the tracker holds)

<a id="integration-branch"></a>
**Integration branch** (`cobuilder-packaging`):
The one named branch, set in the portfolio file, where the slice branches of a portfolio meet before they reach the main branch. A slice whose branch ref it contains reads `integrated`, which sits between `validated` and `merged` (ADR-0055), and local git gives this evidence with no commit subject read.
_Avoid_: trunk, release branch, base branch

<a id="table-drift"></a>
**Table drift** (`cobuilder-packaging`):
A State cell of a plan table whose word differs from the state that the portfolio report derives. The report shows one drift line with one repair command, and the line changes no count.
_Avoid_: drift alone (the `pr` term for a change that differs from its design), conflict (a difference that a seed reports)

<a id="behind-line"></a>
**Behind line** (`cobuilder-packaging`):
A drift line of the portfolio report for a slice that reads `integrated` in the integration branch while the tracker holds an older state. It changes no count.
_Avoid_: table drift (a State cell that differs from the derived state)

<a id="closed-slice"></a>
**Closed slice** (`cobuilder-packaging`):
A counted slice that the portfolio report reads as `validated`, `integrated`, or `merged`. It differs from a slice with the tracker lifecycle `closed`, which can read `in progress` or `cut`.
_Avoid_: finished slice (the report names states, not a finish)

<a id="headline"></a>
**Headline** (`cobuilder-packaging`):
The line of the portfolio report that gives the count of slices in each state. It reads "k of n slices merged", then the other counted states, then the cut slices outside the total.
_Avoid_: summary

<a id="evidence-line"></a>
**Evidence line** (`cobuilder-packaging`):
The line of the portfolio report that names the tracker, the reason of an unreadable tracker, and the date of the merged pull request evidence file.
_Avoid_: source line

<a id="score-line"></a>
**Score line** (`cobuilder-packaging`):
The line of the portfolio report that gives the mean and the lowest validator score of the closed slices, the slice that holds the lowest, and the counts of unscored and escalated slices. The report prints it after the drift part.
_Avoid_: score summary

<a id="hours-line"></a>
**Hours line** (`cobuilder-packaging`):
The line of the portfolio report that gives the human hours and the AI hours of the closed slices, each as its own figure and never added. It ends with "known for k of m closed slices", and a closed slice with no slice report reads unknown, not zero.
_Avoid_: hours total (the two figures are never added)

<a id="unread-stage"></a>
**Unread stage** (`cobuilder-packaging`):
The state of a design that has no stage in `goal.json` while the tracker cannot be read. The index holds `stage: null` and `stage_source: "unread"`, and `verify_bundle.py` reports it as `unread:<id>`, not as `invalid`.
_Avoid_: missing stage (a missing stage in a readable tracker stops the build)

## architect

<a id="design"></a>
**Design** (`architect`):
`/architect:design`, the pre-code mode that interviews, challenges, and records one change. It produces an ADR and `intent.json`.

See "a design" for the artifact directory that it produces. That entry is a different entry.

<a id="a-design"></a>
**a design** (`architect`):
One `docs/architecture/designs/<name>/` directory. It holds `goal.json`, `intent.json`, `narrative.json`, `assessment.json`, and `pr-draft.md`.
_Avoid_: ADR (a design also produces one, but the ADR outlives it under docs/architecture/adr/)

See "Design" for the mode that produces a design. That entry is a different entry.

<a id="runtime-architecture-diagram"></a>
**Runtime architecture diagram** (`architect`):
The named diagram slot `designs/<name>/diagrams/runtime-architecture.svg`. It holds authored inline SVG, and `check_design_svg` validates it.
_Avoid_: level-4 diagram (that slot belongs to the per-PR contract), architecture-diagram contract in the mermaid skill (the pre-rebase draft, deleted)

The contract is `runtime-architecture-diagram.md` in the architect plugin. ADR-0035 accepted this format as the exception to the shared mermaid pipeline. The diagram is a prediction-grounded picture of services, libraries, data stores, and external systems. It shows clustered boundaries and boundary edges with protocol labels.

The renderer places the diagram as the lead tile of the design's architecture level, ahead of the class level. It is never a numbered level.

<a id="contracts-doc"></a>
**contracts doc** (`architect`):
The optional `contracts.md` in a design directory. It holds the envisioned API endpoints and data models.
_Avoid_: data-types (the class diagram's members are types, not envisioned contracts)

The design writes this file only when it touches a public interface or durable state. When the design skips the file, it says so.

<a id="vocabulary-bootstrap"></a>
**Vocabulary bootstrap** (`architect`):
The step that creates `DDD-VOCABULARY.md` in a repo that has none. Design stage 1 proposes terms from baseline-verified districts and real code symbols.
_Avoid_: glossary update (stage 5 adds to an existing file, and the bootstrap creates the first one)

Design stage 1 also interviews the engineer with the ubiquitous-language scenario bank. Then the bootstrap writes the glossary at the target root or the bundle directory.

Options mode offers the bootstrap at hand-off. Review reports its absence as a P1 finding. Implement modes only show a notice. Only design, or an offer that the engineer consents to, writes the glossary.

<a id="draft-review"></a>
**Draft review** (`architect`):
Design stage 6's pre-review. A subagent that the session spawns validates the draft against a blind rubric from `goal.json` and `intent.json`.
_Avoid_: options run (whole-system, once, before design, and it never re-explores a draft), VALIDATE (the implement slice scorer)

The subagent then re-explores alternatives, seeded with the final draft. Its findings are predictions, and the engineer adjudicates each one. Endorsed survivors reach `intent.alternatives` only through the stage-4 record (ADR-0035).

<a id="backlog-design"></a>
**backlog design** (`architect`):
A design at `stage: "backlog"`, with only a `goal.json` of planned epics.

`inflight-record-store` is a backlog design today. `maintainable-viewer` was one, and it now reads `stage: "superseded"`. The state is deliberate and sparse. It comes before the later stages of Design mode, so it is not an abandoned design.

<a id="architect-review-mode"></a>
**Architect review mode** (`architect`):
`/architect:review`, the self-only audit of security, architecture, and quality. It produces paired Technical and Founder HTML reports under `docs/architecture/review/`.
_Avoid_: code review, PR review mode (the per-PR narration), review mode (ambiguous)

See "PR review mode" for the Odyssey per-PR sweep. That entry is a different entry.

<a id="bounded-context"></a>
**Bounded context** (`architect`):
A `docs/architecture/contexts/<context-id>/` bundle of `canvas.md` and `boundary.yaml`. The self-only Describe mode produces it.

The bundle verifies each claim with grep against real import edges. See "District" for the lightweight, unverified version that a foreign repo uses.

<a id="stale-boundary"></a>
**Stale boundary** (`architect`):
A bounded context whose `boundary.yaml` has no resolvable `verified_at` commit, or whose `path` has a later commit.

`shared/boundary_check.py` lists it. `verify_bundle.py` reports it as the optional `boundary.stale` key.

<a id="inquiry"></a>
**Inquiry** (`architect`):
One question that `/architect:options` raises about the flow, the technology, or a gap in the whole system. It has evidence, a confidence tag, and alternatives (IDs F1, T1, G1).
_Avoid_: finding (an `assessment.json` entry), question (one of the three PR-assessment questions)

It is not a finding in `assessment.json`. It is also not one of the three questions of the PR assessment.

<a id="mechanical-smell"></a>
**Mechanical smell** (`architect`):
A problem pattern that habit-sensors counts mechanically.
_Avoid_: finding (an `assessment.json` entry, judged by a curator)

The report shows the count next to the judged findings. See "Findings source" for how a report row names its origin.

<a id="smell-group"></a>
**Smell group** (`architect`):
All findings of one smell kind in one scan.
_Avoid_: mechanical smell (one kind's pattern, not the collected group)

A large group counts once. It caps at the top 10 files.

<a id="findings-source"></a>
**Findings source** (`architect`):
The named provenance of a review-report row: either tool output or curator judgment.
_Avoid_: finding (an `assessment.json` entry with a different provenance)

Every row states which side produced it.

<a id="habit-smells-record"></a>
**Habit-smells record** (`architect`):
The JSON file that `habit_smells.py` writes beside the review reports.
_Avoid_: habit-sensors (the external tool the script calls, not the file)

`verify_bundle.py` reads the file as the optional `habit.smells` key.

<a id="full-tree-habit-record"></a>
**Full-tree habit record** (`architect`):
The JSON file `habit-scan-all.json` that `review_findings.py scan` writes beside the review reports. It holds the output of `habit-sensors --all` for the whole repository, in the shape of the habit-smells record with `scope` set to `all`.
_Avoid_: whole-repository scan (the same record; use this name), habit-smells record (the branch-scoped file of `habit_smells.py`), habit-sensors (the external tool)

The join reads it as its habit source (ADR-0051). The scan writes the record in each case, and exits 1 when `available` or `run_complete` is false.

<a id="recorded-residual"></a>
**Recorded residual** (`architect`):
One `oversized-function` sensor finding of 13 to 30 lines. It is one render unit, one test case, or one setup unit.
_Avoid_: exemption, waiver

A row in section 7 of the findings catalog lets the finding stay. A test matches the row to the finding.

<a id="kept-why-comment"></a>
**Kept why-comment** (`architect`):
One `non-essential-comment` sensor finding. The comment explains why, and it stays in viewer code.
_Avoid_: recorded residual (the `oversized-function` exception in section 7 of the catalog, a different record and test), exemption, waiver

A row of a `kept-comments/` table (File, Kept, Original) records the kept count for each file. A test fails when a file holds more findings than its Kept value.

<a id="joined-findings-record"></a>
**Joined findings record** (`architect`):
The JSON file `review-findings.json` beside the review reports. It holds one row for each habit finding and each structure finding, with its review key, its judgment, and its mark (ADR-0051).
_Avoid_: findings catalog (the record of ADR-0046), structure findings record (the input from `structure_evidence.py --repo`), habit-smells record (the other input)

<a id="finding-family"></a>
**Finding family** (`architect`):
The kind of scan that gave one row of the joined findings record: `habit` or `structure`. The record holds it as `family`, and the rendered block holds it as `data-family`.
_Avoid_: name family (the `implement` term for a group of files that share a first name token)

<a id="review-key"></a>
**Review key** (`architect`):
The stable key of one row of the joined findings record. A habit finding gets its type, its path, and a hash of its source line, and a structure finding keeps its finding key.
_Avoid_: finding key alone (the `implement` key of one structure finding, see Session record), id (a position in one scan, such as `HC001`)

<a id="finding-type-block"></a>
**Finding type block** (`architect`):
The block of the technical report for one finding type. It holds the count, the judgment mix, three example findings, and a closed list of all findings of the type.
_Avoid_: Structure block (the VALIDATE section of an attempt file), smell group (all findings of one smell kind in one scan, which the block shows)

<a id="judgment-file"></a>
**Judgment file** (`architect`):
The JSON file that one sub agent writes for its shard of findings, with a review key and a judgment for each. The join reads it through `--judgments` (ADR-0051).
_Avoid_: marks file (the choice of a person), judgment (the value of one finding, not the file)

<a id="finding-copy"></a>
**Finding copy** (`architect`):
One rendered row of one finding. An example finding has two copies, one among the examples and one in the closed list, and the page script keeps their marks the same.
_Avoid_: duplicate (the `implement` signal for repeated code)

<a id="mark"></a>
**Mark** (`architect`):
The choice of a person for one finding: `fix`, `drop`, or `undecided`. Only the marks file sets a mark, each row starts at the recommended mark of its judgment, and no score reads it.
_Avoid_: judgment (the value that a sub agent gives), verdict (an `assessment.json` field), feedback (a comment in the feedback ledger)

<a id="effective-mark"></a>
**Effective mark** (`architect`):
The mark that a row of the joined findings record holds after the marks gate passes. It is the checked `fix` or `drop` entry of the marks file, and it is `undecided` when the entry is missing, stale, or `undecided`.
_Avoid_: recommended mark (the preselection from a judgment, which the gate never reads)

<a id="stale-key"></a>
**Stale key** (`architect`):
A key of the marks file that the record does not hold, or whose `file_sha` differs from the `file_sha` of its finding. The marks gate lists it in `stale`, and its mark does not apply.
_Avoid_: stale boundary (the `boundary.stale` result of `verify_bundle.py`)

<a id="recommended-mark"></a>
**Recommended mark** (`architect`):
The mark that the judgment of one finding preselects on its row: `debt` gives `fix`, `false` and `accepted` give `drop`, and `unjudged` gives `undecided`. The row holds it in `data-recommended`, and the page only preselects.
_Avoid_: mark (the choice of a person, which only the marks file sets)

<a id="marks-file"></a>
**Marks file** (`architect`):
The JSON file that the page script of the technical report builds, with each `fix` or `drop` mark and the file hash of its finding. The person pastes it into the chat, and the agent saves it beside the reports.
_Avoid_: feedback file (the name in the report proposal), ledger (the comment store of the bundle)

<a id="marks-gate"></a>
**Marks gate** (`architect`):
The `gate` subcommand of `shared/review_findings.py`, with its modules in `shared/review_findings_lib/`. It checks a marks file against the joined findings record and writes the checked marks into the record.
_Avoid_: Gate 4a / 4b / 4c, Gate 2b (the approval gates of `implement`), gate field (a program envelope scalar)

The backlog step reads only the checked `fix` marks.

## pr

<a id="district"></a>
**District** (`pr`):
A `world.districts` entry in `story.json` or `inventory.yaml`. Odyssey's describe-lite procedure infers it for any repo, including a foreign `--repo` target.

See "Bounded context" for the verified version. That version never covers a foreign repo.

<a id="pr-review-mode"></a>
**PR review mode** (`pr`):
The per-PR narration sweep, `/pr:review`. It narrates merged history into the bundle.
_Avoid_: Architect review mode (the self-only audit), Review (a different corpus, a different output shape, and no HTML report), review-mode.md (a same-named but unrelated reference file)

<a id="review-mode-md"></a>
**review-mode.md** (`pr`):
The PR-assessment reference for the `--stage post` step of `/pr:generate`. It holds three questions with evidence, verdicts, and drift detection.

See "PR review mode" for the narration sweep. That mode has a different job, despite the shared word.

<a id="assessment-stage"></a>
**Assessment stage** (`pr`):
The `stage` field of `assessment.json`. The value `"design"` marks an assessment written before the code exists.
_Avoid_: verdict (proceed/concerns/rework, a separate field)

Such an assessment carries `prediction` findings. The value `"retrospective"` marks an assessment written after the design ships. It carries `observation` or `drift` findings.

`plugin-split` and `cobuilder-implement` use `"design"`. `design-mode` uses `"retrospective"`. Nothing enforces this field today. `build_index.py` projects only `verdict` and `findings`, and `verify_bundle.py` never checks the field.

<a id="drift"></a>
**Drift** (`pr`):
An `assessment.json` finding with `kind: "drift"`. It reports that a shipped record no longer matches the tree.
_Avoid_: bug

Sometimes a drift should stay unfixed, as a true account of what the team believed at the time. See `intent.drift`, a different array for each PR. The `--stage post` step of `/pr:generate` fills it by comparing a PR's stated intent with its merged diff.

## implement

<a id="epic"></a>
**Epic** (`implement`):
One unit in a design's `goal.json.epics[]`. `implement` owns and decomposes it.

It is the join key between a design and a PR. A pull request issue blocks each epic that it holds, until a person closes that issue.

<a id="slice"></a>
**Slice** (`implement`):
One vertical unit of an epic's build in `implement`. It is a row in `04-slices.md`.
_Avoid_: epic (a slice belongs to an epic), task (a slice ends in a state a reader can see, and a task need not)

It runs through the RED, GREEN, and VALIDATE loop. The slice is complete when VALIDATE scores it 0.90 or higher against its blind rubric.

<a id="coach"></a>
**Coach** (`implement`):
The `PostToolUse` hook, `plugins/implement/scripts/habit_coach.py`. It runs habit-hooks from the git root after each file that the GREEN agent writes, and it passes the findings back as advice.
_Avoid_: linter (a linter fails a build, and the coach only advises), reviewer (the draft review judges a design, not a written file)

It never blocks a write. `habit_coach.py --check` proves that the coach works. The check runs one tracked source file through the same path. In a repo with TypeScript files, it also fails when ESLint would ignore one of them or resolve a config for only some files.

<a id="gate-4a-4b-4c"></a>
**Gate 4a / 4b / 4c** (`implement`):
The three sub-steps of Gate 4 in `implement`. Each one has its own line in `00-status.md`.
_Avoid_: Gate 4 as a whole (00-status.md tracks three lines, and the whole gate cannot read APPROVED while any sub-step still reads pending)

4a is the slice plan. 4b is a technical solution design that a multi-slice epic requires. A single-slice epic marks 4b `n/a`, not pending. 4c is the blind rubrics. `verify_gate.py` checks all three.

<a id="gate-2b"></a>
**Gate 2b** (`implement`):
The conditional interaction-design gate in `implement`. It runs only when the feature has a front end.
_Avoid_: Gate 2 (Gate 2b is not a sub-step of Gate 2. It has its own status line), Gate 4c (Gate 4c reads interaction-design.md for its eight required headings, after the document exists)

It has its own line in `docs/plans/<feature-slug>/00-status.md`. It writes `interaction-design.md` and `ui-spec.jsonc`. A feature with no front end writes one `n/a (no UI)` line instead. Gate 3 must not start until this gate reads APPROVED or n/a.

<a id="red"></a>
**RED** (`implement`):
The first role of the slice loop in `implement`. The `implement:red` agent writes failing tests that pin the slice contract, and it never edits the code under test.
_Avoid_: tester (the generic word, and RED is the named role that owns the immutable contract)

RED is done when every new test fails on an assertion.

<a id="green"></a>
**GREEN** (`implement`):
The second role of the slice loop in `implement`. The `implement:green` agent writes the minimal code that makes RED's failing tests pass.
_Avoid_: implementer (the generic word, and GREEN is the named role with its own scope contract)

GREEN never reads the blind rubric. The `PostToolUse` hook coaches GREEN with habit-hooks after each file that it writes.

<a id="validate"></a>
**VALIDATE** (`implement`):
The third role of the slice loop in `implement`. The `implement:validate` agent is a fresh subagent that saw neither RED nor GREEN.
_Avoid_: draft review (the architect stage 6 pre-review, which proposes survivors and never scores a slice), auditor (the generic word)

VALIDATE scores the slice against the blind rubric. It is the only role that reads the rubric. A score of 0.90 or higher accepts the slice.

<a id="structure-signal"></a>
**Structure signal** (`implement`):
A kind of structure fact that a script reports. Examples are a crowded folder, a name-stem cluster, a generic file name, a boundary edge, contract drift, and duplicated code.
_Avoid_: mechanical smell (a pattern inside one file that habit-sensors counts), finding without the word structure (an `assessment.json` entry, judged by a curator)

A signal is advice, and it stays outside the slice score. The new-code rule limits it in the change view (ADR-0049).

<a id="structure-finding"></a>
**Structure finding** (`implement`):
One result of a structure signal for one path, with its facts. Code names it `structure_signals.Finding`, and JSON holds it under `findings`.
_Avoid_: issue, smell

VALIDATE labels a finding confirmed, accepted, or dismissed. Architect review mode labels a finding debt, accepted, or false.

<a id="name-family"></a>
**Name family** (`implement`):
A group of two or more non-test files in one folder that share a first name token.
_Avoid_: cluster for a group of two

A crowded-folder finding lists the family in its `families` fact. A name family of `cluster_min` files or more, with no sub-folder of that name, is also a name-stem cluster.

The `architect` context uses the word for the kind of scan that gave a joined finding. See Finding family.

<a id="import-group"></a>
**Import group** (`implement`):
A connected set of two or more sibling files in one folder. Each file in the set imports another file of the set, or another file of the set imports it.
_Avoid_: component (a part of the viewer or of a C4 diagram)

A crowded-folder finding lists the import groups of its folder in its `components` fact. It names the group or family that a new file joins, in its `nearest_group` fact.

<a id="boundary-edge-finding"></a>
**Boundary-edge finding** (`implement`):
A structure finding for a reference from a file. The reference is an import or a path string, and it points to a bounded context that the context's `boundary.yaml` does not allow.
_Avoid_: boundary edge alone (a protocol-labeled line in a runtime diagram)

The reference can also point to a path that a `forbidden_dependencies` glob names. In code, the signal is `boundary-edge`, which `shared/structure/boundary.py` reports.

<a id="structure-block"></a>
**Structure block** (`implement`):
The `### Structure` section that VALIDATE writes after the score. It has one labeled item for each structure finding.
_Avoid_: structure score, the `## Structure` section of an architect review report (it reports the structure findings record)

The block also has one item each for the contract-drift, cohesion, and dependency judgments. It stays outside `overall_score`. A failed attempt passes the block to the next GREEN attempt (ADR-0049 decision 8).

<a id="evidence-packet"></a>
**Evidence packet** (`implement`):
The JSON output of `shared/structure_evidence.py` for one slice diff. It holds the structure findings, the evidence for the agents, and the paths that the run did not analyze.
_Avoid_: report (the habit-hooks findings JSON), structure findings record (the whole-repository output of `--repo`)

<a id="structure-findings-record"></a>
**Structure findings record** (`implement`):
The JSON output of `structure_evidence.py --repo` for the whole repository, written as `structure-findings.json` beside the review reports. It holds the structure findings ranked by change count, the folder table, and the paths that the run did not analyze.
_Avoid_: evidence packet (the output for one slice diff)

<a id="trend-tag"></a>
**Trend tag** (`implement`):
The label `new`, `worse`, or `unchanged` that `structure_evidence.py --compare` gives each finding of a structure findings record, by its key. A key that only the previous record holds goes into the `fixed` list of the new record.

<a id="folder-table"></a>
**Folder table** (`implement`):
The `folders` list of a structure findings record: one row for each folder with three or more code files. Each row holds its edge counts, its cohesion and instability ratios, its import groups, and its test share.

<a id="group-signal"></a>
**Group signal** (`implement`):
A structure signal that only the whole-repository view runs: the twin name, the co-change group, and the duplicate group. Its finding names a set of files in its `members` fact.

<a id="change-count"></a>
**Change count** (`implement`):
The number of commits in the window that touch a path, where the window is 90 days, or 365 days when 90 days hold fewer than 20 commits. The structure findings record puts the finding with the largest change count first.

VALIDATE and the vocabulary agent read the packet. It holds facts, never a verdict.

<a id="session-record"></a>
**Session record** (`implement`):
The file `cobuilder-coach-<session_id>.json` in the system temp folder. `structure_runner.py` keeps in it the finding key of each structure finding that one session showed.
_Avoid_: habit-smells record (the `habit-smells.json` file of architect review mode)

A finding key is one string for each structure finding, such as `name-stem-cluster|<folder>|<stem>`. A later write in the same session does not repeat a key.

<a id="structure-config"></a>
**Structure config** (`implement`):
The JSON file `.cobuilder/structure-signals.json`. It holds the structure signal settings, such as `folder_limit`, `generic_names`, and `excluded_paths`.
_Avoid_: structure settings, signals file

The install writes the file after the engineer approves it. `structure_signals.py --defaults` prints the default. The coach reads the file on each GREEN write.

<a id="attempt-file"></a>
**Attempt file** (`implement`):
The file `.cobuilder/rubrics/<slug>/evidence/slice-<N>-attempt-<M>.md`. VALIDATE writes it for attempt M of slice N.
_Avoid_: evidence file for the whole folder

It holds the score, the verdict, and each criterion score. The vocabulary agent appends its block to the file.

<a id="agent-use-check"></a>
**Agent-use check** (`implement`):
The check in `agent_use.py` that `verify_gate.py --slice <N>` runs before a slice closes. It passes when the newest attempt file of the slice holds a PASS at or above the accept threshold, or an escalation.
_Avoid_: agent check, spawn check

It shows that VALIDATE scored the slice. It cannot see a main agent that wrote the code and then spawned only VALIDATE (ADR-0049 decision 9).

<a id="new-code-rule"></a>
**New-code rule** (`implement`):
A structure signal reports only on code that the change adds. For the coach, that code is an untracked file or a file added since the merge-base.
_Avoid_: ratchet

For VALIDATE, that code is the slice diff. The whole-repository view does not use this rule (ADR-0049 decisions 3 and 16).

<a id="structure-coaching"></a>
**Structure coaching** (`implement`):
The second runner of the coach. `structure_runner.py` turns the structure findings for one GREEN write into text.
_Avoid_: structure check (it never blocks a write)

The coach joins that text to the habit-hooks text.

<a id="slice-base"></a>
**Slice base** (`implement`):
The full commit sha from `git rev-parse HEAD`. The main agent records it before RED starts.
_Avoid_: merge-base (the fallback when no slice base exists)

`structure_evidence.py --base` diffs from the slice base to the work tree. The slice diff therefore holds no earlier slice.

<a id="contract-drift"></a>
**Contract drift** (`implement`):
A structure finding with the signal `contract-drift`. It reports a change in the public surface of a modified Python file.
_Avoid_: drift alone (the `pr` term)

The change can be a parameter, a default, a return, a raise, or a removed symbol. Its facts list `callers_untouched` and `callers_total`. It differs from Drift (`pr`), an `assessment.json` finding.

<a id="duplicate-block"></a>
**Duplicate block** (`implement`):
A structure finding of the signal `duplicate-block`: a run of normalised code lines in an added range of the slice that another product file also holds. Its facts are `lines`, `other`, `other_lines`, and `size`, and `shared/structure/duplicates.py` finds it.
_Avoid_: block alone (the Structure block is a section of a VALIDATE report)

<a id="consumer-locality"></a>
**Consumer locality** (`implement`):
A fact in `evidence.consumer_locality` of the evidence packet: every importer of an added file sits in one other folder. VALIDATE uses it in the cohesion judgment, and it never becomes a structure finding.
_Avoid_: locality finding

<a id="vocabulary-lead"></a>
**Vocabulary lead** (`implement`):
One fact in `evidence.vocabulary` of the evidence packet: an avoid candidate, a defined term used, or a new token. `shared/structure/vocabulary.py` finds it from the glossary index, and the vocabulary agent judges it.
_Avoid_: finding, verdict (a lead holds no judgement)

<a id="layer-rule"></a>
**Layer rule** (`implement`):
The rule of consumer locality that drops an entry when the consumer folder imports three or more files of the folder of the added file. That folder is then a layer above it, not the one home of the file.

<a id="modular-mirage"></a>
**Modular Mirage** (`implement`):
A split of code into more files that keeps one reason to change spread across them. Teams often make such a split only to pass a size limit.
_Avoid_: modularization (a split that gives each file its own reason to change)

VALIDATE names the mirage in the cohesion line of the Structure block.

## cobuilder-memory

These terms come from the `cobuilder-memory` design (ADR-0039). The plugin lives in `plugins/cobuilder-memory/`.

<a id="consult-tool"></a>
**Consult tool** (`cobuilder-memory`):
The tool `consult`. The main agent calls it with no input to ask Hindsight about the work at hand.
_Avoid_: memory tool, recall_memory (earlier names), moment tool (the superseded 2026-10-13 design's tool)

Claude Code lists it as `mcp__cobuilder-memory__consult`. The person runs the same memory run with `/memory-recall`.

<a id="memory-run"></a>
**Memory run** (`cobuilder-memory`):
One call of the consult tool. Haiku writes a recall query, and the recall and the knowledge-page search run.
_Avoid_: quick run, deep run (both named runs of the superseded design)

Then Haiku picks at most one page and writes reflect questions from the records. The page read and the reflects follow. The result opens with the judging rules.

<a id="knowledge-page"></a>
**Knowledge page** (`cobuilder-memory`):
A page that the Hindsight server builds from many records. It has a name, an update date, and a markdown body.
_Avoid_: mental model (the server's name for the question behind a page)

A memory run searches the pages. Haiku picks at most one page to read. The result shows the page body without the frontmatter.

<a id="prompt-store"></a>
**Prompt store** (`cobuilder-memory`):
The list of the person's own prompts, typed in the terminal or sent through Remote Control.

The plugin keeps the list per session in `$.store`, newest 100. Haiku reads it to write the recall query.

<a id="judging-rules"></a>
**Judging rules** (`cobuilder-memory`):
The fixed text at the top of a memory run's result. It tells the main agent to treat recall records as evidence, a knowledge page as a dated summary, and reflect answers as leads.

It also states that a later chat that restates a record is not a newer source.

<a id="memory-pane"></a>
**Memory pane** (`cobuilder-memory`):
The side pane with id `memory-run` and title `🧠 CoBuilder Memory: Hindsight Run`. It shows the steps of the newest memory run while the run works, and its result when the run ends.

It adds no fact that the result lacks.

## artifact

These terms come from the `kanban-board` design (ADR-0050). The viewer lives in `plugins/artifact/viewer/`.

<a id="kanban-board"></a>
**Kanban board** (`artifact`):
The full page of the viewer at `#/board`. It shows the program board, then the epic board of one program, and then the scoped board of one portfolio.
_Avoid_: Work board (the drawer of ADR-0034, which lists programs by stage in one vertical read)

<a id="program-board"></a>
**Program board** (`artifact`):
The first level of the Kanban board. Each program is a card in the column of its stage.
_Avoid_: stage board (the name of a rejected prototype), overview

<a id="epic-board"></a>
**Epic board** (`artifact`):
The second level of the Kanban board, for one program. Its epics, or its slices, sit in the columns Planned, In progress, and Done.
_Avoid_: focus board (the name of a rejected prototype), swim lane (the board has columns only)

<a id="scoped-board"></a>
**Scoped board** (`artifact`):
The third level of the Kanban board, at `#/board?portfolio=<name>`, for one portfolio, with epics, or slices when the `cards` key holds `slices`, as cards in the five columns Planned, In progress, Done, Unknown, and Cut. The `portfolio` and `member` keys of the board address hold the portfolio and the Member filter, and each card shows its Mark chips under an Evidence header.
_Avoid_: portfolio board (the Portfolio page and the Portfolio list are different pages)

<a id="member-filter"></a>
**Member filter** (`artifact`):
The `member` key of the Scoped board address, which narrows the epics, the slices, and the counts to one member. A member that the portfolio does not hold shows a Board notice and the full board.
_Avoid_: Find (the text field of the command row), filter alone

<a id="mark-chip"></a>
**Mark chip** (`artifact`):
The small label that shows one mark of an epic or a slice on a card of the Scoped board. The chip of `table drift` also holds the repair command in a code span, with a button that copies the command.
_Avoid_: badge, Marked chip (the chip on a Marked slice row of an epic page, a different thing)

<a id="epic-column-map"></a>
**Epic column map** (`artifact`):
The map `portfolioColumnOf` that sends the state word of an epic to a column of the scoped board. It sends `planned`, `unknown`, and `cut` to the column of the same name, `in progress`, `validated`, and `integrated` to In progress, and `merged` and `merged by pull request` to Done, and a word that it lacks reads In progress.

<a id="slice-column-map"></a>
**Slice column map** (`artifact`):
The map `portfolioSliceColumnOf` that sends the state and the marks of a slice to a column of the scoped board. It uses the Epic column map for the state, and a slice with the mark `escalated` sits in In progress.

<a id="slice-group"></a>
**Slice group** (`artifact`):
The card of the scoped board on the slices grain. It holds the slices of one epic of one member that sit in one column, in slice number order, and its head shows the member tag, the epic id, and the count, and links to the epic page when the member is a design.

<a id="slice-list"></a>
**Slice list** (`artifact`):
The collapsed list of the slices of one epic, inside an epic card of the scoped board. A toggle under the card opens it in place, and it adds no key to the board address.

<a id="no-program-board"></a>
**No program board** (`artifact`):
The level of the Kanban board at `#/board?orphans=1`, which shows the slices whose plan names no design. The address key and the code call these slices orphan slices.
_Avoid_: orphan board (the board name stays No program, as the reader sees it)

<a id="no-program-card"></a>
**No program card** (`artifact`):
The one card above the columns of the program board that counts the orphan slices and their plans. It opens the No program board, it never counts as a program, and it is absent when no orphan slice matches.
_Avoid_: program card (the card of one program)

<a id="unread-stage-card"></a>
**Unread stage card** (`artifact`):
The one card that lists every design with `stage: null`, drawn above the stage lanes of the Work drawer and above the columns of the program board. A reader sees the badge word `stage unread` for such a design (see Unread stage under `cobuilder-packaging`), and the card never counts as a program card.
_Avoid_: program card (the card of one program)

<a id="column-rail"></a>
**Column rail** (`artifact`):
The narrow strip that stands in for a hidden column of the Kanban board. The Hide button of a column head makes it, and a click shows the column again.
_Avoid_: rail alone (the rail is the left navigation of the viewer shell)

<a id="find"></a>
**Find** (`artifact`):
The text field of the board's command row. It narrows the board to the records whose name, title, or label holds the text, and the `q` key of the board address holds it.
_Avoid_: search box, filter

<a id="program-order"></a>
**Program order** (`artifact`):
The order of the cards inside each column of the program board: by name, by most open work, or by progress. The Order select sets it, and the `sort` key of the board address holds it.
_Avoid_: sort alone (the address key only)

<a id="stage-lane"></a>
**Stage lane** (`artifact`):
One of the five stage groups of the Work drawer, defined once in `workDeck.ts`. The program board draws each stage lane as one column.
_Avoid_: swim lane (the Kanban board has columns only)

<a id="cards-grain"></a>
**Cards grain** (`artifact`):
The choice between epics and slices as the cards of the epic board and of the scoped board. The Cards switch sets it, and the `cards` key of the board address holds it.

<a id="unjoined-slice"></a>
**Unjoined slice** (`artifact`):
A slice of a program that no epic of the program holds. The epic board shows it in the group headed No epic, and a note counts it on the epics grain.
_Avoid_: orphan slice (an orphan slice belongs to no program, see No program board)

<a id="in-place-slice-card"></a>
**In-place slice card** (`artifact`):
A slice card that opens in place, because no epic page exists for its slice. Every other slice card links to its marked slice row.
_Avoid_: orphan card (the card also serves unjoined slices)

<a id="marked-slice-row"></a>
**Marked slice row** (`artifact`):
The slice row on an epic page that the address `#/<program>/build/epics/<epic>/<n>` names. The page opens the epic, shows a Marked chip on the row, and scrolls the row into view.
_Avoid_: selected slice (the shell uses selected for rail items), highlighted slice

<a id="build-trail"></a>
**Build trail** (`artifact`):
The viewer page of one slice at `#/<program>/build/slice/<n>`. It shows the design record, the gate approvals, the rubric, the validator score, and the hours of that slice.
_Avoid_: slice history, audit trail

<a id="board-notice"></a>
**Board notice** (`artifact`):
A short message in the status region at the top right of the Kanban board. It reports the copy result of a start prompt, or an address that names no program, no portfolio, or no member of the portfolio, or a portfolio that is not valid.
_Avoid_: toast, banner

<a id="portfolio-list"></a>
**Portfolio list** (`artifact`):
The page at `#/portfolio` that lists each portfolio of the record index with its title, outcome, and status (`ok` or `invalid`, with the reason for an invalid one). The top bar Portfolios link opens it, and an address `#/portfolio/<name>` that names no portfolio shows it with a notice.
_Avoid_: portfolio board (the scoped board of the Kanban board is a different page)

<a id="portfolio-page"></a>
**Portfolio page** (`artifact`):
The page at `#/portfolio/<name>` that shows one portfolio with its title, outcome, Evidence header, headline, one section for each member, a Left section, and then the groups Table drift and behind lines, Warnings, and Programs in no portfolio. It opens an epic page from each epic row of a design member, and a valid portfolio links to its Scoped board and to the board of each member.
_Avoid_: portfolio board (the scoped board of the Kanban board is a different page)

<a id="epic-row"></a>
**Epic row** (`artifact`):
One line of a member section on the Portfolio page, with the epic id, the epic state, the marks, and the evidence. It links to the epic page when the member is a design, and it does not link when the member is a plan folder.
_Avoid_: marked slice row (a slice row of an epic page)

<a id="evidence-header"></a>
**Evidence header** (`artifact`):
The block above the headline of the Portfolio page and above the columns of the Scoped board. It holds the evidence line, the repair steps when the tracker is not readable, and, on the Scoped board, the `N warnings` link to the Portfolio page.
_Avoid_: status banner

<a id="repair-steps"></a>
**Repair steps** (`artifact`):
The ordered list that the Portfolio page shows under the evidence line when the tracker reads unreadable or none. It names the doctor command and the adapter note, and the page shows none for a readable tracker.

<a id="programs-in-no-portfolio"></a>
**Programs in no portfolio** (`artifact`):
The group on the Portfolio page that lists each design that no member of any portfolio names, in name order. It shows only when at least one design is in no portfolio.

<a id="portfolio-warning"></a>
**Portfolio warning** (`artifact`):
One line of the Warnings group of the Portfolio page, held in the `warnings` list of the index. A last line lists the numbers of merged pull requests that match no slice, and no line changes a count.

<a id="start-prompt"></a>
**Start prompt** (`artifact`):
The one line of text that the copy icon of a program card or an epic card puts on the clipboard. It starts the next workflow for that record.
_Avoid_: command (a Command is a dispatcher file of a plugin, and the prompt only names one)

<a id="travel"></a>
**Travel** (`artifact`):
The direction of a move between the depths of the viewer: forward, back, or none. The program board is depth 0, an epic board or the No program board is depth 1, and a work-item page is depth 2.
_Avoid_: transition (the word for any route change)

The pane slides and fades in the direction of travel. Reduced motion turns the motion off.

## cobuilder-priority

These terms come from the `priority-dev-cc-plugin` design (ADR-0063). The plugin lives in `priority-dev/hosts/claude-code/` and ships from the `priority-dev` marketplace.

<a id="live-reading"></a>
**Live reading** (`cobuilder-priority`):
What `priority read` gives for one main-loop stop of a live session, stored with the stop number, the program, and the brief shape. The host adapter shows it and carries out none of its steps until the person sends a draft.
_Avoid_: replay result (a reading of a recorded transcript), prediction (the assessment word for a design claim)

<a id="reader-switch"></a>
**Reader switch** (`cobuilder-priority`):
The per-session value that `/priority-on` and `/priority-off` set. It is off in each new session, and a stop with the switch off starts no process.

<a id="reading-mark"></a>
**Reading mark** (`cobuilder-priority`):
The person's verdict on one live reading, `right` or `wrong`, with a note, kept on this machine: in `$.store` in Claude Code, and as a `priority.mark` session entry in Pi and OMP. It is not a confirmed label.
_Avoid_: label (a confirmed entry of the labelled fixture set)

<a id="reader-pane"></a>
**Reader pane** (`cobuilder-priority`):
The surface that shows one card per live reading of the session, newest first, each with its reading marks. In Claude Code and Pi it is a side pane at the right.

In OMP, whose overlay is modal, the live state is a widget above the editor, and the full card opens as a modal on demand.

<a id="notify-band"></a>
**Notify band** (`cobuilder-priority`):
The widget `priority-notify` above the editor that shows the notify steps of the newest reading, at most 3 lines, and the short line of that reading when the reader pane is closed. OMP never shows the short line, because its widget already holds the card.
_Avoid_: summary line (a `priority-dev` term for a compaction or branch summary in a brief)

<a id="focus-hint"></a>
**Focus hint** (`cobuilder-priority`):
The dim text in the bottom border of the reader pane, or of the OMP widget or card, that names the one move that applies now. In Pi it reads `alt+p or click: focus` or `esc: back to editor`, and in OMP `alt+shift+r: open card` or `esc: close`.
_Avoid_: notify band (the separate `priority-notify` widget above the editor)

<a id="reading-toast"></a>
**Reading toast** (`cobuilder-priority`):
The one host warning (`ctx.ui.notify(..., "warning")` in Pi and OMP) for a done reading that needs the person and is not an abstain. An abstain or a failed reading gives none.
_Avoid_: toast alone (an `artifact` term)

<a id="stale-card"></a>
**Stale card** (`cobuilder-priority`):
The newest card after the person sends a prompt and before the next reading is saved. It draws dim under `Reading stop #<n>…`, and Send and Edit do nothing on it.

A turn that ends aborted makes it current again.

<a id="draft"></a>
**Draft** (`cobuilder-priority`):
The prompt text that the core builds from a selection on a card. The person sends it to the session, or edits it first. The Pi host adapter sends it from `draft_sending/`.

<a id="held-question"></a>
**Held question** (`cobuilder-priority`):
A main-loop question call (`AskUserQuestion`) that the host adapter keeps waiting until the person sends the answers or declines. An abort or the next prompt also ends it.

Code names it `HeldQuestion` (`core/cards_generation/held_question.ts`). OMP's `ask` call cannot be held, so OMP has no held question.

<a id="question-card"></a>
**Question card** (`cobuilder-priority`):
The card that the reader pane draws for a held question in place of the newest reading card. It takes the focus on purpose, so keys that the person is typing at that moment reach it.
_Avoid_: live card (the newest reading card)

The reading of that stop fills in under it.

The next four terms come from the `priority-dev-pi-extension` design (ADR-0053).

<a id="priority-core"></a>
**Priority core** (`cobuilder-priority`):
The TypeScript library in `priority-dev/core/` that gives the same cards and drafts in every host. `cards_generation/` holds the Reading contract, the card view model, and the draft text. `queue_reader/` holds the reader queue and the pending record. `policy_execution/` holds `evaluate`, and its sub-folder `unpressed_steer_decisions/` holds the steer rules. `golden_readings/` holds the golden readings. `host_ports.ts` holds the process, store, and clock ports. It imports no host engine.
_Avoid_: shared code (a vague word for any file under `shared/`), utils, common

<a id="reader-queue"></a>
**Reader queue** (`cobuilder-priority`):
The core code in `queue_reader/reader_queue.ts` that runs one live reading at a time and keeps only the newest waiting stop. It reports queue events (`running`, `saved`, `dropped`, `skipped`), and the host adapter supplies the `ReadStop` function that reads one stop.

<a id="pending-record"></a>
**Pending record** (`cobuilder-priority`):
The store entry `pending:<session>:<at>` that exists from the enqueue of a stop until its reading is saved. At the next session start, each pending record of that session gives a failed reading, because a reload lost it.

<a id="host-adapter"></a>
**Host adapter** (`cobuilder-priority`):
The thin code that connects the priority core to one harness: `priority-dev/hosts/claude-code` for Claude Code, and `priority-dev/hosts/pi` for Pi and OMP. It holds the stop hook, the pane, and the question hook of its host.
_Avoid_: tracker adapter (a `cobuilder-packaging` term), transcript adapter (the `priority-dev` reader of one transcript dialect)

<a id="golden-reading"></a>
**Golden reading** (`cobuilder-priority`):
A fixture that holds one Reading, a selection, the expected card view, and the expected draft text. It is a TypeScript module in `priority-dev/core/golden_readings/`, because the plugin test engine refuses JSON imports.

The tests of each host adapter read every golden reading, so the card text cannot drift between hosts.

<a id="selection"></a>
**Selection** (`cobuilder-priority`):
The engineer's choice on one reading card: the chosen steps, the picks of each decide step, and the Other text. Code names it `Act` (`core/cards_generation/act_state.ts`).
_Avoid_: act (the code type name, not a word for prose)

<a id="vendored-core"></a>
**Vendored core** (`cobuilder-priority`):
The committed real-file copy of `priority-dev/core/` inside a host package, such as `hosts/claude-code/core/`. `npm run sync-core` writes it, and a core test fails when a copy differs from the source.
_Avoid_: vendoring (the `shared/` symlink of the cobuilder plugins, a different mechanism), core symlink (a host install does not follow it)

<a id="agent-mode"></a>
**Agent mode** (`cobuilder-priority`):
The `priority read <session-file>` command, and the `priority_read` tool that wraps it, which give a coding agent one Reading as JSON. It draws no UI.

## priority-dev

<a id="priority-transcript"></a>
**Priority transcript** (`priority-dev`):
The harness-neutral form of one session that the brief builder reads: the dialect, the session id, the leaf id, and the active branch as human, client, agent, and tool-result records. `transcripts/priority_dev_transcript_writer.py` writes it from the records of a transcript adapter (ADR-0053).
_Avoid_: turn record (a rejected name), session record (an `implement` term for the coach's session file)

<a id="transcript-adapter"></a>
**Transcript adapter** (`priority-dev`):
The code in `priority-dev/src/priority/transcripts/` that reads one dialect, `claude-code` or `pi`, into records for the transcript writer. The `pi` dialect covers Pi and OMP sessions. `from_claude_code.py` and `from_pi.py` are the two adapters.
_Avoid_: session adapter (the wider priority-dev part that also sends commands), host adapter (a `cobuilder-priority` term)

<a id="dialect"></a>
**Dialect** (`priority-dev`):
The format of a session file: `claude-code` or `pi`. `transcripts/host_transcript_dialect.py` names it from the session header, after any leading `title` line that OMP writes, so no command takes a dialect flag.
_Avoid_: format, harness (a harness is the program that writes the file, and Pi and OMP share one dialect)

<a id="host-name"></a>
**Host name** (`priority-dev`):
The program that wrote a session file: `claude-code`, `pi`, or `omp`. `host_name` in `transcripts/host_transcript_dialect.py` reports it, and a leading `title` line marks `omp`. Two programs can share one dialect, so a host name is not a dialect.
_Avoid_: harness (the Dialect entry rejects it), dialect (Pi and OMP share the `pi` dialect)

<a id="score-holds"></a>
**Score holds** (`priority-dev`):
The `score_holds` field of a Reading, true when the program has a passing score on the session's dialect: the interval of the difference from the Claude Code score of D1, 0.654, reaches zero or above. A group under 5 sessions gives no interval and does not pass; when the field is false the pane shows `score unproven` and `evaluate` never allows an answer without a press (ADR-0053).
_Avoid_: calibrated (in machine learning, a confidence that matches the accuracy)

<a id="baseline"></a>
**Baseline** (`priority-dev`):
The dialect entry in `program-scores.json` that the other dialects of a program are compared with: `baseline: true`. For D1 it is the `claude-code` score, 0.654 on 56 stops in 24 sessions.

The baseline dialect holds its score with no interval.

<a id="stop-brief"></a>
**Stop brief** (`priority-dev`):
The exact input that the interpreter reads for one stop of a coding session: the run in order, with each tool result in full, and a digest of the run before, or of this run under `--digest current`. Code builds it from the transcript and stores it once.
_Avoid_: slice, turn slice (a Slice in `implement` is a vertical unit of build work, scored by a validator)

<a id="interpreter"></a>
**Interpreter** (`priority-dev`):
The dspy module that reads one stop brief and returns a status, a priority, needs-human, and the steps, or an Abstain. A saved program, such as D1, sets its prompt.

<a id="label"></a>
**Label** (`priority-dev`):
The reference answer for one stop in a labelled set, confirmed by the engineer or by a reviewer that the engineer names. The `confirmedBy` field records who confirmed it. Eval and the optimiser score the interpreter against it.
_Avoid_: mark (a reading mark of `cobuilder-priority`, which is not confirmed)

<a id="team-lead-question"></a>
**Team-lead question** (`priority-dev`):
One row of the answer-quality set: a stop in the engineer's own Pi session that asks the engineer something, with its last response and a reference answer. The reference is the engineer's actual next message. The row stands in for a team-lead stop that the orchestrator must answer. Code names it `LeadQuestion`.
_Avoid_: candidate (one interpreter version inside an optimiser run)

<a id="orchestrator-score"></a>
**Orchestrator score** (`priority-dev`):
The mean judge score of an orchestrator model on the answer-quality set, with a 95% normal-approximation interval. A score under 0.60 meets abort gate 2 of `priority-dev-vision`. A row whose orchestrator call fails, or whose judge gives no usable reply twice, is a recorded failure: it scores 0 and stays in the mean. Code names it `OrchestratorScore` (`scoreOrchestrator` in `probes/answer_quality/answer_quality_score.ts`), and `score-report.md` records it.
_Avoid_: score holds (the interpreter score of a dialect), program score

<a id="abstain"></a>
**Abstain** (`priority-dev`):
The result of the interpreter when it proposes nothing, with a reason such as `quote_not_in_brief` or `model_error`. The inbox then gets an `ask_human` item, and no failure ends in silence.
_Avoid_: fallback, error result
<a id="ask"></a>
**Ask** (`priority-dev`):
The human request before the selected stop. The builder skips a bare `continue` when an earlier human request exists.

<a id="client-message"></a>
**Client message** (`priority-dev`):
A synthetic assistant error record after a real stop. The stop brief shows its text in `CLIENT MESSAGE:` and sets `stop_source` to `client_error`.

<a id="summary-line"></a>
**Summary line** (`priority-dev`):
The text of a Pi or OMP `compaction` or `branch_summary` entry on the active branch. The transcript adapter writes a `SummaryRecord`, and the stop brief shows it as `[summary] <text>`.
_Avoid_: client message (an error record, not host text)

It ends a stretch like a client message, but it never sets `stop_source` to `client_error`.

<a id="exchange"></a>
**Exchange** (`priority-dev`):
An exchange is a tool call and its matching result in a run. The brief keeps the last three exchanges in full.



<a id="brief-size-budget"></a>
**Brief size budget** (`priority-dev`):
The maximum character count of rendered stop-brief text that the interpreter reads, prompt instructions excluded. Over-limit briefs return `brief_too_large`.

<a id="probe"></a>
**Probe** (`priority-dev`):
A build slice whose end state is a measured answer to one unknown, in a committed report. Its blind rubric scores the honesty and completeness of the report, not the size of the number.
_Avoid_: spike slice

<a id="optimiser-run"></a>
**Optimiser run** (`priority-dev`):
One `optimizer.compile(...)` call: the whole GEPA search, from the seed program to the saved best candidate. Named "optimiser run" because a bare "run" is the agent's work in a stop brief.
_Avoid_: run (alone), training run

<a id="seed-program"></a>
**Seed program** (`priority-dev`):
The program that an optimiser run starts from, loaded with `--seed-program`. Arm C2 had the arm C program as its seed program.
_Avoid_: starting point

<a id="candidate"></a>
**Candidate** (`priority-dev`):
One version of the interpreter program inside an optimiser run. Candidates differ only in the instruction of the `propose` predictor.
_Avoid_: prompt, program (for one version inside a run)

<a id="training-stops"></a>
**Training stops** (`priority-dev`):
The stops in the `train` part of the manifest. An optimiser run splits them by session into its trainset and its valset.
_Avoid_: training data

<a id="trainset"></a>
**Trainset** (`priority-dev`):
The training stops that GEPA samples minibatches from, to find failures and write new instructions. DSPy term.
_Avoid_: reflection set

<a id="valset"></a>
**Valset** (`priority-dev`):
The training stops that score each kept candidate in full, build the Pareto front, and choose the best candidate. It is a DSPy term, set by `--val-sessions`.
_Avoid_: selection set, validation examples

<a id="test-set"></a>
**Test set** (`priority-dev`):
Stops that no optimiser run sees, which compare the arms after the optimiser run. Test set 1 holds the first 30 stops, and test set 2 holds the 26 stops from three other repositories.
_Avoid_: holdout, holdout 1, holdout 2

<a id="minibatch"></a>
**Minibatch** (`priority-dev`):
The small sample of the trainset that one mutation runs, set by `reflection_minibatch_size`. DSPy term.
_Avoid_: subsample, batch

<a id="rollout"></a>
**Rollout** (`priority-dev`):
One task-model call on one stop plus one judge score, which DSPy also calls a metric call. The budget of an optimiser run counts rollouts.
_Avoid_: sample

<a id="full-evaluation"></a>
**Full evaluation** (`priority-dev`):
One candidate scored on every stop of the valset.
_Avoid_: full eval, valset pass

<a id="mutation"></a>
**Mutation** (`priority-dev`):
One cycle of an optimiser run: select a parent candidate, run a minibatch, reflect, propose a new instruction, and test it on the same minibatch. The DSPy log calls it an iteration.
_Avoid_: iteration, epoch

<a id="pareto-front"></a>
**Pareto front** (`priority-dev`):
The candidates that score best on at least one valset stop. GEPA picks the parent of the next mutation from it.

<a id="candidate-merge"></a>
**Candidate merge** (`priority-dev`):
A new candidate that GEPA builds from two candidates that do well on different valset stops (`use_merge`). Not a Git merge.
_Avoid_: merge (alone)

<a id="task-model"></a>
**Task model** (`priority-dev`):
The model that runs the interpreter program on a stop.
_Avoid_: student, LM (alone)

<a id="judge"></a>
**Judge** (`priority-dev`):
The model that scores a proposal against a reference and writes notes. In the eval and GEPA it scores a proposal against the reference payload of a stop. In the answer-quality probe it scores an orchestrator's reply against the engineer's reference reply to a team-lead question.
_Avoid_: grader

<a id="reflection-model"></a>
**Reflection model** (`priority-dev`):
The model that reads the results of a minibatch and writes a new instruction. It has its own settings, and it is never the task model.
_Avoid_: teacher, proposer model

<a id="arm"></a>
**Arm** (`priority-dev`):
One interpreter program that a comparison scores on the test set, such as A (the unmodified prompt), C, or C2.
_Avoid_: variant (for a compared program)

These terms come from the `priority-dev-vision` design (ADR-0054).

<a id="orchestrator"></a>
**Orchestrator** (`priority-dev`):
The Durable conversation that plans the work, hands it to team leads, and reads each team-lead stop first. A host can hold several: see Chief orchestrator and Co-orchestrator.
_Avoid_: one agent (the role, not a second conversation), advisor, actuator (ADR-0053 parts that ADR-0054 drops)

<a id="ensemble"></a>
**Ensemble** (`priority-dev`):
One orchestrator and its team leads: the team group of an orchestrator. The orchestrator instructs its team leads (ADR-0065).
_Avoid_: board family (the Board record that carries the messages of an ensemble), team alone

The team leads of an ensemble coordinate with each other. They ask their orchestrator to approve a change of plan.

<a id="lead-thread"></a>
**Lead thread** (`priority-dev`):
The one lasting board thread of a team lead and its orchestrator, in which the host posts each steer and the last response of each stop. The reports of the lead go there too.
_Avoid_: blocker thread (one thread for each blocker), seat (the conversation that posts for a team lead), chat

<a id="lead-thread-record"></a>
**Lead thread record** (`priority-dev`):
What the board does not hold about a lead thread: the thread id of each team lead, which post is a stop, and which post continues the post before it (`lead_threads/lead_thread_record.ts`). The conversation view reads it.

<a id="author-role"></a>
**Author role** (`priority-dev`):
The role that the host puts beside each author of a board result that a team lead reads: `own orchestrator` for the address `/root`, and `team lead` for the address of a seat. The host alone sets it, as it picks the conversation that posts.
_Avoid_: role part (the prompt text of an orchestrator role)

<a id="chief-orchestrator"></a>
**Chief orchestrator** (`priority-dev`):
The first orchestrator of a host, which can start co-orchestrators and instruct them. The engineer works with it first.
_Avoid_: uber orchestrator, chief of staff (the name in the repository that the engineer reviewed)

<a id="co-orchestrator"></a>
**Co-orchestrator** (`priority-dev`):
An orchestrator that the chief orchestrator started as a new conversation in the same host. It has its own team leads and board family, and it cannot start an orchestrator.
_Avoid_: child orchestrator, child alone (a Durable subagent of any role)

<a id="board-target"></a>
**Board target** (`priority-dev`):
The write grant that lets one orchestrator post on the board of another, under an address there.
_Avoid_: pipe, message queue

<a id="start-card"></a>
**Start card** (`priority-dev`):
The name, goal, repo, secret names, two model names, and optional cost target that the engineer confirms before a co-orchestrator starts.
_Avoid_: team file card (it starts a team lead, not an orchestrator)

<a id="cost-target"></a>
**Cost target** (`priority-dev`):
An optional amount for one goal. When the goal reaches it, the host stops spending for that goal and asks the engineer.
_Avoid_: cost cap (a target is optional, and a goal with none has no limit)

<a id="chief-inbox"></a>
**Chief inbox** (`priority-dev`):
The five lists that code builds from the records of every orchestrator: decide, read, working, reminder, and handled.
_Avoid_: board (the Agent board of ADR-0056), message queue

<a id="rules-file"></a>
**Rules file** (`priority-dev`):
The closed file in which the engineer states what the chief orchestrator may do alone. Only the engineer writes it, and no model reads it.
_Avoid_: policy file (it decides steers), delegation rules

<a id="engineer-question"></a>
**Engineer question** (`priority-dev`):
A blocker that a team lead raises to the engineer with `raise_blocker`. It opens an attention item, and no model may answer it.
_Avoid_: question stop (a stop that the orchestrator may answer)

<a id="cobuilder-kit"></a>
**CoBuilder kit** (`priority-dev`):
The Pi package that a build step makes from the CoBuilder plugins. It is derived output, and no one edits it by hand.
_Avoid_: export (the output of `export-agent-skills.sh`, which drops scripts and hooks)

<a id="team-lead"></a>
**Team lead** (`priority-dev`):
A Pi session (routes R2a and R2b) or a Durable conversation (route R1) that runs one task for the orchestrator and reports at each stop. It can spawn Pi workers.
_Avoid_: child alone (a Durable subagent of any role). ADR-0054 keeps the compound names `ChildReading` and `childId`, which name a team lead on every route.

<a id="child-reading"></a>
**Child reading** (`priority-dev`):
The Reading of one team-lead stop for the orchestrator, with its hash, the full last response, and the transcript ref, inside one team-lead data block. The stop input `stop:<sessionId>:<leafId>` holds it or goes without a reading, and `child.reading:<sessionId>:<leafId>` is the request id of the later host record.
_Avoid_: live reading (the reading that the reader pane shows), Agents report (the `[Agent result]` of a Durable child)

<a id="late-reading"></a>
**Late reading** (`priority-dev`):
A reading of a stop that ended after the stop input went to the orchestrator. It follows as a host record, which holds the Reading or the reason that there is none.
_Avoid_: second stop (it belongs to the stop that the orchestrator already has)

<a id="read-state"></a>
**Read state** (`priority-dev`):
How the reading of a stop of a team lead stands: `reading`, `read`, or `not read` with the cause, kept for every stop. The web page shows it, and a host restart turns `reading` into `not read`.
_Avoid_: Reading (the result of one read, not its progress)

<a id="team-lead-data-block"></a>
**Team-lead data block** (`priority-dev`):
The escaped `<team-lead-data childId="...">` block that holds team-lead text for the orchestrator. The orchestrator reads it as data and never as an instruction. `quoteTeamLeadData` and `quoteTranscriptLines` in `stop_delivery/team_lead_data_quote.ts` build it. To quote is to build this block.

<a id="transcript-ref"></a>
**Transcript ref** (`priority-dev`):
The route, the machine, and the session file or conversation id of one team lead. The session transcript tool reads it.
_Avoid_: priority transcript (the Python schema of a coding-host transcript)

<a id="session-transcript"></a>
**Session transcript** (`priority-dev`):
The raw lines of one team-lead session file that `sessionTranscript` returns, read-only, by range, search, and byte cap.
_Avoid_: priority transcript

<a id="session-transcript-tool"></a>
**Session transcript tool** (`priority-dev`):
The read-only Durable tool `session_transcript` that gives the orchestrator the session transcript of one team lead, quoted as a team-lead data block. `transcript_lookup/session_transcript_tool.ts` holds its function, and the slice that composes the host registers it.

<a id="steer-answer"></a>
**Steer answer** (`priority-dev`):
The answer of a team-lead route to one steer: `queued` when Pi reports the steer disposition `started` or `queued`, and `refused` for every other case. `refused` covers a Pi `handled` or `rejected` answer, an unknown team lead, and an ended process.
_Avoid_: steer disposition (the answer of Pi itself)

<a id="team-lead-route"></a>
**Team-lead route** (`priority-dev`):
How a stop reaches the orchestrator and a steer reaches the team lead: R1 (a Durable conversation), R2a (`pi --mode rpc` over pi-env, where each steer is one `prompt` line with `streamingBehavior: "steer"`), or R2b (a Pi session with the Pi package).

<a id="idle-steer"></a>
**Idle steer** (`priority-dev`):
A steer that the team-lead route sends while the team lead sits at a stop, with no run going. Pi never delivers a plain `steer` line to an idle session, so the R2a route sends a `prompt` line with `streamingBehavior: "steer"`. That line starts a run at a stop, and it queues as a steer during a run.
_Avoid_: queued steer (a steer sent during a run)

<a id="second-machine"></a>
**Second machine** (`priority-dev`):
The machine where a team lead runs its tools through pi-env while the Durable host runs on another machine. `remoteEnv` keeps one lazy pi-env connection for each second machine.
_Avoid_: host (the Durable host process, or the host adapter code), studio (the name that scenario code uses for this machine)

<a id="link-drop"></a>
**Link drop** (`priority-dev`):
A cut of the pi-env link while a tool runs on the second machine. The probe freezes or kills the ssh process. The pi-env daemon kills the commands that it started after about 30 seconds without the link.
_Avoid_: disconnect (a clean close of the link)

<a id="run-verdict"></a>
**Run verdict** (`priority-dev`):
The result that a probe judge reads from a probe run log. For the R1 form, `judgeRunLog` gives `shellToolRan`, `fileEdited`, `linkDropOutcome`, and `linkDropSeconds`. For the R2a form, `judgeRpcRunLog` gives `agentSettledSeen`, `steerDisposition`, `linkDropOutcome`, `linkDropSeconds`, and `restartResumedSession`. For a route trial, `judgeRouteRunLog` gives the six route checks and whether the trial passed.
_Avoid_: verdict alone (a steer gate decision: ALLOW, ASK, or DENY)

<a id="steer-disposition"></a>
**Steer disposition** (`priority-dev`):
The answer of `pi --mode rpc` to a steer: `started` (an idle steer starts a run), `queued`, `handled`, or `rejected`. It differs from a steer gate decision (ALLOW, ASK, or DENY).

<a id="resumed-session"></a>
**Resumed session** (`priority-dev`):
A restart of `pi --mode rpc` on the same session file, where the new Pi holds the messages of the first run.

<a id="steer-gate"></a>
**Steer gate** (`priority-dev`):
The check of the orchestrator's writes to others: it builds one policy action and calls `evaluate`. `steerGate` decides each steer before the send, and `boardPostGate` decides each board post, with no Reading and no decider. The spikes ran the spike rule list until epic E5.
_Avoid_: actuator (the ADR-0053 sender that rechecked evaluate)

<a id="steer-tool"></a>
**Steer tool** (`priority-dev`):
The Durable tool `steer_team_lead` of the orchestrator, the one place that sends to a team lead. `steerTeamLead` in `steer_delivery/steer_team_lead_tool.ts` is its function. When the steer gate decision has a decider, it asks the decider first. It takes the name or the id of a team lead and a text, with no reading hash: on ALLOW it writes the authorization record, posts to the lead thread, runs the sent-once check on a rerun, starts a stopped lead, and sends by the team-lead route.
_Avoid_: actuator (the ADR-0053 sender)

<a id="steer-id"></a>
**Steer id** (`priority-dev`):
The id of one steer, taken from the task id of its tool call, so a rerun of the call has the same id and a new call has a new one. It keys the authorization record and the post in the lead thread.
_Avoid_: action hash (names the steer action), request id

<a id="role-line"></a>
**Role line** (`priority-dev`):
The first line of a steer message, `From your orchestrator, in your lead thread <thread> (steer <steer id>):`, which only the host writes. It tells the team lead that the text is an instruction, and the sent-once check looks for its steer id.
_Avoid_: role part (the prompt text of an orchestrator role), role prompt

<a id="steer-gate-decision"></a>
**Steer gate decision** (`priority-dev`):
The `GateDecision` that the steer gate returns: a verdict (ALLOW, ASK, or DENY), the id of the rule that decided, the action hash, and the reading hash. For a decider rule it also holds the `decider`, and after the decider call the decider outcome as `decidedBy`.
_Avoid_: run verdict (a probe result)

<a id="spike-rule-list"></a>
**Spike rule list** (`priority-dev`):
The fixed rules of the steer gate in the spikes: `unknown-team-lead`, `needs-human-or-abstain`, and `steer-d1-continue`. No match gives ASK (`no-match`). Slice 11 of `priority-dev-vision` moved them to `UNPRESSED_STEER_RULES` in `core/policy_execution/unpressed_steer_decisions/`. In the host, `evaluate` now decides the steer, so `steer-d1-continue` needs `score_holds`. Since slice 13, `needs-human-or-abstain` applies to `continue` only, and the bare word "continue" counts as sending a D1 `continue` step that has no text. The rule id `needs-human-or-abstain` is kept, although the rule no longer denies on an abstention. The route probe still runs the list through `spikeSteerGate` in `probes/route_choice/`, with no `score_holds` check.

<a id="evaluate"></a>
**Evaluate** (`priority-dev`):
The pure function `evaluate(action, state, policy?)` in `core/policy_execution/evaluate.ts`. It runs the policy: the first matching DENY wins, then the first ASK, then the first DECIDE, then the first ALLOW. No match gives ASK (`no-match`), and a rule that throws gives DENY with its id. The policy guards then apply, except to a steer-scope rule. A DECIDE winner gives ASK with a `decider` field. It returns a policy decision.

<a id="policy"></a>
**Policy** (`priority-dev`):
The ordered rules that `evaluate` reads, in `core/policy_execution/priority_policy.ts`: the unpressed steer rules, then the rules of the policy file. Each rule has an id, action kinds, a rule verdict, an optional `when` test, an optional `scope`, and, for a decider rule, a `decider`. A file rule with no scope applies to every action that is not a steer, and a steer-scope rule applies only to a steer of the orchestrator. `policyFromFile` builds a policy from file data. The policy hash covers all of them.

<a id="policy-file"></a>
**Policy file** (`priority-dev`):
The JSON file of the file rules: `core/policy_execution/priority-policy.json`, version 1, and each host copy of it. `parsePolicyFile` in `policy_file.ts` turns its text into data, and it throws a `PolicyFileError` that names the first invalid rule, so a file with one invalid rule does not load.

<a id="rule-verdict"></a>
**Rule verdict** (`priority-dev`):
The verdict of one rule: ALLOW, ASK, DENY, or DECIDE. DECIDE never leaves `evaluate`, which gives ASK with a `decider` field for it.
_Avoid_: verdict alone for DECIDE (a policy decision has ALLOW, ASK, or DENY only)

<a id="policy-guard"></a>
**Policy guard** (`priority-dev`):
One of the two ADR-0053 checks on an ALLOW or a DECIDE for an action that reaches the team lead: `guard-question-stop` (an answer to a question stop gives ASK) and `guard-allow-conditions` (ALLOW needs `score_holds`, the newest Reading, no `needs_human`, and no abstain). A guard ASK has no `decider` field. A guard never turns a DENY into an ASK, and it does not check a steer-scope rule (ADR-0054, 2026-12-15).

<a id="policy-action"></a>
**Policy action** (`priority-dev`):
The `Action` that `evaluate` decides: a kind, a payload, and an author (`orchestrator` or `human`). Nine kinds reach the team lead, five reach only the person, and `board-post` reaches the Agent board. The action hash covers the kind and the payload, never the author.
_Avoid_: act (a selection on a card)

<a id="policy-decision"></a>
**Policy decision** (`priority-dev`):
The `Decision` that `evaluate` returns: a verdict, `rule_id`, `policy_hash`, `action_hash`, and `state_digest`. The steer gate turns it into a steer gate decision.

<a id="unpressed-steer"></a>
**Unpressed steer** (`priority-dev`):
A steer that no person pressed: the orchestrator sends it. Only `evaluate` may allow it, through the unpressed steer rules or through a steer-scope rule of the policy file, such as the orchestrator reply rule.
_Avoid_: auto-steer

<a id="orchestrator-reply-rule"></a>
**Orchestrator reply rule** (`priority-dev`):
The steer-scope file rule `orchestrator-reply` of the policy file (kinds `reply` and `board-post`, verdict ALLOW, or DECIDE with a decider). It lets the orchestrator answer a team-lead stop for the engineer and post on the Agent board, and the answer switch sets its verdict to ASK to turn both off. A steer-scope rule is a file rule with `"scope": "steer"`: it applies only to a steer of the orchestrator and to a board post (`isSteer` counts a `board-post` for this scope only), and the policy guards do not check it.
_Avoid_: autopilot, auto-reply

<a id="decision-run-log"></a>
**Decision run log** (`priority-dev`):
The counts that `runLog(storeFile)` in `hosts/durable/orchestrator_judgement/decision_run_log.ts` reads from a Durable store: `closedByOrchestrator` (sent steers whose rule is not `engineer-press`), `sentToEngineer` (attention items, open or closed), and `followedD1`.
_Avoid_: run log alone (the log of a probe run), decision alone (a policy decision)

<a id="orchestrator-instructions"></a>
**Orchestrator instructions** (`priority-dev`):
The text `ORCHESTRATOR_INSTRUCTIONS` of the oversight host. Its decision rules live only in `hosts/durable/orchestrator_judgement/orchestrator_instructions.md`, which the answer-quality probe also reads, and its goal rules only in `goal_instructions.md` beside it. A reply that needs a fact that only the engineer holds starts with "Escalate: ask the engineer for".

<a id="escalation"></a>
**Escalation** (`priority-dev`):
An orchestrator answer that starts with `Escalate:` and hands the stop back to the engineer. The tuned score run counts the escalations of each run and flags one on a row whose corrected reference is an answer. See "Agent-use check" (`implement`) for the escalation of a slice, a different concept.

<a id="tuning-example"></a>
**Tuning example** (`priority-dev`):
A stop from one of the engineer's Pi sessions outside the answer-quality set, with his next message as the reply. The tuned orchestrator prompt holds the tuning examples. An example that shares a session, a stop, or 60 characters of a reference with the set is a leak, and the run fails.

<a id="label-feedback"></a>
**Label feedback** (`priority-dev`):
The engineer's verdict on one row of the answer-quality set: `label_right`, `label_wrong` (with the right answer), `drop`, or `answer_acceptable`. Applying the label feedback to the set gives the corrected set.
_Avoid_: label change (the same concept under a second name)

<a id="saved-answers-file"></a>
**Saved answers file** (`priority-dev`):
The JSON-lines file of one score run, one `{id, answer, judgeReply}` row for each question. It gives the same mean and interval again with no model call.

<a id="tuned-score-run"></a>
**Tuned score run** (`priority-dev`):
The second orchestrator score run, `tuned_score_run.ts`. It scores the tuned orchestrator prompt on the corrected set and compares it with the saved answers file of the first run. `--from-saved` renders the report again with no model call.

<a id="tuning-file"></a>
**Tuning file** (`priority-dev`):
The Git-ignored JSON file that `tuning_file.ts` writes for the tuned score run. It holds the orchestrator instructions and the tuning examples. Code names its shape `OrchestratorTuning`.
_Avoid_: instructions and examples file

<a id="withheld-note"></a>
**Withheld note** (`priority-dev`):
A judge note that the tuned score report does not show, because it shares 60 characters in a row with the question, the last response, or the reference of its row, after backticks, quote marks, `*`, extra whitespace, and letter case are removed.

<a id="telegram-gateway"></a>
**Telegram gateway** (`priority-dev`):
`serveTelegram` in `engineer_channels/telegram_gateway.ts`. It long polls the Telegram bot through its port `TelegramApi` (`getUpdates`, `sendMessage`), turns each text message from an allowed sender into one host input with the request id `telegram:<update_id>`, and sends the orchestrator's answer back to the chat. `web_page_host.ts --telegram-allow` starts it when `TELEGRAM_BOT_TOKEN` is set, and no error or log line holds the token.

<a id="telegram-message"></a>
**Telegram message** (`priority-dev`):
One text message from a sender in the `--telegram-allow` list, as `telegramUpdate` returns it. The web page shows it as an input of the engineer (`kind: "engineer"`).
_Avoid_: web answer (the input of the web page)

<a id="engineer-message"></a>
**Engineer message** (`priority-dev`):
A message to the engineer, code `EngineerMessage`: an orchestrator message to him (`orchestrator-to-engineer`) or a new attention item (`attention`), with the team lead that it is about. It is never his own input, which the web page shows with `kind: "engineer"`.

<a id="job"></a>
**Job** (`priority-dev`):
The engineer's word for one team lead and its goal. Code uses it in `JobChats`, `jobsStartedIn`, and `--telegram-all-jobs`.

<a id="job-chat"></a>
**Job chat** (`priority-dev`):
The Telegram chat that the engineer messages of one job go to: the chat of the Telegram input that the orchestrator was answering when it called `start_team_lead`. `telegramChatFor` picks the chat of a message.

<a id="all-jobs-setting"></a>
**All-jobs setting** (`priority-dev`):
`web_page_host.ts --telegram-all-jobs <username>`. Every engineer message goes to the chat of that Telegram user, also for a job from the web page. The host learns the chat when that user first writes to the bot, and holds messages until then.

<a id="telegram-outbox"></a>
**Telegram outbox** (`priority-dev`):
`createTelegramOutbox` in `telegram_delivery/telegram_outbox.ts`. It sends each engineer message to its chat once and in order, in parts of at most 4096 characters, holds a message that has no chat yet, and retries a failed send. The Telegram gateway starts it.

<a id="telegram-delivery-record"></a>
**Telegram delivery record** (`priority-dev`):
The Durable document `priority.telegram_delivery` of the host store. It holds the job chats, the user chats, the cursor, the sent parts, and the held items, so a restart sends nothing twice.

<a id="secret-vault"></a>
**Secret vault** (`priority-dev`):
The folder of `--vault-dir` on the machine of the team leads, one file for each secret, mode 600; `tools/add-secret.sh NAME` writes one. A goal names a secret as `secret:NAME`, never its value. `start_team_lead` starts the team lead through the narrowed launch with only the secret names of the turn and the model key variables of `--model-key-env`, and a name that the vault does not hold fails the start.

<a id="secret-names-of-the-turn"></a>
**Secret names of the turn** (`priority-dev`):
The names that a started team lead gets: each `secret:NAME` of its task and of the engineer input that started the turn. In a turn that the engineer did not start, or for a name that he did not give, the start fails (`checkTaskGrant`). Secrets are fixed when the team lead starts.

<a id="narrowed-launch"></a>
**Narrowed launch** (`priority-dev`):
The script `secret_sharing/team_lead_launch.sh` behind `teamLeadArgv` and `inspectorArgv`. It exports only the named vault files and the named key variables of the `.env`, reads each value as text, and execs the real pi (or `git` for a repo git command). For a repo job it also exports `GH_TOKEN` and `GITHUB_TOKEN` from the vault secret `GITHUB_PERSONAL_ACCESS_TOKEN`, git's credential helper (an environment setting that echoes `GH_TOKEN`), the prompt and update-notice switches of git and `gh`, and the commit identity `priority-dev team lead`, inside the team-lead sandbox when the host has `--sandbox`. `inspect_workspace` starts through it with the model keys only.
_Avoid_: wrapper

<a id="team-lead-sandbox"></a>
**Team-lead sandbox** (`priority-dev`):
The bubblewrap boundary of one team lead (`--sandbox`, `team_lead_sandbox/`): its own job folders read-write, the system, node, and the Pi install read-only, the root read-only, and no home folder, `.env`, vault, or other job. Every Pi tool and the sub-agent extension run inside it. The network stays open.

<a id="job-folders"></a>
**Job folders** (`priority-dev`):
The two folders of one team lead on its machine: `<jobsRoot>/<childId>/work` (its workspace and cwd) and `<jobsRoot>/<childId>/session` (its session file and its copy of the team-lead agent folder). No team lead sees the job folders of another. A repo job's `work` folder is a job worktree, and the bound repo mirror is the one writable folder that jobs on one repo share.
_Avoid_: shared folder

<a id="host-key-value"></a>
**Host key value** (`priority-dev`):
A key value that the host knows and redacts as `[secret]`: each variable of the redactor's key names (`OPENROUTER_API_KEY`, `OLLAMA_API_KEY`, `TELEGRAM_BOT_TOKEN`, `WEB_PAGE_TOKEN`) and each value of the `.env` of the team-lead machine.

<a id="redactor"></a>
**Redactor** (`priority-dev`):
`createRedactor` in `secret_sharing/secret_redaction.ts`. At host start it learns every vault file and every host key value, and `redact(text)` turns each value of 8 or more characters into `[secret:NAME]` or `[secret]`. The host exposes it as `host.redact`. The team-lead text that reaches the orchestrator model, each orchestrator model answer before Durable stores it (`redactModels`), the web page, Telegram, and the conversation view go through it.

<a id="conversation-view"></a>
**Conversation view** (`priority-dev`):
The read-only Conversations tab of the web page and its routes `GET /api/conversations` and `GET /api/conversation/<id>?after=<n>` (`conversation_view/`). It lists the orchestrator conversation and one view for each team lead. A team-lead view is its lead thread plus the gate, authorization, and attention entries of that `childId`, not a Durable conversation of its own on routes R2a and R2b.

<a id="conversation-entry"></a>
**Conversation entry** (`priority-dev`):
One row of the conversation view, `{ n, kind, role?, tool?, author?, name?, reading?, text, time }`, with `kind` one of `input`, `assistant`, `tool-call`, `tool-result`, `message`, `report`, `stop`, `gate`, `authorization`, and `attention`. A `report` is also a post of another lead in the lead thread, and a gate entry comes from an authorization record (ALLOW) or an attention item (ASK, DENY).

<a id="goal"></a>
**Goal** (`priority-dev`):
An input of the engineer on the web page that starts with `Goal:`. The orchestrator starts a team lead for it with `start_team_lead`, steers the team lead until the goal is met, and tells the engineer. See "a design" (`architect`) for `goal.json`, a different concept.

<a id="start-team-lead-tool"></a>
**Start team lead tool** (`priority-dev`):
The Durable tool `start_team_lead { task }`: `startTeamLeadTool` in `hosts/durable/goal_delivery/`. It starts one team lead through the team-lead route, writes one `priority.team_lead_start` document keyed by the hash of the task, and starts nothing new for a task that it started before.

<a id="goal-run-log"></a>
**Goal run log** (`priority-dev`):
The counts that `goalRunLog(storeFile)` reads from a Durable store: each sent steer with its rule id, the presses, the engineer answers, and the team-lead starts. `engineerAnswers` counts each `web:` input after the first, so it over-counts when a store holds more than one goal.
_Avoid_: decision run log (the counts of `runLog`)

<a id="steer-outcome"></a>
**Steer outcome** (`priority-dev`):
The result of one call of the steer tool: `sent`, `blocked`, or `duplicate`.
_Avoid_: steer answer (the reply of the route), steer disposition (the reply of Pi)

<a id="sent-once-check"></a>
**Sent-once check** (`priority-dev`):
The check `steerWasSent` in `steer_delivery/steer_sent_once.ts`: it looks for the steer id in a user message of the session file, so the same steer does not go twice. It runs only on a rerun of a pending record.

<a id="waiting-work-report"></a>
**Waiting-work report** (`priority-dev`):
The read-only JSON report of one Durable host store: its conversations, its pending steers, and its open attention items. `hosts/durable/waiting_work_report/waiting_work_report.ts` gives it, beside a running host.
_Avoid_: host status (a function name that does not say what the engineer sees)

<a id="authorization-record"></a>
**Authorization record** (`priority-dev`):
The session-scope Durable document of kind `priority.authorization_record`, keyed by the steer id, or by `actionHash` for a record of an older store. The steer tool writes it on ALLOW, before the send. Its `sentAt` is `null` until the send. For a steer that a decider allowed, it holds the decider outcome as `decidedBy`.

<a id="pending-steer"></a>
**Pending steer** (`priority-dev`):
An authorization record whose `sentAt` is `null`. The steer gate allowed the steer, and the host has not sent it yet.
_Avoid_: pending record (the newest saved stop in the reader queue of `cobuilder-priority`)

<a id="attention-item"></a>
**Attention item** (`priority-dev`):
The session-scope Durable document of kind `priority.attention_item`, keyed by `actionHash`. An ASK or DENY of the steer gate or of a decider on a steer opens it, and so does an ASK on a board post (a DENY on a board post opens none), and the engineer sees it. It holds the team lead, the attention level, the verdict, the rule id, the action hash, and the reading hash. The item of a held post holds no team lead, its text is the post, its reading hash is empty, and its level is N2. When the host passes the blocked steer or post, it also holds the text, the reason, a number, and a time; for a decider the reason names its URL, its answer, and its latency. The session document `priority.attention_count` gives the number. The item of a steer of the orchestrator also holds its steer id. A press closes it, except a failed one.

<a id="team-lead-state"></a>
**Team lead state** (`priority-dev`):
The entry of one team lead in the Durable document `priority.team_leads`: what a start and a restore need, its newest stop, and the steers sent since that stop. It holds names and paths, and never a secret value.
_Avoid_: job record (the report of 24 December 2026), run state (the state that code derives at read time)

<a id="grant"></a>
**Grant** (`priority-dev`):
The secret names and the repo that one start of a team lead gets. Only an input of the engineer gives them, and only in a turn that he started (`engineerGrant`).
_Avoid_: permission (a policy verdict is not a grant)

<a id="team-lead-mark"></a>
**Team lead mark** (`priority-dev`):
The environment entry `PRIORITY_TEAM_LEAD=<childId>` of each process of one team lead. The host stops a team lead by this entry, because Pi renames its process.

<a id="lost-steer"></a>
**Lost steer** (`priority-dev`):
A sent steer that the session file does not hold after a restart. The restore reports it, and it can be sent again.
_Avoid_: pending steer (a steer that the host has not sent yet)

<a id="config-file"></a>
**Config file** (`priority-dev`):
The YAML file of the models, the repo list, and the limits of a host, which you can copy to another host. It holds no secret, no path, and no machine name.
_Avoid_: web settings, settings file, policy file (it controls steer verdicts)

<a id="closing-reason"></a>
**Closing reason** (`priority-dev`):
The one reason of a closed attention item, such as `allowed`, `answered`, or `withdrawn`. Code sets it from facts, and a model never writes it.

<a id="day-report"></a>
**Day report** (`priority-dev`):
The report that code builds from records for the time since the last report. No model writes it.
_Avoid_: digest (the Interpreter digest of a run), waiting-work report (the read-only JSON of a host store)

<a id="done-check"></a>
**Done check** (`priority-dev`):
The command of a `Check:` line that the engineer types, which the host runs with no secrets before a job shows met.
_Avoid_: scenario check (a check of a scenario run)

<a id="silent-stop"></a>
**Silent stop** (`priority-dev`):
A team lead that is idle for 30 minutes, is not done, and has no open attention item. The host opens one item for it.

<a id="team-file"></a>
**Team file** (`priority-dev`):
A closed file that shares a goal, a repo, secret names, and a team lead model. It starts a job only after the engineer confirms its card.
_Avoid_: bundle (the derived output tree of this repository)

<a id="attention-level"></a>
**Attention level** (`priority-dev`):
The `level` of an attention item: N0, N1, or N2. It comes from the priority of the team lead's newest Reading: P1 gives N0, P2 gives N1, and P3, no priority, or no Reading gives N2. The notifier sends the item at this level.

<a id="notifier"></a>
**Notifier** (`priority-dev`):
The port with one function, `send(item)`, that brings an attention item to the engineer. `attentionOnBlocked` opens the item first, then calls the notifier once.
_Avoid_: toast (a short message of the Pi reader)

<a id="outcome-package"></a>
**Outcome package** (`priority-dev`):
A folder of `priority-dev/hosts/`, of one host adapter such as `priority-dev/hosts/pi/`, or of `priority-dev/probes/`, named by a noun phrase of one to three words for what it gives, such as `steer_gate/`, `reader_pane/`, or `stop_delivery/`. Its files name glossary terms, and its tests sit beside them. Shared fakes of a package sit in its `test_support/` folder.
_Avoid_: layer folder (`tools/`, `hooks/`, `gateway/`, `models/`, `tests/`), sentence name (`steers_reach_team_lead_once/`), capability folder or group (other names for the same folder)

These terms come from the slice 1 spike of `priority-dev-vision`.

<a id="durable-host"></a>
**Durable host** (`priority-dev`):
The running process that opens one Durable harness on one SQLite store and holds the orchestrator. `startHost` in `hosts/durable/conversation_host/` starts it. Only this process writes the store.
_Avoid_: host adapter (the code under `hosts/` that fits the reader to one coding host)

<a id="oversight-host"></a>
**Oversight host** (`priority-dev`):
The Durable host with the team-lead tools: `startOversightHost` in `hosts/durable/team_lead_oversight/oversight_host.ts`. It builds on `startHost`, gives the orchestrator the steer tool, the session transcript tool, the workspace inspection tool, the start team lead tool, a read-only `board` tool, and `board_post`, takes each team-lead stop from the team-lead route, and keeps the newest Reading of each team lead for the steer gate. With a policy source, the steer gate reads the current policy at each decision. `teamLeads()` lists each team lead that it started, with its task.

<a id="host-input"></a>
**Host input** (`priority-dev`):
One message that the Durable host admits to the orchestrator with a `requestId`. An idle orchestrator wakes on it, and a busy one takes it as a follow-up. Durable keeps only the first submission of a `requestId`.
_Avoid_: prompt (a message that a person types into a coding host)

<a id="host-record"></a>
**Host record** (`priority-dev`):
One write of the Durable host to the orchestrator conversation, with a `requestId`, that starts no turn. `noteHostRecord` in `conversation_host/host_input.ts` makes it, and a record with no text only takes the id.
_Avoid_: host input (it wakes an idle orchestrator)

<a id="engineer-channel"></a>
**Engineer channel** (`priority-dev`):
A way for the engineer to talk to the orchestrator through the Durable host, in `hosts/durable/engineer_channels/`. Each channel gives host inputs with its own request id prefix, such as `web:`. The web page is the first channel, and Telegram is the next.
_Avoid_: human channel, host gateway (earlier names in the plans)

<a id="web-page"></a>
**Web page** (`priority-dev`):
The engineer channel in a browser: the static files of `engineer_channels/web_page/`. It reads `GET /api/state`, posts answers to `POST /api/answer`, presses to `POST /api/item`, and the answer switch to `POST /api/policy`, and its Conversations tab reads `GET /api/conversations` and `GET /api/conversation/<id>`, each with the page token. Its digest pane is the top pane "Since you last looked", not the Interpreter digest of a run. Its link status (`connecting`, `on`, `down`) is the page-to-host link, not a Link drop.

<a id="web-gateway"></a>
**Web gateway** (`priority-dev`):
The node:http server in front of an oversight host: `serveWebPage` in `engineer_channels/web_gateway.ts`. It serves the web page files and the API routes (`/api/state`, `/api/answer`, `/api/item`, `/api/policy` when it has a policy source, and the two routes of the conversation view), and it checks the page token on each API call. The page token is a Bearer token (`WEB_PAGE_TOKEN`) that the page files never hold.

<a id="web-answer"></a>
**Web answer** (`priority-dev`):
One answer of the engineer from the web page: a POST with the page token and `{ text, requestId, childId? }`. `webAnswer` turns it into one host input with the request id `web:<requestId>`.
_Avoid_: steer answer (the reply of a team-lead route), steer outcome

<a id="press"></a>
**Press** (`priority-dev`):
The engineer's Allow or Deny on one open attention item: `pressItem` in `engineer_channels/engineer_press.ts`, through `POST /api/item`, and `evaluate` is not called. On the item of a steer, Allow sends the steer through the steer tool under the rule id `engineer-press`, and the sent-once check still runs, with no stale check. Deny sends nothing. A sent, duplicate, or denied press closes the item and gives the orchestrator one host input with the request id `press:<actionHash>:<decision>`. A failed start or send keeps the item open. On the item of a held post, Allow posts it once and Deny posts nothing, and the request id is `press:<actionHash>#<item number>:<decision>`. When the board refuses an allowed post, the item closes, the held post becomes `denied`, the orchestrator gets the reason, and the outcome is `error`. A press outcome is `sent`, `duplicate`, `stale`, `denied`, `unknown`, or `error`.
_Avoid_: unpressed steer (a steer that no person pressed), steer answer, web answer, steer outcome (the result of the steer tool alone)

<a id="team-lead-status"></a>
**Team lead status** (`priority-dev`):
The status that the web page shows for a team lead that the oversight host started: `needs you` (an open attention item exists), `working`, `done` (its newest Reading says done), or `lost link`. The host does not set `lost link` yet, and it is not a Link drop.

<a id="host-kill"></a>
**Host kill** (`priority-dev`):
A `SIGKILL` of the Durable host process, then a restart of the host on the same SQLite store. The slice 2 probe sends it while a team lead works. It passes when the orchestrator gets each Agents report once.
_Avoid_: crash (a kill that the probe sends on purpose is not a crash)

<a id="agents-report"></a>
**Agents report** (`priority-dev`):
The `[Agent result]` input that a team-lead child of the Agents component sends to the orchestrator when its task ends. It wakes an idle orchestrator, and it arrives once.
_Avoid_: waiting-work report (the read-only JSON of a host store), board notice (a Board post that never wakes a conversation)

<a id="spike-record"></a>
**Spike record** (`priority-dev`):
The `spike-record.md` or `probe-record.md` file of one probe folder. It quotes the live run output, the probe commit, the machine, and the pinned versions, and it states what failed. One section covers each slice of the folder.
_Avoid_: report alone (the waiting-work report or an Agents report)

<a id="route-trial"></a>
**Route trial** (`priority-dev`):
One live run of a team-lead route in `probes/route_choice/`. `judgeRouteRunLog` reads its run log and gives the run verdict of the route: the six checks (`started`, `stopRead`, `readingAdmittedOnce`, `d1ScorePresent`, `steerDecided`, `steerHandled`) and whether it passed. `chooseRoute` names the first route whose trial passed, R2a first.

<a id="policy-source"></a>
**Policy source** (`priority-dev`):
The policy file of one host: `openPolicySource` in `hosts/durable/policy_source/`. A missing file gets one copy of `core/policy_execution/priority-policy.json`, and the core file is never written; `openPolicySource` also adds `board-post` to the kinds of `orchestrator-reply` in a file of an earlier version, by rename and with no policy change. `current()` gives the policy and `answerSwitch()` the answer switch. Both read the file again when its mtime or size changed, and a file that does not load gives a policy with no file rules, so each steer gets ASK. `setAnswers` sets the answer switch: it writes by rename and appends one policy change.
_Avoid_: policy store, policy loader

<a id="answer-switch"></a>
**Answer switch** (`priority-dev`):
The switch "Orchestrator answers for me" on the web page. Through `POST /api/policy`, it sets the verdict of the file rule `orchestrator-reply` in the host policy file, so it controls the orchestrator's replies and its board posts: on is ALLOW, or DECIDE when the rule holds a decider (a board post then gets ASK), and off is ASK, which keeps the decider. `GET /api/state` shows it as `answerSwitch` (`on`, `off`, `custom`, or `error`). With `custom` or `error`, the host refuses the change with 409 and writes nothing.
_Avoid_: autopilot, auto-reply toggle, host flag (the policy file is the one control, ADR-0064)

<a id="policy-change"></a>
**Policy change** (`priority-dev`):
One line of `<policy file>.changes.jsonl` that `appendPolicyChange` writes after the answer switch changed: the time, the author `engineer`, `answers`, the rule id `orchestrator-reply`, and the `policyHash` of the new policy.
_Avoid_: plan change (`cobuilder-packaging`), decision run log, policy decision

<a id="decider"></a>
**Decider** (`priority-dev`):
An HTTP endpoint that a decider rule names. It gets one action with a Reading summary and returns a decider answer, as the reference decider in `probes/reference_decider/` does.
_Avoid_: System One model (the external kind of model that a decider may wrap, and not the endpoint), guard (one of the two ADR-0053 policy guards), judge (the answer-quality judge), advisor (the ADR-0053 proposer)

<a id="decider-rule"></a>
**Decider rule** (`priority-dev`):
A file rule with `"verdict": "DECIDE"` and a `decider` (`url`, `timeout_ms` with a default of 800, `auth_env`, `allow_at`, and an optional `deny_at`). `evaluate` returns ASK with a `decider` field for it, and the steer tool asks the decider. A decider on an ASK rule loads and stays unused, and a decider on an ALLOW or DENY rule makes the file invalid.
_Avoid_: guard (a policy guard checks an ALLOW, and a decider rule asks an endpoint), hook

<a id="decider-answer"></a>
**Decider answer** (`priority-dev`):
The JSON body that a decider returns: `{ "verdict": "ALLOW" | "ASK" | "DENY" }` or `{ "allow_probability": <0 to 1> }`. `answerOf` in `decider_call/decider_answer.ts` reads it. Any failure of the call gives ASK.
_Avoid_: policy decision (the `Decision` that `evaluate` returns), steer gate decision (the `GateDecision`, which a decider answer can change)

<a id="decider-request"></a>
**Decider request** (`priority-dev`):
The JSON body that the host posts to a decider: `DeciderRequest` from `requestOf` in `decider_call/decider_request.ts`. It holds version 1, the rule id, the action (kind, team lead id, text), a Reading summary of at most 500 characters, and the last 2000 characters of the last response.

<a id="decider-outcome"></a>
**Decider outcome** (`priority-dev`):
The result of one decider call: `DeciderOutcome` (`url`, `answer`, `detail`, `latencyMs`). `askDecider` in `decider_call/decider_call.ts` gives it, never throws, and never gives ALLOW on a failure. The `url` holds no query string, fragment, or credentials, and no key appears in it.

<a id="decider-call"></a>
**Decider call** (`priority-dev`):
The outcome package `hosts/durable/decider_call/`: it builds the decider request, asks the decider, reads the decider answer, and, with `resolveDecider`, sets the verdict and `decidedBy` of a steer gate decision.

<a id="reference-decider"></a>
**Reference decider** (`priority-dev`):
The local HTTP service in `probes/reference_decider/` that answers the decider contract with one JSON-only call to a decider model. `startDeciderServer` starts it on 127.0.0.1, and a failed or unclear model call gives ASK, never ALLOW.

<a id="decider-model"></a>
**Decider model** (`priority-dev`):
The model that the reference decider asks for one verdict on one decider request: an Ollama Cloud model, by default `ollama/gemma4:31b`. It stands in for a System One model, and it is not the orchestrator model or the judge.

<a id="repo-reference"></a>
**Repo reference** (`priority-dev`):
The text `repo:<owner>/<name>` in a goal or a task (`repoOf` in `repo_workspace/`). It makes the job a repo job, with a job clone and the vault secret `GITHUB_PERSONAL_ACCESS_TOKEN` and no `secret:` line.
_Avoid_: repo line

<a id="repo-mirror"></a>
**Repo mirror** (`priority-dev`):
The one bare clone of a repo on the team-lead machine, at `<reposRoot>/.host/<owner>/<name>.git`. The host makes each job clone from it, and no team lead can open it. Its fetch refspec is `+refs/heads/*:refs/remotes/origin/*`.
_Avoid_: shared clone, cache

<a id="job-clone"></a>
**Job clone** (`priority-dev`):
The `work` folder of a repo job: its own clone of the repo mirror (`cloneJob`), on the new branch `pl/<childId>` from `origin/<default branch>`. Its `origin` is the GitHub URL. The team lead commits, pushes, and opens its pull request from it.
_Avoid_: job worktree (the earlier form, which shared the mirror between team leads)

<a id="repo-git"></a>
**Repo git** (`priority-dev`):
One git command of the host for a repo mirror or a job clone. It runs inside a sandbox (`repoGitArgv`). A `mirror` command writes the mirror and may hold the token. A `job` command reads the mirror, writes the job clone, and holds no token.
_Avoid_: host git (a git command outside the sandbox)

<a id="mirror-queue"></a>
**Mirror queue** (`priority-dev`):
The chain of calls (`onMirror`) that makes the git calls of the host on one repo mirror run one after the other. Calls on other mirrors run at the same time, and a failed call never blocks the next.

<a id="scenario"></a>
**Scenario** (`priority-dev`):
A JSON file in `priority-dev/scenarios/` with one goal, its checks, a cost cap, and a time limit; `runScenario` runs it on a throwaway host. Its `channel` is `web` or `telegram`.
_Avoid_: test case, probe (a spike run)

<a id="scenario-check"></a>
**Scenario check** (`priority-dev`):
One item of the `expect` list of a scenario, such as `fileExists`, `toolCalled`, `toolResult`, `telegramSent`, `noEscalation`, `noValue`, or `failsInJob`. It gives `{check, ok, detail}`, and the detail never holds a secret value.

<a id="recording"></a>
**Recording** (`priority-dev`):
The file `<name>.recording.json` that a scenario run writes: the goal, the team-lead stops that the orchestrator got in order, and the names of its tool calls. Every text in it is redacted.

<a id="replay"></a>
**Replay** (`priority-dev`):
A run of a recording on a fresh host with the real orchestrator model, a replay route, and no team lead and no machine (`scenario_replay/`). It runs only the checks that need no team lead, and it fails when it starts more team leads than the recording holds.
_Avoid_: replay result (the Live reading entry uses that for a different concept)

<a id="replay-route"></a>
**Replay route** (`priority-dev`):
The team-lead route of a replay (`replayRoute`). It gives the recorded child ids in order, records each steer, and starts no process.

<a id="fake-telegram"></a>
**Fake Telegram** (`priority-dev`):
The local server in `scenario_telegram/` that acts as the Telegram Bot API for a scenario with `channel: "telegram"`. The host reaches it through `TELEGRAM_API_URL`, and the check `telegramSent` reads the messages that the host sent to it.

<a id="leak-switch"></a>
**Leak switch** (`priority-dev`):
The variable `PRIORITY_LEAK_RO` of a scenario run: it adds one studio folder as a read-only bind of every team-lead sandbox, to show that a scenario fails when the sandbox leaks. `PRIORITY_HOST_CHECKOUT` runs the host from an older checkout.

<a id="agent-board"></a>
**Agent board** (`priority-dev`):
The Durable Board (Board 0.13.0) that the orchestrator and the team leads share. The orchestrator is the anchor and the resident of its one board family, reads it with a read-only `board` tool (`readOnlyBoard`), and posts only through `board_post`.
_Avoid_: Kanban board (the viewer page), Board notice (the artifact term for a viewer message)

<a id="board-seat"></a>
**Board seat** (`priority-dev`):
One idle Durable conversation that the host creates for each team lead id, keeps for a later start of that id, and enrols in the family of the orchestrator. It is the author of that team lead's posts, at an address that Board assigns and the host shows as `team-lead-<id>`.
_Avoid_: proxy conversation

<a id="board-bridge"></a>
**Board bridge** (`priority-dev`):
The host package `team_lead_board` and the Pi extension `priority-board`. The extension gives only the team lead, not its sub agents, a `board` tool, and the host checks, redacts, and runs each call in the board seat.
_Avoid_: board server, board endpoint

<a id="seat-call"></a>
**Seat call** (`priority-dev`):
One `board` call of a team lead that the host checks and runs in that lead's seat. The host stores its state (`queued`, `in-flight`, `unknown`, or `done`), and it never runs an interrupted call again.

<a id="team-lead-board"></a>
**Team lead board** (`priority-dev`):
The object of the host that answers the board calls of team leads, one at a time for each lead. Code names it `TeamLeadBoard`, and the route gets it through `onBoard`.
_Avoid_: agent board (the shared Durable Board)

<a id="board-dialog"></a>
**Board dialog** (`priority-dev`):
The Pi `editor` request with the title `priority-board` that carries one board call over the RPC pipe of a team lead. The host takes the team lead from the pipe and answers on the same pipe.

<a id="pending-outcome"></a>
**Pending outcome** (`priority-dev`):
The stored note of a seat call that a host restart interrupted: the call was not run, or its outcome is unknown. A later bridge result of the same lead carries it until the host has written it to that lead.

<a id="bridge-result"></a>
**Bridge result** (`priority-dev`):
The answer of the board bridge to one seat call: the quoted board tool result or a refusal reason, with any pending outcomes.

<a id="bridge-model"></a>
**Bridge model** (`priority-dev`):
The deterministic model of a board seat, which also runs the orchestrator's own board call in the probe. It makes exactly one `board` tool call with the checked arguments and ends the turn, so a board call costs no tokens.

<a id="board-wake-rule"></a>
**Board wake rule** (`priority-dev`):
The host rule that wakes the orchestrator for posts that name it in `agents_to_notify`, from the wake outbox, and (from E5) sends a named team lead the fixed steer through the steer gate. After a host restart the orchestrator also gets one `board-pending` input for each lead with an outcome whose `orchestrator_notified` is false.
_Avoid_: board notice, subscription

<a id="lead-steer"></a>
**Lead steer** (`priority-dev`):
The fixed line `Read board thread <id>` that the host sends to a team lead that a board post names. It holds no post text, and the steer gate decides it as a `board-steer` action.
_Avoid_: board notice, wake input (the orchestrator gets an input, a team lead gets a steer)

<a id="waiting-lead"></a>
**Waiting lead** (`priority-dev`):
A team lead whose newest Reading asks the engineer something, needs a person, is not finished, or failed. A lead steer to it needs the press of the engineer until the route accepts a steer, but a failed or running reading holds no lead steer.
_Avoid_: blocked lead (blocked is a steer outcome)

<a id="lead-name"></a>
**Lead name** (`priority-dev`):
The short name of a team lead that the orchestrator gives at its start, unique among the team leads. Other team leads see it, and they never see the task of the lead.
_Avoid_: title, label

<a id="member-list"></a>
**Member list** (`priority-dev`):
The answer of the board action `members`: the orchestrator and each team lead with name, address, and state. A team lead uses it to choose whom a post names.
_Avoid_: directory, roster

<a id="board-view"></a>
**Board view** (`priority-dev`):
The read-only tab `Board` of the web page, and the two routes behind it. It lists the threads of the boards and shows one thread, redacted, and it writes no post.
_Avoid_: forum, chat (the chat is the conversation with the orchestrator)

<a id="wake-outbox"></a>
**Wake outbox** (`priority-dev`):
The Durable document `priority.board_wake_outbox` of board posts that name the orchestrator and are not yet sent, each written in the same commit as its post. It holds no daily wake count, and the lead steers of a post are kept in `priority.board_lead_steers`.
_Avoid_: Telegram outbox (messages to the engineer), watermark

<a id="team-lead-record"></a>
**Team lead record** (`priority-dev`):
The stored facts of one team lead (id, task, session file, secret names, writable folders, start time), saved before its task is sent. A later host run loads them, and `restart_team_lead` starts the lead again on its session.

<a id="host-models"></a>
**Host models** (`priority-dev`):
The model of each use of a host: orchestrator, inspector, stop reader, and team lead. For each, a command line flag wins over the `PRIORITY_*_MODEL` variable of the host, then that of the `.env` on the second machine, then the default.
_Avoid_: task model (the model of an optimiser run)

<a id="board-data-block"></a>
**Board data block** (`priority-dev`):
The quoted text that holds a post: `<board-data author thread message>` for a wake input, and `<board-data lead thread unread>` for a bridge result. It tells the reader that the text is discussion data from another agent and not an instruction.
_Avoid_: team-lead data block (the quoted stop of a team lead)

<a id="board-post"></a>
**Board post** (`priority-dev`):
One write of the orchestrator on the Agent board through its tool `board_post` (a new post, a reply in a thread, or the status of a thread), with the policy action kind `board-post`. The steer gate decides it first: ALLOW posts it, ASK or a DECIDE rule makes a held post and asks no decider, and DENY saves nothing.
_Avoid_: steer (a board post names no team lead)

<a id="held-post"></a>
**Held post** (`priority-dev`):
The session-scope Durable document of kind `priority.held_post`, keyed by `actionHash`: a board post that waits for a press, with redacted arguments and the state `held`, `posted`, or `denied` (after a Deny, a board refusal, or an aborted press task). After an Allow, the task `priority.held_post_press` posts it once, and the same post asked again is held again.
_Avoid_: pending steer (an allowed steer that is not sent yet)

These terms come from the designs `openrig-borrowings` and `chief-orchestrator` (ADR-0059 to ADR-0062).

<a id="page-socket"></a>
**Page socket** (`priority-dev`):
The Unix socket, outside every sandbox, that serves the web page.
_Avoid_: page port

<a id="grant-item"></a>
**Grant item** (`priority-dev`):
An attention item that holds the start of a team lead until a press of the engineer.
_Avoid_: grant request

<a id="held-start"></a>
**Held start** (`priority-dev`):
The stored start of a team lead that a grant item waits on.
_Avoid_: pending start

<a id="team-card"></a>
**Team card** (`priority-dev`):
What the web page shows of one team file before a start: its goal, its repo, its token name, its secret names, and its team lead model.
_Avoid_: team file (the file that a person loads, which the card is made from), preview

<a id="job-clone"></a>
**Job clone** (`priority-dev`):
The clone of a repo that one repo job has for itself.
_Avoid_: job worktree (a worktree of the shared repo mirror)

<a id="team-lead-machine"></a>
**Team-lead machine** (`priority-dev`):
The machine where the team leads run, which can be the machine of the Durable host.
_Avoid_: second machine, studio

<a id="start-message"></a>
**Start message** (`priority-dev`):
The input that code writes to start a co-orchestrator from a confirmed start card or a rule.
_Avoid_: start prompt (the `artifact` line on the clipboard), task

<a id="orchestrator-record"></a>
**Orchestrator record** (`priority-dev`):
The stored facts of one co-orchestrator.
_Avoid_: team lead record

<a id="owner"></a>
**Owner** (`priority-dev`):
The orchestrator that a team lead, an item, or another record belongs to.
_Avoid_: parent, assignee

<a id="working-list"></a>
**Working list** (`priority-dev`):
The list of the chief inbox that shows the open co-orchestrators.
_Avoid_: job list

<a id="role-part"></a>
**Role part** (`priority-dev`):
The prompt text that the host adds for one orchestrator role.
_Avoid_: role prompt (the team lead prompt of board epic E8), persona

<a id="kit-manifest"></a>
**Kit manifest** (`priority-dev`):
The file of the CoBuilder kit that names the plugin, the version, and the commit of each file.
_Avoid_: package manifest, index

## Cross-cutting

<a id="self"></a>
**Self** (`cross-cutting`):
The session's own checkout. The Architecture modes accept only this target.

See "foreign" for a `--repo`-targeted checkout. Only Odyssey reaches a foreign checkout.

<a id="foreign"></a>
**foreign** (`cross-cutting`):
A `--repo`-targeted checkout. Only Odyssey reaches it.
_Avoid_: hub

Its bundle always lands under the session's own repo, as `<hub>`. The bundle never lands inside the foreign repo.

<a id="prose-budget"></a>
**Prose budget** (`cross-cutting`):
The word cap on each authored field. `shared/prose_budget.py` holds the caps, and `shared/prose-budget.md` explains them.
_Avoid_: length limit, style guide (ste-writing is the style rule, and the budget bounds the total length that STE does not)

A field that retells what the ADR, the plan, or the diff already holds hides the high-level view. `build_index.py` warns on a design over a cap. `verify_bundle.py` fails the bundle (`prose.budget`).
