# Epic Technical Solution Design: E1 — An unreadable tracker degrades the build and never stops it

Feature: portfolio-status
Epic ID: E1

## Scope and Intent

E1 makes the build survive a tracker store that cannot open. Today `.beads/config.yaml` with no database gives `list-programs` exit 3. `build_index.py` then names each design as having no stage and writes nothing, so the viewer cannot open. ADR-0055 section 5 fixes the rule: no unreadable input stops the index build.

The epic has three observable ends. A command names the problem, the index builds with a warning, and the viewer shows the designs that have no stage. Each end needs the one before it, so the order is 1, 2, 3.

Inside the boundary: `shared/tracker_port/beads_lookup.py`, `shared/build_index.py`, `shared/verify_bundle.py`, two reference files in `shared/`, and the viewer files in the table below. Outside the boundary: every adapter other than the beads doctor report, the tracker contract tests, the stage ladder `_bundle_meta.DESIGN_STAGES`, and the Work drawer lanes.

## Files Touched

| Path | Slice | New |
|---|---|---|
| `shared/tracker_port/beads_lookup.py`, `doctor_details` | 1 | no |
| `shared/tracker-usage.md`, the `doctor` section | 1 | no |
| `shared/tracker-adapter-beads.md`, a section "Unreadable store" | 1 | no |
| `tests/test_tracker_doctor_store.py` | 1 | yes |
| `tests/test_tracker_doctor_store_real.py` (marker `slow`) | 1 | yes |
| `tests/test_tracker_beads_foreign_doctor.py`, the key set of the beads case | 1 | no |
| `shared/build_index.py`, `resolve_design_stage`, `collect_designs`, `resolve_design_tracker` | 2 | no |
| `shared/verify_bundle.py`, `check_design_stages` | 2 | no |
| `tests/test_build_index_unreadable_tracker.py`, `tests/test_verify_bundle_unread_stage.py` | 2 | yes |
| `src/data/types/core.ts`, `DesignEntity.stage` | 3 | no |
| `src/data/types/joins.ts`, `DesignTracker.stage_source` | 3 | no |
| `src/shell/workDeck.ts`, `laneOf` and `unreadDesigns` | 3 | no |
| `src/shell/drawer/deckLanes.tsx`, `src/shell/drawer/deckView.ts` | 3 | no |
| `src/shell/board/programBoard.ts`, `src/shell/board/unreadStageCard.tsx` | 3 | mixed |
| The eleven other readers of `design.stage`: `shell/drawer/deckState.ts`, `components/work/workLanes.ts`, `shell/model/gates.ts`, `shell/model/lists.ts`, `shell/topBar/SwitcherLists.tsx`, `shell/app/topBarProps.ts`, `shell/drawer/deckRow.tsx`, `shell/drawer/detailPane.tsx`, `shell/readiness/rows.ts`, `shell/sections/shipped.tsx`, `components/work/DesignCard.tsx` | 3 | no |
| `src/shell/workDeck.unread.test.ts`, `src/shell/drawer/DeckUnread.test.tsx`, `src/shell/board/UnreadStage.test.tsx` | 3 | yes |
| `plugins/artifact/viewer/index.html` | 3 | no |

Paths that start with `src/` sit under `plugins/artifact/viewer/`. A viewer path inside a slice block starts at its folder.

## Types & Signatures

### Slice 1, the doctor result

`doctor_details` keeps its signature. A readable store adds `"store": "ok"` to the result. A store that fails adds `"store": "unreadable"` and `"store_reason": <the bd error text>`. The failing branch is the existing `except BdError`. A missing `bd` binary is also a `BdError`, so it reads unreadable and the reason says so. The exit code stays 0, because `tracker.py` prints a result and `_doctor` raises nothing.

The fake and files adapters keep the result `{adapter, capabilities}`. `test_tracker_beads_foreign_doctor.py` pins that key set. A reader of the doctor result reads a missing `store` as ok.

### Slice 2, the stage of a design

```python
def resolve_design_stage(
    design_id: str, goal_stage: object, snapshot: reader.TrackerSnapshot, warnings: list[str]
) -> tuple[str | None, str]: ...
```

The return gains one case: `(None, "unread")`. It holds when `snapshot.error` is set, the tracker holds no program, and `goal.json` holds no stage. With a readable tracker the call still raises `ValueError` for a design with no stage, and `collect_designs` still reports a failure. The existing branch in `collect_designs` that adds "the tracker is unreadable, so no stage could be resolved" to `failures` goes away for the unread case. The warning "the tracker could not be read" stays, and it names the repair.

`resolve_design_tracker` today writes `"stage_source": ... if readable else "goal"`. For an unread design it writes `"unread"`. `check_design_stages` in `verify_bundle.py` returns `"ok"`, or `"invalid:<id>=<stage>,..."`. It gains a third result, `"unread:<id>,..."`, for a design with `stage` null and `stage_source` `"unread"`. A stage outside `DESIGN_STAGES` stays invalid.

### Slice 3, the viewer

```ts
// data/types/core.ts
interface DesignEntity { id: string; name: string; outcome: string; stage: DesignStage | string | null }
// data/types/joins.ts
interface DesignTracker { stage_source: "tracker" | "goal" | "unread"; /* other keys as before */ }
// shell/workDeck.ts
export function laneOf(stage: string | null): Lane | null;
export function unreadDesigns(rows: readonly DesignRow[]): DesignRow[];
// shell/board/unreadStageCard.tsx
export function UnreadStageCard({ designs }: { designs: readonly DesignEntity[] }): ReactElement;
```

The card is one model with two draws. The drawer draws it above the lanes. The program board draws it above the columns, in the place of the No program card. The card shows the count, the design names, and one line that names the cause: the tracker could not be read. A reader of `design.stage` as text calls `stageWord(design)`, which returns `"stage unread"` for a null stage. Each reader listed above calls it.

## Slice Decomposition

1. **`tracker.py doctor` names an unreadable store.** No dependency. It ends at a command output, so a reader can see the cause before any build.
2. **The index build writes with an unreadable tracker.** Depends on nothing from slice 1, but its warning names the repair that slice 1 documents. It ends at a written index and an exit 0.
3. **A design with an unread stage shows on one card.** Depends on slice 2 for the index shape. It ends in the browser.

Slice 2 is the tracer bullet of the epic, because it removes the refusal. Slices 1 and 3 add the reason and the view.

## Test Plan

Python, run with `uv run pytest tests -q`.

- Slice 1, `tests/test_tracker_doctor_store.py`. A `bd` shim that exits 1, named by the `bd` key of `.cobuilder/tracker.yaml`, gives `store: unreadable`, a non-empty `store_reason`, and exit 0 through `tracker.main(["doctor"])`. A shim that returns an empty list gives `store: ok`. A missing binary path gives `store: unreadable`. The fake and files results stay at two keys. `tests/test_tracker_beads_foreign_doctor.py` changes its beads key set to add `store`.
- Slice 1, `tests/test_tracker_doctor_store_real.py`, marker `slow`. A temporary folder holds `.beads/config.yaml` and no database. The real `bd` gives `store: unreadable`. The test needs `bd` on the PATH (`/home/bjornschliebitz/.local/bin/bd` exists here), and it skips when `bd` is absent. This test never runs `bd init`.
- Slice 2, `tests/test_build_index_unreadable_tracker.py`. It copies `tests/fixtures/tracker/stage/repo`, writes a tracker config with `adapter: beads` and `bd` set to a shim that exits 1, runs `build_index.py` as a process, and reads `index.json`. The exit code is 0. Each design with no goal stage reads `stage` null and `stage_source` `"unread"`. A design with a goal stage keeps it. The stderr holds one line that names the unreadable tracker. A second case uses `corpus-nothing` with a readable tracker and expects exit 1.
- Slice 2, `tests/test_verify_bundle_unread_stage.py`. `check_design_stages` on a bundle with one unread design returns the `unread:` result, and a bundle with a design at stage `weird` returns `invalid:`.
- Guards that must stay green: `tests/test_index_stage_source.py`, `tests/test_build_index_design_tracker.py`, `tests/test_build_index_port.py`, and `tests/test_migrate_bundle.py`.

Viewer, run with `cd plugins/artifact/viewer && npm run test`.

- Slice 3, `src/shell/workDeck.unread.test.ts`. `laneOf(null)` returns null. `unreadDesigns` returns the rows with a null stage and none of the others.
- Slice 3, `src/shell/drawer/DeckUnread.test.tsx`. A drawer over an index with two unread designs shows one card that names both. A normal index shows no card. The lane counts do not include an unread design.
- Slice 3, `src/shell/board/UnreadStage.test.tsx`. The program board shows the same card above the columns. The count of program cards plus the unread designs equals the count of designs.
- Slice 3, browser. Open the built viewer on a bundle built from the `stage` fixture with the failing shim. Click the Work icon and open `#/board`. Each shows the card.

## Risks & Open Questions

- **The surface of the card.** ADR-0055 puts it above the stage columns "as the No program card does". The pull request draft names the Work drawer. Slice 3 builds both from one model. Bjorn decides if one surface is enough.
- **The `doctor` contract wording.** `contracts.md` says the doctor result gains `store`. This design adds it for the beads adapter only, because the foreign doctor test pins the other two key sets. A reader treats a missing key as ok.
- **A stage typed as a string.** At least eleven files read `design.stage` as text. A missed reader prints "null" or throws on `.includes`. The typecheck finds most of them. RED adds one test that renders each reader with a null stage.
- **The repair text.** The beads note names `bd init` as part of its setup. The warning of the build names the section "Unreadable store", and the doctor result names no command. A session asks the consent question first, and it never runs setup unasked.
- **A stale index.** An index built before this change holds no `unread` value. The viewer reads it as before.
