# Status: openrig-borrowings-phase-2

These gates cover epics E7 and E2 to E6 of the design `openrig-borrowings`.
On 2026-12-26 the engineer approved the design and asked for these epics to be
detailed. No gate here is approved yet. No code is written.

- Gate 1 — Product: pending
- Gate 2 — Architecture: pending
- Gate 2b — Interaction design: pending
- Gate 3 — Program Design: pending
- Gate 4 — Slice plan, epic designs, and rubrics: pending
  - 4a Slice plan: pending
  - 4b Epic technical solution designs: pending
  - 4c Blind rubrics: pending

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
- Show each epic design, its slices, and the interaction design to the engineer,
  and get approval, before you build that epic.
- The tracker holds no records. Setup needs the engineer's consent.
