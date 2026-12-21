## Validation Result — FAIL
Slice: 3  |  Attempt: 1  |  Score: 0.917

Score basis: plain average of six criteria = 5.5 / 6 = 0.917 (validate.md step 4).
Weighted score (rubric weights) = 0.25*0.5 + 0.20 + 0.20 + 0.10 + 0.10 + 0.15 = 0.875.
The verdict is FAIL on either number: C1 is CRITICAL and scores below 1.0. Attempt 1 of 3.

### Per-criterion results
- [PARTIAL] C1 Scan runs the full tree and records every group [CRITICAL]  score: 0.5
  Evidence: `test_scan_runs_the_tool_with_the_all_flag_only` (tests/test_review_findings_scan.py:88) reads `["--all"]` from the stub call file. `test_record_holds_every_group_of_the_tool_output_unchanged` (:102) checks `findings == payload`. Real run: `review_findings.py scan --repo .` exit 0, `available` true, `run_complete` true, 158 groups. The real record keys are `available, count_basis, findings, run_complete, scope, smells, tool`.
  Gap: `available_reason` is absent when the tool runs. shared/review_findings_lib/scan.py:100-101 builds the success record with no `available_reason` key. 02-architecture.md (Data) and the rubric name six keys, and the record holds five of them. No test asserts the key.
- [PASS] C2 An incomplete or missing tool shows in the record [CRITICAL]  score: 1.0
  Evidence: `test_incomplete_run_group_sets_run_complete_false_and_is_not_a_smell` (:115) and `test_missing_tool_writes_a_record_with_available_false` (:126) pass. Direct call with `PATH=/usr/bin:/bin` gives `available_reason` "habit-sensors not found on PATH", with no traceback.
  Gap (no score effect): the missing-tool test does not assert the reason text or its presence.
- [PASS] C3 Join reads the scan record as its habit source [CRITICAL]  score: 1.0
  Evidence: `test_join_reads_the_scan_record_as_its_habit_source` (:155) gives 7 findings. `test_join_refuses_an_incomplete_scan_record` (:183) exits 1 with no record. tests/test_review_findings_join.py (old habit-smells shape) 8 passed. Real data: join of the scan record gives 999 findings.
- [PASS] C4 The new code keeps inside the habit limits  score: 1.0
  Evidence: `wc -l`: review_findings.py 87, scan.py 101, sources.py 51, test 199. `habit_smells.py --branch 06deee2` reports only duplicated-code for these files (scan.py:33-44 and test files), no size, complexity, or parameter breach.
- [PASS] C5 The code imports the standard library only  score: 1.0
  Evidence: grep of imports: argparse, datetime, functools, hashlib, json, re, shutil, subprocess, sys, pathlib, __future__, and the package `review_findings_lib`. All are in `sys.stdlib_module_names`.
- [PASS] C6 The old scan script and the score stay the same  score: 1.0
  Evidence: `git diff --stat 06deee2 -- shared/habit_smells.py shared/structure_evidence.py shared/verify_bundle.py plugins/architect/scripts/ docs/architecture/review/` is empty. `git status --short docs/architecture/review/` is empty after the test run. tests/test_habit_smells.py and tests/test_habit_smells_integration.py: 21 passed.

False-pass check: the test file is new (untracked), so no existing test changed. Against the base, `review_findings.py scan` does not exist and argparse exits 2, so every scan test fails on the base. No skip, no relaxed assertion.

Real data (scratchpad output, not the repo):
- Scan record + structure-findings.json + review-findings-2026-11-30.json: 999 findings, 996 judged, 0 unmatched.
- Slice 2 baseline (habit-smells.json): 182 findings, 164 judged, 832 unmatched.
- The full-tree scan explains the gap: every one of the 996 judgments now matches a finding.

Effects that no test pins:
- A tool that exits non-zero gives `available` false with "habit-sensors exited <n>: <tail>" (scan.py:80-84). No test.
- A tool that prints no JSON array gives `available` false (scan.py:84). No test.
- A tool that prints `[]` ("nothing scanned") gives `available` true, `run_complete` true, and zero findings. `join` then accepts an empty habit source with no warning. No test and no guard.

### Regression check
`uv run pytest tests -q`: 2134 passed, 1315 skipped, 127 deselected, 0 failed. Slice 1 and slice 2 tests pass. Only the three slice files changed (git status).

### Structure

Script: 1 findings, 0 not analysed.

- [confirmed] duplicate-block shared/review_findings_lib/scan.py
  Evidence: packet fact lines 67-74, other shared/habit_smells.py 146-153, size 8
  Reason: the incomplete-run sentinel and the issue-count rule now live in two files, and a change to one can miss the other.

Contract drift: none. The `scan` subcommand is new, `join` keeps its arguments and exit codes, and the record shape adds `scope`.
Cohesion: scan.py changes when the way to run `habit-sensors --all` and build its record changes, and fits `review_findings_lib/`. The test file changes with the scan contract, and fits `tests/`.
Dependencies: one new subprocess edge to the external `habit-sensors` tool (scan.py:44-54). It meets the stdlib-only rule, and it adds no import of another bounded context.

### Actionable guidance for the next attempt
- shared/review_findings_lib/scan.py `scan_all` (line 100): always write `available_reason`. Use `None` when the tool runs, so the record holds all six keys of 02-architecture.md.
- tests/test_review_findings_scan.py: RED owns the test. The next RED pass should assert `"available_reason" in record` for the success case, and a non-empty reason for the missing-tool case.
- Optional, not scored: pin a non-zero exit and a non-JSON stdout with a stub. Decide whether a `[]` payload is a valid full-tree scan.
- Optional, not scored: reuse the count rule of habit_smells.py (lines 146-153) or keep one copy, to clear the duplicate block. habit_smells.py itself must not change in this slice (C6).
