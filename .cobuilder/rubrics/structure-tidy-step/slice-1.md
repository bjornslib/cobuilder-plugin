# Rubric: Slice 1 — Tracer: insert-slice

Feature: structure-tidy-step
Epic: E1
Slice goal: see row 1 of docs/plans/structure-tidy-step/04-slices.md
Test command: uv run pytest tests -q

## Criteria

### C1 — insert-slice creates a blocked tidy slice on fake [CRITICAL]
**Must be true:** On the fake adapter, a plan with rows 1, 2 in one epic and a later row 3 written between them gives, after `insert-slice <program>/3`, a record 3 with envelope `tidy: true` and the given `finding_keys`, blocked by slice 1. Slice 2 is then blocked by slice 3, not by slice 1.
**Evidence to check:**
- Run the new insert-slice tests on the fake adapter.
- Read the records that the test asserts.
**Scoring:**
- 1.0 — all three facts hold
- 0.0 — any fact is missing

### C2 — The same on a real bd [CRITICAL]
**Must be true:** The same scenario passes with a real `bd` in a temporary folder.
**Evidence to check:**
- Run the new test that carries the `slow` marker: `uv run pytest tests -q -m slow -k insert`.
**Scoring:**
- 1.0 — the slow test passes
- 0.0 — it fails or does not exist

### C3 — The files adapter refuses and the flag shows
**Must be true:** The files adapter refuses insert-slice with its normal refusal. `tracker.py doctor` on beads shows `insert_slice: true` in capabilities, and files reports false.
**Evidence to check:**
- Run the refusal test.
- Read `Capabilities` and each adapter's value.
**Scoring:**
- 1.0 — both hold
- 0.5 — one holds
- 0.0 — either is missing

### C4 — The CLI and the usage entry
**Must be true:** `tracker.py insert-slice <id> --plans-dir <dir> --finding-key <k>` works, and `shared/tracker-usage.md` has an entry for it.
**Evidence to check:**
- Run `uv run pytest tests/test_tracker_usage_doc.py -q`.
- Run the CLI on a scratch plan with the fake adapter, if a test does so.
**Scoring:**
- 1.0 — both hold
- 0.0 — the entry or the CLI is missing

### C5 — No bd outside the adapter [CRITICAL]
**Must be true:** No `bd` call appears outside `shared/tracker_port/beads*.py` and `bd_runner.py`.
**Evidence to check:**
- Run `uv run pytest tests/test_tracker_docs.py -q`.
**Scoring:**
- 1.0 — passes
- 0.0 — fails

## Regression check
- `uv run pytest tests -q` passes, with no test removed or skipped.
- `uv run shared/habit_smells.py` shows no new file over about 200 lines or function over about 50 lines in the slice diff.
