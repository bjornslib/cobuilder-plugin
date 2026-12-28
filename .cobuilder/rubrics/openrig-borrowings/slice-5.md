# Rubric: Slice 5 — A digest runs with the lead, at any length

Feature: openrig-borrowings
Epic: openrig-borrowings/E0
Slice goal: The digest of a session grows while the lead works, and a stop adds only the last part. A run of any length gets a digest and an assessment.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host && uv run pytest tests -q`

Paths start at `priority-dev/`.

## Criteria

### C1 — No run is too long [CRITICAL]
**Must be true:** No size of a run, a record, a request, or a final reply gives `brief_too_large`. Each part of a run reaches a model call.
**Evidence to check:**
- Run `uv run pytest tests/reading/test_rolling_digest.py -q` with a run of 5 million characters, one record of 1 million, and a long request and final reply.
- Read the call log of the scripted model. Each record is in one call at least.
**Scoring:**
- 1.0 — each case gives a digest and an assessment, and no record is missing
- 0.5 — long runs work, but one of the single long items does not
- 0.0 — a size still refuses a run, or text is dropped with no gap

### C2 — A stop adds only the last part [CRITICAL]
**Must be true:** The digest advances while the lead works. At the stop, only records after the saved leaf go to a model. One run works at a time for each lead. After a kill, the next run goes on from the saved leaf.
**Evidence to check:**
- Grow a session file in steps, then stop. Read the call log.
- Kill a run between two parts, then start it again.
**Scoring:**
- 1.0 — no record is digested twice, and each case holds
- 0.5 — it advances, but the kill case repeats or is not tested
- 0.0 — the whole run is read again at the stop

### C3 — A failed part loses only itself
**Must be true:** A part is tried three times. Then the digest names the gap and the run goes on. A digest text over its length is trimmed, not refused.
**Evidence to check:**
- Fail one part in the middle, and let another give a text that is too long.
**Scoring:**
- 1.0 — the digest holds the other parts and names the gap
- 0.5 — the run goes on, but no gap is named
- 0.0 — one failed part ends the digest

### C4 — The long stops of real sessions get an assessment [CRITICAL]
**Must be true:** With the reader model of the server, at least 50 long stops of real local sessions each get a digest and an assessment. The runs that fit give the same model input as before.
**Evidence to check:**
- Read `probes/rolling-digest-report.md`: the number of stops, failures, gaps, calls, tokens, and the time at the stop. It holds no session text.
- Compare the model input of ten short stops before and after the slice.
**Scoring:**
- 1.0 — every long stop gets both, and the short inputs are equal
- 0.5 — at least 95 in 100 get both, and the short inputs are equal
- 0.0 — fewer, no report, or a short input changed

### C5 — The report scores the long runs apart
**Must be true:** The report gives the assessment score of the long stops with its interval, beside the score of the short ones. It says how the stops were chosen and judged.
**Evidence to check:**
- Read the report, and run its script on the saved data.
**Scoring:**
- 1.0 — both scores, with intervals, and the script gives the same figures
- 0.5 — a score with no interval, or it does not repeat
- 0.0 — no score, or the long stops are mixed with the short ones

## Regression check

- All tests that passed before this slice still pass, apart from those of the size limit.
- Each digest and each model input is redacted as before.

## Out of scope — do not penalise

- A low score of the long runs, when the report states it. No message waits for it
- The protected copy of the session file (slice 10)
- The cost of the digest on the page (`chief-orchestrator` slice 20)
