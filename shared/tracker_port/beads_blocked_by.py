"""The set-blocked-by operation of the beads adapter."""

from __future__ import annotations

from .beads_rows import KINDS
from .blocked_by import check_blockers
from .record import TrackerRecord


class _BeadsBlockedByMixin:
    def set_blocked_by(self, id: str, blocked_by: list[str]) -> TrackerRecord:
        # The blocks of the record become the given ids. The other edges stay: the parent and the tracks.
        rows = self._rows()  # type: ignore[attr-defined]
        row = self._find_row(rows, id, KINDS)  # type: ignore[attr-defined]
        ids = self._cb_ids(rows)  # type: ignore[attr-defined]
        wanted_rows = [self._find_row(rows, blocker, KINDS) for blocker in dict.fromkeys(blocked_by)]  # type: ignore[attr-defined]
        graph = {r.id: r.blocked_by for r in (self._record(x, ids) for x in rows)}  # type: ignore[attr-defined]
        check_blockers(id, blocked_by, graph)
        wanted = [wanted_row["id"] for wanted_row in wanted_rows]
        deps = row.get("dependencies") or []
        is_block = lambda dep: dep.get("type") == "blocks" and dep["depends_on_id"] in ids  # noqa: E731
        held = [dep["depends_on_id"] for dep in deps if is_block(dep)]
        if set(held) == set(wanted):
            return self._after(rows, row)  # type: ignore[attr-defined]
        # Removals run first, so bd sees the final graph when it checks each added edge for a cycle.
        for bd_id in (b for b in held if b not in wanted):
            self.runner.run(["dep", "remove", row["id"], bd_id])  # type: ignore[attr-defined]
        for bd_id in (b for b in wanted if b not in held):
            self.runner.run(["dep", "add", row["id"], bd_id])  # type: ignore[attr-defined]
        self._publish()  # type: ignore[attr-defined]
        kept = [dep for dep in deps if not is_block(dep)]
        after = {**row, "dependencies": [*kept, *({"type": "blocks", "depends_on_id": b} for b in wanted)]}
        return self._after(rows, after)  # type: ignore[attr-defined]
