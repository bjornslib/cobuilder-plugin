"""Builders for the index tests of the portfolio entity. Not a test module.

The repo is the repo of `_portfolio_corpus.py`, made ready for `build_index.py`:
- each tracker slice gains the `ends_with` text that the index projection needs,
- the design `beta` is a member of the portfolio, and holds the epics E1 and E2 with a slug,
- the design `outside` is in no portfolio, and its epic E1 is closed in the tracker.
"""
from __future__ import annotations

import json
import os
import stat
import subprocess
import sys
from pathlib import Path

import _tracker_port_support as support
import _portfolio_corpus as corpus
from _portfolio_corpus import PORTFOLIO

BUILD_SCRIPT = support.SHARED_DIR / "build_index.py"
EVIDENCE_FILE = ".cobuilder/merged-pull-requests.json"
STORE_ERROR = "no beads database found in this folder"
SELF_DATA = Path(".cobuilder-architect") / "self" / "data"
EPIC_WORDS = ("cut", "merged", "integrated", "validated", "in progress", "planned", "unknown", "merged by pull request")


def _record(id: str, kind: str, parent: str | None, lifecycle: str) -> dict:
    return {
        "id": id, "kind": kind, "parent": parent, "blocked_by": [], "lifecycle": lifecycle,
        "assignee": None, "envelope": {}, "external_ref": None,
    }


def _extend_corpus(folder: Path, name: str, rows: list[dict]) -> None:
    path = folder / f"{name}.json"
    held = json.loads(path.read_text(encoding="utf-8"))
    for row in held:
        if name == "slices":
            row["envelope"].setdefault("ends_with", "done")
    path.write_text(json.dumps([*held, *rows]), encoding="utf-8")


def _write_design(repo: Path, name: str, epics: list[dict]) -> None:
    folder = repo / "docs" / "architecture" / "designs" / name
    folder.mkdir(parents=True, exist_ok=True)
    goal = {"name": name, "title": name.title(), "outcome": "x", "stage": "approved", "epics": epics}
    (folder / "goal.json").write_text(json.dumps(goal), encoding="utf-8")


def make_index_repo(tmp_path: Path) -> Path:
    """A repo with one valid portfolio, a fake tracker, and the designs omega, beta, and outside."""
    repo = corpus.make_portfolio_repo(tmp_path)
    folder = tmp_path / "corpus"
    _extend_corpus(folder, "slices", [])
    _extend_corpus(folder, "program", [_record("outside", "program", None, "open")])
    _extend_corpus(folder, "epics", [_record("outside/E1", "epic", "outside", "closed")])
    _write_design(repo, "beta", [{"id": "E1", "slug": "beta-first"}, {"id": "E2", "slug": "beta-second"}])
    _write_design(repo, "outside", [{"id": "E1"}])
    return repo


def write_portfolio(repo: Path, folder: str, text: str) -> None:
    target = repo / "docs" / "architecture" / "portfolios" / folder
    target.mkdir(parents=True, exist_ok=True)
    (target / "portfolio.json").write_text(text, encoding="utf-8")


def edit_portfolio(repo: Path, change) -> None:
    """Read the portfolio file of the corpus, let `change` edit the data, and write it back."""
    path = repo / "docs" / "architecture" / "portfolios" / PORTFOLIO / "portfolio.json"
    data = json.loads(path.read_text(encoding="utf-8"))
    change(data)
    path.write_text(json.dumps(data, indent=2), encoding="utf-8")


def write_evidence(repo: Path, section: dict) -> None:
    path = repo / EVIDENCE_FILE
    held = json.loads(path.read_text(encoding="utf-8")) if path.is_file() else {}
    path.write_text(json.dumps({**held, **section}, indent=2), encoding="utf-8")


def add_merged_pull_request(repo: Path, head: str = "design/beta/beta-first") -> None:
    pulls = [{"number": 6, "headRefName": head, "mergedAt": "2026-12-10T08:30:00Z"}]
    write_evidence(repo, {"fetched": "2026-12-14", "limit": 500, "pull_requests": pulls})


def add_integration(repo: Path, refs: list[str]) -> None:
    def name_pattern(data: dict) -> None:
        for member in data["members"]:
            if member["program"] == "beta":
                member["slice_branch"] = "claude/sn-w3-n{n}"

    edit_portfolio(repo, name_pattern)
    section = {"branch": "claude/sn-pov-build", "tip": "abc123", "fetched": "2026-12-14", "merge_commits": len(refs), "merged_refs": refs}
    write_evidence(repo, {"integration": section})


def make_tracker_unreadable(repo: Path, tmp_path: Path) -> None:
    shim = tmp_path / "bd-shim"
    shim.write_text(f"#!/bin/sh\necho '{STORE_ERROR}' >&2\nexit 1\n", encoding="utf-8")
    shim.chmod(shim.stat().st_mode | stat.S_IXUSR)
    config = repo / ".cobuilder" / "tracker.yaml"
    config.write_text(f"adapter: beads\nbd: {json.dumps(str(shim))}\nsync: off\n", encoding="utf-8")


def build(repo: Path, monkeypatch) -> tuple[dict, list[str]]:
    """Run the build in process. Returns the index and the failures."""
    import build_index

    monkeypatch.setattr(build_index, "gh_pr_for_branch", lambda branch, warnings, gh_state: None)
    bundle = repo / ".cobuilder-architect" / "self"
    bundle.mkdir(parents=True, exist_ok=True)
    index, _, _, failures = build_index.build_index(repo, bundle)
    return index, failures


def build_script(repo: Path, path_dir: Path) -> subprocess.CompletedProcess:
    """Run build_index.py as a process, with a `gh` that lists nothing."""
    path_dir.mkdir(exist_ok=True)
    gh = path_dir / "gh"
    gh.write_text("#!/bin/sh\necho '[]'\n", encoding="utf-8")
    gh.chmod(gh.stat().st_mode | stat.S_IXUSR)
    env = {**os.environ, "PATH": f"{path_dir}{os.pathsep}{os.environ['PATH']}"}
    return subprocess.run(
        [sys.executable, str(BUILD_SCRIPT), "--repo", str(repo)], capture_output=True, text=True, check=False, env=env,
    )


def portfolios_of(index: dict) -> dict[str, dict]:
    return {entity["id"]: entity for entity in index["entities"].get("portfolio", [])}


def epic_words(index: dict) -> set[str]:
    """Each epic state that the index holds in a portfolio entity."""
    return {row["state"] for entity in portfolios_of(index).values() for row in entity.get("epics", [])}
