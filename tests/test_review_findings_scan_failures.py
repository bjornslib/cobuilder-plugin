"""Failed scan runs exit 1 and still write the record (slice 3 of review-findings-feedback, epic E1).

A missing tool, a tool that exits non-zero, output that is not a JSON array, and an
`incomplete-run` group each give exit 1, a non-empty reason on stderr, and a written
record. The 2026-12-21 design change made scan exit 1 in every failed case. A stub the
OS cannot exec that holds non-UTF-8 bytes still writes the full-tree habit record: the
scan runs it with the python its shebang names, and no traceback reaches stderr.
"""
from __future__ import annotations

import json

from _review_findings_support import load_record
from _review_findings_scan_support import (
    EXPECTED_SMELLS, FAILING_STUB, GARBAGE_STUB, INCOMPLETE, full_payload,
    non_executable_stub, raw_stub, run_scan, run_scan_failure, sample_repo, stubbed_path, empty_path,
)


def test_incomplete_run_group_sets_run_complete_false_and_is_not_a_smell(tmp_path):
    payload = full_payload() + [INCOMPLETE]
    proc, out, record = run_scan_failure(tmp_path, stubbed_path(payload, tmp_path / "stub"))
    assert proc.returncode == 1, proc.stderr
    assert out.exists(), "no habit-scan-all.json written"
    assert record["run_complete"] is False
    assert record["findings"] == payload
    assert record["smells"] == EXPECTED_SMELLS, record["smells"]
    assert json.loads(proc.stdout)["run_complete"] is False


def test_missing_tool_writes_a_record_with_available_false(tmp_path):
    proc, out, record = run_scan_failure(tmp_path, empty_path(tmp_path))
    assert proc.returncode == 1, proc.stderr
    assert out.exists(), "no habit-scan-all.json written"
    assert record["run_complete"] is False
    assert record["available"] is False


def test_missing_tool_gives_a_reason_exit_one_and_a_written_record(tmp_path):
    proc, out, record = run_scan_failure(tmp_path, empty_path(tmp_path))
    assert proc.returncode == 1, proc.stderr
    assert out.exists(), "no habit-scan-all.json written"
    assert record["available"] is False
    reason = record["available_reason"]
    assert isinstance(reason, str) and reason.strip(), record
    assert proc.stderr.strip(), "no reason on stderr"


def test_incomplete_run_exits_one_and_writes_the_record(tmp_path):
    proc, out, record = run_scan_failure(tmp_path, stubbed_path(full_payload() + [INCOMPLETE], tmp_path / "stub"))
    assert proc.returncode == 1, proc.stderr
    assert out.exists(), "no habit-scan-all.json written"
    assert record["run_complete"] is False
    assert proc.stderr.strip(), "no reason on stderr"


def test_tool_exiting_non_zero_gives_available_false_exit_one_and_a_written_record(tmp_path):
    proc, out, record = run_scan_failure(tmp_path, raw_stub(FAILING_STUB, tmp_path / "stub"))
    assert proc.returncode == 1, proc.stderr
    assert out.exists(), "no habit-scan-all.json written"
    reason = record["available_reason"]
    assert isinstance(reason, str) and reason.strip(), record
    assert record["available"] is False
    assert proc.stderr.strip(), "no reason on stderr"


def test_tool_printing_no_json_array_gives_available_false_exit_one_and_a_written_record(tmp_path):
    proc, out, record = run_scan_failure(tmp_path, raw_stub(GARBAGE_STUB, tmp_path / "stub"))
    assert proc.returncode == 1, proc.stderr
    assert out.exists(), "no habit-scan-all.json written"
    assert proc.stderr.strip(), "no reason on stderr"
    assert record["available"] is False


def test_a_stub_that_does_not_exec_with_non_utf8_bytes_writes_the_full_tree_habit_record(tmp_path):
    # The stub's shebang sits below the first line, so the OS cannot exec it, and
    # the file holds non-UTF-8 bytes. The scan runs it with the python its shebang
    # names and writes the record instead of printing a traceback.
    path_value = non_executable_stub(full_payload(), tmp_path / "stub")
    proc, out, _ = run_scan(sample_repo(tmp_path), tmp_path / "work", path_value)
    assert proc.returncode == 0, proc.stderr
    assert "Traceback" not in proc.stderr, proc.stderr
    assert out.exists(), "no habit-scan-all.json written"
    record = load_record(out)
    assert record["available"] is True, record
    assert record["run_complete"] is True, record
    assert record["findings"] == full_payload(), record["findings"]
