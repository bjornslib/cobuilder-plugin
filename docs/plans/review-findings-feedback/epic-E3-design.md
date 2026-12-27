# Epic Technical Solution Design: E3 - The marks gate and the backlog step

Feature: review-findings-feedback
Epic ID: E3
Design: `review-findings-feedback`. Decision record: ADR-0051.

## Scope and Intent

A gate command checks a marks file against the joined findings record and
writes the effective mark of each finding into the record. The backlog step
of review mode reads only findings whose checked mark is `fix` (`done_when`
3). No score reads a mark or a judgment.

Out of scope: a write to the tracker, a new tracker state, a fix of a
finding, and a change to the trend rules of maintenance mode.

## Files Touched

- Slice 7: `shared/review_findings_lib/gate.py` (new),
  `shared/review_findings.py` (the `gate` command),
  `tests/test_review_findings_gate.py` and
  `tests/test_review_findings_score.py` (both new).
- Slice 8: `plugins/architect/skills/architecture/SKILL.md` (step 12),
  `plugins/architect/skills/architecture/references/structure-review.md`
  ("Propose a backlog design"), `tests/test_review_findings_refs.py` (new
  cases).

## Types & Signatures

`03-program-design.md` holds the signatures. The key contracts:

- `load_marks` calls `json.loads` with `object_pairs_hook=reject_duplicates`.
  The hook raises `GateFailure` on a key that occurs twice in one object.
- `check` raises `GateFailure` on a mark value outside `fix`, `drop`, and
  `undecided`, and on a file with no `marks` object. It puts a key that the
  record does not hold in `stale`. It puts a key whose `file_sha` differs
  from the record in `stale`. It adds a warning when `record_commit` differs
  from the `commit` of the record.
- `apply_marks` sets `mark` on every finding. A checked `fix` or `drop`
  entry gives that value. A missing entry, an `undecided` entry, or a stale
  entry gives `undecided`. It sets `record["marks"]` to `file`,
  `record_commit`, and `checked_on`.
- On a failure, the CLI prints `{"ok": false, "error": ...}`, exits 1, and
  writes nothing. On a pass, it writes the record and prints the
  `GateResult` as JSON with exit 0.

## Slice Decomposition

7. **The marks gate checks a marks file.** It needs E1 slice 1 for a real
   record, and E2 slice 5 for the round-trip case.
8. **The backlog step reads only checked fix marks.** It needs slice 7. It
   edits prose that steers an agent, so Gate 4c gives it a behavioral rubric
   and a blind pass.

## Test Plan

- `test_review_findings_gate.py` (slice 7): one case for each row of the
  gate table in `contracts.md`. A repeated key exits 1, and the record bytes
  stay the same. A value of `keep` exits 1. An unknown key is in `stale`, and
  the other marks apply. A changed `file_sha` is in `stale`, and its finding
  stays `undecided`. A different `record_commit` gives one warning and exit
  0. A finding judged `debt` with no entry stays `undecided`. With `node` on
  PATH, `buildMarks` sets three marks on rendered rows, and `gate` applies
  all three.
- `test_review_findings_score.py` (slice 7): run `compute_scores.py` with
  one fixed payload before and after a gate writes marks into a record. The
  two outputs are equal. No file under `plugins/architect/scripts/` names
  `review-findings.json`, `review-marks`, or the package.
- `test_review_findings_refs.py` (slice 8): the backlog section of
  `structure-review.md` names the `gate` command and the record file, and
  each name exists. `tests/test_structure_backlog_refs.py` still passes.
- Blind pass (slice 8): a fresh agent gets the changed files, a joined
  findings record, and a marks file with two `fix` marks, one `drop` mark,
  and one stale mark. Its task is the backlog step. The transcript shows the
  `gate` call before any read of the marks. The `goal.json` that it proposes
  holds exactly the two checked `fix` keys. The agent gives no P count that
  differs from the run with no marks file.

## Risks & Open Questions

- The exit codes are a choice of this gate (decision 10 of
  `03-program-design.md`).
- A person can paste a marks file from an older page. The commit warning and
  the stale `file_sha` rule cover that case, but a person may not read the
  warning. The backlog step names each warning to the engineer.
- The blind pass of slice 8 needs a realistic record. The test builds a small
  one, so the pass does not depend on a real scan.
