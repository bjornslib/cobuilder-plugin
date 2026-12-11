"""The set-blocked-by operation: the neutral checks and the fake adapter. The beads part is in beads_blocked_by.py."""

from __future__ import annotations

from collections.abc import Mapping, Sequence

from .port import ArgumentError
from .record import TrackerRecord


def check_blockers(id: str, blocked_by: Sequence[str], graph: Mapping[str, Sequence[str]]) -> list[str]:
    """The blockers of `id` without repeats, in the given order. `graph` maps each record id to its blockers.

    The port refuses a self block, and a block that makes a cycle, before it writes the tracker.
    """
    blockers = list(dict.fromkeys(blocked_by))
    if id in blockers:
        raise ArgumentError(f"{id} cannot block itself")
    seen: set[str] = set()
    pending = list(blockers)
    while pending:
        current = pending.pop()
        if current == id:
            raise ArgumentError(f"the blockers of {id} would make a cycle")
        if current not in seen:
            seen.add(current)
            pending.extend(graph.get(current, ()))
    return blockers


class _FakeBlockedByMixin:
    def set_blocked_by(self, id: str, blocked_by: list[str]) -> TrackerRecord:
        self._record_of(id)  # type: ignore[attr-defined]
        for blocker in blocked_by:
            self._record_of(blocker)  # type: ignore[attr-defined]
        graph = {record.id: record.blocked_by for record in self._records}  # type: ignore[attr-defined]
        blockers = check_blockers(id, blocked_by, graph)
        return self._update(id, None, blocked_by=tuple(blockers))  # type: ignore[attr-defined]
