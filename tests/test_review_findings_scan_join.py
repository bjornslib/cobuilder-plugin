"""Join reads the full-tree habit record as its habit source (slice 3 of review-findings-feedback, epic E1).

`join --habit habit-scan-all.json` gives one finding for each issue of the
full-tree habit record, the same findings a habit-smells record gives, and it
refuses a full-tree habit record that is incomplete or from a missing tool.
"""
from __future__ import annotations

import json

from _review_findings_support import load_record, write_json
from _review_findings_scan_support import (
    EXPECTED_SMELLS, INCOMPLETE, full_payload, run_join, run_scan, sample_repo, stubbed_path, empty_path,
)

EXPECTED_TYPES = {**EXPECTED_SMELLS, "duplicated-code": 1, "structure:name-stem-cluster": 1}


def test_join_reads_the_full_tree_habit_record_as_its_habit_source(tmp_path):
    root = sample_repo(tmp_path)
    scan_proc, scan_out, _ = run_scan(root, tmp_path / "scan", stubbed_path(full_payload(), tmp_path / "stub"))
    assert scan_proc.returncode == 0, scan_proc.stderr
    join_proc, record_out = run_join(root, scan_out, tmp_path / "join")
    assert join_proc.returncode == 0, join_proc.stderr
    summary = json.loads(join_proc.stdout)
    assert summary["findings"] == 7, summary
    assert summary["types"] == EXPECTED_TYPES, summary["types"]
    assert load_record(record_out)["sources"]["habit"] == "habit-scan-all.json"


def test_join_of_the_full_tree_habit_record_gives_the_findings_of_a_habit_smells_record(tmp_path):
    root = sample_repo(tmp_path)
    scan_proc, scan_out, _ = run_scan(root, tmp_path / "scan", stubbed_path(full_payload(), tmp_path / "stub"))
    assert scan_proc.returncode == 0, scan_proc.stderr
    smells_shape = {"tool": "habit-sensors", "available": True, "run_complete": True,
                    "smells": EXPECTED_SMELLS, "findings": full_payload()}
    smells_file = write_json(tmp_path / "habit-smells.json", smells_shape)
    from_scan_proc, from_scan = run_join(root, scan_out, tmp_path / "from-scan")
    from_smells_proc, from_smells = run_join(root, smells_file, tmp_path / "from-smells")
    assert from_scan_proc.returncode == 0, from_scan_proc.stderr
    assert from_smells_proc.returncode == 0, from_smells_proc.stderr
    findings = load_record(from_scan)["findings"]
    assert len(findings) == 7, len(findings)
    assert findings == load_record(from_smells)["findings"]


def test_join_refuses_an_incomplete_full_tree_habit_record(tmp_path):
    root = sample_repo(tmp_path)
    scan_proc, scan_out, _ = run_scan(root, tmp_path / "scan",
                                      stubbed_path(full_payload() + [INCOMPLETE], tmp_path / "stub"))
    assert scan_proc.returncode == 1, scan_proc.stderr
    join_proc, record_out = run_join(root, scan_out, tmp_path / "join")
    assert join_proc.returncode == 1, join_proc.stderr
    assert not record_out.exists(), record_out


def test_join_refuses_a_full_tree_habit_record_from_a_missing_tool(tmp_path):
    root = sample_repo(tmp_path)
    scan_proc, scan_out, _ = run_scan(root, tmp_path / "scan", empty_path(tmp_path))
    assert scan_proc.returncode == 1, scan_proc.stderr
    join_proc, record_out = run_join(root, scan_out, tmp_path / "join")
    assert not record_out.exists(), record_out
    assert join_proc.returncode == 1, join_proc.stderr
