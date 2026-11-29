"""The coach signals of the files that a slice added, and the finding key of each packet finding.

The packet reports the crowded-folder, name-stem-cluster, and generic-name findings of each added
file. It calls the coach rules of report.py, so the findings and their config match the coach.
A folder with several added files gives one crowded-folder finding, because each key appears once.
The key of each finding comes from finding_key, so VALIDATE can copy it from the packet.
"""
from __future__ import annotations

from pathlib import Path
from typing import Any

from ..config import Config, drop_excluded
from ..git import repo_files
from ..keys import finding_key
from ..names import folder_of
from ..report import signal_findings
from ..types import Finding


def coach_part(
    root: Path, added: list[str], config: Config
) -> tuple[list[dict[str, Any]], list[str]]:
    """Return the coach findings of the added files, and the not_analysed lines of the checks.

    The root is the repo top folder. The added files hold no excluded path, because the caller
    drops those first. A git error raises GitError to the caller.
    """
    files, _dropped = drop_excluded(repo_files(root), config)
    found: dict[str, Finding] = {}
    notes: list[str] = []
    for rel in added:
        findings, file_notes = signal_findings(rel, files, config, root)
        notes.extend(file_notes)
        for finding in findings:
            found.setdefault(finding_key(finding), finding)
    items = [{"signal": f.signal, "path": f.path, "facts": dict(f.facts)} for f in found.values()]
    return items, notes


def with_keys(findings: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Return each finding with its key field, built by finding_key from the finding's fields."""
    return [{**item, "key": finding_key(_as_finding(item))} for item in findings]


def _as_finding(item: dict[str, Any]) -> Finding:
    """Return the Finding that a packet item describes. The folder is the folder of its path."""
    return Finding(item["signal"], item["path"], folder_of(item["path"]), item["facts"])
