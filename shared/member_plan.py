"""The structure of one member plan: the ids, the titles, and the order.

The State cell of a row is kept as text for the drift check only. It sets no count.
"""
from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

from slice_table import parse_header_epic_id, parse_row
from tracker_port.plan_texts import clean_name


@dataclass(frozen=True)
class PlanSlice:
    id: str
    n: int
    epic: str
    title: str
    cell: str = ""


@dataclass(frozen=True)
class PlanEpic:
    id: str
    slices: tuple[PlanSlice, ...]


@dataclass(frozen=True)
class MemberPlan:
    program: str
    epics: tuple[PlanEpic, ...]


def read_member_plan(repo: Path, program: str) -> MemberPlan | None:
    """The plan of a program, in table order. None when the program has no slice table."""
    try:
        text = (repo / "docs" / "plans" / program / "04-slices.md").read_text(encoding="utf-8")
    except OSError:
        return None
    epics: dict[str, list[PlanSlice]] = {}
    current = ""
    for line in text.splitlines():
        header = parse_header_epic_id(line)
        if header is not None:
            current = header
            epics.setdefault(header, [])
            continue
        row = parse_row(line)
        if row is not None:
            epic = row.epic_id or current
            epics.setdefault(epic, []).append(
                PlanSlice(f"{program}/{row.n}", row.n, epic, clean_name(row.name) or row.name, row.state or "")
            )
    return MemberPlan(program, tuple(PlanEpic(epic, tuple(rows)) for epic, rows in epics.items()))
