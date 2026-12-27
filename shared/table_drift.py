"""Table drift: a State cell of a plan table that disagrees with the state of the fold.

A drift line names the cell word, the derived state, and one repair command. It changes no count.
The fold reads no State cell as evidence. This module only compares the two words.
"""
from __future__ import annotations

from collections.abc import Sequence

CELL_WORDS = {
    "done": "done", "completed": "done",
    "in progress": "in progress", "in_progress": "in progress",
    "planned": "planned", "pending": "planned",
    "cut": "cut", "skipped": "cut",
}

# An integrated slice has no word here, so its cell is not checked. A closed slice that a branch ref
# names shows no drift line, as the tests of slice 7 pin.
WORD_OF_STATE = {
    "validated": "done", "merged": "done",
    "in progress": "in progress", "planned": "planned", "cut": "cut",
}


def table_word(cell: str | None) -> str | None:
    """The word of a State cell: done, in progress, planned, cut, or None for a blank or unknown cell."""
    return CELL_WORDS.get((cell or "").strip().lower())


def drift_lines(rows: Sequence[dict], program_plans_dir: str) -> list[dict]:
    """One line for each row whose cell word differs from the word of its derived state.

    A row holds `id`, `member`, `state` (the derived state), and `cell` (the State cell text).
    """
    lines = []
    for row in rows:
        says = table_word(row.get("cell"))
        expected = WORD_OF_STATE.get(row["state"])
        if says is None or expected is None or says == expected:
            continue
        lines.append({
            "id": row["id"], "table_says": says, "derived": row["state"],
            "repair": f"tracker.py regenerate-status-files {row['member']} --plans-dir {program_plans_dir}",
        })
    return lines
