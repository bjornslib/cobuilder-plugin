"""The slice lines that 00-status.md lacks, written from the slice table and the records."""

from __future__ import annotations

import re

from .record import TrackerRecord

_TABLE_NUMBER_RE = re.compile(r"^\|\s*(\d+)\s*\|", re.MULTILINE)
_LINE_NUMBER_RE = re.compile(r"^-\s*\[(?:x| )\]\s*Slice\s*(\d+)\s*[—–-]", re.IGNORECASE)


def with_slice_lines(text: str, table_text: str, by_n: dict[int, TrackerRecord]) -> str:
    """Insert an open line for each table slice that the tracker holds and the file lacks.

    A new line goes after the slice above it in the table. A file with no slice line keeps
    none. The caller then writes the box and the score of each line.
    """
    lines = text.splitlines(keepends=True)
    at = {int(m[1]): i for i, line in enumerate(lines) if (m := _LINE_NUMBER_RE.match(line))}
    if not at:
        return text
    place = min(at.values()) - 1
    new: dict[int, list[str]] = {}
    for number in map(int, _TABLE_NUMBER_RE.findall(table_text)):
        if number in at:
            place = at[number]
        elif number in by_n:
            title = by_n[number].envelope.get("title") or by_n[number].title
            new.setdefault(place, []).append(f"- [ ] Slice {number} — {title}   score: —   note: —\n")
    if place >= 0 and new and not lines[-1].endswith("\n"):
        lines[-1] += "\n"
    out = new.pop(-1, [])
    for index, line in enumerate(lines):
        out += [line, *new.get(index, [])]
    return "".join(out)
