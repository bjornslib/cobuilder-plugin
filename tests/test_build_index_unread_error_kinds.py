"""Follow-up of portfolio-status/E1: only a store that cannot be read gives the unread stage.

A `bd list` call that fails (a BdError) means the store cannot be read. The build then writes `stage` null and
`stage_source` "unread" for a design with no stage. A readable store with a data fault (an unknown status, an
unknown record kind, a wrong record version, a dangling parent, a duplicate id) is not unread. For that store a
design with no stage still fails the build, and doctor says the store is ok. An unreadable store never hides an
invalid stage in goal.json.

Run with: uv run pytest tests/test_build_index_unread_error_kinds.py -q
"""
from __future__ import annotations

import json
import shutil
import stat
from pathlib import Path

import pytest

import _tracker_port_support as support
from test_build_index_unreadable_tracker import FIXTURE, build, make_failing_beads_repo

DESIGNS = Path("docs") / "architecture" / "designs"


def row(bd_id: str, cb_id: str, status: str = "open", kind: str = "program", version: int = 1, parent: str | None = None) -> dict:
    cb = {"v": version, "kind": kind, "id": cb_id, "envelope": {}}
    return {"id": bd_id, "status": status, "metadata": {"cb": cb}, **({"parent": parent} if parent else {})}


FAULTS = {
    "unknown status": [row("bd-1", "mapped", status="weird")],
    "unknown record kind": [row("bd-1", "mapped", kind="mystery")],
    "wrong record version": [row("bd-1", "mapped", version=2)],
    "dangling parent": [row("bd-1", "mapped"), row("bd-2", "mapped/E1", kind="epic", parent="bd-99")],
    "duplicate id": [row("bd-1", "mapped"), row("bd-2", "mapped")],
}


def make_readable_faulty_repo(tmp_path: Path, rows: list[dict]) -> Path:
    """The stage fixture repo, with a beads config whose bd lists the given rows and exits 0."""
    repo = tmp_path / "repo"
    shutil.copytree(FIXTURE / "repo", repo)
    support.init_git_repo(repo)
    shim = tmp_path / "bd-shim"
    shim.write_text(f"#!/bin/sh\ncat <<'ROWS'\n{json.dumps(rows)}\nROWS\n", encoding="utf-8")
    shim.chmod(shim.stat().st_mode | stat.S_IXUSR)
    config = repo / ".cobuilder"
    config.mkdir()
    (config / "tracker.yaml").write_text(f"adapter: beads\nbd: {json.dumps(str(shim))}\nsync: off\n", encoding="utf-8")
    return repo


@pytest.mark.parametrize("fault", sorted(FAULTS))
def test_a_data_fault_in_a_readable_store_still_fails_a_design_with_no_stage(tmp_path: Path, fault: str) -> None:
    repo = make_readable_faulty_repo(tmp_path, FAULTS[fault])

    result, index = build(repo, tmp_path)

    assert result.returncode == 1, f"{fault}: the build exited {result.returncode}, not 1.\n{result.stderr}"
    assert index == {}, f"{fault}: the build wrote an index"
    assert any("nothing" in line for line in result.stderr.splitlines()), result.stderr


def test_a_store_that_cannot_be_listed_still_reads_unread(tmp_path: Path) -> None:
    repo = make_failing_beads_repo(tmp_path)

    result, index = build(repo, tmp_path)

    assert result.returncode == 0, result.stderr
    nothing = {entity["id"]: entity for entity in index["entities"]["design"]}["nothing"]
    assert nothing["stage"] is None
    assert nothing["stage_source"] == "unread"


def test_an_unreadable_tracker_and_an_invalid_goal_stage_still_fail_the_build(tmp_path: Path) -> None:
    repo = make_failing_beads_repo(tmp_path)
    weird = repo / DESIGNS / "weird"
    weird.mkdir()
    (weird / "goal.json").write_text(
        json.dumps({"name": "weird", "title": "Invalid goal stage", "outcome": "The goal stage is not a stage.", "stage": "bogus", "epics": []}),
        encoding="utf-8",
    )

    result, index = build(repo, tmp_path)

    assert result.returncode != 0, f"the build exited 0.\n{result.stderr}"
    assert index == {}, "the build wrote an index"
    assert any("weird" in line and "bogus" in line for line in result.stderr.splitlines()), result.stderr
