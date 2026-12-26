# Status: openrig-borrowings

These gates cover epics E0 and E1 of the design `openrig-borrowings`. The
engineer chose on 2026-12-26 that E0 and E1 go first, and that team lead state
needs a consistent way to save and restore. On 2026-12-26 the engineer wrote
"Initial gates approved". That is recorded for Gate 1. Restart tests then
changed Gates 2 and 3, so both need approval again. No code is written.

- Gate 1 — Product: APPROVED 2026-12-26
  view: #/openrig-borrowings/build/plan/product
- Gate 2 — Architecture: in progress
- Gate 2b — Interaction design: n/a (no UI) — Screens: "no UI change"
- Gate 3 — Program Design: in progress
- Gate 4 — Slice plan, epic designs, and rubrics: pending
  - 4a Slice plan: pending
  - 4b Epic technical solution designs: pending
  - 4c Blind rubrics: pending

Design mode: openrig-borrowings
Memory (Gate 1): absent
Memory (before Gate 3, or Gate 2): absent

## Slices

- [ ] Slice 1 — A name that only the model wrote starts nothing   score: —   note: —
- [ ] Slice 2 — After a restart the team leads are still there   score: —   note: —
- [ ] Slice 3 — A steer wakes a restored team lead   score: —   note: —
- [ ] Slice 4 — After a restart, missed work and lost steers are found   score: —   note: —
- [ ] Slice 5 — The live restart report   score: —   note: —

## Escalated

## Notes for a fresh session

- The tracker holds no records for this program. A fresh clone has no beads
  database, and setup needs the engineer's consent. This file was written from
  the template. Regenerate it after the tracker setup.
- Glossary: `DDD-VOCABULARY.md` exists. The terms `Team lead state` and `Grant`
  are not in it yet. Add them when Gate 3 is approved.
- Baseline on 2026-12-26: `npm test --workspace=priority-dev-durable-host`
  gave 92 files and 991 passed, 1 skipped.
- `habit-hooks --version` was not checked in this session. Check it before
  slice 1.
- The boundary records for `cobuilder-priority` and `priority-dev` are stale.
  Run describe for both before slice 1.
- Slice 5 needs the Lightning studio. This cloud session cannot reach it.
- The engineer asked on 2026-12-26 for web settings (assigned repos, and model
  names). `05-web-settings-brief.md` scopes them. They have no gates yet.
- `restore-and-resume.md` holds the restart test results behind Gates 2 and 3.
