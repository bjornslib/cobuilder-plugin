# Rubric: Slice 3 - A full-tree scan feeds the join

Feature: review-findings-feedback
Epic: review-findings-feedback/E1
Slice goal: `review_findings.py scan` writes `habit-scan-all.json` from `habit-sensors --all`, with `available` and `run_complete`. `join` reads that file as its habit source.
Test command: `uv run pytest tests -q`
Sources: `epic-E1-design.md` (slice 3), `02-architecture.md` (Data, the full-tree habit record), and `03-program-design.md` (decision 1).
Score rule: each criterion has a weight, and the weights sum to 1.0. A CRITICAL criterion below 1.0 blocks acceptance.
`<base>` below is the slice base that the main agent recorded before RED.
Precondition: decision 1 of `03-program-design.md` keeps its default. When the engineer reopened it, this rubric is void, and Gate 4c writes it again.

## Criteria

### C1 - Scan runs the full tree and records every group [CRITICAL]
**Weight:** 0.25
**Must be true:** `scan` runs `habit-sensors` with `--all`. The record holds the keys `tool`, `scope`, `available`, `available_reason`, `run_complete`, and `findings`. It holds every group that the tool gives.
**Evidence to check:**
- Run `uv run pytest tests/test_review_findings_scan.py -q`.
- Read the test. A stub `habit-sensors` on PATH must record its arguments, and the test must read `--all` from that record.
**Scoring:**
- 1.0 - the stub sees `--all`, and the record has all six keys and every group. A test asserts `available_reason` is present and null on a run that succeeds.
- 0.5 - the stub sees `--all`, but a key or a group is missing.
- 0.0 - the test does not stub the tool, or `--all` is absent.

### C2 - An incomplete or missing tool shows in the record and exits 1 [CRITICAL]
**Weight:** 0.20
**Must be true:** An `incomplete-run` group sets `run_complete` false. A PATH with no `habit-sensors` gives `available: false` and a non-empty reason. A tool that exits non-zero gives `available: false`. In each of the three cases, `scan` writes the record and exits 1, with no traceback. A run that succeeds exits 0.
**Evidence to check:**
- Run `uv run pytest tests/test_review_findings_scan.py -q -v` and find the three cases. Each test must assert the exit code and read the written record.
- Run `PATH=/usr/bin:/bin uv run shared/review_findings.py scan --repo . --out "$(mktemp -d)/s.json"; echo $?` and read the file.
**Scoring:**
- 1.0 - all three cases pass, each asserts exit 1 and a written record, and the missing-tool test asserts a non-empty reason.
- 0.5 - each case sets the record right, but a case exits 0, writes no record, or has no test of its exit code.
- 0.0 - a case has no test, or a missing tool raises.

### C3 - Join reads the scan record as its habit source [CRITICAL]
**Weight:** 0.20
**Must be true:** `join --habit habit-scan-all.json` gives one finding for each issue of the scan record. A scan record with `run_complete` false makes `join` exit 1, as in slice 1. `join` still reads `habit-smells.json` in its old shape.
**Evidence to check:**
- Run `uv run pytest tests/test_review_findings_scan.py tests/test_review_findings_join.py -q`.
**Scoring:**
- 1.0 - the counts match, the incomplete case exits 1, and the old shape still joins.
- 0.5 - the counts match, but one of the other two cases fails or has no test.
- 0.0 - `join` cannot read the scan record.

### C4 - The new code keeps inside the habit limits
**Weight:** 0.10
**Must be true:** `scan.py`, `sources.py`, and the CLI each have about 200 lines or fewer. Each function has about 50 lines or fewer, a complexity of 10 or less, and 5 parameters or fewer.
**Evidence to check:**
- Run `wc -l shared/review_findings.py shared/review_findings_lib/scan.py shared/review_findings_lib/sources.py tests/test_review_findings_scan.py`.
- Run `uv run shared/habit_smells.py --repo . --branch <base> --out "$(mktemp -d)"`, and read the groups for these files.
**Scoring:**
- 1.0 - no breach.
- 0.5 - one breach by less than 20 percent.
- 0.0 - a larger breach, or more than one.

### C5 - The code imports the standard library only
**Weight:** 0.10
**Must be true:** `scan.py` runs the tool with `subprocess` and imports only the standard library and the package.
**Evidence to check:**
- Run `grep -hE "^\s*(import|from) " shared/review_findings.py shared/review_findings_lib/*.py | sort -u`, and check each top name against `sys.stdlib_module_names`.
**Scoring:**
- 1.0 - only standard modules and the package.
- 0.0 - any third-party import.

### C6 - The old scan script and the score stay the same
**Weight:** 0.15
**Must be true:** `habit_smells.py` gets no new line. `verify_bundle.py` and the score scripts do not change. The test writes no file into `docs/architecture/review/`.
**Evidence to check:**
- Run `git diff --stat <base> -- shared/habit_smells.py shared/structure_evidence.py shared/verify_bundle.py plugins/architect/scripts/ docs/architecture/review/`.
- Run `git status --short docs/architecture/review/` after the test run.
- Run `uv run pytest tests/test_habit_smells.py tests/test_habit_smells_integration.py -q`.
**Scoring:**
- 1.0 - no diff, no new file, and both old test files pass.
- 0.0 - any file in the list changed, or a file appears in `docs/architecture/review/`.

## Regression check
- All tests that passed before this slice must still pass, the slice 1 and 2 tests among them.
- Files outside the slice scope must remain unchanged. The scope is the files of slice 3 in `epic-E1-design.md`.

## Out of scope - do not penalise
- A proof that two real runs of `habit-sensors` give the same findings (decision 2).
- The edit of step 11 in `SKILL.md`. Slice 6 owns it.
- The `render` and `gate` commands.
