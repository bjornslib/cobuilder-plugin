"""The neutral rules of insert-slice. The adapters apply them: the fake in fake_insert.py, the beads one in beads_insert.py."""

from __future__ import annotations

from dataclasses import dataclass, replace
from pathlib import Path

from .plan_records import program_slice_records
from .port import ArgumentError
from .record import TrackerRecord


@dataclass(frozen=True)
class InsertPlan:
    record: TrackerRecord  # the tidy slice, with its tidy flag and finding keys
    old_blocker: str | None  # the row before the tidy slice, which the next row waited on
    next_id: str | None  # the row after the tidy slice in its epic, if the plan has one


def plan_insert(plans_dir: Path, slice_id: str, finding_keys: list[str]) -> InsertPlan:
    # The plan decides the row, its epic, its blocker, and the row that follows it. A missing row raises before any write.
    rows = program_slice_records(plans_dir, slice_id)
    row = next((item for item in rows if item.id == slice_id), None)
    if row is None:
        raise ArgumentError(f"the plan holds no row for slice {slice_id}")
    record = replace(row, envelope={**row.envelope, "tidy": True, "finding_keys": tuple(finding_keys)})
    next_row = next((item for item in rows if item.blocked_by == (slice_id,)), None)
    return InsertPlan(
        record=record,
        old_blocker=row.blocked_by[0] if row.blocked_by else None,
        next_id=next_row.id if next_row is not None else None,
    )


def moved_next(record: TrackerRecord, plan: InsertPlan) -> TrackerRecord:
    # The open next row waits on the tidy slice instead of the old blocker. Every other record stays as it is.
    if record.id != plan.next_id or record.lifecycle != "open":
        return record
    blockers = tuple(blocker for blocker in record.blocked_by if blocker != plan.old_blocker)
    return replace(record, blocked_by=(*blockers, plan.record.id))
