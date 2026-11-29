---
title: "Tidy Rubric (Structure Tidy Slice)"
status: active
type: reference
---

# Writing the tidy rubric

The main agent writes one tidy rubric for each tidy slice. It writes the rubric from the
template in section 2, before RED starts. VALIDATE is the only role that reads it. RED and
GREEN never read it (ADR-0051, decision 4).

The rubric has four fixed criteria. The main agent fills the blanks only. It does not add,
drop, or reword a criterion.

## 1. What a tidy rubric checks

A tidy slice moves code and changes no behaviour. The four criteria check that:

- each finding key of the slice is gone,
- the test count and the assertion count stay the same,
- the drift signals read zero,
- the diff stays inside the finding paths and their tests.

C1 and C2 are CRITICAL. A failed critical criterion blocks the tidy slice.

## 2. Template

```markdown
# Rubric: Slice <T> — tidy of <epic-id>

Feature: <feature-slug>
Epic: <epic-id>
Slice goal: Move or rename code for the finding keys below. Change no behaviour.
Test command: <the exact command that runs the test suite>
Finding keys:
- <finding key>
Finding paths:
- <file or folder path of each finding>
Baseline: <test count> tests, <assertion count> assertions, recorded with the C2 method before RED starts.

## Criteria

### C1 — each finding key is gone [CRITICAL]
**Must be true:** No finding key of this slice appears in the evidence packet of the slice diff.
**Evidence to check:**
- Run `uv run "${CLAUDE_PLUGIN_ROOT}/shared/structure_evidence.py" --base <slice base> --out <packet path>`.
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
- Run `grep -rc "assert" <tidy test files>`, where the tidy test files are the test files of the finding paths. Add the counts of all the files. Compare the sum with the baseline assertion count.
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
**Evidence to check:** Run `git diff --name-only <slice base>` and `git status --porcelain`.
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
```

## 3. Filling the blanks

1. Copy the template to `.cobuilder/rubrics/<slug>/slice-<T>.md`.
2. Fill the feature, the epic, the test command, the finding keys, and the finding paths.
3. Record the baseline test count and assertion count before RED starts. Use the two commands of C2.
4. Leave the criteria and their scoring as written.
