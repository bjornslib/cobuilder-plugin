"""The integration evidence: the `integration` section of `.cobuilder/merged-pull-requests.json`.

The section holds the names of the branch refs that a merge commit joined to the integration branch.
A ref whose tip is on the first-parent line of the branch is a fresh branch, and the section leaves it out. The command runs
local git only. A ref that a person deleted after its merge gives no evidence. No code reads the subject
of a merge commit, so the section also holds the merge count, and a gap between the two counts shows.
"""
from __future__ import annotations

import json
import re
import subprocess
from collections.abc import Sequence
from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True)
class IntegrationEvidence:
    branch: str
    tip: str
    fetched: str
    merge_commits: int
    merged_refs: tuple[str, ...]


def _git(repo: Path, *args: str) -> str:
    result = subprocess.run(["git", *args], cwd=repo, capture_output=True, text=True, check=False, timeout=60)
    if result.returncode != 0:
        raise ValueError(f"git {' '.join(args)} failed: {result.stderr.strip()}")
    return result.stdout.strip()


def _read_json(path: Path) -> dict:
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    return data if isinstance(data, dict) else {}


def write_integration_section(repo: Path, path: Path, branch: str, fetched: str) -> list[str]:
    """Rewrite the `integration` section and keep the other sections. Return the warnings. Raise ValueError on a git failure."""
    tip = _git(repo, "rev-parse", "--verify", f"{branch}^{{commit}}")
    listed = _git(repo, "for-each-ref", "--merged", branch, "--format=%(objectname) %(refname:short)", "refs/heads", "refs/remotes")
    # A ref whose tip is on the first-parent line holds no work of its own, so it is no evidence.
    line = frozenset(_git(repo, "rev-list", "--first-parent", branch).split())
    refs = [name for tip, _, name in (row.partition(" ") for row in listed.splitlines()) if name and tip not in line]
    merges = int(_git(repo, "rev-list", "--merges", "--count", branch))
    warnings = []
    if _git(repo, "rev-parse", "--is-shallow-repository") == "true":
        warnings.append(f"the repo is a shallow clone, so the history of {branch} is cut short and the merge count may be low")
    data = _read_json(path)
    data["integration"] = {
        "branch": branch, "tip": tip, "fetched": fetched, "merge_commits": merges,
        "merged_refs": refs,
    }
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")
    return warnings


def read_integration_evidence(path: Path) -> IntegrationEvidence | None:
    """The `integration` section, or None when the file or the section is missing or not valid."""
    section = _read_json(path).get("integration")
    try:
        return IntegrationEvidence(
            str(section["branch"]), str(section["tip"]), str(section["fetched"]),
            int(section["merge_commits"]), tuple(str(ref) for ref in section["merged_refs"]),
        )
    except (KeyError, TypeError, ValueError):
        return None


def slice_numbers_of(merged_refs: Sequence[str], pattern: str) -> frozenset[int]:
    """The slice numbers that the refs name. One leading remote segment may precede the pattern, and `{n}` reads as an integer."""
    head, _, tail = pattern.partition("{n}")
    found = re.compile(rf"(?:[^/]+/)?{re.escape(head)}(\d+){re.escape(tail)}")
    return frozenset(int(m.group(1)) for ref in merged_refs if (m := found.fullmatch(ref)))
