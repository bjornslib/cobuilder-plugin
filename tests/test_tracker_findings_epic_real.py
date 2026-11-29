"""Slice 2: add-findings-epic on real bd 1.3 in a scratch tracker.

The fake-adapter tests in test_tracker_findings_epic.py run the same scenario. This test seeds the program
with real bd, writes epics E1 and E2, and runs add-findings-epic. It needs bd and fails without it.

Run with: uv run pytest tests/test_tracker_findings_epic_real.py -q -m slow
"""
from __future__ import annotations

from pathlib import Path
from typing import Any

import pytest

import _beads_support as support
import _findings_epic_support as scenario
import _inprogress_support as ip
from tracker_port.port import AdapterError, ArgumentError

pytestmark = pytest.mark.slow


def _seeded_beads(tmp_path: Path) -> tuple[Any, Path]:
    support.require_bd()
    adapter = ip.beads_adapter(tmp_path)
    plans = tmp_path / "plans"
    scenario.seed_program(plans)
    adapter.seed_from_files(plans)
    return adapter, plans


def _add_operation(adapter: Any) -> Any:
    add = getattr(adapter, "add_findings_epic", None)
    assert add is not None, "the beads adapter has no add_findings_epic operation"
    return add


def test_real_bd_add_findings_epic_returns_the_epic_then_its_slices(tmp_path: Path) -> None:
    adapter, plans = _seeded_beads(tmp_path)
    scenario.write_epic_one(plans)

    returned = _add_operation(adapter)(scenario.EPIC, plans, scenario.FINDINGS_ONE)

    scenario.check_returned(returned)


def test_real_bd_add_findings_epic_creates_the_epic_and_one_slice_per_finding(tmp_path: Path) -> None:
    adapter, plans = _seeded_beads(tmp_path)
    scenario.write_epic_one(plans)

    _add_operation(adapter)(scenario.EPIC, plans, scenario.FINDINGS_ONE)

    scenario.check_records({record.id: record for record in adapter.all_records()})


def test_real_bd_add_findings_epic_refuses_a_held_key_and_writes_nothing(tmp_path: Path) -> None:
    adapter, plans = _seeded_beads(tmp_path)
    scenario.write_epic_one_and_two(plans)
    _add_operation(adapter)(scenario.EPIC, plans, scenario.FINDINGS_ONE)
    before = scenario.ids_of(adapter.all_records())

    with pytest.raises((ArgumentError, AdapterError)) as caught:
        _add_operation(adapter)(scenario.EPIC_TWO, plans, {3: scenario.KEY_A})

    scenario.check_held_refusal(str(caught.value), scenario.KEY_A, before, scenario.ids_of(adapter.all_records()))
