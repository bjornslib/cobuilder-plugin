"""Slice 1 (tracer): the insert-slice scenario on real bd 1.3.0 in a scratch tracker.

The fake-adapter tests in test_tracker_insert_slice.py run the same scenario. This test seeds rows 1 and 2
with real bd, writes row 3, and runs insert-slice. It needs bd and fails without it.

Run with: uv run pytest tests/test_tracker_insert_slice_real.py -q -m slow
"""
from __future__ import annotations

from pathlib import Path
from typing import Any

import pytest

import _beads_support as support
import _inprogress_support as ip
import _insert_slice_support as scenario

pytestmark = pytest.mark.slow


def _seeded_beads(tmp_path: Path) -> tuple[Any, Path]:
    support.require_bd()
    adapter = ip.beads_adapter(tmp_path)
    plans = tmp_path / "plans"
    scenario.write_plan(plans, [scenario.ROW_1, scenario.ROW_2])
    adapter.seed_from_files(plans)
    return adapter, plans


def _insert_operation(adapter: Any) -> Any:
    insert = getattr(adapter, "insert_slice", None)
    assert insert is not None, "the beads adapter has no insert_slice operation"
    return insert


def test_real_bd_insert_slice_creates_the_tidy_record(tmp_path: Path) -> None:
    adapter, plans = _seeded_beads(tmp_path)
    scenario.add_row_three(plans)

    _insert_operation(adapter)(scenario.SLICE_3, plans, [scenario.FINDING_KEY])

    scenario.check_tidy_record({record.id: record for record in adapter.list_slices()})


def test_real_bd_insert_slice_moves_the_next_slice_onto_the_tidy_slice(tmp_path: Path) -> None:
    adapter, plans = _seeded_beads(tmp_path)
    scenario.add_row_three(plans)

    _insert_operation(adapter)(scenario.SLICE_3, plans, [scenario.FINDING_KEY])

    scenario.check_next_slice_moved({record.id: record for record in adapter.list_slices()})
