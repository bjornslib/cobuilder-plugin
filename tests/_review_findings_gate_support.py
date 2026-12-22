"""Shared builders for the marks gate tests (slice 7 of review-findings-feedback, epic E3).

A case joins a real record on a temporary git repo with real commits (slice 1), writes a marks
file against the record's keys in the shape of contracts.md, and runs the real `gate` CLI as a
subprocess. A missing CLI fails on the exit-code assertion, never on an import error. The
sample repo and the two input records come from `_review_findings_scan_support.py`. The
round-trip case renders a record (slice 4) and builds its marks file with the page script
(slice 5); its row builders live in `_review_findings_page_support.py` and
`_review_findings_dom_support.py`.
"""
from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

from _review_findings_scan_support import STRUCTURE, full_payload, sample_repo
from _review_findings_support import REVIEW_FINDINGS, habit_record, load_record, write_json

RECORD_NAME = "review-findings.json"
MARKS_NAME = "review-marks.json"
GHOST_KEY = "habit|ghost.py|" + "f" * 12


def sample_habit() -> dict:
    """Return the habit record of the full payload: its habit findings and its one cluster."""
    return habit_record([(group["smell"], group["issues"]) for group in full_payload()])


def _debt(key: str) -> dict:
    """Return one keyed judgment file entry that judges the key `debt`."""
    return {"key": key, "judgment": {"value": "debt", "confidence": "low", "reason": None,
                                     "evidence": None, "fix": None, "effort": None, "group": None}}


def _join(root: Path, work: Path, out: Path, judgments: list[Path] | None = None) -> None:
    """Run the real `join` CLI on the two input records in `work`. Assert it exits 0."""
    cmd = [sys.executable, str(REVIEW_FINDINGS), "join", "--repo", str(root),
           "--habit", str(work / "habit-smells.json"),
           "--structure", str(work / "structure-findings.json"), "--out", str(out)]
    if judgments:
        cmd += ["--judgments", *[str(path) for path in judgments]]
    proc = subprocess.run(cmd, capture_output=True, text=True)
    assert proc.returncode == 0, proc.stderr


def joined(tmp_path: Path, debt: int = 0) -> tuple[Path, Path, dict]:
    """Join the sample inputs on a temporary repo, judging the first `debt` findings `debt`.

    Return the repo root, the record path, and the record. The second join of one repo keeps
    every key, so the judgment keys of the first join hold in the record of the second.
    """
    root = sample_repo(tmp_path)
    work = tmp_path / "join"
    work.mkdir(parents=True)
    write_json(work / "habit-smells.json", sample_habit())
    write_json(work / "structure-findings.json", STRUCTURE)
    out = work / RECORD_NAME
    _join(root, work, out)
    record = load_record(out)
    if debt:
        judgments = write_json(work / "judgment-file.json",
                               {"findings": [_debt(f["key"]) for f in record["findings"][:debt]]})
        _join(root, work, out, [judgments])
        record = load_record(out)
    return root, out, record


def entry(mark: str, file_sha: str, note: str | None = None) -> dict:
    """Return one entry of a marks file: the mark, the file sha of its finding, an optional note."""
    item = {"mark": mark, "file_sha": file_sha}
    if note is not None:
        item["note"] = note
    return item


def marks_file(tmp_path: Path, entries: dict, record_commit: str, name: str = MARKS_NAME) -> Path:
    """Write a marks file in the shape of contracts.md. Return its path."""
    data = {"schema": 1, "record": RECORD_NAME, "record_commit": record_commit, "marks": entries}
    return write_json(tmp_path / name, data)


def duplicate_marks_text(key: str, file_sha: str, record_commit: str) -> str:
    """Return marks file JSON text in which `key` occurs twice in the one marks object."""
    first = json.dumps(entry("fix", file_sha))
    second = json.dumps(entry("drop", file_sha))
    return ('{"schema": 1, "record": ' + json.dumps(RECORD_NAME)
            + ', "record_commit": ' + json.dumps(record_commit) + ', "marks": {'
            + json.dumps(key) + ": " + first + ", " + json.dumps(key) + ": " + second + "}}")


def raw_marks_file(tmp_path: Path, text: str, name: str = "review-marks-raw.json") -> Path:
    """Write a marks file from raw JSON text, so a duplicate key can appear. Return its path."""
    path = tmp_path / name
    path.write_text(text, encoding="utf-8")
    return path


def run_gate(record: Path, marks: Path) -> subprocess.CompletedProcess:
    """Run the real `gate` CLI on one record and one marks file. Return the process."""
    cmd = [sys.executable, str(REVIEW_FINDINGS), "gate", "--record", str(record), "--marks", str(marks)]
    return subprocess.run(cmd, capture_output=True, text=True)


def assert_gate_failure(record: Path, marks: Path) -> None:
    """Run the gate on a failing input. Assert exit 1, the same record bytes, and ok false."""
    before = record.read_bytes()
    proc = run_gate(record, marks)
    assert proc.returncode == 1, f"gate exits {proc.returncode}, want 1: {proc.stderr}"
    assert record.read_bytes() == before, "the gate wrote the record on a failure"
    result = json.loads(proc.stdout) if proc.stdout.strip() else {}
    assert result.get("ok") is False, f"the result is not ok false: {proc.stdout!r}"


def gate_result(proc: subprocess.CompletedProcess) -> dict:
    """Return the JSON result the gate printed on stdout."""
    return json.loads(proc.stdout)


def keys_of_type(record: dict, type_: str) -> list[str]:
    """Return the review key of each finding of one type, in record order."""
    return [f["key"] for f in record["findings"] if f["type"] == type_]


def sha_of(record: dict, key: str) -> str:
    """Return the `file_sha` of the finding with the key."""
    finding = next(f for f in record["findings"] if f["key"] == key)
    return finding["file_sha"]


def marks_of(record: dict) -> dict:
    """Return the effective mark of each finding, by review key."""
    return {f["key"]: f["mark"] for f in record["findings"]}