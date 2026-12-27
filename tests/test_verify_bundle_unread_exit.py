"""Slice 2 of portfolio-status/E1: verify_bundle.py exits 0 when only unread designs remain.

ADR-0055 reverses the old drop rule. An unread design is named, not invalid, so it
must not fail the run. A design at a stage outside the ladder still fails the run.

Run with: uv run pytest tests/test_verify_bundle_unread_exit.py -q
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import pytest

import _tracker_port_support as support

sys.path.insert(0, str(support.SHARED_DIR))

import verify_bundle  # noqa: E402


def bundle_with(tmp_path: Path, designs: list[dict]) -> Path:
    bundle = tmp_path / "bundle"
    (bundle / "data").mkdir(parents=True)
    (bundle / "data" / "index.json").write_text(json.dumps({"entities": {"design": designs}}))
    return bundle


def exit_code(bundle: Path, monkeypatch: pytest.MonkeyPatch) -> int:
    """Run main() with every other baseline key ok, so only design.stage decides the exit."""
    stage = verify_bundle.check_design_stages(bundle)
    monkeypatch.setattr(verify_bundle, "check_baseline", lambda _dir: ({"story": "ok", "design.stage": stage}, None))
    monkeypatch.setattr(verify_bundle, "load_adrs", lambda _dir: {})
    monkeypatch.setattr(sys, "argv", ["verify_bundle.py", "--bundle-dir", str(bundle), "--json"])
    with pytest.raises(SystemExit) as stopped:
        verify_bundle.main()
    return stopped.value.code


def test_a_bundle_with_only_unread_designs_exits_0(tmp_path: Path, monkeypatch, capsys) -> None:
    bundle = bundle_with(tmp_path, [
        {"id": "alpha", "stage": None, "stage_source": "unread"},
        {"id": "beta", "stage": None, "stage_source": "unread"},
    ])

    assert exit_code(bundle, monkeypatch) == 0
    assert json.loads(capsys.readouterr().out)["baseline"]["design.stage"] == "unread:alpha,beta"


def test_a_bundle_with_staged_and_unread_designs_exits_0(tmp_path: Path, monkeypatch) -> None:
    bundle = bundle_with(tmp_path, [
        {"id": "alpha", "stage": "approved", "stage_source": "goal"},
        {"id": "beta", "stage": None, "stage_source": "unread"},
    ])

    assert exit_code(bundle, monkeypatch) == 0


def test_an_invalid_design_beside_an_unread_design_still_exits_1(tmp_path: Path, monkeypatch) -> None:
    bundle = bundle_with(tmp_path, [
        {"id": "alpha", "stage": "weird", "stage_source": "goal"},
        {"id": "beta", "stage": None, "stage_source": "unread"},
    ])

    assert exit_code(bundle, monkeypatch) == 1


def test_a_bundle_with_valid_stages_exits_0(tmp_path: Path, monkeypatch) -> None:
    bundle = bundle_with(tmp_path, [{"id": "alpha", "stage": "approved", "stage_source": "tracker"}])

    assert exit_code(bundle, monkeypatch) == 0
