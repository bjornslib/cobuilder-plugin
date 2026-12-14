# Status: Portfolio status

- Gate 1 — Product: pending
- Gate 2 — Architecture: pending
- Gate 2b — Interaction design: pending
- Gate 3 — Program Design: pending
- Gate 4 — Slice plan, epic designs, and rubrics: pending
  - 4a Slice plan: pending
  - 4b Epic technical solution designs: pending
  - 4c Blind rubrics: pending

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
- The design record is `docs/architecture/designs/portfolio-status`, with ADR-0055. Bjorn approved the design on 14 December 2026. No gate of this plan has an approval yet. Every gate waits on Bjorn.
- Blocker for the slice loop: this repo holds `.beads/config.yaml` and no tracker database. `tracker.py list-programs` exits 3 here. The loop needs `claim-slice`, `set-slice-state`, and `regenerate-status-files`, and all three need a readable tracker. Gate 4c and the slice loop do not start until Bjorn agrees to a repair with consent, such as `tracker.py prepare` and a seed from the plan files.
- This file and the state lines of `04-slices.md` hold no state yet. After the tracker works, `regenerate-status-files` writes them. Do not edit them by hand.
- Slice 20 is the end-to-end slice. It builds a fixture repo shaped like the AWAMS repo, with no tracker database, several programs, merged pull requests, the integration branch `claude/sn-pov-build`, and slice branches `claude/sn-w<wave>-n<NN>`.
- Open question for Bjorn: the card for a design with an unread stage. ADR-0055 puts it above the stage columns, as the No program card sits. The pull request draft puts it in the Work drawer. Slice 3 builds one card model and shows it on both surfaces. Say if only one surface should carry it.
- Open question for Bjorn: the top bar link to `#/portfolio` renders only when the index holds a portfolio. Say if it must always render.
- ADR-0055 still reads `state: decided` and `approved_by` empty. Bjorn sets the approval when he approves the gates.
- Slice 13 keeps its number, and the plan renumbers no slice. The advisor offered two ways to remove its early viewer link. This plan removes the link step from slice 13, and slice 15 adds it after the page exists. Slice 13 depends on slices 4, 6, 7, 10, and 11.
- Gate 4c has no rubrics yet. The folder `.cobuilder/rubrics/portfolio-status/` does not exist. Slices 12 and 13 need `slice-12.md` and `slice-13.md`, and every slice needs a blind rubric before RED.
- The build needs a workflow that allows code edits. A docs-only workflow cannot change `shared/*.py`, viewer `src`, or tests.
- The doctor test `tests/test_tracker_doctor_store_real.py` needs `bd` on the PATH, and it skips when `bd` is absent. All other tests name their `bd` shim with the `bd` key of `.cobuilder/tracker.yaml`.
