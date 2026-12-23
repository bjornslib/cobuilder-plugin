# Rubric: Slice 1 - Tracer bullet: join writes the record with review keys

Feature: review-findings-feedback
Epic: review-findings-feedback/E1
Slice goal: `review_findings.py join` on a temporary repo writes `review-findings.json`. Each finding appears once with a unique key, `mark` null, and `unjudged`. A second join of one commit gives the same keys and `file_sha` values.
Test command: `uv run pytest tests -q`
Sources: `epic-E1-design.md`, `03-program-design.md` (Types, decisions 5 to 8), and `contracts.md` (the joined findings record, the review key).
Score rule: each criterion has a weight, and the weights sum to 1.0. A CRITICAL criterion below 1.0 blocks acceptance.
`<base>` below is the slice base that the main agent recorded before RED.

## Criteria

### C1 - Join writes one record with every finding once [CRITICAL]
**Weight:** 0.20
**Must be true:** `join` writes `review-findings.json` with `schema` 1, a `commit`, `sources`, and `marks` null. The count of findings equals the count of raw findings in the two input records. Each finding has `key`, `type`, `family`, `raw`, `file_sha`, `judgment.value` set to `unjudged`, and `mark` null.
**Evidence to check:**
- Run `uv run pytest tests/test_review_findings_join.py -q`.
- Read the test. It must run the CLI or `main()` against a temporary git repo with real commits, not against a mocked join.
**Scoring:**
- 1.0 - the test passes, it uses a real temporary repo, and it checks every field above.
- 0.5 - the test passes, but it misses a field or it counts findings from one source only.
- 0.0 - the test fails, or it is missing.

### C2 - The review key follows the contract [CRITICAL]
**Weight:** 0.20
**Must be true:** A habit key is `<type>|<path>|<anchor>`. The anchor is the first 12 hex characters of the SHA-256 of the stripped source line. Two findings with one message on two lines get two keys. An edit of the line in a new commit gives a new key. Three equal findings get `k`, `k#2`, and `k#3` in line order. A structure key is the `key` of the input finding, unchanged.
**Evidence to check:**
- Run `uv run pytest tests/test_review_findings_keys.py -q`.
- In a Python shell, compute `hashlib.sha256("<a line>".strip().encode()).hexdigest()[:12]` and compare it with the anchor that the test fixture gives for that line.
**Scoring:**
- 1.0 - all five cases have a passing test, and the manual hash matches.
- 0.5 - the `#n` suffix or the edited-line case has no test.
- 0.0 - a key holds the message text in place of the line hash, or keys repeat.

### C3 - A second join of one commit gives the same keys [CRITICAL]
**Weight:** 0.15
**Must be true:** Two joins of one commit, with the habit groups in a different order, give the same set of keys and the same `file_sha` values. The source line and `file_sha` come from the scan commit, not from the work tree. So an edit in the work tree after the commit changes no key.
**Evidence to check:**
- Run `uv run pytest tests/test_review_findings_join.py -q` and find the two-order case.
- Read `shared/review_findings_lib/gitfiles.py`. Each read of a line or a blob must name the commit, as `git show <commit>:<path>` or `git rev-parse <commit>:<path>`.
**Scoring:**
- 1.0 - the case passes, and no read uses the work tree.
- 0.5 - the case passes, but one path reads the work tree.
- 0.0 - the case is missing or fails.

### C4 - The edge keys and paths follow decisions 5 to 8
**Weight:** 0.10
**Must be true:** An `oversized-file` finding uses `-` as its anchor. A line that does not resolve uses `L<line>`. A jscpd path loses a final `:<word>`, and the join then tries `plugins/<path>`. A path that does not resolve gets `file_sha` null. A `duplicated-code` group is one finding. The record commit is the `commit` of `structure-findings.json`, or `HEAD` when that value is null.
**Evidence to check:**
- Run `uv run pytest tests/test_review_findings_keys.py tests/test_review_findings_join.py -q -v` and match a test name to each rule.
**Scoring:**
- 1.0 - a test covers each of the six rules.
- 0.5 - a test covers three to five rules.
- 0.0 - a test covers two rules or fewer.

### C5 - An incomplete habit record stops the join
**Weight:** 0.10
**Must be true:** A habit record with `run_complete` false, or `available` false, makes `join` exit 1 and write no record. On a pass, `join` prints one JSON object with `ok`, `findings`, `types`, `judged`, and `unmatched`, and it exits 0.
**Evidence to check:**
- Run `uv run pytest tests/test_review_findings_join.py -q` and find the incomplete-record case.
- Read the case. It must assert that the output file does not exist after exit 1.
**Scoring:**
- 1.0 - both outcomes have a passing test, and the test checks that no file exists.
- 0.5 - the exit code has a test, but the file check or the stdout keys do not.
- 0.0 - the join writes a record from an incomplete source.

### C6 - The new code keeps inside the habit limits
**Weight:** 0.10
**Must be true:** Each new file of the slice has about 200 lines or fewer. Each function has about 50 lines or fewer, a complexity of 10 or less, and 5 parameters or fewer.
**Evidence to check:**
- Run `wc -l shared/review_findings.py shared/review_findings_lib/*.py tests/_review_findings_support.py tests/test_review_findings_*.py`.
- Run `uv run shared/habit_smells.py --repo . --branch <base> --out "$(mktemp -d)"`, and read the groups for the new files. Never let it write into `docs/architecture/review/`.
**Scoring:**
- 1.0 - no new file or function goes past a limit.
- 0.5 - one function or one file goes past a limit by less than 20 percent.
- 0.0 - a larger breach, or more than one.

### C7 - The code imports the standard library only
**Weight:** 0.08
**Must be true:** `shared/review_findings.py` and each module of `shared/review_findings_lib/` import only the standard library and the package itself. The PEP 723 header of the CLI lists no dependency.
**Evidence to check:**
- Run `grep -hE "^\s*(import|from) " shared/review_findings.py shared/review_findings_lib/*.py | sort -u`, and check each top name against `python3 -c "import sys; print(sorted(sys.stdlib_module_names))"`.
- Read the PEP 723 block of `shared/review_findings.py`.
**Scoring:**
- 1.0 - only standard modules and the package.
- 0.0 - any third-party import or dependency.

### C8 - No score input and no authored record changes
**Weight:** 0.07
**Must be true:** The slice changes no file of the review score and no authored or committed record. `habit_smells.py`, `structure_evidence.py`, `verify_bundle.py`, `plugins/architect/scripts/`, and `docs/architecture/review/` show no diff. The old judgment file `review-findings-2026-11-30.json` stays the same.
**Evidence to check:**
- Run `git diff --stat <base> -- shared/habit_smells.py shared/structure_evidence.py shared/verify_bundle.py plugins/architect/scripts/ docs/architecture/review/ docs/architecture/designs/`.
- Run `git status --short docs/architecture/review/`.
**Scoring:**
- 1.0 - both commands print nothing.
- 0.0 - any file in that list changed or is new.

## Regression check
- All tests that passed before this slice must still pass: `uv run pytest tests -q`.
- Files outside the slice scope must remain unchanged. The scope is the files of slice 1 in `epic-E1-design.md`.

## Out of scope - do not penalise
- The `--judgments` option and the judgment values. Slice 2 owns them.
- The `scan` command and `habit-scan-all.json`. Slice 3 owns them.
- The `render` and `gate` commands, the HTML, and the page script. Slices 4, 5, and 7 own them.
- A crowded-folder structure finding for `shared/`. ADR-0051 places the CLI there, so VALIDATE labels it accepted.
