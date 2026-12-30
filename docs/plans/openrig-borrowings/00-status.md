# Status: openrig-borrowings

These gates cover epics E0 to E9 of the design `openrig-borrowings`. The plan
starts from the end state of board E8 and E9 of `priority-dev-board`. It replaces
the earlier plans of this program, which described older code. Git holds them.

- Gate 1 — Product: APPROVED 2026-12-29
  view: #/openrig-borrowings/build/plan/product
- Gate 2 — Architecture: APPROVED 2026-12-29
  view: #/openrig-borrowings/build/plan/architecture
- Gate 2b — Interaction design: APPROVED 2026-12-29
- Gate 3 — Program Design: APPROVED 2026-12-29
  view: #/openrig-borrowings/build/plan/program
- Gate 4 — Slice plan, epic designs, and rubrics: APPROVED 2026-12-29
  view: #/openrig-borrowings/build/epics
  - 4a Slice plan: APPROVED 2026-12-29
  - 4b Epic technical solution designs: APPROVED 2026-12-29
  - 4c Blind rubrics: APPROVED 2026-12-29

Design mode: openrig-borrowings
Memory (Gate 1): absent
Memory (before Gate 3, or Gate 2): absent

## Slices

- [x] Slice 1 — Each stop arrives at once   score: 1 on attempt 1   note: —
- [x] Slice 2 — The orchestrator reaches a lead by its name   score: 1 on attempt 1   note: —
- [x] Slice 3 — You read the whole exchange in one thread   score: 1 on attempt 1   note: —
- [x] Slice 4 — Ten thousand messages an hour all arrive   score: 1 on attempt 3   note: —
- [x] Slice 5 — A digest runs with the lead, at any length   score: 1 on attempt 1   note: —
- [x] Slice 6 — Only your starting message gives a name   score: 1 on attempt 2   note: —
- [x] Slice 34 — A GitHub link of a mapped repo is enough   score: 1 on attempt 1   note: —
- [ ] Slice 7 — A press gives what your message did not name   score: —   note: —
- [x] Slice 8 — Each repo job has its own clone   score: 1 on attempt 1   note: —
- [x] Slice 9 — The inspector reads only the job folder   score: 1 on attempt 2   note: —
- [x] Slice 10 — A session file that is a link reads nothing   score: 1 on attempt 1   note: —
- [x] Slice 11 — An old record starts with no secret   score: 1 on attempt 1   note: —
- [x] Slice 35 — A restarted team lead cannot read the model keys   score: 1 on attempt 1   note: —
- [x] Slice 12 — A restarted team lead keeps its model   score: 1 on attempt 2   note: —
- [x] Slice 13 — A steer wakes a stopped team lead   score: 1 on attempt 1   note: —
- [x] Slice 14 — After a restart, missed work and lost steers are found   score: 1 on attempt 2   note: —
- [x] Slice 15 — Job files survive a machine restart   score: 1 on attempt 1   note: —
- [ ] Slice 16 — The live restart report   score: —   note: —
- [x] Slice 17 — One config file sets the models, and the page edits it   score: 0.9375 on attempt 3   note: —
- [x] Slice 18 — The repo list limits which repos a task may name   score: 1 on attempt 1   note: —
- [x] Slice 19 — New team leads start their sub agents on your default model   score: 0.9286 on attempt 1   note: —
- [x] Slice 20 — An Escalate answer opens an item that you can answer   score: 0.93 on attempt 2   note: —
- [x] Slice 21 — Every item closes with one reason and keeps a record   score: 1 on attempt 2   note: —
- [x] Slice 22 — A team lead that ends asks you   score: 0.9 on attempt 2   note: —
- [x] Slice 23 — A day report on the web page   score: 1 on attempt 3   note: —
- [x] Slice 24 — The day report reaches Telegram once a day   score: 0.93 on attempt 1   note: —
- [x] Slice 25 — The page shows the own session of a team lead   score: 0.9375 on attempt 2   note: —
- [x] Slice 26 — Each team lead shows a true state with its age, context, and cost   score: 1 on attempt 2   note: —
- [x] Slice 27 — A job with a check shows met only after the host ran it   score: 0.88 on attempt 4   note: —
- [x] Slice 28 — Your goal words arrive with each stop   score: 1 on attempt 1   note: —
- [x] Slice 29 — A silent stop is reported once   score: 1 on attempt 1   note: —
- [x] Slice 30 — A bad team file fails with the exact reason   score: 1 on attempt 2   note: —
- [x] Slice 31 — A confirmed card starts the job of a team file   score: 1 on attempt 2   note: —
- [x] Slice 32 — The thread keeps older history and shows what did not reach a lead   score: 0.83 on attempt 1   note: —
- [x] Slice 33 — No fault leaves a lead thread stuck or silent   score: 1 on attempt 2   note: —

## Escalated

## Notes for a fresh session

- Epic E0 came on 2026-12-29, after the engineer tested the host. It builds first,
  and it does not wait for board slice 38.
- The engineer approved the whole program on 2026-12-29. He merges this branch into
  another one first. Do not build before he says so.
- The engineer tested after slice 3 on 2026-12-29 and confirmed that the board communication
  works. He then asked to finish the program, with E10, and to test it live. Ask before you
  restart his host.
- Slice 34 came on 2026-12-29 at his request (ADR-0066). It builds before slice 7.
- Board slice 38 has its code. Its live proof is open.
- On 2026-12-29 two agents compared the plan with the built board code. The plan holds
  their corrections. Do it again for a changed file after the merge.
- On 2026-12-29 the epics and slices got new numbers in build order. `04-slices.md`
  holds the map from the old ones.
- The rubrics are in `.cobuilder/rubrics/openrig-borrowings/`.
- The tracker holds the state of this program. Change it with `shared/tracker.py`.
- The commits `a4ad56a6`, `cbb49d6f`, and `b26f0c3a` build part of epic E1. They
  are on this branch. Slice 6 closes the rest.
- The engineer decided each question of `01-product.md` on 2026-12-27.
