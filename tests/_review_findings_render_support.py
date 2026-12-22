"""Shared fixtures for the render tests (slice 4 of review-findings-feedback, epic E2).

A case writes a joined record and an HTML report that holds the marker pair, then runs the real
render CLI. The HTML parser of a parsed report lives in `_review_findings_html_support.py`.
"""
from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
REVIEW_FINDINGS = REPO_ROOT / "shared" / "review_findings.py"

BEGIN = "<!-- review-findings:begin -->"
END = "<!-- review-findings:end -->"
MARK_VALUES = ("fix", "drop", "undecided")
RECOMMENDED = {"debt": "fix", "false": "drop", "accepted": "drop", "unjudged": "undecided"}
COMMIT = "a" * 40

REPORT = f"""<!doctype html>
<html><head><title>Architecture review</title></head>
<body>
<h1>Architecture review</h1>
<section id="structure"><h2>Structure</h2></section>
{BEGIN}
{END}
<h2>Maintenance notes</h2>
<p>tail of the report</p>
</body>
</html>
"""


def _finding(index: int, type_: str, path: str, line: int, judgment: str) -> dict:
    """Return one record finding in the shape of contracts.md. The family follows the type."""
    family = "structure" if type_.startswith("structure:") else "habit"
    key = f"{type_}|{path}|{index:012x}"
    if family == "habit":
        raw = {"file": path, "line": line, "message": f"{type_} at {line}", "source": "habit-sensors"}
    else:
        raw = {"key": key, "signal": type_.split(":", 1)[1], "path": path,
               "folder": str(Path(path).parent), "facts": {"stem": Path(path).stem}, "changes": 3}
    return {"key": key, "type": type_, "family": family, "raw": raw,
            "file_sha": f"{index:040x}",
            "judgment": {"value": judgment, "confidence": None, "reason": None,
                         "evidence": None, "fix": None, "effort": None, "group": None},
            "mark": None}


def sample_findings() -> list[dict]:
    """Return 11 findings over six types: one of four, one of three, four of one. Every
    judgment value appears, so every recommended mark has a row to check."""
    return [
        _finding(1, "unsafe-eval", "shared/alpha.py", 2, "debt"),
        _finding(2, "unsafe-eval", "shared/alpha.py", 4, "false"),
        _finding(3, "unsafe-eval", "shared/beta.py", 6, "accepted"),
        _finding(4, "unsafe-eval", "shared/beta.py", 8, "unjudged"),
        _finding(5, "empty-block", "shared/alpha.py", 3, "debt"),
        _finding(6, "empty-block", "shared/alpha.py", 5, "unjudged"),
        _finding(7, "empty-block", "shared/beta.py", 7, "false"),
        _finding(8, "bare-except", "shared/beta.py", 4, "accepted"),
        _finding(9, "structure:crowded-folder", "shared/alpha.py", 1, "unjudged"),
        _finding(10, "structure:twin-name", "shared/beta.py", 1, "false"),
        _finding(11, "structure:name-stem-cluster", "shared/gamma.py", 1, "debt"),
    ]


def findings_by_type(findings: list[dict] | None = None) -> dict[str, list[dict]]:
    grouped: dict[str, list[dict]] = {}
    for finding in sample_findings() if findings is None else findings:
        grouped.setdefault(finding["type"], []).append(finding)
    return grouped


def build_record(tmp_path: Path, findings: list[dict] | None = None) -> Path:
    """Write a joined record in the shape of contracts.md. Return its path."""
    findings = sample_findings() if findings is None else findings
    record = {"schema": 1, "commit": COMMIT, "date": "2026-12-21",
              "sources": {"habit": "habit-smells.json", "structure": "structure-findings.json"},
              "marks": None, "findings": findings}
    path = tmp_path / "review-findings.json"
    path.write_text(json.dumps(record, indent=2) + "\n", encoding="utf-8")
    return path


def make_report(tmp_path: Path, pairs: int = 1, name: str = "report.html") -> Path:
    """Write an HTML report. pairs 1 holds the marker pair once, 2 twice, 0 not at all."""
    text = REPORT
    if pairs == 0:
        text = text.replace(BEGIN, "").replace(END, "")
    elif pairs == 2:
        text = text.replace(END, END + "\n" + BEGIN + "\n" + END)
    path = tmp_path / name
    path.write_text(text, encoding="utf-8")
    return path


def run_render(record: Path, report: Path) -> subprocess.CompletedProcess:
    cmd = [sys.executable, str(REVIEW_FINDINGS), "render", "--record", str(record), "--into", str(report)]
    return subprocess.run(cmd, capture_output=True, text=True)