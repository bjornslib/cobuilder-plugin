"""The merged pull request evidence: the `pull_requests` section of `.cobuilder/merged-pull-requests.json`.

The file holds only the number, the head branch, and the merge date of each pull request. It holds
no title and no body, so no code reads the text of a pull request.
"""
from __future__ import annotations

import json
from collections.abc import Iterable, Mapping
from dataclasses import dataclass
from pathlib import Path

EVIDENCE_FILE = Path(".cobuilder") / "merged-pull-requests.json"
LIMIT = 500
KEYS = ("number", "headRefName", "mergedAt")


@dataclass(frozen=True)
class MergedPullRequest:
    number: int
    head_ref: str
    merged_at: str


@dataclass(frozen=True)
class PullRequestEvidence:
    fetched: str | None
    limit: int
    pull_requests: tuple[MergedPullRequest, ...]


def _parse(rows: object) -> tuple[MergedPullRequest, ...]:
    if not isinstance(rows, list):
        raise ValueError("the pull request list is not a JSON list")
    try:
        return tuple(MergedPullRequest(int(r["number"]), str(r["headRefName"]), str(r["mergedAt"])) for r in rows)
    except (KeyError, TypeError, ValueError) as error:
        raise ValueError(f"a pull request lacks one of {', '.join(KEYS)}") from error


def _read_json(path: Path) -> dict:
    data = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(data, dict):
        raise ValueError("the evidence file is not a JSON object")
    return data


def read_pull_request_evidence(path: Path, named: bool = False) -> tuple[PullRequestEvidence | None, list[str]]:
    """The evidence and the warnings. A missing file warns only when the caller named it."""
    missing = f"no merged pull request evidence at {path}, so no slice reads merged"
    try:
        data = _read_json(path)
    except FileNotFoundError:
        return None, [missing] if named else []
    except (OSError, ValueError) as error:
        return None, [f"the merged pull request evidence at {path} is unreadable ({error}), so no slice reads merged"]
    if "pull_requests" not in data:
        return None, [missing] if named else []
    try:
        pulls = _parse(data["pull_requests"])
    except ValueError as error:
        return None, [f"the merged pull request evidence at {path} is unreadable ({error}), so no slice reads merged"]
    fetched = data.get("fetched")
    return PullRequestEvidence(fetched if isinstance(fetched, str) else None, int(data.get("limit") or LIMIT), pulls), []


def write_pull_request_section(path: Path, gh_json: str, fetched: str, limit: int = LIMIT) -> list[str]:
    """Rewrite the `pull_requests` section and keep the other sections. Return the warnings."""
    pulls = _parse(json.loads(gh_json))
    try:
        data = _read_json(path)
    except (OSError, ValueError):
        data = {}
    data.update(
        fetched=fetched, limit=limit,
        pull_requests=[{"number": p.number, "headRefName": p.head_ref, "mergedAt": p.merged_at} for p in pulls],
    )
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")
    if len(pulls) >= limit:
        return [f"the list holds {len(pulls)} pull requests, as many as the limit of {limit}, so older merges may be missing"]
    return []


def epics_of_pull_request(
    pull_request: MergedPullRequest, tracked: Mapping[int, tuple[str, ...]],
    branches: Mapping[str, str], design_epics: Mapping[str, str],
) -> tuple[str, ...]:
    """The epics of one pull request. A tracker `tracks` list comes first, then an epic branch, then a design branch."""
    if tracked.get(pull_request.number):
        return tuple(tracked[pull_request.number])
    by_branch = tuple(epic for epic, branch in branches.items() if branch == pull_request.head_ref)
    if by_branch:
        return by_branch
    held = design_epics.get(pull_request.head_ref)
    return (held,) if held else ()


def match_pull_requests(
    pull_requests: Iterable[MergedPullRequest], tracked: Mapping[int, tuple[str, ...]],
    branches: Mapping[str, str], design_epics: Mapping[str, str],
) -> tuple[frozenset[str], list[dict]]:
    """The epics that a merged pull request reaches, and the pull requests that reach none."""
    matched: set[str] = set()
    unmatched: list[dict] = []
    for pull in pull_requests:
        epics = epics_of_pull_request(pull, tracked, branches, design_epics)
        matched.update(epics)
        if not epics:
            unmatched.append({"number": pull.number, "headRefName": pull.head_ref, "mergedAt": pull.merged_at})
    return frozenset(matched), unmatched


def goal_epic_maps(program: str, goal: Mapping | None) -> tuple[dict[str, str], dict[str, str]]:
    """The epic branches of a goal.json, and its `design/<program>/<slug>` branches. Both map to epic ids."""
    branches: dict[str, str] = {}
    designs: dict[str, str] = {}
    epics = (goal or {}).get("epics")
    for epic in epics if isinstance(epics, list) else []:
        if not isinstance(epic, dict) or not epic.get("id"):
            continue
        epic_id = str(epic["id"]) if "/" in str(epic["id"]) else f"{program}/{epic['id']}"
        if epic.get("branch"):
            branches[epic_id] = str(epic["branch"])
        if epic.get("slug"):
            designs[f"design/{program}/{epic['slug']}"] = epic_id
    return branches, designs
