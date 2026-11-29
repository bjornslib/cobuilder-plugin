"""The insert-slice operation of the beads adapter. It creates the tidy slice, then moves the next row with bd."""

from __future__ import annotations

from pathlib import Path
from typing import Any

from .record import TrackerRecord
from .slice_insert import InsertPlan, plan_insert


class _InsertMixin:
    """`BeadsAdapter` supplies the runner, the row reads, `create_record`, and `_publish`."""

    runner: Any
    _batching: bool

    def insert_slice(self, slice_id: str, plans_dir: Path, finding_keys: list[str]) -> TrackerRecord:
        plan = plan_insert(plans_dir, slice_id, finding_keys)
        self._batching = True
        try:
            record = self.create_record(plan.record)  # type: ignore[attr-defined]
            self._move_next(plan)
        finally:
            self._batching = False
        self._publish()  # type: ignore[attr-defined]
        return record

    def _move_next(self, plan: InsertPlan) -> None:
        # The open next row drops the old blocker and waits on the tidy slice. A closed or started row stays as it is.
        if plan.next_id is None:
            return
        held = self._records().get(plan.next_id)  # type: ignore[attr-defined]
        if held is None or held.lifecycle != "open":
            return
        rows = self._rows()  # type: ignore[attr-defined]
        next_bd_id = self._find_row(rows, plan.next_id, ("slice",))["id"]  # type: ignore[attr-defined]
        tidy_bd_id = self._find_row(rows, plan.record.id, ("slice",))["id"]  # type: ignore[attr-defined]
        if plan.old_blocker is not None and plan.old_blocker in held.blocked_by:
            old_bd_id = self._find_row(rows, plan.old_blocker, ("slice",))["id"]  # type: ignore[attr-defined]
            self.runner.run(["dep", "rm", next_bd_id, old_bd_id])
        self.runner.run(["dep", "add", next_bd_id, tidy_bd_id])
