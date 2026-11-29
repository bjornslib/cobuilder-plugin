"""Slice 1 (tracer): insert-slice is a capability. Fake and beads report it, files refuses it, doctor shows it.

Each test fails on an assertion until slice 1 adds the flag and the operation. The files tests check that
the refusal writes nothing. Run with: uv run pytest tests/test_tracker_insert_slice_refusal.py -q
"""
from __future__ import annotations

import dataclasses
import json
from pathlib import Path

import pytest

import _insert_slice_support as scenario
import _tracker_cli_support as support


def _files_config(tmp_path: Path, plans: Path) -> Path:
    config = tmp_path / ".cobuilder" / "tracker.yaml"
    config.parent.mkdir(parents=True, exist_ok=True)
    config.write_text(f"adapter: files\nplans_dir: {json.dumps(str(plans))}\n", encoding="utf-8")
    return config


def test_capabilities_has_an_insert_slice_flag_that_defaults_to_false() -> None:
    from tracker_port.record import Capabilities

    names = {field.name for field in dataclasses.fields(Capabilities)}
    assert "insert_slice" in names, f"Capabilities has no insert_slice flag: {sorted(names)}"
    flags = Capabilities(native_ready=False, atomic_claim=False, rich_envelope=True, offline_read=True)
    assert flags.insert_slice is False, flags


def test_fake_and_beads_report_insert_slice_and_files_does_not(tmp_path: Path) -> None:
    from tracker_port.beads import BeadsAdapter
    from tracker_port.fake import FakeAdapter
    from tracker_port.files import FilesAdapter

    plans = tmp_path / "plans"
    scenario.write_plan(plans, [scenario.ROW_1])
    reported = {
        "fake": getattr(FakeAdapter(support.FIXTURES / "corpus").capabilities, "insert_slice", None),
        "beads": getattr(BeadsAdapter.capabilities, "insert_slice", None),
        "files": getattr(FilesAdapter(plans).capabilities, "insert_slice", None),
    }
    assert reported == {"fake": True, "beads": True, "files": False}, reported


def test_files_adapter_refuses_insert_slice_with_no_adapter_error_and_writes_nothing(tmp_path: Path) -> None:
    from tracker_port.files import FilesAdapter
    from tracker_port.port import NoAdapterError

    plans = tmp_path / "plans"
    scenario.write_plan(plans, [scenario.ROW_1, scenario.ROW_2])
    scenario.add_row_three(plans)
    before = support.snapshot(plans)
    insert = getattr(FilesAdapter(plans), "insert_slice", None)
    assert insert is not None, "the files adapter has no insert_slice operation, so it cannot refuse one"

    with pytest.raises(NoAdapterError):
        insert(scenario.SLICE_3, plans, [scenario.FINDING_KEY])
    assert support.snapshot(plans) == before


def test_cli_insert_slice_on_the_files_adapter_exits_2_and_writes_nothing(tmp_path: Path) -> None:
    plans = tmp_path / "plans"
    scenario.write_plan(plans, [scenario.ROW_1, scenario.ROW_2])
    scenario.add_row_three(plans)
    config = _files_config(tmp_path, plans)
    before = support.snapshot(tmp_path)

    result = support.cli(
        config, tmp_path, "insert-slice", scenario.SLICE_3,
        "--plans-dir", str(plans), "--finding-key", scenario.FINDING_KEY,
    )

    assert result.returncode == 2, result.stderr + result.stdout
    assert support.snapshot(tmp_path) == before


def test_doctor_on_the_fake_adapter_shows_the_insert_slice_flag_as_true(tmp_path: Path) -> None:
    report = support.ok(support.cli(support.fake_config(tmp_path), tmp_path, "doctor"))

    assert report["capabilities"].get("insert_slice") is True, report["capabilities"]
