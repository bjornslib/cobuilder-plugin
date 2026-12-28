# Epic Technical Solution Design: E2 — The portfolio rolls up tracker and merged pull request evidence

Feature: portfolio-status
Epic ID: E2

## Scope and Intent

E2 builds the fold of ADR-0055 and every way to reach it: the command line, the two evidence commands, the index entity, and the two session procedures. It holds ten slices, in the order 4 to 13. The fold is pure. It takes its inputs as values, and it reads no file, no git, and no GitHub. A thin layer reads the inputs and calls the fold.

The rules that RED pins come from ADR-0055 section 3. A slice reads one of seven states. An epic reads its state from its slices. A State cell sets no count. No code reads the text of a pull request or the subject of a commit.

Inside the boundary: the new files of `shared/` named below, `shared/build_index.py`, the two procedure files, and `.cobuilder/.gitignore`. Outside the boundary: `tracker.py` operations, every adapter, the tracker contract tests, and the viewer. The one exception is slice 11, which checks each viewer reader of `joins.epic_status` against the fold words. Slice 4 is the tracer bullet.

## Files Touched

| Path | Slices | New |
|---|---|---|
| `shared/portfolio.py` | 4, 5 | yes |
| `shared/portfolio_membership.py` | 5 | yes |
| `shared/member_plan.py` | 4 | yes |
| `shared/slice_state_rule.py` | 4, 6, 7 | yes |
| `shared/epic_state_rule.py` | 4, 6 | yes |
| `shared/merged_pull_request_evidence.py` | 6 | yes |
| `shared/integration_evidence.py` | 7 | yes |
| `shared/table_drift.py` | 8 | yes |
| `shared/portfolio_rollup.py` | 4, 9 | yes |
| `shared/portfolio_fold.py` | 4 to 11 | yes |
| `shared/portfolio_report_text.py` | 4, 9, 10 | yes |
| `shared/portfolio_report.py` | 4, 6, 7 | yes |
| `shared/build_index.py` | 11 | no |
| `.cobuilder/.gitignore` | 6 | no |
| `shared/pull-request-refresh.md` | 12 | no |
| `shared/portfolio-report.md` | 13, 15 | yes |
| `tests/_portfolio_corpus.py`, `tests/_portfolio_git_support.py` | 4, 7 | yes |
| `tests/test_portfolio_report_counts.py` | 4 | yes |
| `tests/test_portfolio_declaration.py` | 5 | yes |
| `tests/test_portfolio_report_merged_pull_requests.py` | 6 | yes |
| `tests/test_portfolio_integration_evidence.py` | 7 | yes |
| `tests/test_portfolio_table_drift.py` | 8 | yes |
| `tests/test_portfolio_report_rollup.py` | 9 | yes |
| `tests/test_portfolio_report_degraded.py` | 10 | yes |
| `tests/test_build_index_portfolio.py`, `tests/test_portfolio_epic_state_words.py` | 11 | yes |
| `tests/test_build_index_design_tracker.py` | 11 | no, one assert |
| `tests/test_portfolio_doc_references.py` | 12, 13 | yes |
| `tests/fixtures/portfolio/` | 4 to 11 | yes |
| `src/shell/board/status.ts` (`PLANNED_EPIC`, `DONE_EPIC`), `src/data/works/scope.ts`, `src/data/joins/answers.ts`, `src/shell/model/lists.ts`, `src/shell/drawer/DrawerBody.tsx`, `src/shell/drawer/detailPane.tsx`, `src/components/work/DesignCard.tsx`, and each other reader that RED finds | 11 | no |
| `src/shell/board/programEpicStateWords.test.ts` | 11 | yes |
| `plugins/artifact/viewer/index.html` | 11 | no |

A path that starts with `src/` sits under `plugins/artifact/viewer/`.

Each file stays under about 200 lines, and each function under about 50 lines with 5 parameters or fewer. `uv run shared/habit_smells.py` checks it. The report script has the PEP 723 header with `pyyaml>=6,<7`, as `tracker.py` has.

## Types & Signatures

The signatures of the modules are in `03-program-design.md`. This section fixes the contracts that RED pins.

### The fold inputs

```python
@dataclass(frozen=True)
class TrackerFacts:
    state: Literal["ok", "unreadable", "none"]
    reason: str | None
    slices: Mapping[str, SliceRecordFacts]     # key <program>/<n>
    epics: Mapping[str, str]                   # epic id to lifecycle
    program_stage: Mapping[str, str | None]
    tracks: Mapping[int, tuple[str, ...]]      # pull request number to epic ids, from tracker records
    epic_branches: Mapping[str, str]           # epic id to branch, from the tracker or goal.json
@dataclass(frozen=True)
class FoldInputs:
    portfolio: Portfolio
    plans: Mapping[str, MemberPlan]
    tracker: TrackerFacts
    pull_requests: PullRequestEvidence | None
    integration: IntegrationEvidence | None
    hours: Mapping[str, dict]
    today: str

def fold_portfolio(inputs: FoldInputs) -> dict: ...
```

`reader.snapshot` gives the tracker facts. A slice whose id the tracker lacks has no `SliceRecordFacts`. An `unreadable` tracker gives empty maps. `none` means no adapter, or only the files adapter. Then the State cells carry no evidence, and the fold reads no lifecycle from them.

### The seven slice states, in rule order

| Order | State | Holds when |
|---|---|---|
| 1 | `cut` | The program stage is `superseded`, or the record closed with the outcome `skipped`. |
| 2 | `in progress` | The record is `in_progress`, or it closed with the outcome `escalated`. The second kind adds the mark `escalated`. |
| 3 | `merged` | The record is closed, every slice of its epic that is not cut is closed, and a merged pull request matches the epic. |
| 4 | `integrated` | The slice number matches a ref in the integration evidence, and rule 3 does not hold. With a readable tracker the record must also be closed. |
| 5 | `validated` | The record is closed, and rules 3 and 4 do not hold. |
| 6 | `planned` | The record is open. |
| 7 | `unknown` | No record exists, or the tracker is unreadable, and no integration evidence names the slice. |

The evidence label of a slice is one of `tracker`, `tracker and merged pull request`, `merged pull request`, `integration branch`, or `none`.

### The seven epic rules, in order

1. No slice that is not cut, and a cut slice: `cut`.
2. Every slice that is not cut is `merged`: `merged`.
3. Every slice that is not cut is `integrated` or `merged`: `integrated`.
4. Every slice that is not cut is `validated`, `integrated`, or `merged`: `validated`.
5. Any slice is `in progress`, `validated`, `integrated`, or `merged`: `in progress`.
6. Any slice is `unknown`: `unknown`.
7. Otherwise: `planned`.

An epic that the tracker holds as closed, with a slice that is not merged or cut, carries `closed early`. An epic with no slice records reads its own lifecycle and the pull request evidence, and it reads `unknown` when the files adapter is the only source. With an unreadable or absent tracker, an epic that a merged pull request matches reads `merged by pull request`.

### The evidence file

```json
{ "fetched": "2026-12-14", "limit": 500,
  "pull_requests": [ { "number": 6, "headRefName": "design/paca-pov-programs/e2", "mergedAt": "2026-12-10" } ],
  "integration": { "branch": "claude/sn-pov-build", "tip": "<commit>", "fetched": "2026-12-14",
                   "merge_commits": 41, "merged_refs": ["claude/sn-w3-n29", "origin/claude/sn-w3-n30"] } }
```

Each command rewrites only its own section and keeps the other. The pull request match runs in this order: the `tracks` list of a tracker record, a head branch that equals the epic branch, a head branch `design/<program>/<epic slug>`. The fold never sees a title or a body, because the file holds neither.

The ref match allows one leading remote segment, as in `origin/`. It reads `{n}` of the pattern as an integer, so `n07` and `n7` both match 7.

## Slice Decomposition

| Slice | Name | Depends on | Ends at |
|---|---|---|---|
| 4 | The report counts each epic and slice once from the tracker | none | Command output |
| 5 | An invalid portfolio file exits 4 with its reason | 4 | Exit code and reason |
| 6 | A merged pull request reads merged only for a whole closed epic | 4 | Command output and evidence file |
| 7 | A slice branch in the integration branch reads integrated | 4, 6 | Command output and evidence file |
| 8 | Table drift shows as a line and changes no count | 4, 7 | Command output |
| 9 | The report rolls up score and hours | 4 | Command output |
| 10 | With no tracker database, the report labels every figure | 4, 6, 7, 8 | Command output |
| 11 | The index holds the portfolio and one epic state | 4 to 10 | Written index and the program board |
| 12 | The pull request refresh closes an epic only when every slice is closed | none | Blind transcript |
| 13 | A session answers what the status of the portfolio is | 4, 6, 7, 10, 11 | Blind transcript |

Slice 4 builds the loader, the plan reader, rules 1, 2, 5, 6, and 7 of the slice states (cut, in progress, validated, planned, unknown), the epic rules without the merged and integrated words, and the headline. Slices 6 and 7 add rule 3 and rule 4 to the same function. Each added rule changes no earlier test.

## Test Plan

All tests run with `uv run pytest tests -q`. They build repos in `tmp_path` through `tests/_portfolio_corpus.py`. A fake tracker corpus has the shape of `tests/_epic_corpus.py`. An unreadable tracker is a shell shim that exits 1, named in `tracker.yaml` through the key `bd`. No test sets a `bd` shim on the PATH.

- Slice 4, `tests/test_portfolio_report_counts.py`. Two members and one portfolio. The counts for a fixed corpus equal a literal table in the test. A `counts_as` epic shows once. A left member shows under Left with no count. A program with the stage `superseded` shows every slice as cut and leaves the total. The `--json` output holds the keys that slice 4 fills. The full key-set check of `contracts.md` waits for slice 11, because slices 6 to 9 build `score`, `hours`, `drift`, and `unmatched_pull_requests`.
- Slice 5, `tests/test_portfolio_declaration.py`. One test for each of the four errors, as a process run that expects exit 4 and the reason on stderr. A program in two portfolios makes both invalid. An unknown member gives a warning and no count. `read_portfolio_files` returns a reason and raises nothing.
- Slice 6, `tests/test_portfolio_report_merged_pull_requests.py`. Cases: `tracks` match, branch match, `design/<program>/<slug>` match, and no match. A merged pull request on an epic with an open slice gives validated slices and `partial merge`. The same pull request on a closed epic gives merged slices. A list of 500 gives a warning. A missing file gives no merge and a warning. The input JSON has no body, and a test shows that the fold reads only the three keys.
- Slice 7, `tests/test_portfolio_integration_evidence.py`. It builds a git repo with `claude/sn-pov-build`, merges `claude/sn-w3-n29` with the subject `Merge claude/sn-w3-n29 (N29 attempt 10)`, and runs the `integration` command. Expected: `merged_refs` holds the branch, the fold reads slice 29 as integrated, and a changed subject changes nothing. A deleted ref gives validated. `origin/` drops. `n07` matches 7. A shallow clone warns. The report prints the merge count beside the matched count. A tracker record that is open with an integrated branch keeps its state and adds one drift line.
- Slice 8, `tests/test_portfolio_table_drift.py`. The cell `planned` on a closed slice gives one drift line with `tracker.py regenerate-status-files <program> --plans-dir docs/plans`. The counts equal the counts with the cell removed, for the fake adapter, the files adapter, and no adapter.
- Slice 9, `tests/test_portfolio_report_rollup.py`. Mean, lowest, and the slice that holds the lowest. The unscored and escalated counts. Hours stay two figures. A slice with no report reads unknown hours.
- Slice 10, `tests/test_portfolio_report_degraded.py`. With the failing shim: exit 0, the header, the repair steps, every slice unknown except an integration slice, and `merged by pull request` for a tracked epic. The "table says" column carries no count.
- Slice 11, `tests/test_build_index_portfolio.py` and `tests/test_portfolio_epic_state_words.py`. The full key set of `contracts.md`, `status: "invalid"`, and the warning. `joins.epic_status` holds the fold state for each counted epic, and an epic outside every portfolio keeps its old word. The word list equals the list in `contracts.md`. In the viewer, `programEpicStateWords.test.ts` maps each word to one of the three program board columns, and each reader of `joins.epic_status` reads the fold words. A browser check on the built viewer opens the program board and an epic page of a counted epic. A repo with no portfolio file builds the same index. The golden tests pass.
- Slices 12 and 13, `tests/test_portfolio_doc_references.py`, and one blind pass for each file, scored against `.cobuilder/rubrics/portfolio-status/slice-12.md` and `slice-13.md`. The test reads each `tracker.py` operation and each subcommand that the two files name, and asserts that each exists. It asserts no wording.

Guards that must stay green: `tests/test_build_index_port.py`, `tests/test_build_builds_view_port.py`, `tests/test_verify_gate_port.py`, `tests/test_epic_status_words.py`, `tests/test_tracker_docs.py`, `tests/test_tracker_usage_doc.py`, and `tests/test_habit_smells.py`.

## Risks & Open Questions

- **Slice ids.** `plan_records.py` names a slice `<program>/<n>`. A beads record may use another cb id. Slice 4 starts with a test of the id match against `tests/fixtures/tracker/beads`. If the id differs, `member_plan.py` maps it before the fold runs.
- **The fold lifecycle of the files adapter.** The fold must not read a State cell as a lifecycle. `reader.snapshot` with the files adapter returns lifecycle values that come from State cells. The fold reads the tracker as `none` in that case. A test pins it, with the files adapter as the only source.
- **A repo with a database that was never created.** Every slice reads unknown. The report names the repair and does not guess. Slice 10 pins the repair text only through its reference to a named section.
- **Epic words that the board does not know.** Slice 11 emits eight words and maps each on the three program board columns. Slice 17 maps each on the five columns of the scoped board. The list test in Python and the list test in the viewer read one source, `contracts.md`, by hand. A change to one needs a change to both.
- **The index schema step.** ADR-0055 section 7 names a schema step to 1.7. The index has no migration ladder. Slice 11 bumps the constant and adds no step, unless `migrate_bundle.py` fails a test without one.
- **Hours for a design with no plan folder.** `slice_hours.collect` reads `docs/plans/<slug>/slice-reports`. A member that is a design only has none, so its line reads unknown.
- **The refresh amendment changes a shared procedure.** Slice 12 changes behaviour that design mode and implement mode also run. The blind pass checks the new step, and a second pass checks that the unchanged steps 1 to 4 still hold.
- **The three unknowns of `intent.json`** that touch this epic: the real branch names of AWAMS, whether the team deletes a slice branch after its merge, and whether the five programs share a slice number. The first run on the real repo answers them. The clash warning shows the third.
