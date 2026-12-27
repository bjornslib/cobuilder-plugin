# Status: openrig-borrowings-phase-2

These gates cover epics E7 and E2 to E6 of the design `openrig-borrowings`. On
2026-12-27 the engineer approved every gate, and agreed with each default in
`01-product.md`. No code is written.

- Gate 1 — Product: APPROVED 2026-12-27
  view: #/openrig-borrowings-phase-2/build/plan/product
- Gate 2 — Architecture: APPROVED 2026-12-27
  view: #/openrig-borrowings-phase-2/build/plan/architecture
- Gate 2b — Interaction design: APPROVED 2026-12-27
- Gate 3 — Program Design: APPROVED 2026-12-27
  view: #/openrig-borrowings-phase-2/build/plan/program
- Gate 4 — Slice plan, epic designs, and rubrics: APPROVED 2026-12-27
  view: #/openrig-borrowings-phase-2/build/epics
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

- [ ] Slice 1 — The page sets the models for new sessions   score: —   note: —
- [ ] Slice 2 — The repo list limits which repos a task may name   score: —   note: —
- [ ] Slice 3 — New team leads start their sub agents on your default model   score: —   note: —
- [ ] Slice 4 — An Escalate answer opens an item that you can answer   score: —   note: —
- [ ] Slice 5 — Every item closes with one reason and keeps a record   score: —   note: —
- [ ] Slice 6 — A team lead that ends asks you   score: —   note: —
- [ ] Slice 7 — A day report on the web page   score: —   note: —
- [ ] Slice 8 — The day report reaches Telegram once a day   score: —   note: —
- [ ] Slice 9 — The page shows the own session of a team lead   score: —   note: —
- [ ] Slice 10 — Each team lead shows a true state with its age, context, and cost   score: —   note: —
- [ ] Slice 11 — A job with a check shows met only after the host ran it   score: —   note: —
- [ ] Slice 12 — Your goal words arrive with each stop   score: —   note: —
- [ ] Slice 13 — A silent stop is reported once   score: —   note: —
- [ ] Slice 14 — A bad team file fails with the exact reason   score: —   note: —
- [ ] Slice 15 — A confirmed card starts the job of a team file   score: —   note: —

## Escalated

## Notes for a fresh session

- Build all of `docs/plans/openrig-borrowings/` (E0 and E1) first. These slices
  use its grant rule, its saved team lead state, and its safe session read.
- Run the full test suite on Linux. Some tests need GNU `dd`, `/proc`, or
  `bwrap`, and your macOS machine has not all of them.
- The questions that only the engineer can answer are in `01-product.md`.
- The approval of 2026-12-27 covers every epic here. Ask again only when a build
  changes a decision.
- The tracker holds no records. Setup needs the engineer's consent.
