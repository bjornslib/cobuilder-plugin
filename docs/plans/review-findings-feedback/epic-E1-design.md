# Epic Technical Solution Design: E1 - The joined findings record

Feature: review-findings-feedback
Epic ID: E1
Design: `review-findings-feedback`. Decision record: ADR-0051.

## Scope and Intent

The scripts in `shared/` give each finding a review key and join the habit
findings, the structure findings, and the judgments into one record. The
record is `docs/architecture/review/review-findings.json`. It sits beside
`habit-smells.json` and `structure-findings.json`, and it replaces neither.

The epic ends when a test shows that a key survives a second join of one
commit (`done_when` 1). Out of scope: the HTML block, the marks gate, and
any change to `habit_smells.py` or `structure_evidence.py`. No command writes
a judgment. Sub agents write the judgment files, and `join` only copies them.

## Files Touched

- Slice 1: `shared/review_findings.py` (new, the `join` command),
  `shared/review_findings_lib/__init__.py`, `keys.py`, `gitfiles.py`,
  `sources.py`, and `join.py` (all new), `tests/_review_findings_support.py`,
  `tests/test_review_findings_keys.py`, and
  `tests/test_review_findings_join.py` (all new).
- Slice 2: `shared/review_findings_lib/judgments.py` (new),
  `shared/review_findings.py` (the `--judgments` option),
  `tests/test_review_findings_judgments.py` (new).
- Slice 3: `shared/review_findings_lib/scan.py` (new),
  `shared/review_findings_lib/sources.py` (reads the `scope: all` record),
  `shared/review_findings.py` (the `scan` command),
  `tests/test_review_findings_scan.py` (new).

## Types & Signatures

`03-program-design.md` holds the signatures. The key contracts:

- **The flat finding.** `sources.py` gives one dict for each finding:
  `type`, `family`, and `raw`. A habit `raw` uses the shape of the
  2026-11-30 file: `file`, `line`, `message`, `source`, and `lines` when the
  tool gives it. A `duplicated-code` group is one finding, with `lines`,
  `tokens`, and `locations` of `key`, `start`, and `end`. A structure `raw` is
  the finding of `structure-findings.json`, unchanged.
- **The review key.** A habit key is `<type>|<path>|<anchor>`. The anchor is
  the 12-hex hash of the stripped source line, `-` for a finding with no line,
  and `L<line>` for a line that does not resolve. Equal keys get `#2`, `#3`,
  and so on, in line order. A structure key is its `key` field.
- **The source line and `file_sha`.** `gitfiles.py` reads both from the scan
  commit with `git show` and `git rev-parse <commit>:<path>`. It does not
  read the work tree, so an edit after the scan does not change a key.
- **The judgment file.** An entry with `key` uses that key. An entry with
  `type` and `raw` gets its key from `keys.py`, as the old file needs. The
  value comes from `judgment.value`, or from `judgment.judgment`. The other
  judgment fields stay the same.
- **The join result on stdout.** One JSON object: `ok`, `findings`, `types`,
  `judged`, and `unmatched`.

## Slice Decomposition

1. **Tracer bullet: join writes the record with review keys.** It needs
   nothing else. It reads `habit-smells.json` in its current shape and
   `structure-findings.json`.
2. **Judgment files join by review key.** It needs slice 1. The
   2026-11-30 file is a real input, so the test copies a few of its entries
   into a temporary repo.
3. **A full-tree scan feeds the join.** It needs slice 1 and the answer to
   decision 1 of `03-program-design.md`. The record shape matches
   `habit-smells.json`, so `sources.habit_findings` reads both. The scan
   writes the record in each case, and exits 1 when `available` or
   `run_complete` is false.

## Test Plan

- `test_review_findings_keys.py` (slice 1): two findings with one message
  in two lines get two keys. A new commit that edits the line gives a new
  key. Three equal findings give `k`, `k#2`, and `k#3`. A structure key is
  the input key.
- `test_review_findings_join.py` (slice 1): the record has `schema` 1, a
  `commit`, `sources`, and `marks` null. The count of findings equals the
  count of raw findings. The keys are unique. Each `mark` is null, and each
  judgment value is `unjudged`. Two joins with the habit groups in a
  different order give the same set of keys and `file_sha` values. A habit
  record with `run_complete` false exits 1 and writes no file.
- `test_review_findings_judgments.py` (slice 2): an entry in the old shape
  sets `judgment.value` on the finding with the same computed key. The
  entry `id` has no effect. The value `maybe` exits 1. Two entries for one
  key exit 1. An entry with no matching finding is in `unmatched`.
- `test_review_findings_scan.py` (slice 3): a PATH stub records its
  arguments, and the test reads `--all` there. A run that succeeds gives
  all six keys, with `available_reason` null. An `incomplete-run` group sets
  `run_complete` false. An empty PATH gives `available: false` and a reason.
  A stub that exits non-zero gives `available: false`. Each of these three
  cases exits 1 and still writes the record. A join with the scan record as
  its habit source gives one finding for each issue.

## Risks & Open Questions

- Two real runs of `habit-sensors` may not give the same findings. This epic
  proves key stability for one input only (decision 2).
- jscpd paths can lack the `plugins/` prefix and end in `:markdown`. The
  resolve rule of decision 7 may miss a path. Then the finding keeps a key
  with `L<line>` and `file_sha` null.
- `shared/` already holds 23 files over a folder limit of 20. The new CLI
  adds one more, so the coach can report a crowded folder. ADR-0051 places
  the CLI there, so VALIDATE labels that finding accepted.
- One git call for each finding can be slow for 1,000 findings. `gitfiles.py`
  reads each file once and caches the lines by path.
