"""Shared helpers for the review-findings tests (slice 1 of review-findings-feedback, epic E1).

A case builds a git repo in tmp_path with real commits. It writes the two input records in the
shape that habit_smells.py and structure_evidence.py write. Then it runs the real CLI with
sys.executable. A missing CLI fails on the exit-code assertion, never on an import error.
"""
from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parent.parent
REVIEW_FINDINGS = REPO_ROOT / "shared" / "review_findings.py"
COMMIT_OPTIONS = ("-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false")
ALPHA = "shared/alpha.py"
BETA = "shared/beta.py"
HABIT_BASE = "origin/master~30"


def git(root: Path, *args: str) -> str:
    proc = subprocess.run(["git", *COMMIT_OPTIONS, *args], cwd=root, capture_output=True, text=True)
    assert proc.returncode == 0, proc.stderr
    return proc.stdout.strip()


def head(root: Path) -> str:
    return git(root, "rev-parse", "HEAD")


def commit_files(root: Path, files: dict[str, str]) -> str:
    for rel, text in files.items():
        path = root / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")
    git(root, "add", "-A")
    git(root, "commit", "-q", "-m", "snapshot")
    return head(root)


def make_repo(tmp_path: Path, files: dict[str, str]) -> Path:
    root = tmp_path / "repo"
    root.mkdir()
    git(root, "init", "-q")
    commit_files(root, files)
    return root


def habit_issue(file: str, line: int, message: str, source: str = "ruff:S307") -> dict:
    details = {"file": file, "line": line, "column": 1, "message": message, "source": source}
    return {"key": file, "details": details}


def habit_record(groups: list[tuple[str, list[dict]]], run_complete: bool = True) -> dict:
    payload = [{"smell": smell, "issues": issues} for smell, issues in groups]
    if not run_complete:
        payload.append({"smell": "incomplete-run", "issues": []})
    smells = {smell: len(issues) for smell, issues in groups}
    return {"tool": "habit-sensors", "branch_base": HABIT_BASE, "commits_behind": 0,
            "available": True, "run_complete": run_complete, "smells": smells,
            "count_basis": "issues", "findings": payload}


def structure_finding(key: str, signal: str, path: str) -> dict:
    return {"key": key, "signal": signal, "path": path, "folder": str(Path(path).parent),
            "facts": {"stem": Path(path).stem}, "changes": 3}


def structure_record(findings: list[dict], commit: str | None = None) -> dict:
    return {"schema": 1, "commit": commit, "since": "2026-09-21", "window_days": 90,
            "findings": findings, "folders": [], "not_analysed": []}


def write_json(path: Path, data: Any) -> Path:
    path.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")
    return path


def run_join(root: Path, habit: dict, structure: dict, work: Path) -> tuple[subprocess.CompletedProcess, Path]:
    """Run `join` with the two inputs in `work`. Return the process and the record path."""
    work.mkdir(parents=True, exist_ok=True)
    write_json(work / "habit-smells.json", habit)
    write_json(work / "structure-findings.json", structure)
    out = work / "review-findings.json"
    proc = subprocess.run(
        [sys.executable, str(REVIEW_FINDINGS), "join", "--repo", str(root),
         "--habit", str(work / "habit-smells.json"),
         "--structure", str(work / "structure-findings.json"), "--out", str(out)],
        capture_output=True, text=True)
    return proc, out


def load_record(out: Path) -> dict:
    return json.loads(out.read_text(encoding="utf-8"))
