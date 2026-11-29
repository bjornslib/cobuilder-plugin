"""Slice 2: tracker.py add-findings-epic on the fake adapter, through the port and through the CLI.

The standing program is seeded with no epic. Epic E1 (rows 1 and 2) is then written, and add-findings-epic
runs for it. A held key on epic E2 (row 3) must be refused with no record written. Each test fails on an
assertion until slice 2 is built. The port tests call the method through getattr, so a missing method fails
on an assertion, not on an AttributeError.

Run with: uv run pytest tests/test_tracker_findings_epic.py -q
"""
from __future__ import annotations

from pathlib import Path
from typing import Any, Callable

import pytest

import _findings_epic_support as scenario
import _tracker_cli_support as support
from tracker_port.port import AdapterError, ArgumentError


def _fake_with_program(tmp_path: Path) -> tuple[Any, Path]:
    from tracker_port.fake import FakeAdapter

    plans = tmp_path / "plans"
    scenario.seed_program(plans)
    adapter = FakeAdapter(support.FIXTURES / "corpus")
    adapter.seed_from_files(plans)
    return adapter, plans


def _add_operation(adapter: Any) -> Callable[..., Any]:
    add = getattr(adapter, "add_findings_epic", None)
    assert add is not None, "the fake adapter has no add_findings_epic operation"
    return add


def _cli_config(tmp_path: Path) -> tuple[Path, Path]:
    config = support.fake_config(tmp_path, state_file=tmp_path / "state" / "tracker-state.json")
    plans = tmp_path / "plans"
    scenario.seed_program(plans)
    support.ok(support.cli(config, tmp_path, "seed-from-files", str(plans)))
    return config, plans


def test_fake_add_findings_epic_returns_the_epic_then_its_slices(tmp_path: Path) -> None:
    adapter, plans = _fake_with_program(tmp_path)
    scenario.write_epic_one(plans)

    returned = _add_operation(adapter)(scenario.EPIC, plans, scenario.FINDINGS_ONE)

    scenario.check_returned(returned)


def test_fake_add_findings_epic_writes_the_epic_and_one_slice_per_finding(tmp_path: Path) -> None:
    adapter, plans = _fake_with_program(tmp_path)
    scenario.write_epic_one(plans)

    _add_operation(adapter)(scenario.EPIC, plans, scenario.FINDINGS_ONE)

    scenario.check_records({record.id: record for record in adapter.all_records()})


def test_fake_add_findings_epic_refuses_a_key_an_open_slice_holds_and_writes_nothing(tmp_path: Path) -> None:
    adapter, plans = _fake_with_program(tmp_path)
    scenario.write_epic_one_and_two(plans)
    _add_operation(adapter)(scenario.EPIC, plans, scenario.FINDINGS_ONE)
    before = scenario.ids_of(adapter.all_records())

    with pytest.raises((ArgumentError, AdapterError)) as caught:
        _add_operation(adapter)(scenario.EPIC_TWO, plans, {3: scenario.KEY_A})

    scenario.check_held_refusal(str(caught.value), scenario.KEY_A, before, scenario.ids_of(adapter.all_records()))


def test_fake_add_findings_epic_accepts_a_key_that_only_a_closed_slice_holds(tmp_path: Path) -> None:
    adapter, plans = _fake_with_program(tmp_path)
    scenario.write_epic_one_and_two(plans)
    _add_operation(adapter)(scenario.EPIC, plans, scenario.FINDINGS_ONE)
    adapter.set_slice_state(scenario.SLICE_1, "closed")

    returned = _add_operation(adapter)(scenario.EPIC_TWO, plans, {3: scenario.KEY_A})

    assert returned[0].id == scenario.EPIC_TWO, [record.id for record in returned]


def test_cli_add_findings_epic_on_the_fake_adapter_writes_the_epic_and_slices(tmp_path: Path) -> None:
    config, plans = _cli_config(tmp_path)
    scenario.write_epic_one(plans)

    result = support.ok(
        support.cli(config, tmp_path, "add-findings-epic", scenario.EPIC, "--plans-dir", str(plans),
                    *scenario.finding_args(scenario.FINDINGS_ONE))
    )

    assert result[0]["id"] == scenario.EPIC, result
    assert result[0]["kind"] == "epic", result[0]
    slices = {row["id"]: row for row in result[1:]}
    assert set(slices) == {scenario.SLICE_1, scenario.SLICE_2}, sorted(slices)
    assert slices[scenario.SLICE_1]["envelope"].get("finding_key") == scenario.KEY_A, slices[scenario.SLICE_1]
    assert slices[scenario.SLICE_2]["envelope"].get("finding_key") == scenario.KEY_B, slices[scenario.SLICE_2]


def test_cli_add_findings_epic_refuses_a_held_key_and_writes_nothing(tmp_path: Path) -> None:
    config, plans = _cli_config(tmp_path)
    scenario.write_epic_one_and_two(plans)
    support.ok(
        support.cli(config, tmp_path, "add-findings-epic", scenario.EPIC, "--plans-dir", str(plans),
                    *scenario.finding_args(scenario.FINDINGS_ONE))
    )
    before = support.snapshot(tmp_path / "state")

    refused = support.cli(config, tmp_path, "add-findings-epic", scenario.EPIC_TWO, "--plans-dir", str(plans),
                          "--finding", f"3={scenario.KEY_A}")

    assert refused.returncode != 0, refused.stdout
    assert scenario.KEY_A in refused.stderr + refused.stdout, refused.stderr
    assert support.snapshot(tmp_path / "state") == before
