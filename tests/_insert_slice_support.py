"""Shared scenario for the insert-slice tests (slice 1, tracer). Not a test module.

The scenario: the plan `tidy` holds epic `tidy/E1` with rows 1 and 2. Seeding gives row 2
the blocker 1. Row 3 is then written between rows 1 and 2, and insert-slice runs for `tidy/3`.
The checks below read the records that the adapter holds after that call.
"""
from __future__ import annotations

from pathlib import Path
from typing import Any

PROGRAM = "tidy"
EPIC = "tidy/E1"
SLICE_1 = "tidy/1"
SLICE_2 = "tidy/2"
SLICE_3 = "tidy/3"
FINDING_KEY = "k1"

HEADER = "# Slices\n\n| # | Epic | Slice | Ends with | Score | State |\n|---|---|---|---|---|---|\n"
EPIC_ROW = f"| | **`{EPIC}` — Tidy epic** | | | | |\n"
STATUS = "# Status\n\n- Gate 1 — Intent: passed\n"


def _row(number: int, name: str) -> str:
    return f"| {number} | `{EPIC}` | {name} slice | The {name.lower()} slice ends | — | pending |\n"


ROW_1 = _row(1, "First")
ROW_2 = _row(2, "Second")
ROW_3 = _row(3, "Tidy")


def write_plan(plans_dir: Path, rows: list[str]) -> None:
    """Write the program folder of the scenario with the given slice rows under the epic header."""
    program_dir = plans_dir / PROGRAM
    program_dir.mkdir(parents=True, exist_ok=True)
    (program_dir / "00-status.md").write_text(STATUS, encoding="utf-8")
    (program_dir / "04-slices.md").write_text(HEADER + EPIC_ROW + "".join(rows), encoding="utf-8")


def add_row_three(plans_dir: Path) -> None:
    """Rewrite the plan with row 3 between rows 1 and 2, as a person edits it before insert-slice."""
    write_plan(plans_dir, [ROW_1, ROW_3, ROW_2])


def check_tidy_record(records: dict[str, Any]) -> None:
    """The tidy record holds the tidy flag and the finding keys, and waits on the row before it."""
    tidy = records.get(SLICE_3)
    assert tidy is not None, f"no record {SLICE_3} after insert-slice; ids are {sorted(records)}"
    assert tidy.kind == "slice", tidy.kind
    assert tidy.parent == EPIC, tidy.parent
    assert tidy.envelope.get("tidy") is True, tidy.envelope
    assert list(tidy.envelope.get("finding_keys") or []) == [FINDING_KEY], tidy.envelope
    assert tuple(tidy.blocked_by) == (SLICE_1,), tidy.blocked_by


def check_next_slice_moved(records: dict[str, Any]) -> None:
    """The next slice of the epic waits on the tidy slice, not on the row before the tidy slice."""
    nxt = records.get(SLICE_2)
    assert nxt is not None, f"no record {SLICE_2}; ids are {sorted(records)}"
    assert tuple(nxt.blocked_by) == (SLICE_3,), f"{SLICE_2} is blocked by {nxt.blocked_by}, not by {SLICE_3}"
