# Rubric: Slice 2 - Judgment files join by review key

Feature: review-findings-feedback
Epic: review-findings-feedback/E1
Slice goal: `join --judgments` reads the 2026-11-30 shape and a keyed shape. Each matched finding holds `judgment.value`. A bad value or a repeated key exits 1, and an unmatched judgment is listed.
Test command: `uv run pytest tests -q`
Sources: `epic-E1-design.md` (the judgment file), `03-program-design.md` (`judgments.py`, decision 11), and `contracts.md` (the judgment files of the sub agents).
Score rule: each criterion has a weight, and the weights sum to 1.0. A CRITICAL criterion below 1.0 blocks acceptance.
`<base>` below is the slice base that the main agent recorded before RED.

## Criteria

### C1 - The old shape joins by the computed key [CRITICAL]
**Weight:** 0.25
**Must be true:** An entry in the 2026-11-30 shape, with `id`, `type`, `raw`, and `judgment.judgment`, sets `judgment.value` on the finding with the same computed review key. The entry `id` has no effect on the match. The other judgment fields, such as `confidence`, `reason`, and `evidence`, reach the record unchanged.
**Evidence to check:**
- Run `uv run pytest tests/test_review_findings_judgments.py -q`.
- Read the test fixture. It must copy entries from `docs/architecture/review/review-findings-2026-11-30.json` into a temporary repo, and one case must give an `id` that does not match the position.
**Scoring:**
- 1.0 - the match uses the computed key, `id` has no effect, and the other fields survive.
- 0.5 - the match works, but a judgment field is lost or renamed.
- 0.0 - the join matches by `id` or by position.

### C2 - A keyed entry joins by its key
**Weight:** 0.15
**Must be true:** An entry that holds `key` uses that key with no computation. Its value comes from `judgment.value`. A structure entry matches on `raw.key`.
**Evidence to check:**
- Run `uv run pytest tests/test_review_findings_judgments.py -q -v` and find the keyed case and the structure case.
**Scoring:**
- 1.0 - both cases pass.
- 0.5 - one case passes.
- 0.0 - neither case exists.

### C3 - A bad value or a repeated key stops the join [CRITICAL]
**Weight:** 0.20
**Must be true:** A judgment value outside `debt`, `accepted`, and `false` makes `join` exit 1. Two judgments for one key make `join` exit 1. In both cases, no record is written.
**Evidence to check:**
- Run `uv run pytest tests/test_review_findings_judgments.py -q` and find the `maybe` case and the two-entry case.
- Read each case. It must assert exit 1 and an absent or unchanged output file.
**Scoring:**
- 1.0 - both cases exit 1, and both check the output file.
- 0.5 - both exit 1, but one case does not check the file.
- 0.0 - a bad value or a second judgment reaches the record.

### C4 - An unmatched judgment is listed, not applied
**Weight:** 0.15
**Must be true:** An entry whose key matches no finding goes into `unmatched` on stdout. No finding gets its value. A finding with no judgment keeps `unjudged`. Each `mark` stays null.
**Evidence to check:**
- Run `uv run pytest tests/test_review_findings_judgments.py -q -v` and find the unmatched case.
**Scoring:**
- 1.0 - the key is in `unmatched`, and no finding changes.
- 0.5 - the key is listed, but the test does not check the other findings.
- 0.0 - the unmatched entry changes a finding or stops the join.

### C5 - The new code keeps inside the habit limits
**Weight:** 0.10
**Must be true:** `judgments.py` and the changed CLI each have about 200 lines or fewer. Each function has about 50 lines or fewer, a complexity of 10 or less, and 5 parameters or fewer.
**Evidence to check:**
- Run `wc -l shared/review_findings.py shared/review_findings_lib/judgments.py tests/test_review_findings_judgments.py`.
- Run `uv run shared/habit_smells.py --repo . --branch <base> --out "$(mktemp -d)"`, and read the groups for these files.
**Scoring:**
- 1.0 - no breach.
- 0.5 - one breach by less than 20 percent.
- 0.0 - a larger breach, or more than one.

### C6 - The code imports the standard library only
**Weight:** 0.05
**Must be true:** `judgments.py` and the CLI import only the standard library and the package.
**Evidence to check:**
- Run `grep -hE "^\s*(import|from) " shared/review_findings.py shared/review_findings_lib/*.py | sort -u`, and check each top name against `sys.stdlib_module_names`.
**Scoring:**
- 1.0 - only standard modules and the package.
- 0.0 - any third-party import.

### C7 - No command writes a judgment, and no authored file changes [CRITICAL]
**Weight:** 0.10
**Must be true:** `join` copies judgments only. It never makes a judgment value of its own. The old judgment file and the other files of `docs/architecture/review/` stay the same. No score script changes.
**Evidence to check:**
- Run `git diff --stat <base> -- docs/architecture/review/ docs/architecture/designs/ plugins/architect/scripts/ shared/habit_smells.py shared/structure_evidence.py shared/verify_bundle.py`.
- Run `git status --short docs/architecture/review/`.
- Read `judgments.py`. No branch sets `debt`, `accepted`, or `false` from a rule of its own.
**Scoring:**
- 1.0 - no diff, no new file, and no invented value.
- 0.0 - the old judgment file changed, or the code makes a judgment.

## Regression check
- All tests that passed before this slice must still pass, the slice 1 tests among them.
- Files outside the slice scope must remain unchanged. The scope is the files of slice 2 in `epic-E1-design.md`.

## Out of scope - do not penalise
- Reuse of a saved judgment by key and `file_sha` (decision 11, a later design).
- A migration of the old judgment file. No migration rewrites it.
- The `scan`, `render`, and `gate` commands.
