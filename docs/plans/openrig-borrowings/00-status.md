# Status: openrig-borrowings

These gates cover epics E0 to E8 of the design `openrig-borrowings`. The plan
starts from the end state of board E8 and E9 of `priority-dev-board`. It replaces
the earlier plans of this program, which described older code. Git holds them.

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

- [ ] Slice 1 — Only your starting message gives a name   score: —   note: —
- [ ] Slice 2 — A press gives what your message did not name   score: —   note: —
- [ ] Slice 3 — Each repo job has its own clone   score: —   note: —
- [ ] Slice 4 — The inspector reads only the job folder   score: —   note: —
- [ ] Slice 5 — A session file that is a link reads nothing   score: —   note: —
- [ ] Slice 6 — An old record starts with no secret   score: —   note: —
- [ ] Slice 7 — A restarted team lead keeps its model   score: —   note: —
- [ ] Slice 8 — A steer wakes a stopped team lead   score: —   note: —
- [ ] Slice 9 — After a restart, missed work and lost steers are found   score: —   note: —
- [ ] Slice 10 — Job files survive a machine restart   score: —   note: —
- [ ] Slice 11 — The live restart report   score: —   note: —
- [ ] Slice 12 — The page sets the models for new sessions   score: —   note: —
- [ ] Slice 13 — The repo list limits which repos a task may name   score: —   note: —
- [ ] Slice 14 — New team leads start their sub agents on your default model   score: —   note: —
- [ ] Slice 15 — An Escalate answer opens an item that you can answer   score: —   note: —
- [ ] Slice 16 — Every item closes with one reason and keeps a record   score: —   note: —
- [ ] Slice 17 — A team lead that ends asks you   score: —   note: —
- [ ] Slice 18 — A day report on the web page   score: —   note: —
- [ ] Slice 19 — The day report reaches Telegram once a day   score: —   note: —
- [ ] Slice 20 — The page shows the own session of a team lead   score: —   note: —
- [ ] Slice 21 — Each team lead shows a true state with its age, context, and cost   score: —   note: —
- [ ] Slice 22 — A job with a check shows met only after the host ran it   score: —   note: —
- [ ] Slice 23 — Your goal words arrive with each stop   score: —   note: —
- [ ] Slice 24 — A silent stop is reported once   score: —   note: —
- [ ] Slice 25 — A bad team file fails with the exact reason   score: —   note: —
- [ ] Slice 26 — A confirmed card starts the job of a team file   score: —   note: —

## Escalated

## Notes for a fresh session

- Do not build. The engineer finishes board E8 and E9 first, then asks for a
  review.
- Before the review, compare each file in `02-architecture.md` with the code.
- On 2026-12-27 the safe read moved from epic E1 to epic E8. Its slice number
  changed from 6 to 5, and the old records slice changed from 5 to 6.
- No rubric is written.
- The tracker holds no records for this program, and setup needs the engineer's
  consent. This file was written from the template.
- Epic E0 is built in part, in the commits `a4ad56a6`, `cbb49d6f`, and
  `b26f0c3a`. They are on this branch. Slice 1 closes the rest.
- ADR-0059 still states the old grant rule, with the gap. It changes when the
  engineer answers question 3 in `01-product.md`.
