# Status: priority-dev-board

These gates cover epic E1 only. The engineer reviews the outcome of E1 before
E2 starts, pass or fail. E2 to E7 then get their own gates.

- Gate 1 — Product: APPROVED 2026-12-22
  view: #/priority-dev-board/build/plan/product
- Gate 2 — Architecture: APPROVED 2026-12-22
  view: #/priority-dev-board/build/plan/architecture
- Gate 2b — Interaction design: APPROVED 2026-12-22
- Gate 3 — Program Design: APPROVED 2026-12-22
  view: #/priority-dev-board/build/plan/program
- Gate 4 — Slice plan, epic designs, and rubrics: APPROVED 2026-12-22
  view: #/priority-dev-board/build/epics
  - 4a Slice plan: APPROVED 2026-12-22
  - 4b Epic technical solution designs: APPROVED 2026-12-22
  - 4c Blind rubrics: APPROVED 2026-12-22

Design mode: priority-dev-board
Memory (Gate 1): absent
Memory (before Gate 3, or Gate 2): absent

## Slices

- [x] Slice 1 — A seat posts with no model call   score: 1 on attempt 2   note: —
- [x] Slice 2 — A sandboxed team lead posts from Pi   score: 1 on attempt 1   note: —
- [x] Slice 3 — A host kill runs no board call twice   score: 0.9 on attempt 1   note: —
- [x] Slice 4 — Each interrupted call is reported   score: 0.9 on attempt 1   note: —
- [x] Slice 5 — The orchestrator reads the board and cannot write through it   score: 1 on attempt 2   note: —
- [x] Slice 6 — An orchestrator post passes the gate   score: 1 on attempt 1   note: —
- [x] Slice 7 — An Allow press posts the held post   score: 1 on attempt 1   note: —
- [x] Slice 8 — A host restart posts nothing twice   score: 1 on attempt 1   note: —
- [x] Slice 9 — A team lead's board call runs in its own seat   score: 1 on attempt 2   note: —
- [x] Slice 10 — A team lead process is answered over its pipe   score: 1 on attempt 1   note: —
- [x] Slice 11 — A sub agent gets no board tool   score: 1 on attempt 2   note: —
- [x] Slice 12 — A host restart runs no call twice and reports it   score: 1 on attempt 2   note: —
- [x] Slice 13 — The orchestrator starts a stopped team lead again   score: 1 on attempt 1   note: —
- [x] Slice 14 — A post that names the orchestrator wakes it once   score: 1 on attempt 2   note: —
- [x] Slice 15 — A restart reports each interrupted call to the orchestrator   score: 1 on attempt 1   note: —
- [x] Slice 16 — The policy decides a board steer   score: 1 on attempt 1   note: —
- [x] Slice 17 — A post that names a team lead wakes it   score: 1 on attempt 2   note: —
- [x] Slice 18 — A lead that waits on you needs your press   score: 1 on attempt 1   note: —

## Escalated

## Notes for a fresh session

- 2026-12-22: E5 planned under the same approval as E4 ("in parallel to the next epics"). He did not read the E5 gate documents or rubrics.
- 2026-12-22: asked to go on to E4, the engineer wrote "Yes, let's in parallel to the next epics also close the inherit_context loophole you identified" and that lead restart must be supported. Taken as approval to plan and build E4, E5, and E8. E6 waits for his screen design. He did not read the E4 gate documents or rubrics.
- 2026-12-22: asked "Shall I go on to E3, the team leads' board tool?", the engineer wrote "Go ahead!". Taken as approval to plan and build E3. He did not read the E3 gate documents or rubrics.
- 2026-12-22: the engineer wrote "Right. I don't want sub agents to see the messages, only the team lead. Yes, plan and implement E2." The agent took this as approval to plan and build E2. He did not read the E2 gate documents or rubrics. The gate dates above are for E1.

- 2026-12-22: the engineer approved the design "as recommended" and asked to see the outcome of E1.
- Glossary: `DDD-VOCABULARY.md` exists. Tracker: beads, native mapping. Habit coach: works.
- E2 also waits for current boundary records (`shared/boundary_check.py`).
- E6 has a web tab. The engineer supplies or approves its screen design at Gate 2b before E6 starts.
