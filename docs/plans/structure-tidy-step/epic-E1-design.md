# Epic Technical Solution Design: E1 — Structure tidy step

Feature: structure-tidy-step
Epic ID: E1

## Scope and Intent

This epic builds ADR-0051 in full. Confirmed structure findings in the scope of an epic become tidy slices before the next planned slice. Other sets of findings become epics of the standing program. The structure gate holds the next slice until each confirmed finding has a route. The epic also adds validation drift, a typed boundary rule line, a habit-sensors detector check, and a harder replay.

## Files Touched

See `03-program-design.md`, section Files. Slices 1 and 2 touch the tracker port only. Slices 3 and 4 touch `shared/structure*`. Slice 5 touches `verify_gate.py` and a new `structure_gate.py`. Slice 6 touches the agent and loop text. Slices 7 and 8 touch the coach and the install skill. Slice 9 touches the architect structure review reference. Slice 10 touches `docs/plans/structure-tidy-step/replay/`.

## Types & Signatures

- `Capabilities(native_ready, atomic_claim, rich_envelope, offline_read, insert_slice=False, findings_epic=False)`. The new flags default to false, so an adapter must opt in.
- `insert_slice(slice_id, plans_dir, finding_keys) -> TrackerRecord`. It reads the row with `plan_records`, creates the record with envelope `tidy: true` and `finding_keys`, and makes the next row of the epic, if it exists and is open, blocked by the new slice instead of by slice N. The parent of the new record is the epic of its row. A slice id that the plan holds no row for raises `ArgumentError` (exit 4) and writes nothing.
- `add_findings_epic(epic_id, plans_dir, findings) -> list[TrackerRecord]`. `findings` maps a slice number to a finding key. It returns the epic record first, then the slices. The slices chain in plan row order, as a seed chains them. Only an open slice blocks a key, so a closed slice that holds the key does not. Each refusal raises `ArgumentError` (exit 4) and writes nothing: a key that an open slice holds, a finding number with no plan row, and a standing program with no program record. The main agent creates the program first with `set-program-stage codebase-quality-and-cohesion backlog`.
- `structure_gate.check(attempt_text, slice_id, records) -> list[str]`. It parses the Structure block items with label `confirmed`, each with its `Key:` and `Scope:` lines. For each key it looks for a closed tidy slice whose `finding_keys` hold it, or a slice whose envelope `finding_key` equals it. An `epic` key found only in the standing program needs a tidy slice with that key and an `escalated` outcome. It counts the tidy slices in a row through `blocked_by`, and the third fails. A tidy slice routes a key when it holds the key and is open, in progress, or closed, and is neither escalated nor skipped. An open tidy slice must count, because `bd` cannot close the tidy slice while slice N is open (slice 13). The tracker still blocks the next planned slice until the tidy slice closes. Only an escalated tidy slice opens the backlog route for an `epic` key. The cap check runs on every call, with or without a Structure block. A confirmed item with no `Key:` line fails. A `Scope:` value other than `outside` counts as `epic`. The `Key:` and `Scope:` lines may come in any order under their item, and the key is the whole text after `Key: `. The gate reads all tracker records, because a chain can cross into the standing program. It maps slice N to its record id through the plan rows, as `check_4a` of `verify_gate.py` does. A tidy slice counts as escalated when its envelope holds `escalated: True` or `outcome: escalated`. A key that any slice holds as `finding_key` counts as recorded, open or closed. A confirmed item with no `Scope:` line counts as `epic`.
- `drift.Surface.guards`: the source text of each top-level `if <test>: raise` test, each `assert` test, and each `isinstance` call in a guard. An old guard that the new surface lacks gives the kind `guard-removed`, class `input`. `slice/drift.py` turns it into a `validation-drift` finding only, never also a `contract-drift` finding. A guard nested inside another block is not a guard.
- `structure_evidence.py --epic-base <sha>`: the epic files are the files changed between the sha and the work tree, plus untracked files. The scope set adds each file that an epic file imports directly, from the existing Python and TypeScript reference readers. A finding is in scope by its `path` alone, and a second file in a fact such as `other` does not count. A bad epic-base sha gives one `not_analysed` line and no `in_epic_scope` fact. A usage error exits 2.

## Slice Decomposition

1. insert-slice (tracer). No dependency.
2. add-findings-epic. After 1, because it reuses the plan row reader.
3. Scope fact. No tracker dependency.
4. Validation drift. No dependency.
5. Structure gate. After 1, 2, and 3, because it reads their records and lines.
6. Loop text. After 5, because it names the gate and the operations.
7. Typed rule line. No dependency.
8. Detector check. No dependency.
9. Architect review route. After 2.
10. Harder replay. Last, because it runs the whole loop.

## Test Plan

- Slice 1: `tests/test_tracker_insert_slice.py` on the fake adapter, and a `slow` test with a real `bd`. A files-adapter refusal test. `tests/test_tracker_usage_doc.py` passes.
- Slice 2: `tests/test_tracker_findings_epic.py`, with the same three parts.
- Slice 3: `tests/test_structure_epic_scope.py` on a scratch git repo.
- Slice 4: `tests/test_structure_validation_drift.py` with before and after sources.
- Slice 5: `tests/test_structure_gate.py` with fixture attempt files and fake records.
- Slice 6: a blind pass, and the transcript in the evidence folder.
- Slice 7: `tests/test_structure_runner.py` gains a typed-line case.
- Slice 8: `tests/test_habit_coach.py` gains detector cases with a stub `habit-sensors`.
- Slice 9: a blind pass.
- Slice 10: the replay record.

## Risks & Open Questions

- The `bd` command to remove a dependency must be one that bd 1.3 supports. GREEN checks it with the real binary.
- `bd sync` cannot push from this container, so tracker writes stay local until a sync runs from a machine with access.
- The replay needs `claude -p` with credentials. If it cannot run, slice 10 records the blocked step.
