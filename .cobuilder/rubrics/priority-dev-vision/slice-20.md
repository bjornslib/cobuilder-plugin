# Rubric: Slice 20 — The orchestrator score after tuning

Feature: priority-dev-vision
Epic: priority-dev-vision/E3
Slice goal: `score-report.md` gives a second run on the labels as the engineer corrected them, with orchestrator instructions built from his answers in sessions outside the set. It shows both runs with their intervals, and says whether the tuned run reaches 0.60. Under 0.60 the report names abort gate 2 again
Test command: `cd priority-dev && npm test --workspace probes/answer_quality`

## Criteria

### C1 — Both runs and the bar are stated [CRITICAL]
**Must be true:** `score-report.md` gives the first run (mean 0.550, interval 0.472 to 0.629) and the tuned run, each with n, mean, a 95% interval, the orchestrator model, and the judge model. A plain sentence says whether the tuned mean reaches 0.60. Under 0.60 it names abort gate 2. The tuned run saves its answers and judge replies in a Git-ignored file, so the mean can be recomputed.
**Evidence to check:**
- Recompute the tuned mean and interval from the saved file, and compare them with the report.
**Scoring:**
- 1.0 — both runs, the bar sentence, and the recomputed mean matches
- 0.5 — the tuned run with no saved outputs, or no interval
- 0.0 — no tuned run, or the mean does not match

### C2 — The tuning material never comes from the scored set [CRITICAL]
**Must be true:** The instructions or examples that the tuned orchestrator gets come only from sessions whose files are not in the question set. No reference answer of the set appears in them. The judge prompt and the judge model are the same as in the first run.
**Evidence to check:**
- Compare the session files of the tuning material with the `sessionFile` values of the set.
- Search the tuning material for 60-character substrings of each reference.
- Diff `judge-prompt.md` against the first run.
**Scoring:**
- 1.0 — no overlap, no reference text, and the same judge
- 0.5 — —
- 0.0 — any overlap, any reference text, or a changed judge

### C3 — The label changes are recorded
**Must be true:** Each label that the engineer corrected, dropped, or kept is recorded with `confirmedBy` set to the engineer, and the report states how many rows changed and how many were dropped. The set still holds at least 80 rows, or the report says that it does not.
**Evidence to check:**
- Run `node team_lead_question.ts <set>` and read its JSON.
- Read the label section of the report.
**Scoring:**
- 1.0 — the changes are counted, and the check passes or the report states the shortfall
- 0.5 — the changes are applied but not counted
- 0.0 — no record of the engineer's feedback

### C4 — The record keeps secrets out
**Must be true:** No API key, bot token, SSH key, or `.env` value, and no 60-character substring of a question, last response, or reference, appears in a committed file.
**Evidence to check:**
- `grep -inE 'sk-|api[_-]?key|token|bearer|BEGIN .*PRIVATE'` over the committed files of the slice.
- A 60-character substring scan of the committed files against the Git-ignored set.
**Scoring:**
- 1.0 — no secret and no private text, and both scans are quoted in the attempt file
- 0.5 — —
- 0.0 — a secret or private text appears

### C5 — Escalations are counted and flagged
**Must be true:** An answer that starts with `Escalate:` is an escalation to the engineer. The report gives the number of escalations in each run. It lists, for each run, the ids of the escalations on a row whose corrected reference is an answer and not an escalation. The orchestrator instructions tell the tuned orchestrator to escalate in that form. The mean and the judge stay as they are.
**Evidence to check:**
- Count the `Escalate:` answers and the flagged ids in each saved answers file against the corrected set, and compare them with the report.
- Read the instructions file of the tuned run.
**Scoring:**
- 1.0 — both counts and both flag lists match the saved files
- 0.5 — the counts match, but a flag list is missing or wrong
- 0.0 — no escalation count

## Regression check

- All tests that passed before this slice must still pass.
- Files outside the slice scope must remain unchanged. Scope: priority-dev/probes/answer_quality/, priority-dev/fixtures/real/ (Git-ignored), and the evidence file of this slice.
