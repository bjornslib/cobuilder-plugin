"""The state of an epic, read from the states of its slices."""
from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass

# The column of the program board that each epic state reads in.
BOARD_STATE = {"planned": "planned", "merged": "done", "cut": "done", "merged by pull request": "done"}


@dataclass(frozen=True)
class EpicReading:
    state: str
    board_state: str
    marks: tuple[str, ...]
    evidence: str


def _state_of(states: Sequence[str]) -> str:
    counted = [state for state in states if state != "cut"]
    if not counted and states:
        return "cut"
    if counted and all(state == "merged" for state in counted):
        return "merged"
    if counted and all(state in ("integrated", "merged") for state in counted):
        return "integrated"
    if counted and all(state in ("validated", "integrated", "merged") for state in counted):
        return "validated"
    if any(state in ("in progress", "validated", "integrated", "merged") for state in counted):
        return "in progress"
    if "unknown" in counted:
        return "unknown"
    return "planned"


def _state_of_empty(lifecycle: str | None, tracker: str, pull_request_merged: bool) -> str:
    """An epic with no slice row reads from its own lifecycle and the pull request evidence."""
    if tracker != "ok" or lifecycle is None:
        return "unknown"
    if lifecycle == "closed":
        return "merged" if pull_request_merged else "validated"
    return "in progress" if lifecycle == "in_progress" else "planned"


def read_epic(
    slice_states: Sequence[str], lifecycle: str | None, tracker: str, pull_request_merged: bool = False,
) -> EpicReading:
    state = _state_of(slice_states) if slice_states else _state_of_empty(lifecycle, tracker, pull_request_merged)
    if pull_request_merged and tracker != "ok" and state != "cut":
        return EpicReading(
            "merged by pull request", BOARD_STATE["merged by pull request"],
            ("tracker unreadable",) if tracker == "unreadable" else (), "merged pull request",
        )
    closed_early = lifecycle == "closed" and any(s not in ("merged", "cut") for s in slice_states)
    partial = pull_request_merged and state not in ("merged", "cut")
    return EpicReading(
        state=state,
        board_state=BOARD_STATE.get(state, "in_progress"),
        marks=(
            *(("closed early",) if closed_early else ()), *(("partial merge",) if partial else ()),
            *(("tracker unreadable",) if tracker == "unreadable" and state != "cut" else ()),
        ),
        evidence="tracker" if tracker == "ok" else "none",
    )
