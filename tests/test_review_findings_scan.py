"""The full-tree scan feeds the join (slice 3 of review-findings-feedback, epic E1).

Each case stubs `habit-sensors` on PATH, which records its argv and cwd, then runs the real CLI.
"""
from __future__ import annotations

import json
import os
import subprocess
import sys
from pathlib import Path

from _review_findings_support import (
    ALPHA, BETA, REVIEW_FINDINGS, habit_issue, load_record, make_repo, structure_finding, structure_record, write_json,
)

ALPHA_TEXT = "import os\nvalue = eval(first)\npass\nother = eval(second)\npass\n"
BETA_TEXT = "def run():\n    try:\n        pass\n    except:\n        pass\n"
EXPECTED_SMELLS = {"unsafe-eval": 2, "empty-block": 2, "bare-except": 1, "duplicated-code": 2}
EXPECTED_TYPES = {**EXPECTED_SMELLS, "duplicated-code": 1, "structure:name-stem-cluster": 1}
INCOMPLETE = {"smell": "incomplete-run", "issues": []}
STRUCTURE = structure_record([structure_finding("name-stem-cluster|shared|alpha", "name-stem-cluster", ALPHA)])
# The six keys 02-architecture.md names for habit-scan-all.json.
SIX_KEYS = {"tool", "scope", "available", "available_reason", "run_complete", "findings"}

STUB = """\
#!/usr/bin/env python3
import json, os, sys
with open(os.environ["SCAN_CALL_FILE"], "w") as f:
    json.dump({"argv": sys.argv[1:], "cwd": os.getcwd()}, f)
with open(OUT_FILE) as f:
    sys.stdout.write(f.read())
"""

# A stub that records its call, then fails with a non-zero exit.
FAILING_STUB = """\
#!/usr/bin/env python3
import json, os, sys
with open(os.environ["SCAN_CALL_FILE"], "w") as f:
    json.dump({"argv": sys.argv[1:], "cwd": os.getcwd()}, f)
sys.stderr.write("stub: simulated failure\\n")
sys.exit(3)
"""

# A stub that records its call, then prints stdout that is not a JSON array.
GARBAGE_STUB = """\
#!/usr/bin/env python3
import json, os, sys
with open(os.environ["SCAN_CALL_FILE"], "w") as f:
    json.dump({"argv": sys.argv[1:], "cwd": os.getcwd()}, f)
sys.stdout.write("this is not a JSON array\\n")
"""


def full_payload() -> list:
    """Return a full run: three habit smells and one duplicated-code group with two members."""
    unsafe = [habit_issue(ALPHA, 2, "eval of input"), habit_issue(ALPHA, 4, "eval of input")]
    empty = [habit_issue(ALPHA, 3, "empty block"), habit_issue(ALPHA, 5, "empty block")]
    members = [{"key": p, "details": {"file": p, "startLine": 1, "endLine": 2}} for p in (ALPHA, BETA)]
    return [
        {"smell": "unsafe-eval", "issues": unsafe},
        {"smell": "empty-block", "issues": empty},
        {"smell": "bare-except", "issues": [habit_issue(BETA, 4, "bare except")]},
        {"smell": "duplicated-code", "details": {"lines": 2, "tokens": 20}, "issues": members},
    ]


def sample_repo(tmp_path: Path) -> Path:
    return make_repo(tmp_path, {ALPHA: ALPHA_TEXT, BETA: BETA_TEXT})


def stubbed_path(payload: list, folder: Path) -> str:
    """Put a habit-sensors stub that prints the payload in front of PATH. Return the PATH value."""
    bin_dir = folder / "bin"
    bin_dir.mkdir(parents=True)
    out_file = folder / "payload.json"
    out_file.write_text(json.dumps(payload), encoding="utf-8")
    tool = bin_dir / "habit-sensors"
    tool.write_text(f"OUT_FILE = {str(out_file)!r}\n" + STUB, encoding="utf-8")
    tool.chmod(0o755)
    return f"{bin_dir}{os.pathsep}{os.environ.get('PATH', '')}"


def empty_path(tmp_path: Path) -> str:
    folder = tmp_path / "empty-path"
    folder.mkdir()
    return str(folder)


def raw_stub(body: str, folder: Path) -> str:
    """Put a habit-sensors stub with the given body in front of PATH. Return the PATH value."""
    bin_dir = folder / "bin"
    bin_dir.mkdir(parents=True)
    tool = bin_dir / "habit-sensors"
    tool.write_text(body, encoding="utf-8")
    tool.chmod(0o755)
    return f"{bin_dir}{os.pathsep}{os.environ.get('PATH', '')}"


def run_scan(root: Path, work: Path, path_value: str) -> tuple[subprocess.CompletedProcess, Path, Path]:
    """Run `scan` with the given PATH. Return the process, the record path, and the stub's call file."""
    work.mkdir(parents=True, exist_ok=True)
    out, call = work / "habit-scan-all.json", work / "call.json"
    env = {**os.environ, "PATH": path_value, "SCAN_CALL_FILE": str(call)}
    cmd = [sys.executable, str(REVIEW_FINDINGS), "scan", "--repo", str(root), "--out", str(out)]
    return subprocess.run(cmd, capture_output=True, text=True, env=env), out, call


def run_join(root: Path, habit: Path, work: Path) -> tuple[subprocess.CompletedProcess, Path]:
    """Run `join` with the habit file and a one-finding structure record. Return the process and record path."""
    work.mkdir(parents=True, exist_ok=True)
    structure_file = write_json(work / "structure-findings.json", STRUCTURE)
    out = work / "review-findings.json"
    cmd = [sys.executable, str(REVIEW_FINDINGS), "join", "--repo", str(root), "--habit", str(habit),
           "--structure", str(structure_file), "--out", str(out)]
    return subprocess.run(cmd, capture_output=True, text=True), out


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


def test_incomplete_run_group_sets_run_complete_false_and_is_not_a_smell(tmp_path):
    root, payload = sample_repo(tmp_path), full_payload() + [INCOMPLETE]
    proc, out, _ = run_scan(root, tmp_path / "work", stubbed_path(payload, tmp_path / "stub"))
    assert proc.returncode == 1, proc.stderr
    record = load_record(out)
    assert record["run_complete"] is False
    assert record["findings"] == payload
    assert record["smells"] == EXPECTED_SMELLS, record["smells"]
    assert json.loads(proc.stdout)["run_complete"] is False


def test_missing_tool_writes_a_record_with_available_false(tmp_path):
    root = sample_repo(tmp_path)
    proc, out, _ = run_scan(root, tmp_path / "work", empty_path(tmp_path))
    assert proc.returncode == 1, proc.stderr
    assert out.exists(), "no habit-scan-all.json written"
    record = load_record(out)
    assert record["available"] is False
    assert record["run_complete"] is False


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


def test_join_reads_the_scan_record_as_its_habit_source(tmp_path):
    root = sample_repo(tmp_path)
    scan_proc, scan_out, _ = run_scan(root, tmp_path / "scan", stubbed_path(full_payload(), tmp_path / "stub"))
    assert scan_proc.returncode == 0, scan_proc.stderr
    join_proc, record_out = run_join(root, scan_out, tmp_path / "join")
    assert join_proc.returncode == 0, join_proc.stderr
    summary = json.loads(join_proc.stdout)
    assert summary["findings"] == 7, summary
    assert summary["types"] == EXPECTED_TYPES, summary["types"]
    assert load_record(record_out)["sources"]["habit"] == "habit-scan-all.json"


def test_join_of_scan_record_gives_the_findings_of_a_habit_smells_record(tmp_path):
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


def test_join_refuses_an_incomplete_scan_record(tmp_path):
    root = sample_repo(tmp_path)
    scan_proc, scan_out, _ = run_scan(root, tmp_path / "scan",
                                      stubbed_path(full_payload() + [INCOMPLETE], tmp_path / "stub"))
    assert scan_proc.returncode == 1, scan_proc.stderr
    join_proc, record_out = run_join(root, scan_out, tmp_path / "join")
    assert join_proc.returncode == 1, join_proc.stderr
    assert not record_out.exists(), record_out


def test_join_refuses_a_scan_record_from_a_missing_tool(tmp_path):
    root = sample_repo(tmp_path)
    scan_proc, scan_out, _ = run_scan(root, tmp_path / "scan", empty_path(tmp_path))
    assert scan_proc.returncode == 1, scan_proc.stderr
    join_proc, record_out = run_join(root, scan_out, tmp_path / "join")
    assert join_proc.returncode == 1, join_proc.stderr
    assert not record_out.exists(), record_out


# The 2026-12-21 design change: scan exits 1 when available or run_complete is false,
# writes the record in every case, and a successful record holds available_reason null.

def test_successful_record_holds_the_six_keys_with_a_null_available_reason(tmp_path):
    root = sample_repo(tmp_path)
    proc, out, _ = run_scan(root, tmp_path / "work", stubbed_path(full_payload(), tmp_path / "stub"))
    assert proc.returncode == 0, proc.stderr
    record = load_record(out)
    assert SIX_KEYS <= set(record), sorted(record)
    assert record["available_reason"] is None, record["available_reason"]


def test_missing_tool_gives_a_reason_exit_one_and_a_written_record(tmp_path):
    root = sample_repo(tmp_path)
    proc, out, _ = run_scan(root, tmp_path / "work", empty_path(tmp_path))
    assert proc.returncode == 1, proc.stderr
    assert out.exists(), "no habit-scan-all.json written"
    record = load_record(out)
    assert record["available"] is False
    reason = record["available_reason"]
    assert isinstance(reason, str) and reason.strip(), record
    assert proc.stderr.strip(), "no reason on stderr"


def test_incomplete_run_exits_one_and_writes_the_record(tmp_path):
    root, payload = sample_repo(tmp_path), full_payload() + [INCOMPLETE]
    proc, out, _ = run_scan(root, tmp_path / "work", stubbed_path(payload, tmp_path / "stub"))
    assert proc.returncode == 1, proc.stderr
    assert out.exists(), "no habit-scan-all.json written"
    record = load_record(out)
    assert record["run_complete"] is False
    assert proc.stderr.strip(), "no reason on stderr"


def test_tool_exiting_non_zero_gives_available_false_exit_one_and_a_written_record(tmp_path):
    root = sample_repo(tmp_path)
    proc, out, _ = run_scan(root, tmp_path / "work", raw_stub(FAILING_STUB, tmp_path / "stub"))
    assert proc.returncode == 1, proc.stderr
    assert out.exists(), "no habit-scan-all.json written"
    record = load_record(out)
    assert record["available"] is False
    reason = record["available_reason"]
    assert isinstance(reason, str) and reason.strip(), record
    assert proc.stderr.strip(), "no reason on stderr"


def test_tool_printing_no_json_array_gives_available_false_exit_one_and_a_written_record(tmp_path):
    root = sample_repo(tmp_path)
    proc, out, _ = run_scan(root, tmp_path / "work", raw_stub(GARBAGE_STUB, tmp_path / "stub"))
    assert proc.returncode == 1, proc.stderr
    assert out.exists(), "no habit-scan-all.json written"
    record = load_record(out)
    assert record["available"] is False
    assert proc.stderr.strip(), "no reason on stderr"
