"""The counts of a portfolio: slices and epics in each of the seven states, and the score and hours lines."""
from __future__ import annotations

from collections.abc import Iterable, Mapping

from slice_state_rule import SLICE_STATES


EPIC_STATES = (*SLICE_STATES, "merged by pull request")


def state_counts(states: Iterable[str], words: tuple[str, ...] = SLICE_STATES) -> dict[str, int]:
    """A count for each of the seven slice states. An epic count also holds `merged by pull request`."""
    held = list(states)
    return {state: held.count(state) for state in words}


def totals(rows: list[dict], words: tuple[str, ...] = SLICE_STATES) -> dict[str, int]:
    """The counts of the rows for each word, and the total. A cut row stays outside the total."""
    counts = state_counts((row["state"] for row in rows), words)
    return {**counts, "total": sum(count for state, count in counts.items() if state != "cut")}


CLOSED_STATES = ("validated", "integrated", "merged")


def closed_rows(rows: list[dict]) -> list[dict]:
    """The counted slices that read validated, integrated, or merged."""
    return [row for row in rows if row["state"] in CLOSED_STATES]


def score_line(rows: list[dict], tracker_scores: Mapping[str, float | None]) -> dict:
    """The mean and the lowest score of the closed slices, and the counts of unscored and escalated slices."""
    closed = closed_rows(rows)
    scored = [(tracker_scores[row["id"]], row["id"]) for row in closed if tracker_scores.get(row["id"]) is not None]
    lowest = min(scored, key=lambda item: item[0]) if scored else None
    return {
        "mean": sum(value for value, _ in scored) / len(scored) if scored else None,
        "lowest": lowest[0] if lowest else None,
        "lowest_slice": lowest[1] if lowest else None,
        "unscored": len(closed) - len(scored),
        "escalated": sum(1 for row in rows if "escalated" in row["marks"]),
    }


def hours_line(rows: list[dict], reports: Mapping[str, dict]) -> dict:
    """The human and AI hours of the closed slices that hold a report. The two figures are never added."""
    closed = closed_rows(rows)
    known = [reports[row["id"]] for row in closed if row["id"] in reports]

    def total(key: str) -> float | None:
        figures = [report[key] for report in known if report[key] is not None]
        return round(sum(figures), 4) if figures else None

    return {"human": total("human_total"), "ai": total("ai_total"), "known": len(known), "closed": len(closed)}
