# Program Design: Portfolio status

Grounded in ADR-0055, `contracts.md`, `intent.json`, and the code that the design reads: `shared/build_index.py`, `shared/tracker.py`, `shared/tracker_port/`, `shared/pull-request-refresh.md`, `shared/gate_status.py`, `shared/slice_table.py`, `shared/slice_hours.py`, and `plugins/artifact/viewer/src/`. No code of this feature exists. Each name below is a prediction that RED and GREEN may refine inside the same shape.

Memory: no `consult` tool was listed, so project memory was not asked. This file holds no recalled test rule. The test rules below come from `CLAUDE.md`.

## Files

Python files sit in `shared/`, which is flat and holds no package. Each name is a term of `DDD-VOCABULARY.md`, and each file stays under about 200 lines (habit-smell limit). Viewer files follow the folder style of `src/shell/board/`.

### Python, in `shared/`

| File | New | Rationale | Slice |
|---|---|---|---|
| `tracker_port/beads_lookup.py` | no | `doctor_details` returns `store: unreadable` and `store_reason` when `bd` fails, and `store: ok` otherwise. `cli_operations.py` stays as it is, because the fake and files results keep the keys `adapter` and `capabilities` only. No port method and no contract test changes. A missing `store` key reads as ok | 1 |
| `tracker-usage.md`, `tracker-adapter-beads.md` | no | Name the two keys, and name the repair with the consent question | 1 |
| `build_index.py` | no | A design with no stage in an unreadable tracker gets `stage: null` and `stage_source: "unread"`. Adds `collect_portfolios`, the entity kind, `joins.epic_status`, and `INDEX_SCHEMA_VERSION` 1.7 | 2, 11 |
| `verify_bundle.py` | no | `check_design_stages` accepts an unread design and names it | 2 |
| `portfolio.py` | yes | Reads and checks one portfolio file. A bad file gives a reason, never a raise | 4, 5 |
| `portfolio_membership.py` | yes | Checks the rules across files: a program in two portfolios, and a `counts_as` that names no epic | 5 |
| `member_plan.py` | yes | The structure of one member: ids, titles, order, and the State cell word. It drops the State cell lifecycle | 4 |
| `slice_state_rule.py` | yes | The seven slice states, in rule order | 4, 6, 7 |
| `epic_state_rule.py` | yes | The seven epic rules and the marks `closed early` and `partial merge` | 4, 6 |
| `merged_pull_request_evidence.py` | yes | Reads and writes the `pull_requests` section. Matches a pull request to an epic | 6 |
| `integration_evidence.py` | yes | Runs local git, writes the `integration` section, and matches a ref to a slice | 7 |
| `table_drift.py` | yes | Compares a State cell word with the derived state, and names the repair | 8 |
| `portfolio_rollup.py` | yes | The totals, the score line, and the hours line | 4, 9 |
| `portfolio_fold.py` | yes | `fold_portfolio` builds the entity. `collect_portfolios` serves the index build | 4 to 11 |
| `portfolio_report_text.py` | yes | Prints the entity as the text report, with the evidence header and the repair steps | 4, 10 |
| `portfolio_report.py` | yes | The command line: `<name>`, `evidence`, and `integration`. PEP 723 header with `pyyaml` | 4, 6, 7 |
| `portfolio-report.md` | yes | The session procedure, in the form of `pull-request-refresh.md`. Slice 15 adds the step that gives the viewer link | 13, 15 |
| `pull-request-refresh.md` | no | Step 5 closes an epic only when every slice reads closed or skipped | 12 |
| `.cobuilder/.gitignore` | no | Names `merged-pull-requests.json` | 6 |

### Python tests and fixtures, in `tests/`

| File | New | Slice |
|---|---|---|
| `test_tracker_doctor_store.py`, `test_tracker_doctor_store_real.py` (marker `slow`) | yes | 1 |
| `test_tracker_beads_foreign_doctor.py` | no, the key set of the beads case gains `store` | 1 |
| `test_build_index_unreadable_tracker.py`, `test_verify_bundle_unread_stage.py` | yes | 2 |
| `_portfolio_corpus.py` (builder, not a test module) | yes | 4 to 20 |
| `test_portfolio_report_counts.py` | yes | 4 |
| `test_portfolio_declaration.py` | yes | 5 |
| `test_portfolio_report_merged_pull_requests.py` | yes | 6 |
| `_portfolio_git_support.py`, `test_portfolio_integration_evidence.py` | yes | 7 |
| `test_portfolio_table_drift.py` | yes | 8 |
| `test_portfolio_report_rollup.py` | yes | 9 |
| `test_portfolio_report_degraded.py` | yes | 10 |
| `test_build_index_portfolio.py`, `test_portfolio_epic_state_words.py` | yes | 11 |
| `test_build_index_design_tracker.py` | no, one assert changes from `"1.6"` to `"1.7"` | 11 |
| `test_portfolio_doc_references.py` | yes | 12, 13 |
| `test_portfolio_awams_chain.py` | yes | 20 |

The fixtures sit in `tests/fixtures/portfolio/`, one folder for each case, shaped as `tests/fixtures/tracker/stage/` is. The git fixtures build in `tmp_path` through `_portfolio_git_support.py`, as `init_git_repo` does in `_tracker_port_support.py`.

### Viewer, in `plugins/artifact/viewer/src/`

| File | New | Slice |
|---|---|---|
| `data/types/core.ts` | no | `DesignEntity.stage` becomes `DesignStage \| string \| null` | 3 |
| `data/types/joins.ts` | no | `DesignTracker.stage_source` gains `"unread"`. `Entities.portfolio` is optional | 3, 14 |
| `data/types/portfolio.ts` | yes | The entity types | 14 |
| `data/portfolio.ts` | yes | `portfolioRowsOf`, the one reader of the entity | 14 |
| `shell/workDeck.ts` | no | `laneOf` takes a null stage. `unreadDesigns` lists the designs with no stage | 3 |
| `shell/drawer/deckLanes.tsx`, `shell/drawer/deckView.ts` | no | One card above the lanes | 3 |
| `shell/board/programBoard.ts`, `shell/board/unreadStageCard.tsx` | mixed | The same card above the program board columns | 3 |
| `shell/portfolio/address.ts` | yes | `readPortfolioAddress`, `portfolioHash` | 14, 15 |
| `shell/portfolio/portfolioModel.ts` | yes | Pure model of the list and of the page | 14, 15, 16 |
| `shell/portfolio/PortfolioListPage.tsx` | yes | `#/portfolio` | 14 |
| `shell/portfolio/PortfolioPage.tsx`, `memberTable.tsx`, `epicRows.tsx` | yes | `#/portfolio/<name>` | 15 |
| `shell/portfolio/driftList.tsx`, `evidenceHeader.tsx` | yes | Drift lines, warnings, and repair steps | 16 |
| `shell/hooks/route.ts` | no | Reads the portfolio address beside `kanban` | 14 |
| `shell/app/state/core.ts`, `useShellState.ts`, `state/portfolioModel.ts`, `PaneContent.tsx`, `PopulatedShell.tsx`, `travel.ts`, `travelMotion.tsx` | mixed | Carry the portfolio address like `kanban`, render the pages, hide the rail, and set the depth and the layout | 14 |
| `shell/app/topBarProps.ts`, `shell/topBar/props.ts`, `shell/TopBar.tsx`, `shell/topBar/buttons.tsx`, `shell/testSupport/TopBar/renderBar.tsx` | no | One link to `#/portfolio`, gated on the index | 14 |
| `shell/board/address.ts` | no | The level `portfolio`, and the keys `portfolio` and `member` | 17, 19 |
| `shell/board/status.ts` | no | Slice 11 maps each fold word on the three program board columns (`PLANNED_EPIC`, `DONE_EPIC`). Slice 17 adds the five columns of the scoped board | 11, 17 |
| `data/works/scope.ts`, `data/joins/answers.ts`, `shell/model/lists.ts`, `shell/drawer/DrawerBody.tsx`, `shell/drawer/detailPane.tsx`, `components/work/DesignCard.tsx` | no | Readers of `joins.epic_status` that may hold a word map of their own. Slice 11 checks each reader against the fold words and changes each reader that maps a word. RED greps for every other reader of `epic_status` and `epicState` first (intent unknown 4), such as `shell/sections/epicGroup.tsx` | 11 |
| `shell/board/portfolioBoard.ts` | yes | Columns and cards of the scoped board | 17, 18 |
| `shell/board/model.ts`, `shape.ts`, `columns.tsx`, `epicCard.tsx` | no | Route the new level. Draw the member tag and the chips | 17, 18, 19 |
| `shell/board/markChips.tsx`, `evidenceBand.tsx` | yes | Chips and the header line | 19 |
| `data/testSupport/portfolio/awamsEntity.json` | yes | The golden entity that the Python chain test and the viewer test share | 20 |
| `../index.html` | no | The built viewer, committed after each viewer slice | 3, 11, 14 to 20 |
| `plugins/artifact/.claude-plugin/plugin.json`, `plugins/implement/.claude-plugin/plugin.json`, and `.claude-plugin/marketplace.json` | no | Version bump in both places, so installed copies receive the viewer and `shared/` | 20 |

Viewer tests sit beside their file, as `<file>.test.ts` or `<file>.<case>.test.tsx`. The names are in the test plan.

## Types & signatures

No body appears below. A `...` stands for the body.

### Python

```python
# portfolio.py
PORTFOLIO_DIR: Path        # docs/architecture/portfolios
@dataclass(frozen=True)
class Left: date: str; reason: str
@dataclass(frozen=True)
class Member:
    program: str; counts_as: str | None; slice_branch: str | None; left: Left | None
@dataclass(frozen=True)
class Portfolio:
    name: str; title: str; outcome: str
    integration_branch: str | None; members: tuple[Member, ...]
@dataclass(frozen=True)
class PortfolioFile:
    folder: str; portfolio: Portfolio | None; reason: str | None   # reason set when invalid
def read_portfolio_files(repo: Path) -> list[PortfolioFile]: ...
def parse_portfolio(folder: str, data: object) -> Portfolio: ...   # raises PortfolioError

# portfolio_membership.py
def check_membership(
    files: list[PortfolioFile], epics_of: Callable[[str], frozenset[str]]
) -> list[PortfolioFile]: ...   # returns each file, with a reason added where a rule fails

# member_plan.py
@dataclass(frozen=True)
class PlanSlice: id: str; n: int; epic: str; title: str; table_says: str | None
@dataclass(frozen=True)
class PlanEpic: id: str; title: str | None; slices: tuple[PlanSlice, ...]
@dataclass(frozen=True)
class MemberPlan: program: str; epics: tuple[PlanEpic, ...]; warning: str | None
def read_member_plan(repo: Path, program: str) -> MemberPlan | None: ...

# slice_state_rule.py
SLICE_STATES = ("cut", "merged", "integrated", "validated", "in progress", "planned", "unknown")
@dataclass(frozen=True)
class SliceFacts:
    lifecycle: str | None          # open, in_progress, closed, or None when no record exists
    outcome: str | None            # skipped, escalated, or None
    program_cut: bool
    epic_all_closed: bool          # every slice of the epic that is not cut reads closed
    epic_pull_request_merged: bool
    branch_integrated: bool
    tracker: Literal["ok", "unreadable", "none"]
@dataclass(frozen=True)
class SliceReading: state: str; marks: tuple[str, ...]; evidence: str
def read_slice(facts: SliceFacts) -> SliceReading: ...

# epic_state_rule.py
@dataclass(frozen=True)
class EpicReading: state: str; board_state: str; marks: tuple[str, ...]; evidence: str
def read_epic(
    slice_states: Sequence[str], lifecycle: str | None,
    pull_request_merged: bool, tracker: str,
) -> EpicReading: ...

# merged_pull_request_evidence.py
EVIDENCE_PATH: Path            # .cobuilder/merged-pull-requests.json
@dataclass(frozen=True)
class MergedPullRequest: number: int; head_ref: str; merged_at: str
@dataclass(frozen=True)
class PullRequestEvidence:
    fetched: str | None; limit: int; pull_requests: tuple[MergedPullRequest, ...]
def read_pull_request_evidence(path: Path) -> PullRequestEvidence | None: ...
def write_pull_request_section(path: Path, gh_json: str, fetched: str, limit: int = 500) -> list[str]: ...
def epic_of_pull_request(
    pull_request: MergedPullRequest, tracked: Mapping[int, tuple[str, ...]],
    branches: Mapping[str, str], design_epics: Mapping[str, str],
) -> str | None: ...

# integration_evidence.py
@dataclass(frozen=True)
class IntegrationEvidence:
    branch: str; tip: str; fetched: str; merge_commits: int; merged_refs: tuple[str, ...]
def write_integration_section(repo: Path, path: Path, branch: str, fetched: str) -> list[str]: ...
def read_integration_evidence(path: Path) -> IntegrationEvidence | None: ...
def slice_numbers_of(merged_refs: Sequence[str], pattern: str) -> frozenset[int]: ...

# table_drift.py
def table_word(cell: str | None) -> str | None: ...          # done, in progress, planned, cut, or None
def drift_lines(rows: Sequence[dict], program_plans_dir: str) -> list[dict]: ...

# portfolio_rollup.py
def totals(rows: Sequence[dict]) -> dict: ...
def score_line(rows: Sequence[dict], tracker_scores: Mapping[str, float | None]) -> dict: ...
def hours_line(repo: Path, closed_ids: Sequence[str]) -> dict: ...

# portfolio_fold.py
@dataclass(frozen=True)
class FoldInputs:
    portfolio: Portfolio; plans: Mapping[str, MemberPlan]; tracker: TrackerFacts
    pull_requests: PullRequestEvidence | None; integration: IntegrationEvidence | None
    hours: Mapping[str, dict]; today: str
def fold_portfolio(inputs: FoldInputs) -> dict: ...         # pure: the index entity
def collect_portfolios(
    repo: Path, snapshot: reader.TrackerSnapshot, only: str | None = None,
) -> tuple[list[dict], list[str]]: ...                      # entities, warnings

# portfolio_report_text.py
def render_report(entity: dict) -> str: ...

# portfolio_report.py
def main(argv: list[str] | None = None) -> int: ...         # 0 report, 4 invalid portfolio file
```

`build_index.py` changes:

```python
INDEX_SCHEMA_VERSION = "1.7"
def resolve_design_stage(...) -> tuple[str | None, str]: ...   # may return (None, "unread")
def apply_portfolio_epic_states(epic_status: dict[str, str], portfolios: list[dict]) -> None: ...
```

`tracker_port/beads_lookup.py`: `doctor_details()` keeps its signature. The result gains `store` and, for an unreadable store, `store_reason`. Only the beads adapter has a store that can fail, so the fake and files results do not change.

### Viewer, in TypeScript

```ts
// data/types/portfolio.ts
export type SliceState = "cut" | "merged" | "integrated" | "validated" | "in progress" | "planned" | "unknown";
export type EpicWord = SliceState | "merged by pull request";
export type PortfolioMark = "table drift" | "tracker unreadable" | "closed early" | "partial merge" | "integrated" | "escalated";
export interface PortfolioEvidence { tracker: "ok" | "unreadable" | "none"; reason: string | null; merged_pull_requests: string | null }
export interface PortfolioMember { program: string; stage: string | null; stage_source: string; left: { date: string; reason: string } | null; counts_as: string | null; slices: Record<SliceState, number> }
export interface PortfolioSlice { id: string; epic: string; member: string; n: number; title: string; state: SliceState; marks: PortfolioMark[]; evidence: string }
export interface PortfolioEpic { id: string; member: string; state: EpicWord; board_state: string; marks: PortfolioMark[]; evidence: string; slices: Record<SliceState, number> }
export interface PortfolioDrift { id: string; table_says: string; derived: string; repair: string }
export interface PortfolioEntity { id: string; name: string; title: string; outcome: string; status: "ok" | "invalid"; reason?: string; evidence: PortfolioEvidence; members: PortfolioMember[]; slices: PortfolioSlice[]; epics: PortfolioEpic[]; totals: ...; score: ...; hours: ...; drift: PortfolioDrift[]; unmatched_pull_requests: ...; warnings: string[] }

// data/portfolio.ts
export interface PortfolioRows { portfolios: PortfolioEntity[] }
export function portfolioRowsOf(index: RecordIndex): PortfolioRows;

// shell/portfolio/address.ts
export type PortfolioAddress = { kind: "list" } | { kind: "one"; name: string };
export function readPortfolioAddress(hash: string): PortfolioAddress | null;
export function portfolioHash(name?: string): string;

// shell/portfolio/portfolioModel.ts
export function portfolioListModelOf(rows: PortfolioRows): PortfolioListModel;
export function portfolioPageModelOf(rows: PortfolioRows, designIds: ReadonlySet<string>, name: string): PortfolioPageModel | null;   // designIds: the ids of the designs in the index

// shell/board/address.ts
export type BoardLevel = "programs" | "epics" | "orphans" | "portfolio";
export interface BoardAddress { /* existing keys */ portfolio: string | null; member: string | null }

// shell/board/status.ts
export type PortfolioColumnKey = StatusColumnKey | "unknown" | "cut";
export const PORTFOLIO_COLUMNS: readonly StatusColumn[];     // five columns, shape null for the last two
export function portfolioColumnOf(word: string | null | undefined): PortfolioColumnKey;
export function portfolioSliceColumnOf(state: SliceState, marks: readonly PortfolioMark[]): PortfolioColumnKey;

// shell/board/portfolioBoard.ts
export function portfolioColumns(entity: PortfolioEntity, address: BoardAddress, designIds: ReadonlySet<string>): BoardColumn[];   // designIds: a link shows only for a member that is a design
```

`BoardCard` gains one case, `{ kind: "portfolio-epic"; card: PortfolioEpicCardModel }`, and `SliceGroupModel` gains an optional `member`. `AddressNotice` gains `{ kind: "unknown-portfolio"; value: string }` and `{ kind: "invalid-portfolio"; reason: string }`.

## Call stack

### Report from a session

```
portfolio_report.main(["awams-pov"])
  portfolio_fold.collect_portfolios(repo, snapshot, only="awams-pov")   # the reading layer
    portfolio.read_portfolio_files(repo)                # one PortfolioFile for each folder
    portfolio_membership.check_membership(files, epics_of)
    reader.snapshot(repo)                               # an unreadable store gives .error, no raise
    member_plan.read_member_plan(repo, program)         # for each member that is not left
    merged_pull_request_evidence.read_pull_request_evidence(EVIDENCE_PATH)
    integration_evidence.read_integration_evidence(EVIDENCE_PATH)
    slice_hours.collect(repo)
    portfolio_fold.fold_portfolio(inputs)               # the pure fold
      slice_state_rule.read_slice(facts)                # for each counted slice
      epic_state_rule.read_epic(states, lifecycle, merged, tracker)
      table_drift.drift_lines(rows, ...)
      portfolio_rollup.totals / score_line / hours_line
  portfolio_report_text.render_report(entity)
```

### Evidence commands

```
gh pr list ... | portfolio_report.main(["evidence"])
  merged_pull_request_evidence.write_pull_request_section(path, stdin, today)
portfolio_report.main(["integration"])
  integration_evidence.write_integration_section(repo, path, branch, today)
    git for-each-ref --merged <branch> refs/heads refs/remotes
    git rev-list --merges --count <branch>
    git rev-parse --is-shallow-repository
```

### Index build

```
build_index.build_index(repo, bundle_dir)
  reader.snapshot(repo)
  collect_designs(...)                                  # stage may read (None, "unread")
  portfolio_fold.collect_portfolios(repo, snapshot)     # entities["portfolio"], warnings
  resolve_joins(...)
    apply_epic_lifecycle(...)
    apply_portfolio_epic_states(epic_status, entities["portfolio"])
```

### Viewer

```
useHashRoute()                                          # route, kanban, portfolio
  readBoardAddress(hash) | readPortfolioAddress(hash)
useShellState()
  boardRowsOf(index) | portfolioRowsOf(index)           # the data layer, once for each index
  boardModelOf(rows, address) | portfolioPageModelOf(rows, designIds, name)
PaneContent(v)
  KanbanPage | PortfolioListPage | PortfolioPage
```

## Test plan

Every test checks an effect, a structure that code reads, or a reference that must resolve. No test asserts a phrase of prose. The two procedure files (`pull-request-refresh.md`, `portfolio-report.md`) get a blind pass, and the transcript stays in the evidence of the slice.

### Python, run as `uv run pytest tests -q`

| File | Cases |
|---|---|
| `tests/test_tracker_doctor_store.py` | A beads adapter whose `bd` shim exits 1, named by the `bd` key of `.cobuilder/tracker.yaml`, gives `store: unreadable`, a reason, and exit 0. A shim that lists rows gives `store: ok`. The fake and files adapters keep the result `adapter` and `capabilities` only, as `test_tracker_beads_foreign_doctor.py` requires. |
| `tests/test_tracker_doctor_store_real.py` | Marker `slow`. The test needs the real `bd` on the PATH (`/home/bjornschliebitz/.local/bin/bd` exists here), and it skips when `bd` is absent. A temporary folder with `.beads/config.yaml` and no database, and the real `bd`, gives `store: unreadable`. |
| `tests/test_build_index_unreadable_tracker.py` | A failing `bd` still writes `index.json` and exits 0. Each design with no stage reads `stage: null`, `stage_source: "unread"`. One warning names the tracker. A design with a goal stage keeps it. A readable tracker with a design that has no stage still exits 1. |
| `tests/test_verify_bundle_unread_stage.py` | `check_design_stages` returns a result that names an unread design and does not report it as invalid. A stage outside `DESIGN_STAGES` still reports invalid. |
| `tests/test_portfolio_report_counts.py` | One fixture, a fake tracker, and two members. The headline counts `cut`, `in progress`, `validated`, `planned`, and `unknown` once. A `counts_as` epic counts under the delivering member only. A left member counts nothing. A cut program leaves the total and shows beside it. |
| `tests/test_portfolio_declaration.py` | Four invalid files exit 4 with a reason: a bad shape, a name that differs from the folder, a program in two portfolios, and a `counts_as` that names no epic. The two portfolios that share a program are both invalid. An unknown member warns and counts nothing. An invalid file never raises in `read_portfolio_files`. |
| `tests/test_portfolio_report_merged_pull_requests.py` | `evidence` writes the section from `gh` JSON on standard input and keeps the `integration` section. A list as long as the limit warns. A pull request reaches an epic through a `tracks` list, then a head branch that equals the epic branch, then `design/<program>/<epic slug>`. A pull request with a body that holds `Tracks: E1` matches nothing, because the JSON holds no body. An epic with an open slice reads its closed slices `validated` and carries `partial merge`. An unmatched pull request lists. A truncated or missing evidence file warns and reads no merge. |
| `tests/test_portfolio_integration_evidence.py` | On a temporary git repo, a slice branch merged into `claude/sn-pov-build` reads `integrated`. A deleted ref reads `validated`. `origin/claude/sn-w3-n30` matches slice 30. `n07` matches slice 7. A shallow clone warns. A merge subject of any text changes nothing. The report prints the merge count beside the matched count. A tracker slice that is open while its branch is integrated keeps its tracker state and adds a drift line. |
| `tests/test_portfolio_table_drift.py` | A State cell `planned` on a slice that the tracker holds closed gives one drift line with the `regenerate-status-files` repair. Counts equal the counts with the cell removed. The same holds with the fake adapter, the files adapter, and no adapter. |
| `tests/test_portfolio_report_rollup.py` | The mean and the lowest score name the slice. Slices with no score and escalated slices count. Hours show two figures, never added, and read "known for k of m closed slices". A slice with no report counts as unknown, not zero. |
| `tests/test_portfolio_report_degraded.py` | With a failing `bd`: exit 0, the header names the evidence, every slice reads `unknown` except a slice that the integration evidence names, which reads `integrated` with the label `integration branch`. An epic that a merged pull request tracks reads `merged by pull request`. The "table says" column shows the State cell word and carries no count. |
| `tests/test_build_index_portfolio.py` | This is the full key-set check. The entity `portfolio` holds each key of `contracts.md`, as slices 6 to 9 fill them. Slice 4 checks only the keys that it fills. An invalid file gives `status: "invalid"` with a reason and a warning, and the build exits 0. A repo with no portfolio file writes no entity and the golden tests pass. `joins.epic_status` holds the fold state for each counted epic. |
| `tests/test_portfolio_epic_state_words.py` | Lists each epic word that the index can emit, from `contracts.md`. The viewer test reads the same list. |
| `tests/test_portfolio_doc_references.py` | Each `tracker.py` operation and each `portfolio_report.py` subcommand that `portfolio-report.md` and `pull-request-refresh.md` name exists. It reads the operation names from `OPERATIONS`. It asserts no wording. |
| `tests/test_portfolio_awams_chain.py` | Slice 20. See below. |

Existing tests that must stay green: `tests/test_build_index_port.py` and its golden `tests/fixtures/tracker/golden/build_index_entities.json`, `tests/test_build_builds_view_port.py`, `tests/test_verify_gate_port.py`, `tests/test_index_stage_source.py`, `tests/test_epic_status_words.py`, `tests/test_tracker_usage_doc.py`, `tests/test_tracker_docs.py`, `tests/test_migrate_bundle.py`, and `tests/test_index_seal.py`. `tests/test_build_index_design_tracker.py` changes one assertion, from `"1.6"` to `"1.7"`.

### Viewer, run as `cd plugins/artifact/viewer && npm run test`

| File | Cases |
|---|---|
| `src/shell/workDeck.unread.test.ts` | `laneOf(null)` gives null. `unreadDesigns` lists the designs with a null stage. |
| `src/shell/drawer/DeckUnread.test.tsx` | The drawer shows one card above the lanes for an index with unread designs, and none for a normal index. |
| `src/shell/board/UnreadStage.test.tsx` | The program board shows the same card above the columns, and no program card drops out of view. |
| `src/data/portfolio.test.ts` | `portfolioRowsOf` reads the entity. An index with no `entities.portfolio` gives no rows. |
| `src/shell/portfolio/address.test.ts` | `#/portfolio` and `#/portfolio/<name>` read and round trip. Other hashes read null. |
| `src/shell/portfolio/PortfolioList.test.tsx` | The list shows each portfolio. An empty index shows the empty state with its reason. |
| `src/shell/TopBar.portfolio.test.tsx` | The link renders when the index holds a portfolio, and is absent when it holds none. |
| `src/shell/portfolio/PortfolioPage.test.tsx` | The page shows the outcome, the evidence line, and the member table. A left member sits under Left. |
| `src/shell/portfolio/PortfolioRoute.test.tsx` | An epic row writes `#/<program>/build/epics/<epic>`. The state of a row equals `joins.epic_status` for that epic. |
| `src/shell/portfolio/PortfolioDrift.test.tsx` | Drift lines, warnings, an invalid reason, the tracker header, and the repair steps. |
| `src/shell/board/portfolioAddress.test.ts` | The keys `portfolio` and `member` read and write. `program` wins over `portfolio`. An unknown value gives the notice. |
| `src/shell/board/programEpicStateWords.test.ts` | Slice 11. Each epic word that the Python list names maps to one of the three program board columns. A word that the map lacks fails the test. Each reader that slice 11 changes reads the same words. |
| `src/shell/board/portfolioStatus.test.ts` | Slice 17. Each epic word that the Python list names maps to one of the five columns. A word that the map lacks fails the test. |
| `src/shell/board/PortfolioBoard.test.tsx` | Five columns always show. Each epic card carries a member tag. |
| `src/shell/board/PortfolioSlices.test.tsx` | `cards=slices` lists every counted slice, grouped by epic. An escalated slice sits in In progress. |
| `src/shell/board/PortfolioChips.test.tsx` | One chip for each mark, the repair command in the drift chip, the evidence header, and the member filter. |
| `src/shell/portfolio/AwamsChain.test.tsx` | Slice 20. The golden entity draws the page and the board with one state for each epic. |

Run `npm run build` and commit `plugins/artifact/viewer/index.html` after each viewer slice. `tests/test_viewer_build.py` fails otherwise. `tests/test_viewer_tests_preserved.py`, `tests/test_viewer_comments_only.py`, and `tests/test_viewer_habit_clean.py` read the viewer file list. RED checks on a clean checkout whether they pin new files, and records the answer before slice 3.

### Checks that a test cannot make

- Slices 3, 11, and 14 to 20: a browser check through the ChromeDevTools MCP tools, with real pointer input, on the built viewer. A passing component test does not stand in for it.
- Slices 12 and 13: a blind pass over each procedure file. One fresh agent receives the changed file and a realistic task. The transcript scores against the rubric.

### Slice 20, the chain on a fixture shaped like AWAMS

`tests/_portfolio_corpus.py` builds one repo. A test calls it with `tmp_path`, and a person runs it as a script, `uv run tests/_portfolio_corpus.py <folder>`, which writes the repo to the folder that the command names. The browser check needs the script form, because `build_index.py` writes only to `<repo>/.cobuilder-architect/self`, and `tmp_path` goes away after pytest.

The repo holds `.cobuilder/tracker.yaml` with `adapter: beads` and the key `bd` set to a shell shim that exits 1 (no database). No PATH change is needed. It holds three programs with plan tables, State cells that drift, and cut slices. It holds one design that is epic E4 of another member. It holds `portfolio.json` with the integration branch `claude/sn-pov-build` and the slice pattern `claude/sn-w3-n{n}`. It holds a git history where `claude/sn-w3-n29` merges into `claude/sn-pov-build` with the custom subject `Merge claude/sn-w3-n29 (N29 attempt 10)`.

The golden entity must not change between runs. `FoldInputs.today` fixes `today`. `_portfolio_git_support.py` sets `GIT_AUTHOR_DATE` and `GIT_COMMITTER_DATE`, so the commit hashes and the dates repeat. If a value still varies, the compare strips `integration.tip` and every date first.

The chain test pipes a canned `gh` JSON that holds merged pull request 6 on a PACA epic branch. It then runs `evidence`, `integration`, the report, and `build_index.py`, and it compares the entity with `src/data/testSupport/portfolio/awamsEntity.json`.

The browser run uses these steps, in order:

1. Run `uv run tests/_portfolio_corpus.py <folder>`, then `git init` and the merge history in that folder.
2. Run `portfolio_report.py evidence` with the canned JSON on standard input.
3. Run `portfolio_report.py integration`.
4. Run `build_index.py --repo <folder>`.
5. Run `migrate_bundle.py` from the folder, and not from the plugin cache.
6. Run `plugins/artifact/scripts/view_server.py`.
7. Open `#/portfolio`, `#/portfolio/awams-pov`, and `#/board?portfolio=awams-pov`. Click the top bar link, an epic row, and a board card.

## Least confident decisions

1. **The epic state that the plain epic page shows.** `joins.epic_status` is the one seam. ADR-0055 says every surface reads it. RED must find any reader that holds a private map. The design lists this as unknown 4.
2. **A new file for each rule, and a flat `shared/`.** The count is ten new modules in `shared/`. A package would hold them better, but `shared/` has no packages and the plugins vendor it by symlink. The names may merge if two files stay under 60 lines.
3. **Where the card for an unread stage sits.** ADR-0055 says above the stage columns, as the No program card does. The pull request draft says the Work drawer. This design builds one card model and shows it on both surfaces. Bjorn must say if one surface is enough.
4. **The precedence of the board keys.** The code of ADR-0050 lets `program` win over `orphans`. `contracts.md` now reads the same: `program`, then `orphans`, then `portfolio`. This design changes no decided behaviour of the board.
5. **The column for `unknown` and `cut` on the program board.** The program board keeps three columns. A `cut` epic reads Done, as `superseded` does. An `unknown` epic reads In progress, as it does now. The scoped board shows both in their own columns.
6. **The schema step.** ADR-0055 section 7 names a "schema step to 1.7". `INDEX_SCHEMA_VERSION` is one constant in `build_index.py`, and the index has no migration ladder. RED confirms that `migrate_bundle.py` needs no step. Slice 11 adds one only if a test fails without it.
7. **The top bar link gate.** The link renders only when the index holds a portfolio. A repo with none sees no new control. The address still works.
8. **Slice ids across members.** `member_plan.py` reads slice ids as `<program>/<n>`, from `plan_records.py`. A beads adapter may name slices differently. RED proves the match against a beads fixture before the fold relies on it.
9. **`merged` for the first slice of a multi-stage epic.** The rule reads the whole epic closed. The report under-counts merged work until the last slice closes. The design accepts this and shows the `partial merge` mark.
10. **Hours.** `slice_hours.collect` reads reports for the plan folder slug. A member that is a design with no plan folder has no hours. The line says "known for k of m".
