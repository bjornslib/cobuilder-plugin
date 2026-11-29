# Architecture: Structure tidy step

## Fit

The change sits in four bounded contexts, and it adds no new edge between them.

- `implement` holds the slice loop text, the RED, GREEN, and VALIDATE agents, and `verify_gate.py`. The structure gate joins the agent-use check in `verify_gate.py --slice`.
- `shared` holds the tracker port, `structure_evidence.py`, the drift signal, and the coach messages.
- `architect` holds the structure review reference that sends debt findings to the standing program.
- `cobuilder-full-lifecycle` holds the install skill with the detector check.

The design adds no agent, no hook, and no hook event (ADR-0025). Workflow state moves only through `tracker.py` (CLAUDE.md principle 10).

## Endpoints

Two new tracker operations. Each is a capability flag in `Capabilities`.

- `tracker.py insert-slice <slice-id> --plans-dir <dir> [--finding-key <key>]...` reads the row of the slice from `04-slices.md`. It creates the slice record with `tidy: true` and the finding keys in its envelope. The record is blocked by the row before it. The operation then moves the next slice of the same epic onto the new slice as its blocker. The beads and fake adapters implement it. The files adapter refuses it.
- `tracker.py add-findings-epic <epic-id> --plans-dir <dir> --finding <n>=<finding-key>...` reads the epic header row and the slice rows of the epic from the plan of the standing program. It creates the epic and its slices, each slice with its `finding_key`. It refuses, and writes nothing, when an open slice already holds one of the keys. The error names those keys. The beads and fake adapters implement it. The files adapter refuses it.

One new option. `structure_evidence.py --epic-base <sha>` adds the fact `in_epic_scope` to each finding of the packet.

## Data

- The envelope of a tidy slice: `tidy: true` and `finding_keys`, a list of finding keys.
- The envelope of a slice of the standing program: `finding_key`.
- The standing program is the design `codebase-quality-and-cohesion` at stage `backlog`, with its plan in `docs/plans/codebase-quality-and-cohesion/04-slices.md`.
- The Structure block of an attempt file gains two lines under each item: `Key: <finding key>` and `Scope: epic | outside`.

## Flow

1. VALIDATE passes slice N and writes the Structure block with a key and a scope for each finding.
2. The main agent reads the confirmed items. For the `epic` items, it writes a tidy row after slice N and runs `insert-slice`. For the `outside` items, it writes one epic and its slice rows in the standing plan and runs `add-findings-epic`.
3. RED and GREEN run the tidy slice in tidy mode. VALIDATE scores it against the tidy rubric.
4. `verify_gate.py --slice <N>` runs before each close. The structure gate checks that each confirmed key is fixed or recorded, that the route is right, and that no third tidy slice runs in a row.

## External

- habit-sensors and its detectors: `eslint`, `knip`, `jscpd`, `ts-morph`, `ruff`, and `deptry`. The detector check reads the habit-sensors output and offers `npm ci` or the Python install after the engineer confirms.
- `bd` 1.3.0 or later, through the beads adapter only.
- `claude -p` for the harder replay.
