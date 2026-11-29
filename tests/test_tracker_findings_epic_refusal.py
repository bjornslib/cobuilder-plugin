"""Slice 2: add-findings-epic is a capability. Fake and beads report it, files refuses it, doctor shows it.

The files tests check that the refusal writes nothing. Each test fails on an assertion until slice 2 adds
the flag and the operation. Run with: uv run pytest tests/test_tracker_findings_epic_refusal.py -q
"""
from __future__ import annotations

import dataclasses
import json
from pathlib import Path

import pytest

import _findings_epic_support as scenario
import _tracker_cli_support as support


def _files_config(tmp_path: Path, plans: Path) -> Path:
    config = tmp_path / ".cobuilder" / "tracker.yaml"
    config.parent.mkdir(parents=True, exist_ok=True)
    config.write_text(f"adapter: files\nplans_dir: {json.dumps(str(plans))}\n", encoding="utf-8")
    return config


def test_capabilities_has_a_findings_epic_flag_that_defaults_to_false() -> None:
    from tracker_port.record import Capabilities

    names = {field.name for field in dataclasses.fields(Capabilities)}
    assert "findings_epic" in names, f"Capabilities has no findings_epic flag: {sorted(names)}"
    flags = Capabilities(native_ready=False, atomic_claim=False, rich_envelope=True, offline_read=True)
    assert flags.findings_epic is False, flags


def test_fake_and_beads_report_findings_epic_and_files_does_not(tmp_path: Path) -> None:
    from tracker_port.beads import BeadsAdapter
    from tracker_port.fake import FakeAdapter
    from tracker_port.files import FilesAdapter

    plans = tmp_path / "plans"
    scenario.write_epic_one(plans)
    reported = {
        "fake": getattr(FakeAdapter(support.FIXTURES / "corpus").capabilities, "findings_epic", None),
        "beads": getattr(BeadsAdapter.capabilities, "findings_epic", None),
        "files": getattr(FilesAdapter(plans).capabilities, "findings_epic", None),
    }
    assert reported == {"fake": True, "beads": True, "files": False}, reported


def test_files_adapter_refuses_add_findings_epic_with_no_adapter_error_and_writes_nothing(tmp_path: Path) -> None:
    from tracker_port.files import FilesAdapter
    from tracker_port.port import NoAdapterError

    plans = tmp_path / "plans"
    scenario.write_epic_one_and_two(plans)
    before = support.snapshot(plans)
    add = getattr(FilesAdapter(plans), "add_findings_epic", None)
    assert add is not None, "the files adapter has no add_findings_epic operation, so it cannot refuse one"

    with pytest.raises(NoAdapterError):
        add(scenario.EPIC, plans, scenario.FINDINGS_ONE)
    assert support.snapshot(plans) == before


def test_cli_add_findings_epic_on_the_files_adapter_exits_2_and_writes_nothing(tmp_path: Path) -> None:
    plans = tmp_path / "plans"
    scenario.write_epic_one_and_two(plans)
    config = _files_config(tmp_path, plans)
    before = support.snapshot(tmp_path)

    result = support.cli(
        config, tmp_path, "add-findings-epic", scenario.EPIC, "--plans-dir", str(plans),
        *scenario.finding_args(scenario.FINDINGS_ONE),
    )

    assert result.returncode == 2, result.stderr + result.stdout
    assert support.snapshot(tmp_path) == before


def test_doctor_on_the_fake_adapter_shows_the_findings_epic_flag_as_true(tmp_path: Path) -> None:
    report = support.ok(support.cli(support.fake_config(tmp_path), tmp_path, "doctor"))

    assert report["capabilities"].get("findings_epic") is True, report["capabilities"]
