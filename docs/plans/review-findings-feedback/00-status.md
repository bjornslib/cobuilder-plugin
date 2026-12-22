# Status: review-findings-feedback

- Gate 1 — Product: APPROVED 2026-12-20 (delegated: the engineer pre-approved all gates in chat)
- Gate 2 — Architecture: APPROVED 2026-12-20 (delegated: the engineer pre-approved all gates in chat)
- Gate 2b — Interaction design: n/a (declined) — Screens: "the report page has plain page controls and no design was supplied"
- Gate 3 — Program Design: APPROVED 2026-12-20 (delegated: the engineer pre-approved all gates in chat)
- Gate 4 — Slice plan, epic designs, and rubrics: APPROVED 2026-12-20 (delegated: the engineer pre-approved all gates in chat)
  - 4a Slice plan: pending
  - 4b Epic technical solution designs: pending
  - 4c Blind rubrics: pending

Design mode: review-findings-feedback
Memory (Gate 1): absent
Memory (before Gate 3, or Gate 2): absent

## Slices

## Escalated

## Notes for a fresh session
- The engineer pre-approved all gates in chat on 2026-12-20. Gate 2b is n/a (declined): no design was supplied.
- In the local pi session, the role files are callable as the agent types red, green, validate, and vocabulary, through links in the main checkout's .pi/agents/. From 2026-12-21, RED and GREEN use the local Qwen4 Cloudroom model (llama-server=http://127.0.0.1:8080/davidondrej/Qwen4-35B-A3B-Cloudroom-GGUF:3bit). VALIDATE uses Sonnet 5.5 at medium effort, and vocabulary uses Haiku at high effort.
- 2026-12-21, decision D1: scan writes its record in each case and exits 1 when available or run_complete is false. Slice 3 runs again from RED, and its rubric C2 changed.
- 2026-12-21, decision D2: each row starts at the mark its judgment recommends (debt to fix, false or accepted to drop, unjudged to undecided). Copy lists every fix and drop row, preselected rows included. The gate does not change. ADR-0051 was revised in place, and the slice 4 and 5 rubrics changed.
- Backlog (2026-12-21): shared/habit_smells.py `collect` is over the habit limits (complexity 12 > 10, 63 statements > 50), and the file is 215 lines (> 200). The findings predate this design. A later pass can split `collect` into a tool runner and an output parser, and move the runner to its own module. It is outside this design.
- 2026-12-22: slice 4 closed at 1.0 (attempt 2). GREEN wrote two of its tests, and the engineer accepted that. From slice 5 on, a test gap goes back to RED, and a gate fails GREEN when a test file changes. Carried to slice 5: rename the CSS class rf-mark to rf-recommended, and keep the hidden text box hidden (page.css gives it display: block).
- 2026-12-22: slice 5 closed at 1.0 (attempt 2). A browser check found that the example rows show no selected mark, because an example row and its list copy share one radio group (slice 4). The engineer chose two groups that the page script keeps in sync. A follow-up pass makes that change before slice 6.
- 2026-12-23: slice 6 closed at 1.0 (attempt 3). Attempts 1 and 2 showed that the prose did not state the judgment file shape, and that sub agents templated reasons. A small prose edit after the score states the judging rule once and says the template holds the marker pair, and no blind pass re-ran it. In pi, a workflow agent() has no turn limit, and one RED run looped for 11 hours, so each role now runs as a sub agent with max_turns. Carried to slice 7's RED: rename judgment_blocks, the judgment parameter of join_with_judgments, and _review_findings_judgment_refs_support.py to the glossary name judgment file.
- 2026-12-23: slice 7 closed at 1.0 (attempt 1). Carried to a short pass after slice 8, whose scope is prose only: a test that a marks file with no marks object fails the gate; a record whose findings is not a list gives a Python traceback in place of ok false; gate.py has no final newline.
- 2026-12-23: slice 8 closed at 1.0 (attempt 2). Attempt 1 failed because the blind agent printed the marks file before gate, so the order rule now comes first, as a ban. All eight slices are done. A short pass follows for the three slice 7 items and one test message.
