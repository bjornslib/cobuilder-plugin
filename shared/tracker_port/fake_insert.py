"""The insert-slice operation of the fake adapter. The neutral rules are in slice_insert.py."""

from __future__ import annotations

from pathlib import Path

from .port import ArgumentError
from .record import TrackerRecord
from .slice_insert import moved_next, plan_insert


class _FakeInsertMixin:
    """`FakeAdapter` supplies the record list, the lookup, and the commit."""

    def insert_slice(self, slice_id: str, plans_dir: Path, finding_keys: list[str]) -> TrackerRecord:
        plan = plan_insert(plans_dir, slice_id, finding_keys)
        if self._record_of_kind_or_none(slice_id, "slice") is not None:  # type: ignore[attr-defined]
            raise ArgumentError(f"a record with id {slice_id} already exists")
        held = [*self._records, plan.record]  # type: ignore[attr-defined]
        self._records = [moved_next(record, plan) for record in held]  # type: ignore[attr-defined]
        self._commit()  # type: ignore[attr-defined]
        return plan.record
