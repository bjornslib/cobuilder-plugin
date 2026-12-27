# Status: openrig-borrowings

These gates cover epics E0 and E1 of the design `openrig-borrowings`. On
2026-12-27 the engineer approved everything that was left, with slice 7, the new
grant guards in slice 1, and the one-commit update of team lead state. No code is
written.

- Gate 1 — Product: APPROVED 2026-12-26
  view: #/openrig-borrowings/build/plan/product
- Gate 2 — Architecture: APPROVED 2026-12-26
  view: #/openrig-borrowings/build/plan/architecture
- Gate 2b — Interaction design: n/a (no UI) — Screens: "no UI change"
- Gate 3 — Program Design: APPROVED 2026-12-27
  view: #/openrig-borrowings/build/plan/program
- Gate 4 — Slice plan, epic designs, and rubrics: APPROVED 2026-12-27
  view: #/openrig-borrowings/build/epics
  - 4a Slice plan: APPROVED 2026-12-27
  - 4b Epic technical solution designs: APPROVED 2026-12-27
  - 4c Blind rubrics: APPROVED 2026-12-27

**Superseded on 2026-12-27.** The approvals below were given on a design that did
not see `design/priority-dev-board`. The engineer approved the new design on that
day, and this plan is written again, one gate at a time. Do not build from it.
The named grant rule of epic E0 is built in part outside this plan, at the
engineer's request, in the commits of that day that start with `priority-dev:`.

Design mode: openrig-borrowings
Memory (Gate 1): absent
Memory (before Gate 3, or Gate 2): absent

## Slices

- [ ] Slice 1 — A name that only the model wrote starts nothing   score: —   note: —
- [ ] Slice 7 — A session file that is a link reads nothing   score: —   note: —
- [ ] Slice 2 — After a restart the team leads are still there   score: —   note: —
- [ ] Slice 3 — A steer wakes a restored team lead   score: —   note: —
- [ ] Slice 4 — After a restart, missed work and lost steers are found   score: —   note: —
- [ ] Slice 5 — Job files survive a machine restart   score: —   note: —
- [ ] Slice 6 — The live restart report   score: —   note: —

## Escalated

## Notes for a fresh session

- The tracker holds no records for this program. A fresh clone has no beads
  database, and setup needs the engineer's consent. This file was written from
  the template. Regenerate it after the tracker setup.
- Glossary: `DDD-VOCABULARY.md` holds `Team lead state`, `Grant`, `Team lead
  mark`, and `Lost steer`.
- Baseline on 2026-12-26: `npm test --workspace=priority-dev-durable-host`
  gave 92 files and 991 passed, 1 skipped.
- `habit-hooks --version` was not checked in this session. Check it before
  slice 1.
- The boundary records were refreshed on 2026-12-26. A shallow clone reads them
  as stale, so fetch the full history first.
- Slice 6 needs the Lightning studio. The cloud session that wrote this plan cannot reach it.
- The engineer asked on 2026-12-26 for web settings (assigned repos, and model
  names). They are epic E7 in the design, with ADR-0060. They have no gates yet.
- A draft review found five faults in the first E1 plan. The engineer approved
  the five changes on 2026-12-26, and the plan and rubrics hold them: the model is
  recorded at start, the exact model id is checked, the saved model wins over
  `--pi-arg`, a lost steer keeps its record, and slice 5 keeps job files on disk.
- Slices 6 and the live parts of other slices need the team lead machine.
- Found on 2026-12-26 while drafting E2: the answer box quotes the steer text
  into your message, so a name that the model wrote would count as yours. Slice 1
  and its rubric now fix it.
- Found on 2026-12-26: the host runs `cat` on the session file of a team lead
  outside the sandbox, and the team lead can put a link there. This is in the
  code today. Slice 7 fixes it.
- `restore-and-resume.md` holds the restart test results behind Gates 2 and 3.
