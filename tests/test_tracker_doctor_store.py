"""Slice 1 of portfolio-status/E1: `tracker.py doctor` names an unreadable store.

A beads adapter whose bd cannot read the store gives `store: unreadable` and a `store_reason`.
A readable store gives `store: ok`. The exit code stays 0. The fake and files results keep two keys.
The two reference files name both keys, and the beads note holds the section "Unreadable store".

Run with: uv run pytest tests/test_tracker_doctor_store.py -q
"""
from __future__ import annotations

import json
import re
import stat
from pathlib import Path
from typing import Any

import pytest

import _tracker_cli_support as cli_support
from _tracker_port_support import REPO_ROOT

PLANS_DIR = cli_support.FIXTURES / "plans"
USAGE = REPO_ROOT / "shared" / "tracker-usage.md"
BEADS_NOTE = REPO_ROOT / "shared" / "tracker-adapter-beads.md"
STORE_ERROR = "no beads database found in this folder"


def _shim(tmp_path: Path, body: str) -> Path:
    path = tmp_path / "bd-shim"
    path.write_text("#!/bin/sh\n" + body, encoding="utf-8")
    path.chmod(path.stat().st_mode | stat.S_IXUSR)
    return path


def _beads_config(tmp_path: Path, bd: Path) -> Path:
    config = tmp_path / ".cobuilder" / "tracker.yaml"
    config.parent.mkdir(parents=True, exist_ok=True)
    config.write_text(f"adapter: beads\nbd: {json.dumps(str(bd))}\nsync: off\n", encoding="utf-8")
    return config


def _doctor(config: Path, cwd: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> dict[str, Any]:
    import tracker

    monkeypatch.chdir(cwd)
    assert tracker.main(["--config", str(config), "doctor"]) == 0
    return json.loads(capsys.readouterr().out)["result"]


def test_a_bd_that_exits_1_gives_store_unreadable_and_exit_0(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    config = _beads_config(tmp_path, _shim(tmp_path, f"echo '{STORE_ERROR}' >&2\nexit 1\n"))

    result = _doctor(config, tmp_path, monkeypatch, capsys)

    assert result["adapter"] == "beads"
    assert result.get("store") == "unreadable"


def test_the_reason_holds_the_bd_error_text(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    config = _beads_config(tmp_path, _shim(tmp_path, f"echo '{STORE_ERROR}' >&2\nexit 1\n"))

    result = _doctor(config, tmp_path, monkeypatch, capsys)

    assert isinstance(result.get("store_reason"), str)
    assert STORE_ERROR in str(result.get("store_reason"))


def test_an_unreadable_store_keeps_the_sync_details(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    config = _beads_config(tmp_path, _shim(tmp_path, "exit 1\n"))

    result = _doctor(config, tmp_path, monkeypatch, capsys)

    assert result.get("store") == "unreadable"
    assert result["sync"] == "off"
    assert "capabilities" in result


def test_a_missing_bd_binary_gives_store_unreadable_and_names_the_binary(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    missing = tmp_path / "no-such-bd"
    config = _beads_config(tmp_path, missing)

    result = _doctor(config, tmp_path, monkeypatch, capsys)

    assert result.get("store") == "unreadable"
    assert str(missing) in str(result.get("store_reason"))


def test_a_bd_that_lists_no_rows_gives_store_ok_and_no_reason(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    config = _beads_config(tmp_path, _shim(tmp_path, "echo '[]'\n"))

    result = _doctor(config, tmp_path, monkeypatch, capsys)

    assert result.get("store") == "ok"
    assert "store_reason" not in result
    assert result["foreign_issues"] == 0


def test_the_command_process_exits_0_and_prints_the_unreadable_store(tmp_path: Path) -> None:
    config = _beads_config(tmp_path, _shim(tmp_path, f"echo '{STORE_ERROR}' >&2\nexit 1\n"))

    completed = cli_support.cli(config, tmp_path, "doctor")

    assert completed.returncode == 0, completed.stderr
    payload = json.loads(completed.stdout)
    assert payload["ok"] is True
    assert payload["result"].get("store") == "unreadable"
    assert payload["result"].get("store_reason")


def test_the_fake_adapter_result_keeps_two_keys(tmp_path: Path) -> None:
    result = cli_support.ok(cli_support.cli(cli_support.fake_config(tmp_path), tmp_path, "doctor"))

    assert set(result) == {"adapter", "capabilities"}


def test_the_files_adapter_result_keeps_two_keys(tmp_path: Path) -> None:
    config = tmp_path / ".cobuilder" / "tracker.yaml"
    config.parent.mkdir()
    config.write_text(f"adapter: files\nplans_dir: {json.dumps(str(PLANS_DIR))}\n", encoding="utf-8")

    result = cli_support.ok(cli_support.cli(config, tmp_path, "doctor"))

    assert set(result) == {"adapter", "capabilities"}


@pytest.mark.parametrize("path", [USAGE, BEADS_NOTE], ids=lambda p: p.name)
def test_each_reference_file_names_both_keys_and_both_values(path: Path) -> None:
    text = path.read_text(encoding="utf-8")

    assert "store_reason" in text
    assert "store: unreadable" in text
    assert "store: ok" in text


def _section(text: str, heading: str) -> str:
    match = re.search(rf"^## {re.escape(heading)}\s*$(.*?)(?=^## |\Z)", text, re.M | re.S)
    assert match, f"{heading!r} is not a section of the beads note"
    return match.group(1)


def test_the_beads_note_holds_the_section_unreadable_store() -> None:
    section = _section(BEADS_NOTE.read_text(encoding="utf-8"), "Unreadable store")

    assert "store_reason" in section
    assert "store: unreadable" in section


def test_the_repair_asks_the_consent_question_before_any_setup_command() -> None:
    section = _section(BEADS_NOTE.read_text(encoding="utf-8"), "Unreadable store")

    consent = section.lower().find("consent")
    assert consent >= 0, "the repair never names the consent question"
    setup = section.find("bd init")
    assert setup < 0 or consent < setup, "the consent question must come before bd init"
