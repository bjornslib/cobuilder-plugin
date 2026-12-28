# Program Design: Review findings feedback

Sources: ADR-0051 and `contracts.md` of the design. Each name below is a
decision of this gate. Where it differs from `contracts.md`, the
Least confident decisions section says so.

## Files

Every new file has 200 lines or fewer. Each function has 50 lines or fewer,
a complexity of 10 or less, and 5 parameters or fewer. Every Python file
imports the standard library only.

| File | Change | Slice |
|---|---|---|
| `shared/review_findings.py` | New. The thin CLI. It parses arguments and calls the package | 1, 3, 4, 7 |
| `shared/review_findings_lib/__init__.py` | New. Empty | 1 |
| `shared/review_findings_lib/keys.py` | New. The review key and the `#n` suffix | 1 |
| `shared/review_findings_lib/gitfiles.py` | New. The commit, the blob hash, and the source line of a path | 1 |
| `shared/review_findings_lib/sources.py` | New. Turns a habit record and a structure record into flat findings | 1, 3 |
| `shared/review_findings_lib/join.py` | New. Keys the flat findings and builds the record | 1 |
| `shared/review_findings_lib/judgments.py` | New. Reads judgment files and applies each one by key | 2 |
| `shared/review_findings_lib/scan.py` | New. Runs `habit-sensors --all` and builds the full-tree habit record | 3 |
| `shared/review_findings_lib/render.py` | New. The finding type blocks and the marker pair | 4 |
| `shared/review_findings_lib/rows.py` | New. The HTML of one finding row, with its marks | 4 |
| `shared/review_findings_lib/page.css` | New. The styles of the blocks, inlined by `render` | 4 |
| `shared/review_findings_lib/page.js` | New. The page script, inlined by `render` | 5 |
| `shared/review_findings_lib/gate.py` | New. The marks gate | 7 |
| `plugins/architect/skills/architecture/SKILL.md` | Steps 11 and 12 run the commands. The technical report uses the blocks | 6, 8 |
| `plugins/architect/skills/architecture/references/reports/architecture-review-TECHNICAL-TEMPLATE.html` | One "Findings by type" section with the marker pair | 6 |
| `plugins/architect/skills/architecture/references/structure-review.md` | "Propose a backlog design" reads only checked `fix` marks | 8 |
| `tests/_review_findings_support.py` | New. A temporary git repo and record builders | 1 |
| `tests/test_review_findings_keys.py` | New | 1 |
| `tests/test_review_findings_join.py` | New | 1 |
| `tests/test_review_findings_judgments.py` | New | 2 |
| `tests/test_review_findings_scan.py` | New | 3 |
| `tests/test_review_findings_render.py` | New | 4 |
| `tests/test_review_findings_page.py` | New. Runs `node` when it is on PATH | 5 |
| `tests/test_review_findings_refs.py` | New. Reference tests for the skill files and the template | 6, 8 |
| `tests/test_review_findings_gate.py` | New | 7 |
| `tests/test_review_findings_score.py` | New | 7 |

`shared/habit_smells.py`, `shared/structure_evidence.py`, and
`shared/verify_bundle.py` do not change.

## Types & signatures

```python
# shared/review_findings_lib/keys.py
HASH_CHARS = 12
def line_hash(text: str) -> str                      # first 12 hex of sha256(text.strip())
def habit_key(kind: str, path: str, anchor: str) -> str   # "<kind>|<path>|<anchor>"
def suffix_equal(keys: list[str]) -> list[str]       # in line order: k, k#2, k#3
def structure_key(finding: dict) -> str              # finding["key"], unchanged

# shared/review_findings_lib/gitfiles.py
class GitError(Exception): ...
def head_commit(root: Path) -> str
def resolve_path(root: Path, commit: str, path: str) -> str | None   # strips ":<lang>", tries "plugins/<path>"
def blob_sha(root: Path, commit: str, path: str) -> str | None       # git rev-parse <commit>:<path>
def source_line(root: Path, commit: str, path: str, line: int) -> str | None

# shared/review_findings_lib/sources.py
class SourceError(Exception): ...                    # available or run_complete is false
def habit_findings(record: dict) -> list[dict]       # [{"type", "family": "habit", "raw"}]
def structure_findings(record: dict) -> list[dict]   # type "structure:<signal>", raw = the finding

# shared/review_findings_lib/join.py
def key_findings(root: Path, commit: str, flat: list[dict]) -> list[dict]   # adds key, file_sha
def build_record(root: Path, habit: dict, structure: dict, names: dict[str, str]) -> dict

# shared/review_findings_lib/judgments.py
JUDGMENT_VALUES = ("debt", "accepted", "false")
UNJUDGED = "unjudged"
class JudgmentError(Exception): ...                  # a bad value, or two judgments for one key
def entry_key(root: Path, commit: str, entry: dict) -> str   # "key", else from "type" and "raw"
def apply_judgments(record: dict, files: list[dict], root: Path) -> list[str]   # the unmatched keys

# shared/review_findings_lib/scan.py
TOOL = "habit-sensors"
def scan_all(root: Path) -> dict                     # the full-tree habit record

# shared/review_findings_lib/render.py
EXAMPLES = 3
BEGIN = "<!-- review-findings:begin -->"
END = "<!-- review-findings:end -->"
class RenderError(Exception): ...                    # the marker pair count is not one
def examples(findings: list[dict]) -> list[dict]
def block(kind: str, findings: list[dict]) -> str
def fragment(record: dict) -> str                    # the blocks, page.css, page.js, Copy, text box
def render_into(report: str, record: dict) -> str

# shared/review_findings_lib/rows.py
RECOMMENDED_MARK = {"debt": "fix", "false": "drop", "accepted": "drop", "unjudged": "undecided"}
def row(finding: dict, name: str) -> str             # one row with data-key, data-judgment, data-recommended, data-file-sha; the recommended mark is checked

# shared/review_findings_lib/gate.py
MARK_VALUES = ("fix", "drop", "undecided")
class GateFailure(Exception): ...
def reject_duplicates(pairs: list[tuple[str, object]]) -> dict   # the object_pairs_hook
def load_marks(text: str) -> dict
@dataclass(frozen=True)
class GateResult:
    ok: bool
    applied: int
    stale: list[str]
    warnings: list[str]
def check(record: dict, marks: dict) -> GateResult
def apply_marks(record: dict, marks: dict, result: GateResult, source: dict) -> dict

# shared/review_findings.py
def main(argv: list[str] | None = None) -> int       # 0 ok, 1 named failure, 2 usage error
```

```js
// shared/review_findings_lib/page.js
function buildMarks(rows, record, recordCommit)      // -> the marks file object
function readRows(root)                              // -> [{key, fileSha, mark}] from the radio groups
function copyText(text, clipboard, box)              // -> Promise<"clipboard" | "box">
if (typeof module !== "undefined") module.exports = { buildMarks, copyText };
```

The CLI arguments:

```
review_findings.py scan  --repo <dir> --out <habit-scan-all.json>
review_findings.py join  --repo <dir> --habit <file> --structure <file> [--judgments <file> ...] --out <review-findings.json>
review_findings.py render --record <review-findings.json> --into <technical report>
review_findings.py gate  --record <review-findings.json> --marks <review-marks-date.json>
```

`scan` writes its record in each case. It exits 0 when `available` and
`run_complete` are both true. It exits 1 when either is false, and it prints
the reason on stderr. A missing tool, a non-zero exit of the tool, an output
that is not a JSON array, and an `incomplete-run` group each give exit 1.

## Call stack

```
review_findings.main(["join", ...])
  sources.habit_findings(habit record)        # raises SourceError on an incomplete record
  sources.structure_findings(structure record)
  join.build_record
    gitfiles.head_commit, or the commit of the structure record
    join.key_findings
      gitfiles.resolve_path -> gitfiles.source_line -> keys.line_hash -> keys.habit_key
      keys.suffix_equal                       # per (type, path, hash), in line order
      gitfiles.blob_sha                       # file_sha
  judgments.apply_judgments                   # when --judgments is given
    judgments.entry_key -> keys.*             # the old shape has no key
  write review-findings.json, print a JSON summary

review_findings.main(["render", ...])
  render.render_into(report text, record)
    render.fragment -> render.block per type -> render.examples, rows.row
    read page.css and page.js beside render.py, inline both
  write the report

page (browser)
  Copy -> readRows(root) -> buildMarks -> copyText(clipboard, box)

review_findings.main(["gate", ...])
  gate.load_marks -> json.loads(object_pairs_hook=gate.reject_duplicates)
  gate.check(record, marks)                   # GateFailure: exit 1, record unchanged
  gate.apply_marks                            # each finding gets its effective mark
  write the record, print the GateResult as JSON
```

## Test plan

Tests check effects, parsed structure, and references. No test asserts a
phrase of prose. Tests that need `habit-sensors` stub it on PATH, as
`tests/test_habit_smells.py` does. Tests that need git build a temporary
repo with real commits. The node test carries
`pytest.mark.skipif(shutil.which("node") is None)`, as
`tests/test_options_report.py` does. Node 22 is on PATH in this container.

| Test file | Cases |
|---|---|
| `test_review_findings_keys.py` | Two findings with the same message get different keys. An edited source line gives a new key. Three equal findings get `k`, `k#2`, `k#3` in line order. A structure key stays the same |
| `test_review_findings_join.py` | Each raw finding appears once. Each key is unique. Each `mark` is null, and each judgment value is `unjudged`. Two joins of one commit, with the input in a different order, give the same keys and `file_sha` values. An incomplete habit record exits 1 and writes no record |
| `test_review_findings_judgments.py` | The 2026-11-30 shape joins by key, and `judgment.judgment` becomes `judgment.value`. `id` is not read. A value outside the allowed values exits 1. Two judgments for one key exit 1. An unmatched judgment is listed, not applied |
| `test_review_findings_scan.py` | `scan` passes `--all` to the stub. The record holds every group and all six keys, with `available_reason` null. An `incomplete-run` group sets `run_complete` false and exits 1. A missing tool gives `available: false`, a reason, and exit 1. A tool that exits non-zero gives `available: false` and exit 1. Each exit 1 still writes the record. `join` reads the record |
| `test_review_findings_render.py` | `html.parser` finds one `section[data-type]` for each type, with `data-family` and `data-count`. Three rows sit outside the closed `<details>`, and the `<details>` holds `data-count` rows. Each `data-key` is a key of the record. Each radio group has the recommended mark of its judgment checked, and `data-recommended` holds it: `debt` gives `fix`, `false` and `accepted` give `drop`, and `unjudged` gives `undecided`. No `src` or `href` names another file. A second render replaces the first. A report with no marker pair, or two, exits 1 |
| `test_review_findings_page.py` | `node --check` passes on `page.js`. `buildMarks` lists only `fix` and `drop` rows, each with its `file_sha`, and the `record_commit` of the page. A row whose preselected mark the person did not change still gives an entry. `copyText` uses the box when the clipboard rejects |
| `test_review_findings_gate.py` | Each case of the gate table in `contracts.md`. A failure leaves the record bytes the same. An `undecided` entry never gives `fix`. A finding with no entry stays `undecided`. With `node` on PATH, `buildMarks` sets three marks on rendered rows, and `gate` applies all three |
| `test_review_findings_score.py` | `compute_scores.py` gives the same output before and after a gate writes marks. No score script names the record, the marks file, a judgment, or a mark |
| `test_review_findings_refs.py` | Each command that the skill files name exists in the CLI parser. Each record file that they name is a file that a command writes. The template holds the marker pair exactly once |

Slices 6 and 8 also need a blind pass with a kept transcript, because they
edit prose that steers an agent.

## Least confident decisions

Each item has one default. Answer yes to keep the default, or no to reopen
it.

1. **The source of the full-tree scan (ADR-0051, open).** `habit_smells.py
   --branch` gives zero findings on the default branch. Default: a new
   `scan` command runs `habit-sensors --all` and writes `habit-scan-all.json`.
   `join` reads that file as its habit source. Step 11 still runs
   `habit_smells.py --branch` for the `habit.smells` key. The other option,
   `habit_smells.py --branch <root commit>`, needs no code, but no test shows
   that it equals `--all`.
2. **Whether habit-sensors gives the same findings on two runs (ADR-0051,
   open).** Default: the join test proves key stability for one input in two
   orders. This build does not prove that two real runs match. A later
   design can add a check that compares two records of one commit.
3. **Where the blocks go in the technical report.** Default: one new
   "Findings by type" section after the Structure section, between one
   marker pair. The `## Mechanical smells` and `## Structure` sections stay,
   with their counts, classes, folder rows, and failure states. Maintenance
   mode still reads the previous Mechanical smells section.
4. **How the blocks reach the report.** The page holds about 1,000 rows, so
   the agent cannot paste the fragment by hand. Default: `render --into`
   replaces the text between the marker pair. `contracts.md` names only an
   HTML fragment.
5. **The key of a habit finding with no source line.** Default: an
   `oversized-file` finding uses `-` as its anchor. A finding whose line does
   not resolve uses `L<line>`.
6. **The key and `file_sha` of a `duplicated-code` finding.** One finding is
   one cluster with two or more locations. Default: the path is the first
   location in sorted order. The hash covers the start lines of all
   locations. `file_sha` is the first 40 hex of the SHA-256 of the sorted
   blob hashes of the members.
7. **jscpd paths.** A location can read `architect/skills/...:markdown`.
   Default: strip a final `:<word>`, then try the path, then
   `plugins/<path>`. A path that does not resolve gets `file_sha` null and
   the `L<line>` anchor.
8. **The commit of the record.** Default: the `commit` of
   `structure-findings.json`, or `HEAD` when that value is null.
9. **The choice of three examples.** Default: order by judgment (`debt`,
   `accepted`, `false`, `unjudged`), then by confidence, then by key. Take
   one finding for each path first, then fill from the rest.
10. **The exit codes.** Default: 0 for a pass with or without a warning, 1 for
    a named failure, 2 for a usage error. This matches
    `structure_evidence.py` for usage errors.
11. **A judgment with a `file_sha`.** Default: `join` applies a judgment by key
    only. Reuse of a saved judgment for the same key and file hash is a later
    design (ADR-0051, enables).
12. **A note field on each row.** Default: the page has no note input. A
    person can add `note` to the pasted file by hand, and the gate accepts it.
