# Status: Portfolio status

- Gate 1 — Product: APPROVED 2026-12-15 (by Bjorn)
  view: http://127.0.0.1:62583/active/viewer/index.html#/portfolio-status/build/plan/product
- Gate 2 — Architecture: APPROVED 2026-12-15 (by Bjorn)
  view: http://127.0.0.1:62583/active/viewer/index.html#/portfolio-status/build/plan/architecture
- Gate 2b — Interaction design: APPROVED 2026-12-15 (by Bjorn)
  view: docs/plans/portfolio-status/interaction-design.md
- Gate 3 — Program Design: APPROVED 2026-12-15 (by Bjorn)
  view: http://127.0.0.1:62583/active/viewer/index.html#/portfolio-status/build/plan/program
- Gate 4 — Slice plan, epic designs, and rubrics: APPROVED 2026-12-15 (by Bjorn)
  view: http://127.0.0.1:62583/active/viewer/index.html#/portfolio-status/build/epics
  - 4a Slice plan: APPROVED 2026-12-15 (by Bjorn)
    view: http://127.0.0.1:62583/active/viewer/index.html#/portfolio-status/build/epics
  - 4b Epic technical solution designs: APPROVED 2026-12-15 (by Bjorn)
    view: http://127.0.0.1:62583/active/viewer/index.html#/portfolio-status/build/epics
  - 4c Blind rubrics: APPROVED 2026-12-15 (by Bjorn); 20 rubric files
    view: n/a

Design mode: portfolio-status
Memory (Gate 1): absent
Memory (before Gate 3, or Gate 2): absent

## Slices
- [ ] Slice 1 — `tracker.py doctor` names an unreadable store   score: —   note: —
- [ ] Slice 2 — The index build writes with an unreadable tracker   score: —   note: —
- [ ] Slice 3 — A design with an unread stage shows on one card   score: —   note: —
- [ ] Slice 4 — The report counts each epic and slice once from the tracker   score: —   note: —
- [ ] Slice 5 — An invalid portfolio file exits 4 with its reason   score: —   note: —
- [ ] Slice 6 — A merged pull request reads merged only for a whole closed epic   score: —   note: —
- [ ] Slice 7 — A slice branch in the integration branch reads integrated   score: —   note: —
- [ ] Slice 8 — Table drift shows as a line and changes no count   score: —   note: —
- [ ] Slice 9 — The report rolls up score and hours   score: —   note: —
- [ ] Slice 10 — With no tracker database, the report labels every figure   score: —   note: —
- [ ] Slice 11 — The index holds the portfolio and one epic state   score: —   note: —
- [ ] Slice 12 — The pull request refresh closes an epic only when every slice is closed   score: —   note: —
- [ ] Slice 13 — A session answers what the status of the portfolio is   score: —   note: —
- [ ] Slice 14 — The page lists the portfolios and the top bar opens it   score: —   note: —
- [ ] Slice 15 — The page shows one portfolio with its members and epic rows   score: —   note: —
- [ ] Slice 16 — The page shows drift, warnings, and the evidence repair steps   score: —   note: —
- [ ] Slice 17 — The scoped board shows every epic in five columns   score: —   note: —
- [ ] Slice 18 — The Cards switch lists every counted slice   score: —   note: —
- [ ] Slice 19 — Chips, the evidence header, and the member filter   score: —   note: —
- [ ] Slice 20 — The AWAMS-shaped fixture runs the whole chain to the board   score: —   note: —

## Escalated

## Notes for a fresh session
- The design record is `docs/architecture/designs/portfolio-status`, with ADR-0055. Bjorn approved the design on 14 December 2026. Bjorn approved every gate of this plan on 15 December 2026.
- Tracker setup, 15 December 2026: `bd init` ran with Bjorn's approval. The Dolt store lives in the main checkout at `.beads/embeddeddolt`, and the build worktree reaches it through its local `.beads/redirect` file. The program `portfolio-status` and its 4 epics and 20 slices exist in the tracker. The tracker is not yet pushed to the remote.
- The state lines of `04-slices.md` hold no state yet. `regenerate-status-files` writes them from the tracker. Do not edit them by hand.
- Slice 20 is the end-to-end slice. It builds a fixture repo shaped like the AWAMS repo, with no tracker database, several programs, merged pull requests, the integration branch `claude/sn-pov-build`, and slice branches `claude/sn-w<wave>-n<NN>`.
- Answer from Bjorn, 15 December 2026 (the unread-stage card): option a, as drafted. The card shows on the board and in the Work drawer. Slice 3 builds one card model for both surfaces.
- Answer from Bjorn, 15 December 2026 (the top bar link): the link to `#/portfolio` renders only when the index holds a portfolio, as drafted.
- ADR-0055 still reads `state: decided` and `approved_by` empty. Bjorn sets the approval when he approves the gates.
- Slice 13 keeps its number, and the plan renumbers no slice. The advisor offered two ways to remove its early viewer link. This plan removes the link step from slice 13, and slice 15 adds it after the page exists. Slice 13 depends on slices 4, 6, 7, 10, and 11.
- Gate 4c holds 20 blind rubrics and one `manifest.yaml` in `.cobuilder/rubrics/portfolio-status/`. Every slice has a rubric. Bjorn approved Gate 4c on 15 December 2026.
- The build needs a workflow that allows code edits. A docs-only workflow cannot change `shared/*.py`, viewer `src`, or tests.
- The doctor test `tests/test_tracker_doctor_store_real.py` needs `bd` on the PATH, and it skips when `bd` is absent. All other tests name their `bd` shim with the `bd` key of `.cobuilder/tracker.yaml`.
- Guard test change, slice 2, 15 December 2026: `test_unreadable_tracker_warns_and_every_design_uses_its_goal_stage` in `tests/test_index_stage_source.py` no longer pins the old drop rule. It now expects an unread design to stay in the index with `stage` null and `stage_source` "unread", and no failure line. The approved ADR-0055 reverses the drop rule, and the orchestrator approved the change on 15 December 2026.
