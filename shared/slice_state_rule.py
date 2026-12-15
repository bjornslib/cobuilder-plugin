"""The states of a slice, read in rule order from the facts of its tracker record."""
from __future__ import annotations

from dataclasses import dataclass

SLICE_STATES = ("cut", "merged", "integrated", "validated", "in progress", "planned", "unknown")


@dataclass(frozen=True)
class SliceFacts:
    lifecycle: str | None  # open, in_progress, closed, or None when no readable record exists
    outcome: str | None  # skipped, escalated, or None
    program_cut: bool
    epic_merged: bool = False  # every slice of the epic that is not cut is closed, and a merged pull request matches


@dataclass(frozen=True)
class SliceReading:
    state: str
    marks: tuple[str, ...]
    evidence: str


def _state_of(facts: SliceFacts) -> tuple[str, tuple[str, ...]]:
    closed = facts.lifecycle == "closed"
    if facts.program_cut or (closed and facts.outcome == "skipped"):
        return "cut", ()
    if facts.lifecycle == "in_progress":
        return "in progress", ()
    if closed and facts.outcome == "escalated":
        return "in progress", ("escalated",)
    if closed and facts.epic_merged:
        return "merged", ()
    if closed:
        return "validated", ()
    if facts.lifecycle == "open":
        return "planned", ()
    return "unknown", ()


def read_slice(facts: SliceFacts) -> SliceReading:
    state, marks = _state_of(facts)
    if state == "merged":
        return SliceReading(state, marks, "tracker and merged pull request")
    return SliceReading(state, marks, "tracker" if facts.lifecycle is not None else "none")
