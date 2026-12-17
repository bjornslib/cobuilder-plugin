"""Slice 2 of portfolio-status/E1: verify_bundle.py names an unread design and does not call it invalid.

Run with: uv run pytest tests/test_verify_bundle_unread_stage.py -q
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import _tracker_port_support as support

sys.path.insert(0, str(support.SHARED_DIR))

import verify_bundle  # noqa: E402


def bundle_with(tmp_path: Path, designs: list[dict]) -> Path:
    bundle = tmp_path / "bundle"
    (bundle / "data").mkdir(parents=True)
    (bundle / "data" / "index.json").write_text(json.dumps({"entities": {"design": designs}}))
    return bundle


def test_one_unread_design_gives_the_unread_result(tmp_path: Path) -> None:
    bundle = bundle_with(tmp_path, [
        {"id": "alpha", "stage": "approved", "stage_source": "goal"},
        {"id": "beta", "stage": None, "stage_source": "unread"},
    ])

    assert verify_bundle.check_design_stages(bundle) == "unread:beta"


def test_two_unread_designs_are_named_in_one_comma_list(tmp_path: Path) -> None:
    bundle = bundle_with(tmp_path, [
        {"id": "alpha", "stage": None, "stage_source": "unread"},
        {"id": "beta", "stage": None, "stage_source": "unread"},
    ])

    assert verify_bundle.check_design_stages(bundle) == "unread:alpha,beta"


def test_a_design_at_a_stage_outside_the_ladder_stays_invalid(tmp_path: Path) -> None:
    bundle = bundle_with(tmp_path, [
        {"id": "alpha", "stage": "weird", "stage_source": "goal"},
    ])

    assert verify_bundle.check_design_stages(bundle) == "invalid:alpha=weird"


def test_a_null_stage_with_a_source_other_than_unread_stays_invalid(tmp_path: Path) -> None:
    bundle = bundle_with(tmp_path, [
        {"id": "alpha", "stage": None, "stage_source": "goal"},
    ])

    assert verify_bundle.check_design_stages(bundle) == "invalid:alpha=None"


def test_a_bundle_with_valid_stages_is_still_ok(tmp_path: Path) -> None:
    bundle = bundle_with(tmp_path, [
        {"id": "alpha", "stage": "approved", "stage_source": "tracker"},
    ])

    assert verify_bundle.check_design_stages(bundle) == "ok"
