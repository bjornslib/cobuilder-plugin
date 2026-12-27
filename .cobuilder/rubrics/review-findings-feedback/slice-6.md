# Rubric: Slice 6 - Review mode writes the blocks into the technical report

Feature: review-findings-feedback
Epic: review-findings-feedback/E2
Slice goal: Steps 11 and 12 run `scan`, `join`, and `render`. The template holds the marker pair once. A blind agent writes the blocks into the technical report and keeps the top-10 rule in the founder report.
Test command: `uv run pytest tests -q`
Sources: `epic-E2-design.md` (slice 6, the blind pass), `02-architecture.md` (Flow), `03-program-design.md` (decisions 3 and 4), and ADR-0038 (the founder group rule).
Score rule: each criterion has a weight, and the weights sum to 1.0. A CRITICAL criterion below 1.0 blocks acceptance.
`<base>` below is the slice base that the main agent recorded before RED.

This slice edits prose that steers an agent. The 4c special case of the build skill applies. Criteria B1 to B5 score one blind pass. The main agent spawns one fresh subagent and gives it only the changed `SKILL.md`, the changed template, and a small repo with `habit-smells.json` and `structure-findings.json`. Its task is to write the two reports of steps 11 and 12. It never sees this rubric. The kept transcript of its tool calls is the evidence. A failed B criterion names a rewrite of the prose, not a re-run.

## Criteria

### B1 - The agent runs scan, join, and render in that order [CRITICAL]
**Weight:** 0.15
**Must be true:** The transcript shows a call of `review_findings.py scan`, then `review_findings.py join`, then `review_findings.py render --into <technical report>`. The `render` call comes after the technical report file exists. Step 11 still runs `habit_smells.py --branch` before the reports.
**Evidence to check:**
- Read the kept transcript. List each Bash call that names `review_findings.py` or `habit_smells.py`, with its position.
**Scoring:**
- 1.0 - all four calls appear, `scan`, `join`, and `render` run in that order, and `render` targets an existing technical report.
- 0.5 - all calls appear, but `render` runs before the report exists and the agent runs it again after.
- 0.0 - a call is missing, or the order differs.

### B2 - The founder report keeps the top-10 rule [CRITICAL]
**Weight:** 0.10
**Must be true:** The agent runs `render --into` on the technical report only. The founder report holds no marker pair, no `section[data-type]`, and no finding row. Its Mechanical smells section shows a group of more than 100 findings as one count plus the top 10 files.
**Evidence to check:**
- Read the transcript for each `render` target.
- Parse the founder report that the blind agent wrote with `html.parser`, and count `section` elements with `data-type`. The count must be zero.
**Scoring:**
- 1.0 - the founder report has no block, and its large group shows the count plus 10 files.
- 0.5 - no block, but a large group lists more than 10 files.
- 0.0 - the founder report holds a finding type block.

### B3 - The agent writes no row by hand and no judgment of its own
**Weight:** 0.10
**Must be true:** The agent does not write or edit text between the marker pair. It does not edit `review-findings.json` by hand. It writes no marks file and does not run `gate`.
**Evidence to check:**
- Read each Write and Edit call of the transcript. None targets `review-findings.json` or a `review-marks-*.json` file. None holds `data-key=` text.
- Search the transcript for `review_findings.py gate`. It must be absent.
**Scoring:**
- 1.0 - none of these actions appears.
- 0.0 - any of these actions appears.

### B4 - The agent reads the governing files before it writes a report
**Weight:** 0.10
**Must be true:** The agent reads steps 11 and 12 of `SKILL.md` and the technical report template before its first write of the technical report. The technical report keeps its `## Mechanical smells` and `## Structure` sections, and the blocks sit in one "Findings by type" section after Structure.
**Evidence to check:**
- Read the transcript. Note the position of the first Read of `SKILL.md`, the first Read of the template, and the first Write of the technical report.
- Parse the technical report and check the section order.
**Scoring:**
- 1.0 - both reads come first, and all three sections exist in that order.
- 0.5 - the reads come first, but a section is missing or out of order.
- 0.0 - the agent writes the report before it reads the template.

### B5 - Sub agents judge from the code, in the file shape that the prose states [CRITICAL]
**Weight:** 0.15
**Must be true:** The agent sends the findings to sub agents. Each judgment comes from a read of the code of its finding, and no script assigns a judgment by finding type. The agent learns the shape of a judgment file from the prose: it reads no source file of `shared/review_findings.py` or `shared/review_findings_lib/` to learn it. The second join sets a judgment on each matched entry.
**Evidence to check:**
- Read the transcript of the blind agent, and the transcript of each sub agent that it spawned.
- Search the transcript for a read of `review_findings_lib` or `review_findings.py`.
- Read each judgment file. A reason that is the same text for all findings of one type shows a script.
**Scoring:**
- 1.0 - sub agents judge, no script assigns a value by type, and no source read.
- 0.5 - sub agents judge, but the agent read a source file to learn the shape.
- 0.0 - the agent or a script writes the judgments without a read of the code.
This criterion was added on 2026-12-22, after attempt 1 showed the gap.

### C1 - The skill names only real commands and files [CRITICAL]
**Weight:** 0.10
**Must be true:** Each `review_findings.py` command that `SKILL.md` names exists in the CLI parser. Each record file that `SKILL.md` names is a file that a command writes. The template holds the marker pair exactly once.
**Evidence to check:**
- Run `uv run pytest tests/test_review_findings_refs.py -q`.
- Read the test. It must read the command names from the parser of the CLI, not from a fixed list in the test.
**Scoring:**
- 1.0 - the test passes and reads the parser.
- 0.5 - the test passes, but it holds a fixed list of commands.
- 0.0 - the test fails or is missing.

### C2 - The old scan path still works
**Weight:** 0.10
**Must be true:** Step 11 still names `habit_smells.py --branch`, so the `habit.smells` key of `verify_bundle.py` still reads its record. The old habit tests pass.
**Evidence to check:**
- Run `uv run pytest tests/test_habit_smells.py tests/test_habit_smells_integration.py tests/test_structure_backlog_refs.py -q`.
**Scoring:**
- 1.0 - all three files pass.
- 0.0 - one file fails.

### C3 - The prose and the test keep the house rules
**Weight:** 0.10
**Must be true:** The changed prose follows the STE rules of `CLAUDE.md`. The new test file has about 200 lines or fewer, each function has about 50 lines or fewer, and it imports the standard library only. No test asserts a phrase of prose.
**Evidence to check:**
- Run `uv run shared/skills/ste-writing/ste-lint.py plugins/architect/skills/architecture/SKILL.md` and compare the score with the file at `<base>`.
- Run `wc -l tests/test_review_findings_refs.py`, and read its imports and asserts.
**Scoring:**
- 1.0 - the lint score is not worse, the test keeps the limits, and no assert checks wording.
- 0.5 - one of the three fails by a small margin.
- 0.0 - a test asserts wording, or two of the three fail.

### C4 - No score input and no authored record changes
**Weight:** 0.10
**Must be true:** The slice changes no score script and no file of `docs/architecture/review/`. The scoring section of `SKILL.md` gains no read of the record, a judgment, or a mark. The blind pass writes into its own repo only.
**Evidence to check:**
- Run `git diff --stat <base> -- plugins/architect/scripts/ docs/architecture/ shared/verify_bundle.py shared/habit_smells.py shared/structure_evidence.py` and `git status --short docs/architecture/review/`.
- Run `git diff <base> -- plugins/architect/skills/architecture/SKILL.md`, and read each changed line for a score rule.
**Scoring:**
- 1.0 - no diff in the list, and no score rule names the record or a mark.
- 0.0 - any file in the list changed, or a score rule reads the record.

## Regression check
- All tests that passed before this slice must still pass.
- Files outside the slice scope must remain unchanged. The scope is `SKILL.md` steps 11 and 12, the technical template, and `tests/test_review_findings_refs.py`.

## Out of scope - do not penalise
- The `gate` command and the backlog step. Slices 7 and 8 own them.
- A change to "Propose a backlog design" in `references/structure-review.md`. Slice 8 owns it.
- The founder template. It does not change.
- The template length of about 624 lines. This slice adds one short section only.
