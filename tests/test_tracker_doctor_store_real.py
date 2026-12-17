"""Slice 1 of portfolio-status/E1 on real bd: a folder with `.beads/config.yaml` and no database.

The test never runs `bd init`. It skips when bd is not on the PATH.

Run with: uv run pytest tests/test_tracker_doctor_store_real.py -q -m slow
"""
from __future__ import annotations

import json
import shutil
from pathlib import Path

import pytest

import _tracker_port_support  # noqa: F401  puts shared/ on sys.path

pytestmark = pytest.mark.slow


def test_real_bd_with_a_config_and_no_database_gives_store_unreadable(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    if shutil.which("bd") is None:
        pytest.skip("bd is not on PATH")
    import tracker

    (tmp_path / ".beads").mkdir()
    (tmp_path / ".beads" / "config.yaml").write_text("issue-prefix: demo\n", encoding="utf-8")
    config = tmp_path / ".cobuilder" / "tracker.yaml"
    config.parent.mkdir()
    config.write_text("adapter: beads\nsync: off\n", encoding="utf-8")
    monkeypatch.chdir(tmp_path)

    assert tracker.main(["--config", str(config), "doctor"]) == 0
    result = json.loads(capsys.readouterr().out)["result"]

    assert result.get("store") == "unreadable"
    assert result.get("store_reason")
    assert not (tmp_path / ".beads" / "dolt").exists(), "the test must never create a database"
