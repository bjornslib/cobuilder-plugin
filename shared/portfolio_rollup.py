"""The counts of a portfolio: slices and epics in each of the seven states."""
from __future__ import annotations

from collections.abc import Iterable

from slice_state_rule import SLICE_STATES


def state_counts(states: Iterable[str]) -> dict[str, int]:
    """A count for each of the seven states."""
    held = list(states)
    return {state: held.count(state) for state in SLICE_STATES}


def totals(rows: list[dict]) -> dict[str, int]:
    """The seven-state counts of the rows, and the total. A cut row stays outside the total."""
    counts = state_counts(row["state"] for row in rows)
    return {**counts, "total": sum(count for state, count in counts.items() if state != "cut")}
