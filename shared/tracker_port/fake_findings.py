"""The add-findings-epic operation of the fake adapter. The neutral rules are in findings_epic.py."""

from __future__ import annotations

from pathlib import Path

from .findings_epic import plan_findings_epic
from .record import TrackerRecord


class _FakeFindingsMixin:
    """`FakeAdapter` supplies the record list, the lookup, and the commit."""

    def add_findings_epic(self, epic_id: str, plans_dir: Path, findings: dict[int, str]) -> list[TrackerRecord]:
        plan = plan_findings_epic(plans_dir, epic_id, findings, self.all_records())  # type: ignore[attr-defined]
        created = [plan.epic, *plan.slices]
        self._records = [*self._records, *created]  # type: ignore[attr-defined]
        self._commit()  # type: ignore[attr-defined]
        return created
