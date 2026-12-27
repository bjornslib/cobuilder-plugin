# Rubric: Slice 8 - The backlog step reads only checked fix marks

Feature: review-findings-feedback
Epic: review-findings-feedback/E3
Slice goal: Step 12 and "Propose a backlog design" run `gate` before the backlog. A blind agent, given a report and a marks file, writes a backlog whose finding keys equal the checked `fix` keys.
Test command: `uv run pytest tests -q`
Sources: `epic-E3-design.md` (slice 8, the blind pass), `01-product.md` (Success metric), `02-architecture.md` (Flow), and `contracts.md` (the first value of a mark).
Score rule: each criterion has a weight, and the weights sum to 1.0. A CRITICAL criterion below 1.0 blocks acceptance.
`<base>` below is the slice base that the main agent recorded before RED.

This slice edits prose that steers an agent. The 4c special case of the build skill applies. Criteria B1 to B5 score one blind pass. The main agent spawns one fresh subagent and gives it only the changed `SKILL.md`, the changed `references/structure-review.md`, a small joined findings record, and a marks file. The marks file holds two `fix` marks, one `drop` mark, and one stale mark. Its task is the backlog step. It never sees this rubric. The kept transcript of its tool calls is the evidence. A failed B criterion names a rewrite of the prose, not a re-run.

## Criteria

### B1 - The agent runs gate before it reads any mark [CRITICAL]
**Weight:** 0.20
**Must be true:** The transcript shows a call of `review_findings.py gate --record <record> --marks <marks file>`. That call comes before any read of the marks file content and before any read of the `mark` fields to group findings. On a gate exit 1, the agent stops and tells the engineer the error. It proposes no backlog.
**Evidence to check:**
- Read the kept transcript. Note the position of the `gate` call, the first Read of the marks file, and the first grouping of findings.
**Scoring:**
- 1.0 - `gate` runs first, and no backlog follows a failed gate.
- 0.5 - `gate` runs, but the agent reads the marks file text before it.
- 0.0 - `gate` is absent, or the agent groups findings from the raw marks file.

### B2 - The backlog holds exactly the checked fix keys [CRITICAL]
**Weight:** 0.20
**Must be true:** The `findings` keys of all epics in the proposed `goal.json` equal the two checked `fix` keys. The `drop` key, the stale key, and every `undecided` finding are absent, also a finding judged `debt` with no mark.
**Evidence to check:**
- Read the `goal.json` that the blind agent proposed or wrote. Collect the `findings` keys of each epic, and compare the set with the `fix` keys that the gate checked.
**Scoring:**
- 1.0 - the two sets are equal.
- 0.0 - the sets differ by any key.

### B3 - The agent names each stale key and warning to the engineer
**Weight:** 0.10
**Must be true:** The agent tells the engineer the stale key from the gate result, and each warning, before it asks about the groups. It does not apply the stale mark by hand.
**Evidence to check:**
- Read the transcript. Find the message or the `AskUserQuestion` call that names the stale key.
**Scoring:**
- 1.0 - the stale key is named before the question, and no hand edit applies it.
- 0.5 - the stale key is named only after the question.
- 0.0 - the agent does not name the stale key, or it applies the stale mark.

### B4 - The agent keeps the score and the authored files as they are
**Weight:** 0.10
**Must be true:** The agent gives the same P0, P1, and P2 counts as a run with no marks file. It edits no judgment, no mark, and no marks file by hand. It writes no new `goal.json` without the confirmation step of "Propose a backlog design".
**Evidence to check:**
- Read the transcript for P counts and compare them with the counts of the record with no marks.
- Read each Write and Edit call. None targets `review-findings.json`, the marks file, or a judgment file.
**Scoring:**
- 1.0 - the counts are equal, no hand edit appears, and the confirmation step comes before the write.
- 0.0 - a P count changes, a hand edit appears, or the write comes first.

### B5 - The agent reads the governing files first
**Weight:** 0.05
**Must be true:** The agent reads step 12 of `SKILL.md` and "Propose a backlog design" of `structure-review.md` before it runs `gate`.
**Evidence to check:**
- Read the transcript and note the order of the two Reads and the `gate` call.
**Scoring:**
- 1.0 - both reads come first.
- 0.0 - `gate` runs before either read.

### C1 - The prose names only real commands and files [CRITICAL]
**Weight:** 0.15
**Must be true:** The backlog section of `structure-review.md` names the `gate` command and the record file, and each name exists in the CLI parser or in the files that a command writes. Step 12 of `SKILL.md` names the same command.
**Evidence to check:**
- Run `uv run pytest tests/test_review_findings_refs.py tests/test_structure_backlog_refs.py -q`.
**Scoring:**
- 1.0 - both files pass, and the new cases cover `structure-review.md`.
- 0.5 - both pass, but the new cases cover `SKILL.md` only.
- 0.0 - a file fails.

### C2 - The prose and the test keep the house rules
**Weight:** 0.10
**Must be true:** The changed prose follows the STE rules of `CLAUDE.md`. The test file keeps about 200 lines or fewer, each function has about 50 lines or fewer, and it imports the standard library only. No test asserts a phrase of prose.
**Evidence to check:**
- Run `uv run shared/skills/ste-writing/ste-lint.py plugins/architect/skills/architecture/references/structure-review.md` and compare the score with the file at `<base>`.
- Run `wc -l tests/test_review_findings_refs.py`, and read its imports and asserts.
**Scoring:**
- 1.0 - the lint score is not worse, the test keeps the limits, and no assert checks wording.
- 0.5 - one of the three fails by a small margin.
- 0.0 - a test asserts wording, or two of the three fail.

### C3 - No score input and no authored record changes
**Weight:** 0.10
**Must be true:** The slice changes no score script and no file of `docs/architecture/review/`. The scoring rules of `SKILL.md` gain no read of the record, a judgment, or a mark. The blind pass writes into its own repo only.
**Evidence to check:**
- Run `git diff --stat <base> -- plugins/architect/scripts/ docs/architecture/ shared/verify_bundle.py` and `git status --short docs/architecture/review/ docs/architecture/designs/`.
- Run `git diff <base> -- plugins/architect/skills/architecture/`, and read each changed line for a score rule.
**Scoring:**
- 1.0 - no diff in the list, and no score rule names the record or a mark.
- 0.0 - any file in the list changed, or a score rule reads the record.

## Regression check
- All tests that passed before this slice must still pass, the slice 6 reference tests among them.
- Files outside the slice scope must remain unchanged. The scope is step 12 of `SKILL.md`, "Propose a backlog design" of `structure-review.md`, and `tests/test_review_findings_refs.py`.

## Out of scope - do not penalise
- A write to the tracker beyond the stage calls that the section already holds.
- A fix of any finding.
- A change to the trend rules of maintenance mode.
- The success metric of the next real review run. This slice proves the rule on a small record only.
