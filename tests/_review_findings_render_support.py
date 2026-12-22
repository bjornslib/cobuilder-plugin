"""Shared fixtures for the render tests (slice 4 of review-findings-feedback, epic E2).

A case writes a joined record and an HTML report that holds the marker pair, then runs the real render CLI.
ReportParser collects the marks of the contract with html.parser, so a test checks structure, never prose.
"""
from __future__ import annotations

import json
import subprocess
import sys
from html.parser import HTMLParser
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

VOID = {"area", "base", "br", "col", "embed", "hr", "img", "input",
        "link", "meta", "param", "source", "track", "wbr"}


class ReportParser(HTMLParser):
    """Collect the marks of the render contract from one rendered report."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.stack: list[tuple[str, dict]] = []
        self.sections, self.rows, self.details, self.roots = [], [], [], []
        self.buttons, self.styles, self.scripts = 0, 0, 0
        self.textareas: list[dict] = []
        self.file_attrs: list[tuple[str, str, str]] = []
        self._capture: dict | None = None

    def _open(self, tag: str) -> dict | None:
        for open_tag, attrs in reversed(self.stack):
            if open_tag == tag:
                return attrs
        return None

    def _section(self) -> dict | None:
        attrs = self._open("section")
        return next((s for s in self.sections if s["attrs"] is attrs), None)

    def _row(self) -> dict | None:
        for open_tag, attrs in reversed(self.stack):
            if "data-key" in attrs:
                return next((r for r in self.rows if r["attrs"] is attrs), None)
        return None

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        data = dict(attrs)
        if tag not in VOID:
            self.stack.append((tag, data))
        for name in ("src", "href"):
            if name in data:
                self.file_attrs.append((tag, name, str(data[name])))
        self._mark(tag, data)
        self._row_marks(data)
        classes = set(str(data.get("class", "")).split()) & {"rf-count", "rf-mix"}
        if classes:
            self._capture = {"kind": "count" if "rf-count" in classes else "mix", "tag": tag, "text": ""}
        if tag == "input" and data.get("type") == "radio":
            row = self._row()
            if row is not None:
                row["radios"].append({"name": data.get("name"), "value": data.get("value"),
                                      "checked": "checked" in data})

    def _mark(self, tag: str, data: dict) -> None:
        if tag == "section":
            self.sections.append({"attrs": data, "rows": []})
        elif tag == "div" and data.get("id") == "review-findings":
            self.roots.append({"attrs": data})
        elif tag == "details":
            self.details.append({"attrs": data, "section": self._section()})
        elif tag == "button":
            self.buttons += 1
        elif tag == "textarea":
            self.textareas.append(data)
        elif tag == "style":
            self.styles += 1
        elif tag == "script":
            self.scripts += 1

    def handle_data(self, data: str) -> None:
        if self._capture is not None:
            self._capture["text"] += data

    def _row_marks(self, data: dict) -> None:
        if "data-key" not in data:
            return
        section = self._section()
        row = {"attrs": data, "in_details": self._open("details") is not None,
               "section": section, "radios": []}
        self.rows.append(row)
        if section is not None:
            section["rows"].append(row)

    def handle_endtag(self, tag: str) -> None:
        if self._capture is not None and tag == self._capture["tag"]:
            header = (self._section() or {}).setdefault("header", {})
            header[self._capture["kind"]] = self._capture["text"].strip()
            self._capture = None
        for index in range(len(self.stack) - 1, -1, -1):
            if self.stack[index][0] == tag:
                del self.stack[index:]
                return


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


def parse(text: str) -> ReportParser:
    parser = ReportParser()
    parser.feed(text)
    parser.close()
    return parser
