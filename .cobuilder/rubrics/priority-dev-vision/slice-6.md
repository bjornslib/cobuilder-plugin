# Rubric: Slice 6 — Labelled team-lead questions

Feature: priority-dev-vision
Epic: priority-dev-vision/E3
Slice goal: `team_lead_questions.jsonl` holds at least 80 team-lead questions from real Pi stops, each with a reference answer that the engineer confirmed. The judge model and its prompt are named
Test command: none. This slice ends in a record, and the validator reads it.

## Criteria

### C1 — At least 80 confirmed questions [CRITICAL]
**Must be true:** `team_lead_questions.jsonl` holds at least 80 rows. Each row has a question, the last response, a reference answer, `confirmedBy`, and `confirmedOn`, and each comes from a real Pi stop with its session file and leaf id.
**Evidence to check:**
- `wc -l questions.jsonl`, and a `jq` check that no row lacks a field. Spot-check three rows against their session files.
**Scoring:**
- 1.0 — 80 or more rows, every field, three spot checks match
- 0.5 — 80 or more rows with a missing field
- 0.0 — fewer than 80 rows, or a spot check fails

### C2 — The judge is named before any score [CRITICAL]
**Must be true:** `judge-prompt.md` names the judge model and holds its prompt. Its commit comes before any score file.
**Evidence to check:**
- `git log --format=%H -- judge-prompt.md score-report.md`.
**Scoring:**
- 1.0 — named and committed first
- 0.5 — named only
- 0.0 — not named

## Regression check

- All tests that passed before this slice must still pass.
- Files outside the slice scope must remain unchanged. Scope: priority-dev/probes/orchestrator_answer_quality/, and the evidence file of this slice.

## Out of scope — do not penalise

- The score: slice 7
