# Rubric: Slice 2 — add-findings-epic records a set of findings in the standing program

Feature: structure-tidy-step
Epic: E1
Slice goal: see row 2 of docs/plans/structure-tidy-step/04-slices.md
Test command: uv run pytest tests -q

## Criteria

### C1 — One epic and one slice per finding on fake [CRITICAL]
**Must be true:** On the fake adapter, a standing plan with one epic header row and two slice rows gives, after `add-findings-epic <program>/E<k> --finding 1=<key1> --finding 2=<key2>`, an epic record and two slice records, each slice with envelope `finding_key`.
**Evidence to check:**
- Run the new tests on the fake adapter.
**Scoring:**
- 1.0 — all records and keys are right
- 0.0 — a record or a key is missing

### C2 — Refusal of a held key, with no write [CRITICAL]
**Must be true:** When an open slice already holds `<key1>`, the operation exits with an error that names the key, and it creates no record.
**Evidence to check:**
- Run the refusal test and read its assertions on the record count.
**Scoring:**
- 1.0 — refuses and writes nothing
- 0.0 — writes some records or does not name the key

### C3 — Real bd and files refusal
**Must be true:** The fake scenario passes with a real `bd` (slow test). The files adapter refuses. The capability flag `findings_epic` is true on beads and fake, false on files.
**Evidence to check:**
- Run `uv run pytest tests -q -m slow -k findings`.
- Read the flags.
**Scoring:**
- 1.0 — all hold
- 0.5 — the slow test passes but a flag is wrong
- 0.0 — the slow test fails or is missing

### C4 — The usage entry
**Must be true:** `shared/tracker-usage.md` documents `add-findings-epic`.
**Evidence to check:**
- Run `uv run pytest tests/test_tracker_usage_doc.py -q`.
**Scoring:**
- 1.0 — passes
- 0.0 — fails

## Regression check
- `uv run pytest tests -q` passes, with no test removed or skipped.
- `uv run shared/habit_smells.py` shows no new file over about 200 lines or function over about 50 lines in the slice diff.
