# Rubric: Slice 7 - The marks gate checks a marks file

Feature: review-findings-feedback
Epic: review-findings-feedback/E3
Slice goal: `review_findings.py gate` fails on a repeated key or a bad value, and the record stays the same. An unknown key or a changed `file_sha` goes in `stale`. A different commit warns. The score output is the same with and without marks.
Test command: `uv run pytest tests -q`
Sources: `epic-E3-design.md` (Types and Signatures), `contracts.md` (the result of `gate`, the first value of a mark, what the score reads), and `03-program-design.md` (`gate.py`, decision 10).
Score rule: each criterion has a weight, and the weights sum to 1.0. A CRITICAL criterion below 1.0 blocks acceptance.
`<base>` below is the slice base that the main agent recorded before RED.

## Criteria

### C1 - A repeated key or a bad value fails, and the record stays the same [CRITICAL]
**Weight:** 0.20
**Must be true:** A key that occurs twice in one JSON object of the marks file fails the gate. A mark value outside `fix`, `drop`, and `undecided`, such as `keep`, fails the gate. A file with no `marks` object fails the gate. On each failure, the CLI prints `{"ok": false, "error": ...}`, exits 1, and the record bytes stay the same.
**Evidence to check:**
- Run `uv run pytest tests/test_review_findings_gate.py -q -v` and find the three cases.
- Read the repeated-key case. It must compare the record bytes before and after, and its marks text must hold the key twice as raw JSON text.
**Scoring:**
- 1.0 - all three cases exit 1, and each compares the record bytes.
- 0.5 - all three exit 1, but one case does not compare the bytes.
- 0.0 - a repeated key passes, or a failure changes the record.

### C2 - Stale marks do not apply, and the others still do [CRITICAL]
**Weight:** 0.20
**Must be true:** A key that the record does not hold goes in `stale`. A mark whose `file_sha` differs from its finding goes in `stale`, and that finding stays `undecided`. The other marks still apply. A different `record_commit` gives one warning and exit 0.
**Evidence to check:**
- Run `uv run pytest tests/test_review_findings_gate.py -q -v` and find the unknown-key, changed-sha, and commit cases.
**Scoring:**
- 1.0 - all three cases pass, and each checks that the other marks apply.
- 0.5 - the cases pass, but one does not check the other marks.
- 0.0 - a stale mark applies, or a commit change fails the gate.

### C3 - Only a person sets fix
**Weight:** 0.15
**Must be true:** After a pass, each finding has a `mark`. A checked `fix` or `drop` entry gives that value. A missing entry, an `undecided` entry, or a stale entry gives `undecided`. A finding judged `debt` with no entry stays `undecided`. `record["marks"]` holds `file`, `record_commit`, and `checked_on`. The result on stdout holds `ok`, `applied`, `stale`, and `warnings`.
**Evidence to check:**
- Run `uv run pytest tests/test_review_findings_gate.py -q -v` and find the `debt` case and the `undecided` case.
- Read `shared/review_findings_lib/gate.py`. No branch reads `judgment` to set a mark.
**Scoring:**
- 1.0 - every rule holds, and no branch reads the judgment.
- 0.5 - the rules hold, but `record["marks"]` or a stdout key is missing.
- 0.0 - a judgment sets a mark, or an `undecided` entry gives `fix`.

### C4 - The page marks pass the gate end to end
**Weight:** 0.10
**Must be true:** With `node` on PATH, a test renders a record, sets three marks on rendered rows, builds the marks file with `buildMarks`, and runs `gate`. The gate applies all three.
**Evidence to check:**
- Run `uv run pytest tests/test_review_findings_gate.py -q -v` and find the round-trip case. It must run, not skip, in this container.
**Scoring:**
- 1.0 - the case runs and applies three marks.
- 0.5 - the case runs, but it builds the marks file by hand in place of `buildMarks`.
- 0.0 - the case is missing or skips.

### C5 - The score is the same with and without marks [CRITICAL]
**Weight:** 0.15
**Must be true:** `compute_scores.py` gives the same output for one fixed payload before and after a gate writes marks into a record. No file under `plugins/architect/scripts/` names `review-findings.json`, `review-marks`, or `review_findings_lib`. No score script changes.
**Evidence to check:**
- Run `uv run pytest tests/test_review_findings_score.py -q`.
- Run `grep -rlE "review-findings|review-marks|review_findings" plugins/architect/scripts/`. It must print nothing.
- Run `git diff --stat <base> -- plugins/architect/scripts/ shared/verify_bundle.py`.
**Scoring:**
- 1.0 - the test passes, the grep prints nothing, and no score file changed.
- 0.0 - any of the three fails.

### C6 - The new code keeps inside the habit limits
**Weight:** 0.10
**Must be true:** `gate.py`, the CLI, and the two new tests each have about 200 lines or fewer. Each function has about 50 lines or fewer, a complexity of 10 or less, and 5 parameters or fewer.
**Evidence to check:**
- Run `wc -l shared/review_findings.py shared/review_findings_lib/gate.py tests/test_review_findings_gate.py tests/test_review_findings_score.py`.
- Run `uv run shared/habit_smells.py --repo . --branch <base> --out "$(mktemp -d)"`, and read the groups for these files.
**Scoring:**
- 1.0 - no breach.
- 0.5 - one breach by less than 20 percent.
- 0.0 - a larger breach, or more than one.

### C7 - Standard library only, and no authored record changes
**Weight:** 0.10
**Must be true:** `gate.py` imports only the standard library and the package, and it uses `json.loads` with an `object_pairs_hook`. The tests write marks into temporary records only. No file in `docs/architecture/review/` changes or appears.
**Evidence to check:**
- Run `grep -hE "^\s*(import|from) " shared/review_findings.py shared/review_findings_lib/*.py | sort -u`, and check each top name against `sys.stdlib_module_names`.
- Run `git diff --stat <base> -- docs/architecture/` and `git status --short docs/architecture/review/` after the test run.
**Scoring:**
- 1.0 - only standard modules, and no diff or new file.
- 0.0 - a third-party import, or a changed file.

## Regression check
- All tests that passed before this slice must still pass, the E1 and E2 tests among them.
- Files outside the slice scope must remain unchanged. The scope is the files of slice 7 in `epic-E3-design.md`.

## Out of scope - do not penalise
- The edit of step 12 and "Propose a backlog design". Slice 8 owns it.
- A write to the tracker, or a new tracker state.
- Reuse of a saved judgment by key and `file_sha`.
