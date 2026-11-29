"""Slice 1 (tracer): tracker.py insert-slice on the fake adapter, through the port and through the CLI.

A plan with rows 1 and 2 is seeded. Row 3 is then written between them, and insert-slice runs for tidy/3.
Each test fails on an assertion until slice 1 is built. The port tests call the method through getattr,
so a missing method fails on an assertion, not on an AttributeError.

Run with: uv run pytest tests/test_tracker_insert_slice.py -q
"""
from __future__ import annotations

from pathlib import Path
from typing import Any, Callable

import pytest

import _insert_slice_support as scenario
import _tracker_cli_support as support


def _fake_with_plan(tmp_path: Path) -> tuple[Any, Path]:
    from tracker_port.fake import FakeAdapter

    plans = tmp_path / "plans"
    scenario.write_plan(plans, [scenario.ROW_1, scenario.ROW_2])
    adapter = FakeAdapter(support.FIXTURES / "corpus")
    adapter.seed_from_files(plans)
    return adapter, plans


def _insert_operation(adapter: Any) -> Callable[..., Any]:
    insert = getattr(adapter, "insert_slice", None)
    assert insert is not None, "the fake adapter has no insert_slice operation"
    return insert


def test_fake_insert_slice_returns_a_tidy_record_blocked_by_the_row_before(tmp_path: Path) -> None:
    adapter, plans = _fake_with_plan(tmp_path)
    scenario.add_row_three(plans)

    returned = _insert_operation(adapter)(scenario.SLICE_3, plans, [scenario.FINDING_KEY])

    assert returned.id == scenario.SLICE_3, returned.id
    scenario.check_tidy_record({record.id: record for record in adapter.list_slices()})


def test_fake_insert_slice_moves_the_next_slice_onto_the_tidy_slice(tmp_path: Path) -> None:
    adapter, plans = _fake_with_plan(tmp_path)
    scenario.add_row_three(plans)

    _insert_operation(adapter)(scenario.SLICE_3, plans, [scenario.FINDING_KEY])

    scenario.check_next_slice_moved({record.id: record for record in adapter.list_slices()})


def test_fake_insert_slice_of_a_row_the_plan_lacks_fails_and_writes_nothing(tmp_path: Path) -> None:
    # Row 3 is not in 04-slices.md, so insert-slice has no row to read. The spec does not name the error.
    # The test accepts either port error, and it requires that no record appears.
    from tracker_port.port import AdapterError, ArgumentError

    adapter, plans = _fake_with_plan(tmp_path)
    insert = _insert_operation(adapter)
    before = {record.id for record in adapter.list_slices()}

    with pytest.raises((ArgumentError, AdapterError)):
        insert(scenario.SLICE_3, plans, [scenario.FINDING_KEY])
    assert {record.id for record in adapter.list_slices()} == before


def test_cli_insert_slice_on_the_fake_adapter_writes_the_tidy_record(tmp_path: Path) -> None:
    config = support.fake_config(tmp_path, state_file=tmp_path / "state" / "tracker-state.json")
    plans = tmp_path / "plans"
    scenario.write_plan(plans, [scenario.ROW_1, scenario.ROW_2])
    support.ok(support.cli(config, tmp_path, "seed-from-files", str(plans)))
    scenario.add_row_three(plans)

    result = support.ok(
        support.cli(
            config, tmp_path, "insert-slice", scenario.SLICE_3,
            "--plans-dir", str(plans), "--finding-key", scenario.FINDING_KEY,
        )
    )

    assert result["id"] == scenario.SLICE_3, result
    assert result["envelope"].get("tidy") is True, result["envelope"]
    assert result["envelope"].get("finding_keys") == [scenario.FINDING_KEY], result["envelope"]
    assert result["blocked_by"] == [scenario.SLICE_1], result["blocked_by"]


def test_cli_insert_slice_moves_the_next_slice_onto_the_tidy_slice(tmp_path: Path) -> None:
    config = support.fake_config(tmp_path, state_file=tmp_path / "state" / "tracker-state.json")
    plans = tmp_path / "plans"
    scenario.write_plan(plans, [scenario.ROW_1, scenario.ROW_2])
    support.ok(support.cli(config, tmp_path, "seed-from-files", str(plans)))
    scenario.add_row_three(plans)
    support.ok(
        support.cli(
            config, tmp_path, "insert-slice", scenario.SLICE_3,
            "--plans-dir", str(plans), "--finding-key", scenario.FINDING_KEY,
        )
    )

    listed = support.ok(support.cli(config, tmp_path, "list-slices", "--epic", scenario.EPIC))

    blockers = {row["id"]: row["blocked_by"] for row in listed}
    assert blockers.get(scenario.SLICE_2) == [scenario.SLICE_3], blockers
