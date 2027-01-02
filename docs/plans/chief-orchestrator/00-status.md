# Status: chief-orchestrator

These gates cover epics C1 to C7 of the design `chief-orchestrator`, ADR-0061 and
ADR-0062. Every gate waits for your approval. This plan holds no code. Rubrics wait for your approval.

- Gate 1 — Product: APPROVED 2027-01-01
  view: #/chief-orchestrator/build/plan/product
- Gate 2 — Architecture: APPROVED 2027-01-01
  view: #/chief-orchestrator/build/plan/architecture
- Gate 2b — Interaction design: APPROVED 2027-01-01
- Gate 3 — Program Design: APPROVED 2027-01-01
  view: #/chief-orchestrator/build/plan/program
- Gate 4 — Slice plan, epic designs, and rubrics: APPROVED 2027-01-01
  view: #/chief-orchestrator/build/epics
  - 4a Slice plan: APPROVED 2027-01-01
  - 4b Epic technical solution designs: APPROVED 2027-01-01
  - 4c Blind rubrics: APPROVED 2027-01-01

Design mode: chief-orchestrator
Memory (Gate 1): absent
Memory (before Gate 3, or Gate 2): absent

## Slices

- [x] Slice 1 — Each team lead and item names its owner   score: 1 on attempt 2   note: Attempt 1 0.375 FAIL; Attempt 2 1.00 PASS
- [ ] Slice 2 — A confirmed start card starts a co-orchestrator   score: 0.875 (C1–C7 1.00; live C8 deferred)   note: Code validated (C1–C7 1.00); live studio record C8 deferred to Lightning batch
- [x] Slice 3 — A co-orchestrator runs its own team lead   score: 1 on attempt 2   note: Attempt 1 0.50 FAIL; Attempt 2 1.00 PASS
- [ ] Slice 4 — After a studio start, every orchestrator comes back   score: —   note: —
- [ ] Slice 5 — A studio report measures several orchestrators   score: —   note: —
- [ ] Slice 6 — You stop a co-orchestrator   score: —   note: —
- [ ] Slice 7 — You confirm a start card on Telegram   score: —   note: —
- [ ] Slice 8 — Orchestrators post to each other and each wakes once   score: —   note: —
- [ ] Slice 9 — A post reaches a team lead of another orchestrator   score: —   note: —
- [ ] Slice 11 — The page opens on the chief and reaches every orchestrator   score: —   note: —
- [ ] Slice 12 — One decide list holds every item   score: —   note: —
- [ ] Slice 13 — Telegram carries every orchestrator   score: —   note: —
- [ ] Slice 14 — The page shows every board and every team lead   score: —   note: —
- [ ] Slice 15 — A to-read list holds what needs no decision   score: —   note: —
- [ ] Slice 16 — A due date or a reminder brings an entry back   score: —   note: —
- [ ] Slice 17 — The working list shows each co-orchestrator   score: —   note: —
- [ ] Slice 18 — A stuck co-orchestrator gets one follow-up   score: —   note: —
- [ ] Slice 19 — You can limit the co-orchestrators on the page   score: —   note: —
- [ ] Slice 20 — You set a cost target and see the spend   score: —   note: —
- [ ] Slice 21 — A goal stops at its cost target   score: —   note: —
- [ ] Slice 22 — A rule of yours starts a co-orchestrator   score: —   note: —
- [ ] Slice 23 — Your rules decide a stop and a follow-up   score: —   note: —
- [ ] Slice 24 — The build writes a kit with no Claude Code construct   score: —   note: —
- [ ] Slice 25 — A team lead asks you and only you answer   score: —   note: —
- [ ] Slice 26 — A team lead runs a skill to its first gate   score: —   note: —
- [ ] Slice 27 — The coach advises a team lead   score: —   note: —

## Escalated

## Notes for a fresh session

- The engineer decided every open question on 2026-12-27.
- The board branch is at `40b9ec5e`. Board E9 slices 32 to 35 are done.
- Do not build. The engineer first finishes the board program, then asks for a
  review of what is built.
- This plan was rebased on 2026-12-27 on the planned end of board E8 and board E9
  at `cf65302f`. Compare it with the built code before any gate.
- Slices 6 to 11, 20, and 21 of `openrig-borrowings` come before slice 1.
- The tracker holds no records for this program, and setup needs the engineer's
  consent. This file follows the template.
- Not checked: no host ran, no Board call ran, and no Pi run happened. The
  `consult` tool was not available, so project memory gave no rules.
- An agent ran `verify_gate.py` on a copy with the `files` adapter. The rubric rows
  read ok. The approval rows read pending.
