"""Shared helpers for the judgment-file example tests (slice 6 of review-findings-feedback, epic E2).

The Architect review mode prose holds a fenced json example of a judgment file. These helpers read
that example from SKILL.md, put the review keys of a joined record into it, and run `join` with
`--judgments`. They test the structure that join reads, never a phrase of prose.
"""
from __future__ import annotations

import json
import re
import subprocess
import sys
from pathlib import Path

from _review_findings_support import REPO_ROOT, REVIEW_FINDINGS

SKILL = REPO_ROOT / "plugins" / "architect" / "skills" / "architecture" / "SKILL.md"

# A fenced json block of the skill prose. The judgment-file example is one of them.
JSON_BLOCK_RE = re.compile(r"```json\s*\n(.*?)```", re.S)


def judgment_file_blocks() -> list[dict]:
    """Return each fenced json block of SKILL.md that parses as a judgment file.

    A judgment file is a JSON object with a non-empty `findings` list, the shape
    that `join --judgments` reads. The block parses as JSON and holds that shape.
    """
    blocks = []
    for match in JSON_BLOCK_RE.finditer(SKILL.read_text(encoding="utf-8")):
        try:
            data = json.loads(match.group(1))
        except json.JSONDecodeError:
            continue
        entries = data.get("findings") if isinstance(data, dict) else None
        if isinstance(entries, list) and entries:
            blocks.append(data)
    return blocks


def put_keys(data: dict, findings: list[dict]) -> None:
    """Put a review key of the record into each entry, by type when the entry names one."""
    by_type: dict[str, list[str]] = {}
    for finding in findings:
        by_type.setdefault(finding["type"], []).append(finding["key"])
    used: set[str] = set()
    for entry in data["findings"]:
        kind = entry.get("type")
        pool = by_type.get(kind, []) if isinstance(kind, str) else []
        key = next((k for k in pool if k not in used), None)
        if key is None:
            key = next((f["key"] for f in findings if f["key"] not in used), None)
        assert key is not None, "the record holds no unused review key for the example entry"
        used.add(key)
        entry["key"] = key


def join_with_judgments(root: Path, habit: Path, structure: Path, judgment_file: Path,
                        out: Path) -> subprocess.CompletedProcess:
    """Run `join` with one judgment file. Return the process."""
    cmd = [sys.executable, str(REVIEW_FINDINGS), "join", "--repo", str(root),
           "--habit", str(habit), "--structure", str(structure),
           "--judgments", str(judgment_file), "--out", str(out)]
    return subprocess.run(cmd, capture_output=True, text=True)