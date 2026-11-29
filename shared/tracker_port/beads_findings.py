"""The add-findings-epic operation of the beads adapter. It creates the epic, then each slice, with bd.

The neutral rules are in findings_epic.py. The refusals run before the first bd create, so a refused call writes nothing.
"""

from __future__ import annotations

from pathlib import Path

from .findings_epic import plan_findings_epic
from .record import TrackerRecord


class _FindingsMixin:
    """`BeadsAdapter` supplies the record reads, `create_record`, and `_publish`."""

    _batching: bool

    def add_findings_epic(self, epic_id: str, plans_dir: Path, findings: dict[int, str]) -> list[TrackerRecord]:
        plan = plan_findings_epic(plans_dir, epic_id, findings, list(self._records().values()))  # type: ignore[attr-defined]
        self._batching = True
        try:
            created = [self.create_record(plan.epic)]  # type: ignore[attr-defined]
            created += [self.create_record(record) for record in plan.slices]  # type: ignore[attr-defined]
        finally:
            self._batching = False
        self._publish()  # type: ignore[attr-defined]
        return created
