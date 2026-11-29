# Rubric: Slice 12 — tidy of structure-tidy-step/E1

Feature: structure-tidy-step
Epic: structure-tidy-step/E1
Slice goal: Move or rename code for the finding keys below. Change no behaviour.
Test command: uv run pytest tests -q
Finding keys:
- crowded-folder|shared/structure
- name-stem-cluster|shared/structure|slice
Finding paths:
- shared/structure/ (the folder of both findings)
- shared/structure_evidence.py (imports moved modules)
- tests/_structure_repo_support.py, tests/test_structure_config_limits.py, tests/test_structure_names.py, tests/test_structure_rename_drift.py, tests/test_structure_test_folders.py (tidy test files that import moved modules)
Baseline: 3515 tests, 183 assertions, recorded with the C2 method before RED starts. Slice base: 23c2550b7d097f6d90053e059927ea964cc5f758.

## Criteria

### C1 — each finding key is gone [CRITICAL]
**Must be true:** No finding key of this slice appears in the evidence packet of the slice diff.
**Evidence to check:**
- Run `uv run "${CLAUDE_PLUGIN_ROOT}/shared/structure_evidence.py" --base 23c2550b7d097f6d90053e059927ea964cc5f758 --out .cobuilder/rubrics/structure-tidy-step/evidence/slice-12-packet.json`.
- Search the packet for each finding key above.
**Scoring:**
- 1.0 — no finding key appears in the packet.
- 0.5 — some finding keys are gone, and the others still appear.
- 0.0 — no finding key is gone, or the script fails.

### C2 — test count and assertion count are unchanged [CRITICAL]
**Must be true:** The test count and the assertion count equal the baseline. A moved or
renamed test keeps its body.
**Evidence to check:**
- Run `uv run pytest tests -q --collect-only`. The last line gives the collected test count. Compare it with the baseline test count.
- Run `grep -rc "assert" the five tidy test files above`, where the tidy test files are the test files of the finding paths. Add the counts of all the files. Compare the sum with the baseline assertion count.
**Scoring:**
- 1.0 — both counts equal the baseline, and all tests pass.
- 0.5 — one count differs, and the RED report names a moved or renamed test with its body unchanged.
- 0.0 — a test is deleted, a test body changed, an assertion removed, or a count differs with no reason.

### C3 — contract drift and validation drift read zero
**Must be true:** The packet holds no `contract-drift` finding and no `validation-drift` finding for the slice diff.
**Evidence to check:** Read the `findings` list of the packet from C1 for these two signals.
**Scoring:**
- 1.0 — the packet holds no finding of either signal.
- 0.5 — the packet holds one finding of either signal, and the Structure block names a caller that stays safe.
- 0.0 — the packet holds two or more findings, or a caller is at risk.

### C4 — the diff stays inside the finding paths and their tests
**Must be true:** Each file that the slice diff changes is a finding path, or a test file for one.
**Evidence to check:** Run `git diff --name-only 23c2550b7d097f6d90053e059927ea964cc5f758` and `git status --porcelain`.
Compare each path with the finding paths above.
**Scoring:**
- 1.0 — every changed file is a finding path or a test file for one.
- 0.5 — one changed file lies outside, and the GREEN report names the reason.
- 0.0 — two or more files lie outside, or no reason is given.

## Regression check
- All tests that passed before this slice must still pass.
- No file of a later slice changes.

## Out of scope — do not penalise
- A behaviour change. A tidy slice changes no behaviour.
- A new behaviour test. RED in tidy mode writes none.
- A finding key that this slice does not name.
