# Status: openrig-borrowings

These gates cover epics E0 to E9 of the design `openrig-borrowings`. The plan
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

- [ ] Slice 27 — Each stop arrives at once   score: —   note: —
- [ ] Slice 28 — The orchestrator reaches a lead by its name   score: —   note: —
- [ ] Slice 29 — You read the whole exchange in one thread   score: —   note: —
- [ ] Slice 30 — Ten thousand messages an hour all arrive   score: —   note: —
- [ ] Slice 31 — A digest runs with the lead, at any length   score: —   note: —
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
- [ ] Slice 12 — One config file sets the models, and the page edits it   score: —   note: —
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

- Epic E9 came on 2026-12-29, after the engineer tested the host. It builds first,
  and it does not wait for board slice 38. It needs his approval of the gates.
- Do not build the other epics. The engineer finishes board E8 and E9 first, then
  asks for a review.
- Before the review, compare each file in `02-architecture.md` with the code.
- On 2026-12-27 the safe read moved from epic E1 to epic E8. Its slice number
  changed from 6 to 5, and the old records slice changed from 5 to 6.
- The rubrics are in `.cobuilder/rubrics/openrig-borrowings/`.
- The tracker holds no records for this program, and setup needs the engineer's
  consent. This file comes from the template.
- The commits `a4ad56a6`, `cbb49d6f`, and `b26f0c3a` build part of epic E0. They
  are on this branch. Slice 1 closes the rest.
- The engineer decided each question of `01-product.md` on 2026-12-27.
