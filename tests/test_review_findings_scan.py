"""The scan command runs the tool and writes the record (slice 3 of review-findings-feedback, epic E1).

`scan` runs `habit-sensors --all` in the repo given by --repo. A run that succeeds
writes the full-tree habit record: every group of the tool output, all six keys,
and `available_reason` null. Each case stubs `habit-sensors` on PATH, which records
its argv and cwd, then runs the real CLI.
"""
from __future__ import annotations

import json
from pathlib import Path

from _review_findings_support import load_record
from _review_findings_scan_support import (
    EXPECTED_SMELLS, full_payload, run_scan, sample_repo, stubbed_path,
)

# The six keys 02-architecture.md names for habit-scan-all.json.
SIX_KEYS = {"tool", "scope", "available", "available_reason", "run_complete", "findings"}


def test_scan_runs_the_tool_with_the_all_flag_only(tmp_path):
    root = sample_repo(tmp_path)
    proc, _, call = run_scan(root, tmp_path / "work", stubbed_path(full_payload(), tmp_path / "stub"))
    assert proc.returncode == 0, proc.stderr
    assert json.loads(call.read_text(encoding="utf-8"))["argv"] == ["--all"]


def test_scan_runs_the_tool_in_the_repo_given_by_repo(tmp_path):
    root = sample_repo(tmp_path)
    proc, _, call = run_scan(root, tmp_path / "work", stubbed_path(full_payload(), tmp_path / "stub"))
    assert proc.returncode == 0, proc.stderr
    assert Path(json.loads(call.read_text(encoding="utf-8"))["cwd"]) == root.resolve()


def test_record_holds_every_group_of_the_tool_output_unchanged(tmp_path):
    root, payload = sample_repo(tmp_path), full_payload()
    proc, out, _ = run_scan(root, tmp_path / "work", stubbed_path(payload, tmp_path / "stub"))
    assert proc.returncode == 0, proc.stderr
    record = load_record(out)
    assert record["tool"] == "habit-sensors"
    assert record["scope"] == "all"
    assert record["available"] is True
    assert record["run_complete"] is True
    assert record["findings"] == payload
    assert record["smells"] == EXPECTED_SMELLS, record["smells"]


def test_scan_stdout_is_one_object_with_three_keys(tmp_path):
    root = sample_repo(tmp_path)
    proc, _, _ = run_scan(root, tmp_path / "work", stubbed_path(full_payload(), tmp_path / "stub"))
    assert proc.returncode == 0, proc.stderr
    summary = json.loads(proc.stdout)
    assert set(summary) == {"ok", "available", "run_complete"}, sorted(summary)
    assert (summary["ok"], summary["available"], summary["run_complete"]) == (True, True, True), summary


def test_two_scans_of_one_tool_output_write_identical_records(tmp_path):
    root = sample_repo(tmp_path)
    path_value = stubbed_path(full_payload(), tmp_path / "stub")
    first_proc, first, _ = run_scan(root, tmp_path / "first", path_value)
    second_proc, second, _ = run_scan(root, tmp_path / "second", path_value)
    assert first_proc.returncode == 0, first_proc.stderr
    assert second_proc.returncode == 0, second_proc.stderr
    assert first.read_bytes() == second.read_bytes()


# The 2026-12-21 design change: a successful record holds available_reason null.

def test_successful_record_holds_the_six_keys_with_a_null_available_reason(tmp_path):
    root = sample_repo(tmp_path)
    proc, out, _ = run_scan(root, tmp_path / "work", stubbed_path(full_payload(), tmp_path / "stub"))
    assert proc.returncode == 0, proc.stderr
    record = load_record(out)
    assert SIX_KEYS <= set(record), sorted(record)
    assert record["available_reason"] is None, record["available_reason"]
