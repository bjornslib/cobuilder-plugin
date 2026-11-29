"""Shared scenario for the add-findings-epic tests (slice 2). Not a test module.

The scenario: the standing program `codebase-quality-and-cohesion` holds epic E1 with rows 1 and 2, and
epic E2 with rows 3 and 4. Each finding key goes to one slice row. The plan is first seeded with no epic,
as the tracker holds the program only. The epic and its rows are then written, as a person edits the plan
before add-findings-epic runs.
"""
from __future__ import annotations

from pathlib import Path
from typing import Any

PROGRAM = "codebase-quality-and-cohesion"
EPIC = f"{PROGRAM}/E1"
EPIC_TWO = f"{PROGRAM}/E2"
SLICE_1 = f"{PROGRAM}/1"
SLICE_2 = f"{PROGRAM}/2"
SLICE_3 = f"{PROGRAM}/3"
SLICE_4 = f"{PROGRAM}/4"
KEY_A = "name-stem-cluster|shared/tracker_port|fake"
KEY_B = "oversized-function|shared/tracker_port/files.py|refuse"
FINDINGS_ONE = {1: KEY_A, 2: KEY_B}

HEADER = "# Slices\n\n| # | Epic | Slice | Ends with | Score | State |\n|---|---|---|---|---|---|\n"
STATUS = "# Status\n\n- Gate 1 — Intent: passed\n"


def _epic_header(epic: str) -> str:
    return f"| | **`{epic}` — Standing epic** | | | | |\n"


def _row(epic: str, number: int, name: str) -> str:
    return f"| {number} | `{epic}` | {name} slice | The {name.lower()} slice ends | — | pending |\n"


def write_program(plans_dir: Path, blocks: list[str]) -> None:
    """Write the program folder of the scenario. Each block is one epic header and its slice rows."""
    program_dir = plans_dir / PROGRAM
    program_dir.mkdir(parents=True, exist_ok=True)
    (program_dir / "00-status.md").write_text(STATUS, encoding="utf-8")
    (program_dir / "04-slices.md").write_text(HEADER + "".join(blocks), encoding="utf-8")


def seed_program(plans_dir: Path) -> None:
    """The plan holds the program and no epic, so the tracker seeds the program only."""
    write_program(plans_dir, [])


def epic_one_block() -> str:
    return _epic_header(EPIC) + _row(EPIC, 1, "First") + _row(EPIC, 2, "Second")


def epic_two_block() -> str:
    return _epic_header(EPIC_TWO) + _row(EPIC_TWO, 3, "Third") + _row(EPIC_TWO, 4, "Fourth")


def write_epic_one(plans_dir: Path) -> None:
    write_program(plans_dir, [epic_one_block()])


def write_epic_one_and_two(plans_dir: Path) -> None:
    write_program(plans_dir, [epic_one_block(), epic_two_block()])


def finding_args(findings: dict[int, str]) -> list[str]:
    """The CLI form of a findings map: one `--finding n=key` pair for each entry."""
    args: list[str] = []
    for number, key in sorted(findings.items()):
        args += ["--finding", f"{number}={key}"]
    return args


def check_returned(returned: list[Any]) -> None:
    """The epic record comes first, then one slice record for each finding, in slice order."""
    assert len(returned) == 3, [record.id for record in returned]
    epic = returned[0]
    assert epic.id == EPIC, epic.id
    assert epic.kind == "epic", epic.kind
    assert epic.parent == PROGRAM, epic.parent
    assert [record.id for record in returned[1:]] == [SLICE_1, SLICE_2], [record.id for record in returned]


def check_records(records: dict[str, Any]) -> None:
    """The tracker holds the epic and one slice per finding, and each slice keeps its finding key."""
    assert EPIC in records, f"no record {EPIC} after add-findings-epic; ids are {sorted(records)}"
    for slice_id, key in ((SLICE_1, KEY_A), (SLICE_2, KEY_B)):
        record = records.get(slice_id)
        assert record is not None, f"no record {slice_id}; ids are {sorted(records)}"
        assert record.kind == "slice", record.kind
        assert record.parent == EPIC, record.parent
        assert record.envelope.get("finding_key") == key, record.envelope


def ids_of(records: list[Any]) -> frozenset[str]:
    return frozenset(record.id for record in records)


def check_held_refusal(error_text: str, key: str, before: frozenset[str], after: frozenset[str]) -> None:
    """A refused call names the held key, and it leaves the record ids as they were."""
    assert key in error_text, f"the refusal does not name the key {key}: {error_text!r}"
    assert after == before, f"a refused call changed the records: {sorted(after ^ before)}"
