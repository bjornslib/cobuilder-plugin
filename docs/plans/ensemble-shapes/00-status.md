# Status: ensemble-shapes

These gates cover epics S1 to S6 of the design `ensemble-shapes` and ADR-0067.
Every unapproved gate waits for the engineer.

- Gate 1 — Product: APPROVED 2026-12-31
  view: #/ensemble-shapes/build/plan/product
- Gate 2 — Architecture: APPROVED 2027-01-01
  view: #/ensemble-shapes/build/plan/architecture
- Gate 2b — Interaction design: APPROVED 2027-01-01
- Gate 3 — Program Design: APPROVED 2027-01-01
  view: #/ensemble-shapes/build/plan/program
- Gate 4 — Slice plan, epic designs, and rubrics: APPROVED 2027-01-01
  view: #/ensemble-shapes/build/epics
  - 4a Slice plan: APPROVED 2026-12-31
  - 4b Epic technical solution designs: APPROVED 2027-01-01
  - 4c Blind rubrics: APPROVED 2027-01-01

Design mode: ensemble-shapes
Memory (Gate 1): absent
Memory (before Gate 3, or Gate 2): absent

## Slices

- [x] Slice 1 — A provider failure shows as one   score: 1 on attempt 2   note: Attempt 1 0.625 FAIL; Attempt 2 1.00 PASS after RED/GREEN
- [x] Slice 2 — The host tries again, then changes the model   score: 1 on attempt 2   note: Attempt 1 0.625 FAIL; Attempt 2 1.00 PASS after RED/GREEN (4 bugs fixed + SIGKILL)
- [x] Slice 3 — Settings holds the fallbacks   score: 1 on attempt 2   note: Attempt 1 0.75 FAIL; Attempt 2 1.00 PASS after RED/GREEN (+14 tests + live reload)
- [ ] Slice 4 — A live record proves the recovery   score: —   note: pending
- [x] Slice 5 — You set a budget for a goal and see the spend   score: 1 on attempt 2   note: Attempt 1 0.75 FAIL; Attempt 2 1.00 PASS
- [x] Slice 6 — A goal stops at its budget   score: 1 on attempt 2   note: Attempt 1 0.625 FAIL; Attempt 2 1.00 PASS
- [x] Slice 7 — One description starts a team lead   score: 1 on attempt 1   note: Attempt 1 1.00 PASS
- [x] Slice 8 — One call takes a team lead down   score: 1 on attempt 1   note: Attempt 1 1.00 PASS
- [x] Slice 9 — A YAML file describes a shape   score: 1 on attempt 1   note: Attempt 1 1.00 PASS
- [x] Slice 10 — One repo approval counts for the goal   score: 1 on attempt 2   note: Attempt 1 0.67 FAIL; Attempt 2 1.00 PASS
- [x] Slice 11 — No stop loses work   score: 1 on attempt 2   note: Attempt 1 0.83 FAIL; Attempt 2 1.00 PASS
- [x] Slice 12 — The host pushes the commits of a team lead   score: 1 on attempt 1   note: Attempt 1 1.00 PASS
- [x] Slice 13 — A team lead knows when it is behind   score: 1 on attempt 1   note: Attempt 1 1.00 PASS
- [x] Slice 14 — The orchestrator chooses the work folder   score: 1 on attempt 1   note: Attempt 1 1.00 PASS
- [ ] Slice 15 — The page shows the shape and its reason   score: —   note: pending
- [ ] Slice 16 — A builder and a reviewer work as a pair   score: —   note: pending
- [ ] Slice 17 — Several team leads split a goal   score: —   note: pending
- [ ] Slice 18 — Specialists agree on one answer   score: —   note: pending
- [ ] Slice 19 — The chief starts and stops ensembles inside your goal   score: —   note: pending
- [ ] Slice 20 — A YAML file describes a swarm   score: —   note: pending
- [ ] Slice 21 — The chief combines two ensembles   score: —   note: pending

## Escalated

## Notes for a fresh session

- Gate 1 and Gate 4a were approved on 2026-12-31 (`01-product.md`, `04-slices.md`, ADR-0067).
- Epic S1 (slices 1 to 3) was built before the plan on branch `design/openrig-borrowings` (`f8752d49`, `73d7d630`). Score slices 1 to 3 with a validator before building slice 4 or S2.
- Gate 2b covers the three screen additions named in `01-product.md`: the Settings Fallbacks field (built in slice 3), the goal spend and budget row, and the ensemble shape row.
- Build order: `ensemble-shapes` S1 to S4 (slices 1 to 14), then `chief-orchestrator` C1 to C3, then `ensemble-shapes` S5 and S6 (slices 15 to 21).
- Slices 5 and 6 (S2) replace `chief-orchestrator` slices 20 and 21 (C6). Do not build them twice.
- Live slice 4 needs OpenRouter credit and studio access from the engineer.
- Record the program and gate approvals in `shared/tracker.py` after the engineer approves them. Do not run `regenerate-status-files` before syncing the Mac tracker.
