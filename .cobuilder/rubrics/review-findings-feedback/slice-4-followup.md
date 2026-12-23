# Rubric: Slice 4 follow-up - both rows of an example show the mark

Feature: review-findings-feedback
Epic: review-findings-feedback/E2
Goal: an example row and its copy in the closed list each have their own radio group, and `page.js` keeps the two at the same mark. The engineer chose this on 2026-12-22, after a browser showed no selected mark on any example row.
Test command: `uv run pytest tests -q`
`<base>` below is the follow-up base that the orchestrator gives in the spawn message.
Score rule: each criterion has a weight, and the weights sum to 1.0. A CRITICAL criterion below 1.0 blocks acceptance.

## How to check in a browser
Render a report from a record that has at least four judgment values and a type with more than three findings. Then open it with the `agent-browser` command (`agent-browser --allow-file-access open file://<path>`, `agent-browser eval "<js>"`, `agent-browser close`). A check of the HTML text alone does not count for C1 or C2.

## Criteria

### C1 - Each row shows its recommended mark on load [CRITICAL]
**Weight:** 0.35
**Must be true:** In the browser, every row, among the examples and in the closed list, has one `input:checked`, and its value equals `data-recommended` of the row.
**Scoring:**
- 1.0 - every row, counted in the browser.
- 0.0 - one row has no checked input or a wrong one.

### C2 - A change shows on both copies and reaches the marks file [CRITICAL]
**Weight:** 0.35
**Must be true:** In the browser, a click on the example copy changes the list copy to the same mark, and a click on the list copy changes the example copy. After each click, Copy gives one entry for the key with the new mark, and no entry when the mark is `undecided`. The text of the recommended mark on both rows is the same as before the click.
**Scoring:**
- 1.0 - both directions, the marks file, and the recommended text.
- 0.5 - the sync and the marks file hold, but the recommended text changes.
- 0.0 - one direction does not sync, or the marks file is wrong.

### C3 - Tests pin the behaviour
**Weight:** 0.20
**Must be true:** A render test fails when two rows share a radio group name. A node test fails when a change on one copy does not reach the other. The test that required a shared group name is replaced. No other assertion of the base is removed or made weaker.
**Evidence to check:** Read `git diff <base> -- tests/`. Map each removed assertion to the one that replaces it.
**Scoring:**
- 1.0 - both tests exist and would fail without the behaviour.
- 0.5 - one of the two is missing.
- 0.0 - both are missing, or an unrelated assertion was weakened.

### C4 - The suite passes and the code keeps inside the habit limits
**Weight:** 0.10
**Must be true:** The full suite passes. Each changed file has about 200 lines or fewer, and each function about 50 lines or fewer and a complexity of 10 or less. No third-party import and no file that the report loads.
**Scoring:**
- 1.0 - all hold.
- 0.5 - one breach by less than 20 percent.
- 0.0 - a test fails, or a larger breach.

## Out of scope - do not penalise
- The review-mode steps (slice 6) and the gate (slice 7).
- The folder-crowding advice for `tests/` and `shared/`.
