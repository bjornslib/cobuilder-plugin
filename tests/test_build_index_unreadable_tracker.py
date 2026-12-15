"""Slice 2 of portfolio-status/E1: the index build writes with an unreadable tracker.

A repo whose beads tracker cannot be read still builds. The build exits 0, writes the index, and warns once.
A design with no stage in goal.json reads `stage` null and `stage_source` "unread". A design with a goal
stage keeps it. A design with no stage in a readable tracker still stops the build.

Run with: uv run pytest tests/test_build_index_unreadable_tracker.py -q
"""
from __future__ import annotations

import json
import os
import shutil
import stat
import subprocess
import sys
from pathlib import Path

import _tracker_port_support as support

SHARED_DIR = support.SHARED_DIR
FIXTURE = Path(__file__).resolve().parent / "fixtures" / "tracker" / "stage"
BUILD_SCRIPT = SHARED_DIR / "build_index.py"
SELF_DATA = Path(".cobuilder-architect") / "self" / "data"
STORE_ERROR = "no beads database found in this folder"


def _path_with_gh(tmp_path: Path) -> dict[str, str]:
    bin_dir = tmp_path / "bin"
    bin_dir.mkdir(exist_ok=True)
    gh = bin_dir / "gh"
    gh.write_text("#!/bin/sh\necho '[]'\n")
    gh.chmod(gh.stat().st_mode | stat.S_IEXEC)
    return {**os.environ, "PATH": f"{bin_dir}{os.pathsep}{os.environ['PATH']}"}


def make_failing_beads_repo(tmp_path: Path) -> Path:
    """The stage fixture repo, with a beads config whose bd exits 1."""
    repo = tmp_path / "repo"
    shutil.copytree(FIXTURE / "repo", repo)
    support.init_git_repo(repo)
    shim = tmp_path / "bd-shim"
    shim.write_text(f"#!/bin/sh\necho '{STORE_ERROR}' >&2\nexit 1\n", encoding="utf-8")
    shim.chmod(shim.stat().st_mode | stat.S_IXUSR)
    config = repo / ".cobuilder"
    config.mkdir()
    (config / "tracker.yaml").write_text(
        f"adapter: beads\nbd: {json.dumps(str(shim))}\nsync: off\n", encoding="utf-8"
    )
    return repo


def build(repo: Path, tmp_path: Path) -> tuple[subprocess.CompletedProcess, dict]:
    result = subprocess.run(
        [sys.executable, str(BUILD_SCRIPT), "--repo", str(repo)],
        capture_output=True, text=True, check=False, env=_path_with_gh(tmp_path),
    )
    index_path = repo / SELF_DATA / "index.json"
    index = json.loads(index_path.read_text(encoding="utf-8")) if index_path.is_file() else {}
    return result, index


def designs_of(index: dict) -> dict[str, dict]:
    return {entity["id"]: entity for entity in index.get("entities", {}).get("design", [])}


def test_a_failing_tracker_gives_exit_0_and_writes_index_json(tmp_path: Path) -> None:
    repo = make_failing_beads_repo(tmp_path)

    result, index = build(repo, tmp_path)

    assert result.returncode == 0, result.stderr
    assert (repo / SELF_DATA / "index.json").is_file()
    assert "nothing" in designs_of(index)


def test_a_design_with_no_stage_reads_null_and_unread(tmp_path: Path) -> None:
    repo = make_failing_beads_repo(tmp_path)

    _, index = build(repo, tmp_path)

    nothing = designs_of(index).get("nothing", {})
    assert nothing.get("stage", "absent") is None
    assert nothing.get("stage_source") == "unread"
    joined = index.get("joins", {}).get("design_tracker", {}).get("nothing", {})
    assert joined.get("stage_source") == "unread"


def test_a_design_with_a_goal_stage_keeps_it(tmp_path: Path) -> None:
    repo = make_failing_beads_repo(tmp_path)

    _, index = build(repo, tmp_path)

    by_id = designs_of(index)
    assert by_id.get("goaled", {}).get("stage") == "decided"
    assert by_id.get("goaled", {}).get("stage_source") == "goal"
    assert by_id.get("mapped", {}).get("stage") == "approved"
    assert by_id.get("mapped", {}).get("stage_source") == "goal"
    joined = index.get("joins", {}).get("design_tracker", {})
    assert joined.get("goaled", {}).get("stage_source") == "goal"


def test_the_build_gives_one_warning_that_names_the_unreadable_tracker(tmp_path: Path) -> None:
    repo = make_failing_beads_repo(tmp_path)

    result, _ = build(repo, tmp_path)

    lines = [line for line in result.stderr.splitlines() if "tracker could not be read" in line]
    assert len(lines) == 1, result.stderr
    assert "error: index build failed" not in result.stderr


def test_the_warning_names_the_unreadable_store_section(tmp_path: Path) -> None:
    repo = make_failing_beads_repo(tmp_path)

    result, _ = build(repo, tmp_path)

    lines = [line for line in result.stderr.splitlines() if "tracker could not be read" in line]
    assert lines, result.stderr
    assert "Unreadable store" in lines[0]


def test_a_design_with_no_stage_in_a_readable_tracker_still_stops_the_build(tmp_path: Path) -> None:
    repo = tmp_path / "repo"
    shutil.copytree(FIXTURE / "repo", repo)
    support.init_git_repo(repo)
    config = repo / ".cobuilder"
    config.mkdir()
    (config / "tracker.yaml").write_text(
        f"adapter: fake\ncorpus: {json.dumps(str(FIXTURE / 'corpus-nothing'))}\n", encoding="utf-8"
    )

    result, index = build(repo, tmp_path)

    assert result.returncode == 1
    assert index == {}
    assert any("nothing" in line and "set-program-stage" in line for line in result.stderr.splitlines()), result.stderr
