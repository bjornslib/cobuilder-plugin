"""Slice 16: add-findings-epic creates a standing epic with no blocker.

Today plan_records.py gives each epic the header epic above it as a blocker, so standing epic E2 waits on E1.
Points 1 and 2 fail on an assertion until slice 16 is built: E2 has an empty blocked_by on the fake and on real
bd, and also when E1 has no tracker record. Points 3 and 4 pin behaviour that must hold after the change: the
slices of one epic chain in row order, and a seeded feature-plan epic stays blocked by the epic above it.

Run with: uv run pytest tests/test_tracker_findings_epic_blockers.py -q -m ''
"""
from __future__ import annotations

from pathlib import Path
from typing import Any

import pytest

import _beads_support as beads_support
import _findings_epic_support as scenario
import _inprogress_support as ip
import _tracker_cli_support as support
from tracker_port.port import AdapterError, ArgumentError

EPIC_ONE = scenario.EPIC
EPIC_TWO = scenario.EPIC_TWO
SLICE_1 = scenario.SLICE_1
SLICE_2 = scenario.SLICE_2
SLICE_3 = scenario.SLICE_3
SLICE_4 = scenario.SLICE_4
KEY_A = scenario.KEY_A
KEY_B = scenario.KEY_B
KEY_C = "shared-cluster|shared/tracker_port|extra"
KEY_D = "duplicate-block|shared/tracker_port/fake.py|split"
FINDINGS_TWO = {3: KEY_C, 4: KEY_D}

FEATURE = "feature-plan-demo"
FEATURE_EPIC_ONE = f"{FEATURE}/E1"
FEATURE_EPIC_TWO = f"{FEATURE}/E2"


def _block(epic: str, rows: list[tuple[int, str]], title: str = "Standing epic") -> str:
    # One epic header row, then one slice row for each (number, name) pair.
    text = f"| | **`{epic}` — {title}** | | | | |\n"
    for number, name in rows:
        text += f"| {number} | `{epic}` | {name} slice | The {name.lower()} slice ends | — | pending |\n"
    return text


def _fake_with_program(tmp_path: Path) -> tuple[Any, Path]:
    from tracker_port.fake import FakeAdapter

    plans = tmp_path / "plans"
    scenario.seed_program(plans)
    adapter = FakeAdapter(support.FIXTURES / "corpus")
    adapter.seed_from_files(plans)
    return adapter, plans


def _seeded_beads(tmp_path: Path) -> tuple[Any, Path]:
    beads_support.require_bd()
    adapter = ip.beads_adapter(tmp_path)
    plans = tmp_path / "plans"
    scenario.seed_program(plans)
    adapter.seed_from_files(plans)
    return adapter, plans


def _add_epic(adapter: Any, epic_id: str, plans: Path, findings: dict[int, str]) -> list[Any]:
    # A refusal from the adapter fails as an assertion, with the adapter's message.
    add = getattr(adapter, "add_findings_epic", None)
    assert add is not None, "the adapter has no add_findings_epic operation"
    try:
        return add(epic_id, plans, findings)
    except (ArgumentError, AdapterError) as caught:
        raise AssertionError(f"add-findings-epic refused {epic_id}: {caught}") from caught


def _stored(adapter: Any) -> dict[str, Any]:
    return {record.id: record for record in adapter.all_records()}


def test_fake_second_standing_epic_has_no_blocker(tmp_path: Path) -> None:
    adapter, plans = _fake_with_program(tmp_path)
    scenario.write_epic_one(plans)
    _add_epic(adapter, EPIC_ONE, plans, scenario.FINDINGS_ONE)
    scenario.write_epic_one_and_two(plans)

    _add_epic(adapter, EPIC_TWO, plans, FINDINGS_TWO)

    stored = _stored(adapter)
    assert EPIC_TWO in stored, sorted(stored)
    assert stored[EPIC_TWO].blocked_by == (), stored[EPIC_TWO].blocked_by


@pytest.mark.slow
def test_real_bd_second_standing_epic_has_no_blocker(tmp_path: Path) -> None:
    adapter, plans = _seeded_beads(tmp_path)
    scenario.write_epic_one(plans)
    _add_epic(adapter, EPIC_ONE, plans, scenario.FINDINGS_ONE)
    scenario.write_epic_one_and_two(plans)

    _add_epic(adapter, EPIC_TWO, plans, FINDINGS_TWO)

    stored = _stored(adapter)
    assert EPIC_TWO in stored, sorted(stored)
    assert stored[EPIC_TWO].blocked_by == (), stored[EPIC_TWO].blocked_by


def test_fake_standing_epic_adds_when_first_epic_has_no_record(tmp_path: Path) -> None:
    adapter, plans = _fake_with_program(tmp_path)
    scenario.write_epic_one_and_two(plans)

    _add_epic(adapter, EPIC_TWO, plans, FINDINGS_TWO)

    stored = _stored(adapter)
    assert EPIC_TWO in stored, sorted(stored)
    assert stored[EPIC_TWO].blocked_by == (), stored[EPIC_TWO].blocked_by


@pytest.mark.slow
def test_real_bd_standing_epic_adds_when_first_epic_has_no_record(tmp_path: Path) -> None:
    adapter, plans = _seeded_beads(tmp_path)
    scenario.write_epic_one_and_two(plans)

    _add_epic(adapter, EPIC_TWO, plans, FINDINGS_TWO)

    stored = _stored(adapter)
    assert EPIC_TWO in stored, sorted(stored)
    assert stored[EPIC_TWO].blocked_by == (), stored[EPIC_TWO].blocked_by


def test_fake_slices_of_one_standing_epic_chain_in_row_order(tmp_path: Path) -> None:
    adapter, plans = _fake_with_program(tmp_path)
    scenario.write_program(plans, [_block(EPIC_ONE, [(1, "First"), (2, "Second"), (3, "Third")])])

    returned = _add_epic(adapter, EPIC_ONE, plans, {1: KEY_A, 2: KEY_B, 3: KEY_C})

    slices = {record.id: record for record in returned[1:]}
    assert slices[SLICE_1].blocked_by == (), slices[SLICE_1].blocked_by
    assert slices[SLICE_2].blocked_by == (SLICE_1,), slices[SLICE_2].blocked_by
    assert slices[SLICE_3].blocked_by == (SLICE_2,), slices[SLICE_3].blocked_by


def test_seeded_feature_plan_epic_stays_blocked_by_the_epic_above(tmp_path: Path) -> None:
    from tracker_port.fake import FakeAdapter

    plans = tmp_path / "plans"
    program_dir = plans / FEATURE
    program_dir.mkdir(parents=True)
    (program_dir / "00-status.md").write_text(scenario.STATUS, encoding="utf-8")
    slices_text = scenario.HEADER + _block(
        FEATURE_EPIC_ONE, [(1, "First"), (2, "Second")], title="Feature epic"
    ) + _block(FEATURE_EPIC_TWO, [(3, "Third"), (4, "Fourth")], title="Feature epic")
    (program_dir / "04-slices.md").write_text(slices_text, encoding="utf-8")
    adapter = FakeAdapter(support.FIXTURES / "corpus")

    adapter.seed_from_files(plans)

    stored = _stored(adapter)
    assert FEATURE_EPIC_TWO in stored, sorted(stored)
    assert stored[FEATURE_EPIC_TWO].blocked_by == (FEATURE_EPIC_ONE,), stored[FEATURE_EPIC_TWO].blocked_by
