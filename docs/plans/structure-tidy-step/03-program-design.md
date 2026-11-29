# Program Design: Structure tidy step

## Files

| File | Change |
|---|---|
| `shared/tracker_port/record.py` | `Capabilities` gains `insert_slice` and `findings_epic` |
| `shared/tracker_port/port.py` | the two operations in the port protocol |
| `shared/tracker_port/cli_operations.py` | the two CLI operations |
| `shared/tracker_port/beads*.py`, `bd_runner.py` | the beads implementation, with `bd` dependency changes |
| `shared/tracker_port/fake*.py` | the fake implementation |
| `shared/tracker_port/files.py` | refuses both operations, flags false |
| `shared/tracker_port/plan_records.py` | reads one row or one epic of a plan for the two operations |
| `shared/tracker-usage.md` | an entry for each new operation |
| `shared/structure_evidence.py`, `shared/structure/*.py` | `--epic-base` and `in_epic_scope`, and the validation-drift signal |
| `shared/structure/drift.py` | guards in the surface, and the validation-drift event |
| `shared/structure-messages.json`, `plugins/implement/scripts/structure_runner.py` | the typed rule line of the boundary message |
| `plugins/implement/scripts/verify_gate.py`, a new `structure_gate.py` | the structure gate |
| `plugins/implement/agents/red.md`, `green.md`, `validate.md` | tidy mode, and the Key and Scope lines |
| `plugins/implement/skills/build/references/slice-loop.md`, `structure-judgment.md`, a new `tidy-rubric.md` | the routing procedure, the block lines, and the tidy rubric template |
| `plugins/implement/skills/build/workflows/slice-loop.js` | returns the confirmed structure items of each slice |
| `plugins/implement/scripts/habit_coach.py` | the detector check in `--check` |
| `plugins/cobuilder-full-lifecycle/skills/cobuilder-setup/SKILL.md` | the detector step |
| `plugins/architect/skills/architecture/references/structure-review.md` | debt sets go to the standing program |
| `docs/plans/structure-tidy-step/replay/` | the harder replay harness and its record |
| `tests/` | one test file for each code slice |

## Types & signatures

- `TrackerPort.insert_slice(slice_id: str, plans_dir: Path, finding_keys: list[str]) -> TrackerRecord`
- `TrackerPort.add_findings_epic(epic_id: str, plans_dir: Path, findings: dict[int, str]) -> list[TrackerRecord]`
- `structure_gate.check(attempt_text: str, slice_id: str, records: list[TrackerRecord]) -> list[str]` returns the failure reasons, empty when the gate passes.
- `drift.Surface.guards: frozenset[str]`, and the drift kind `guard-removed`.

## Call stack

`slice-loop.md` (main agent) → `tracker.py insert-slice` → `cli_operations` → adapter → `bd`. `verify_gate.py --slice` → `agent_use` and `structure_gate` → `tracker_port.reader`.

## Test plan

- Contract tests run each new operation on the fake adapter and on a real `bd` in a temporary folder (marked `slow`), and check the refusal of the files adapter.
- Unit tests drive `structure_gate.check`, the drift guards, the scope fact, the typed rule line, and the detector check with stub output.
- Prose slices get a blind pass, and the transcript stays in the slice evidence.
- The replay slice keeps its record in `replay/`.

Test rules: `uv run pytest tests -q` must pass. A new file keeps to about 200 lines, and a function to about 50 lines (`shared/habit_smells.py`). A new tracker operation needs its `tracker-usage.md` entry. No `bd` call outside the beads adapter.

## Least confident decisions

- The `bd` command that removes one dependency. The beads adapter notes name the tested commands, and GREEN must use a tested one.
- Whether `claude -p` can run in this container for the replay.
