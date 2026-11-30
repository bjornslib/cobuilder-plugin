"""Slice 17 of structure-tidy-step: add-findings-epic refuses one finding key given for two rows.

A call such as `--finding 1=k --finding 2=k` gives one key to two slices. The call must raise ArgumentError
(exit 4), name the key, and write no record: neither the epic nor any slice. Each test fails on an assertion
until the refusal is built. The port test calls the method through getattr, so a missing method also fails
on an assertion, not on an AttributeError.

Run with: uv run pytest tests/test_tracker_findings_epic_duplicate.py -q
"""
from __future__ import annotations

from pathlib import Path
from typing import Any

import pytest

import _findings_epic_support as scenario
import _tracker_cli_support as support
from tracker_port.port import ArgumentError


def _fake_with_program(tmp_path: Path) -> tuple[Any, Path]:
    from tracker_port.fake import FakeAdapter

    plans = tmp_path / "plans"
    scenario.seed_program(plans)
    adapter = FakeAdapter(support.FIXTURES / "corpus")
    adapter.seed_from_files(plans)
    return adapter, plans


def _cli_config(tmp_path: Path) -> tuple[Path, Path]:
    config = support.fake_config(tmp_path, state_file=tmp_path / "state" / "tracker-state.json")
    plans = tmp_path / "plans"
    scenario.seed_program(plans)
    support.ok(support.cli(config, tmp_path, "seed-from-files", str(plans)))
    return config, plans


def test_fake_add_findings_epic_refuses_one_key_for_two_rows_and_writes_nothing(tmp_path: Path) -> None:
    adapter, plans = _fake_with_program(tmp_path)
    scenario.write_epic_one(plans)
    add = getattr(adapter, "add_findings_epic", None)
    assert add is not None, "the fake adapter has no add_findings_epic operation"
    before = scenario.ids_of(adapter.all_records())

    with pytest.raises(ArgumentError) as caught:
        add(scenario.EPIC, plans, {1: scenario.KEY_A, 2: scenario.KEY_A})

    scenario.check_held_refusal(str(caught.value), scenario.KEY_A, before, scenario.ids_of(adapter.all_records()))
    assert scenario.EPIC not in scenario.ids_of(adapter.all_records()), "the refused call wrote the epic"


def test_cli_add_findings_epic_refuses_one_key_for_two_rows_with_exit_4_and_writes_nothing(tmp_path: Path) -> None:
    config, plans = _cli_config(tmp_path)
    scenario.write_epic_one(plans)
    before = support.snapshot(tmp_path / "state")
    duplicate = {1: scenario.KEY_A, 2: scenario.KEY_A}

    refused = support.cli(
        config, tmp_path, "add-findings-epic", scenario.EPIC, "--plans-dir", str(plans),
        *scenario.finding_args(duplicate),
    )

    assert refused.returncode == 4, f"expected exit 4 (ArgumentError), got {refused.returncode}: {refused.stderr}{refused.stdout}"
    assert scenario.KEY_A in refused.stderr + refused.stdout, refused.stderr + refused.stdout
    assert support.snapshot(tmp_path / "state") == before, "the refused call changed the tracker state"
