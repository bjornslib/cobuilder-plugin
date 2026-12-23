"""Shared fixtures for the judgment tests (slice 2 of review-findings-feedback, epic E1).

The sample holds real entries of docs/architecture/review/review-findings-2026-11-30.json. The
helpers write stub files at their paths in a temporary git repo, and they write the two input
records in the shape that habit_smells.py and structure_evidence.py write.
"""
from __future__ import annotations

import copy
import json
import re
import subprocess
import sys
from pathlib import Path

from _review_findings_support import REPO_ROOT, REVIEW_FINDINGS, load_record, make_repo, structure_record, write_json

REAL_FILE = REPO_ROOT / "docs" / "architecture" / "review" / "review-findings-2026-11-30.json"
DUP = "duplicated-code"
FIELDS = ("confidence", "reason", "evidence", "fix", "effort", "group")
SUFFIX = re.compile(r":[A-Za-z]+$")


def _first(entries: list[dict], kind: str, count: int = 1) -> list[dict]:
    picked = [copy.deepcopy(e) for e in entries if e["type"] == kind]
    assert len(picked) >= count, kind
    return picked[:count]


def _real_sample() -> list[dict]:
    real = json.loads(REAL_FILE.read_text(encoding="utf-8"))["findings"]
    return (_first(real, "explicit-any", 4) + _first(real, DUP)
            + _first(real, "structure:crowded-folder") + _first(real, "structure:twin-name"))


FINDINGS = _real_sample()  # seven findings in the record
UNJUDGED = FINDINGS[3]  # no judgment entry names it
JUDGED = FINDINGS[:3] + FINDINGS[4:]
GHOST = {"id": "GH001", "type": "explicit-any",
         "raw": {"file": "shared/ghost.py", "line": 1, "message": "explicit any", "source": "eslint:x"},
         "judgment": {"judgment": "debt", "confidence": "low", "reason": "no such file",
                      "evidence": "shared/ghost.py:1", "fix": None, "effort": None, "group": None}}


def ident(kind: str, raw: dict) -> tuple:
    """Return the identity of a finding by its type and raw value. Never by id."""
    if kind == DUP:
        return (kind, tuple(loc["key"] for loc in raw["locations"]))
    if kind.startswith("structure:"):
        return (kind, raw["key"])
    return (kind, raw["file"], raw["line"])


def id_of(entry: dict) -> tuple:
    return ident(entry["type"], entry["raw"])


def expected(entry: dict) -> dict:
    """Return the judgment the record must hold: value from judgment, the other fields as they were."""
    judgment = entry["judgment"]
    return {"value": judgment["judgment"], **{name: judgment[name] for name in FIELDS}}


def by_ident(record: dict) -> dict:
    return {ident(f["type"], f["raw"]): f for f in record["findings"]}


def stub_files() -> dict[str, str]:
    """Return one stub file at each path the sample names, with a line for each line it names."""
    need: dict[str, int] = {}
    for entry in FINDINGS:
        raw = entry["raw"]
        if entry["type"] == DUP:
            for loc in raw["locations"]:
                path = SUFFIX.sub("", loc["key"])
                path = path if path.startswith("plugins/") else "plugins/" + path
                need[path] = max(need.get(path, 0), loc["end"])
        elif entry["type"].startswith("structure:"):
            need[raw["path"]] = max(need.get(raw["path"], 0), 1)
        else:
            need[raw["file"]] = max(need.get(raw["file"], 0), raw["line"])
    return {path: "".join(f"stub line {n} of {path}\n" for n in range(1, last + 2))
            for path, last in need.items()}


def habit_record(findings: list[dict]) -> dict:
    """Return the habit record of the findings. The duplicated-code group keeps its locations."""
    groups: dict[str, list[dict]] = {}
    clusters: list[dict] = []
    for entry in findings:
        raw, kind = entry["raw"], entry["type"]
        if kind.startswith("structure:"):
            continue
        if kind == DUP:
            issues = [{"key": loc["key"], "details": {"file": loc["key"], "startLine": loc["start"],
                                                      "endLine": loc["end"]}} for loc in raw["locations"]]
            clusters.append({"smell": DUP, "details": {"lines": raw["lines"], "tokens": raw["tokens"]},
                             "issues": issues})
            continue
        groups.setdefault(kind, []).append({"key": raw["file"], "details": dict(raw)})
    payload = [{"smell": kind, "issues": issues} for kind, issues in groups.items()] + clusters
    return {"tool": "habit-sensors", "available": True, "run_complete": True, "findings": payload}


def structure_block(findings: list[dict]) -> dict:
    rows = [{**e["raw"], "signal": e["type"].split(":", 1)[1]} for e in findings if e["type"].startswith("structure:")]
    return structure_record(rows)


def repo(tmp_path: Path) -> Path:
    return make_repo(tmp_path, stub_files())


def inputs(tmp_path: Path, findings: list[dict], name: str = "in") -> Path:
    folder = tmp_path / name
    folder.mkdir()
    write_json(folder / "habit-smells.json", habit_record(findings))
    write_json(folder / "structure-findings.json", structure_block(findings))
    return folder


def judgments(tmp_path: Path, name: str, entries: list[dict]) -> Path:
    return write_json(tmp_path / name, {"schema": 1, "commit": "0" * 40, "date": "2026-11-30", "findings": entries})


def keyed(key: str, entry: dict) -> dict:
    """Return the keyed shape of an entry: its key, and its judgment with the value field."""
    judgment = entry["judgment"]
    return {"key": key, "judgment": {"value": judgment["judgment"], **{n: judgment[n] for n in FIELDS}}}


def run(root: Path, folder: Path, out: Path, files: list[Path] | None = None) -> subprocess.CompletedProcess:
    cmd = [sys.executable, str(REVIEW_FINDINGS), "join", "--repo", str(root),
           "--habit", str(folder / "habit-smells.json"),
           "--structure", str(folder / "structure-findings.json"), "--out", str(out)]
    if files:
        cmd += ["--judgments", *map(str, files)]
    return subprocess.run(cmd, capture_output=True, text=True)


def keys_of(root: Path, folder: Path, tmp_path: Path) -> dict:
    """Return the review key of each sample finding, from a join with no judgments."""
    out = tmp_path / "base.json"
    proc = run(root, folder, out)
    assert proc.returncode == 0, proc.stderr
    return {key: f["key"] for key, f in by_ident(load_record(out)).items()}
