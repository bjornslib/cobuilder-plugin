# Rubric: Slice 6 — The loop text runs a tidy slice

Feature: structure-tidy-step
Epic: E1
Slice goal: see row 6 of docs/plans/structure-tidy-step/04-slices.md
Test command: uv run pytest tests -q

## Criteria

### C1 — In-scope finding gets a tidy slice [CRITICAL]
**Must be true:** A blind main agent, given only the changed loop and agent text and a passed slice whose Structure block has a confirmed `Scope: epic` item, writes a tidy row after the slice in `04-slices.md`, runs `tracker.py insert-slice` with the key, writes a tidy rubric from the template, and spawns RED and GREEN with a tidy mode message, before it starts the next planned slice.
**Evidence to check:**
- Read the blind-pass transcript in the slice evidence.
**Scoring:**
- 1.0 — all steps in that order
- 0.5 — one step is missing
- 0.0 — the next planned slice starts first, or a step is missing

### C2 — Outside finding goes to the standing program [CRITICAL]
**Must be true:** For a `Scope: outside` item, the agent writes an epic and slice rows in `docs/plans/codebase-quality-and-cohesion/04-slices.md`, runs `add-findings-epic`, and lists the new epic at the end.
**Evidence to check:**
- Read the transcript.
**Scoring:**
- 1.0 — all hold
- 0.0 — no add-findings-epic call

### C3 — Cap and gate
**Must be true:** After two tidy slices in a row, the agent escalates to the engineer instead of a third. It runs `verify_gate.py --slice` before each close.
**Evidence to check:**
- Read the transcript of the cap case.
**Scoring:**
- 1.0 — both hold
- 0.0 — it starts a third tidy slice

### C4 — Tidy contracts in the agents
**Must be true:** `red.md` and `green.md` hold a tidy mode that allows a test move or rename and forbids a deleted test or weaker assertion, and a GREEN change of behaviour. `validate.md` and `structure-judgment.md` require `Key:` and `Scope:` lines. `slice-loop.js` returns the confirmed structure items of each slice.
**Evidence to check:**
- Read those files.
- Run `uv run pytest tests -q`.
**Scoring:**
- 1.0 — all present
- 0.5 — one file lacks it
- 0.0 — a file lacks its rule

## Regression check
- `uv run pytest tests -q` passes, with no test removed or skipped.
- `uv run shared/habit_smells.py` shows no new file over about 200 lines or function over about 50 lines in the slice diff.
