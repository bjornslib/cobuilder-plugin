"""Slice 20: the whole chain runs on a fixture repo shaped like the AWAMS repo.

The chain runs as processes, in order: the script `tests/_portfolio_corpus.py <folder>` writes the repo,
then `portfolio_report.py evidence`, `portfolio_report.py integration`, the report, and `build_index.py`.
The index entity then equals the golden file that the viewer test also reads.

The fixture data is in `tests/fixtures/portfolio/awams-shaped/`:
- `repo/` holds the plans, the designs, and the portfolio file `awams-pov`, as files to copy,
- `history.json` names the slice branches that merge into `claude/sn-pov-build`, and the two that do not,
- `gh-pull-requests.json` is the canned `gh pr list` output: pull request 6 on the PACA epic branch
  `design/paca/paca-intake`, and pull request 7, which matches no epic.

Readings that this file pins where the spec is silent:
- The script writes the whole repo: the files, a `.cobuilder/tracker.yaml` with `adapter: beads` and a `bd`
  key that names an executable that exits 1, `git init`, and the merge history of `history.json` on the
  branch `claude/sn-pov-build`. A person who follows the browser steps needs no other step before the
  evidence commands. The script writes no `.beads` folder and no `.cobuilder-architect` folder.
- The script names every date of git through `_portfolio_git_support.FIXED_DATE`, so the commit dates repeat.
- The `evidence` and `integration` commands read the date from the clock. The test pins each `fetched` date in
  the evidence file after the commands, as `test_portfolio_report_degraded.py` does. The entity then holds no
  varying value, and no compare strips anything.
- The second case replaces `tracker.yaml` with a fake tracker that holds the six integrated slices of `sn-pov`
  as closed. Those six slices read `integrated` in both runs.
"""
from __future__ import annotations

import json
import os
import re
import subprocess
from datetime import date, datetime
from pathlib import Path

import pytest

import _portfolio_git_support as gitsup
import _portfolio_index_support as index_support
from _portfolio_corpus import REPORT_SCRIPT
from _tracker_port_support import REPO_ROOT

CORPUS_SCRIPT = REPO_ROOT / "tests" / "_portfolio_corpus.py"
FIXTURE = REPO_ROOT / "tests" / "fixtures" / "portfolio" / "awams-shaped"
GOLDEN = REPO_ROOT / "plugins" / "artifact" / "viewer" / "src" / "data" / "testSupport" / "portfolio" / "awamsEntity.json"
EVIDENCE_FILE = ".cobuilder/merged-pull-requests.json"
NAME = "awams-pov"
PINNED = "2026-12-14"
BRANCH = "claude/sn-pov-build"
PROGRAMS = ("sn-pov", "paca", "sn-board", "sn-spike")
MERGED_NUMBERS = (1, 2, 3, 5, 7, 29)
UNMERGED_NUMBERS = (6, 30)
INTEGRATED_SLICES = [f"sn-pov/{n}" for n in MERGED_NUMBERS]
# The state of each counted epic when the tracker has no database. `sn-pov/E4` is delivered by `sn-board`.
EPIC_STATES = {
    "sn-pov/E1": "integrated",
    "sn-pov/E2": "in progress",
    "sn-pov/E3": "in progress",
    "paca/E1": "merged by pull request",
    "paca/E2": "unknown",
    "sn-board/E1": "unknown",
    "sn-spike/E1": "cut",
}
SLICE_COUNTS = {"cut": 2, "merged": 0, "integrated": 6, "validated": 0, "in progress": 0, "planned": 0, "unknown": 11}


# ---- helpers ----


def write_fixture(tmp_path: Path, name: str = "awams") -> Path:
    """Run the script as a person does, `uv run tests/_portfolio_corpus.py <folder>`, and return the folder."""
    folder = tmp_path / name
    folder.mkdir()
    result = subprocess.run(
        ["uv", "run", str(CORPUS_SCRIPT), str(folder)], capture_output=True, text=True, timeout=300, check=False,
    )
    assert result.returncode == 0, f"the script exit {result.returncode}: {result.stderr}{result.stdout}"
    return folder


def run_report(folder: Path, *args: str, stdin: str | None = None) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        ["uv", "run", str(REPORT_SCRIPT), *args],
        cwd=folder, input=stdin, capture_output=True, text=True, timeout=180, check=False,
    )


def pin_dates(folder: Path) -> None:
    path = folder / EVIDENCE_FILE
    data = json.loads(path.read_text(encoding="utf-8"))
    data["fetched"] = PINNED
    data["integration"]["fetched"] = PINNED
    path.write_text(json.dumps(data, indent=2), encoding="utf-8")


def run_chain(folder: Path, tmp_path: Path) -> dict:
    """Run the evidence commands, the report, and the index build in order. Return the index."""
    canned = (FIXTURE / "gh-pull-requests.json").read_text(encoding="utf-8")
    evidence = run_report(folder, "evidence", stdin=canned)
    assert evidence.returncode == 0, f"evidence exit {evidence.returncode}: {evidence.stderr}{evidence.stdout}"
    integration = run_report(folder, "integration")
    assert integration.returncode == 0, f"integration exit {integration.returncode}: {integration.stderr}{integration.stdout}"
    pin_dates(folder)
    report = run_report(folder, NAME)
    assert report.returncode == 0, f"report exit {report.returncode}: {report.stderr}{report.stdout}"
    built = index_support.build_script(folder, tmp_path / f"bin-{folder.name}")
    assert built.returncode == 0, f"build_index exit {built.returncode}: {built.stderr}{built.stdout}"
    return json.loads((folder / index_support.SELF_DATA / "index.json").read_text(encoding="utf-8"))


def entity_of(index: dict) -> dict:
    found = index_support.portfolios_of(index)
    assert list(found) == [NAME], f"the index holds the portfolios {list(found)}"
    return found[NAME]


def by_id(rows: list[dict]) -> dict[str, dict]:
    return {row["id"]: row for row in rows}


def use_fake_tracker(folder: Path, tmp_path: Path) -> None:
    """Replace the beads config with a readable fake tracker that holds the integrated slices of sn-pov as closed."""
    assert (folder / ".cobuilder").is_dir(), "the script writes the .cobuilder folder"
    plans: dict[str, list[str]] = {
        "sn-pov": ["E1", "E2", "E3", "E4"], "paca": ["E1", "E2"], "sn-board": ["E1"], "sn-spike": ["E1"],
    }

    def record(id: str, kind: str, parent: str | None, lifecycle: str, envelope: dict) -> dict:
        return {
            "id": id, "kind": kind, "parent": parent, "blocked_by": [], "lifecycle": lifecycle,
            "assignee": None, "envelope": envelope, "external_ref": None,
        }

    programs = [record(p, "program", None, "open", {"stage": "superseded"} if p == "sn-spike" else {}) for p in plans]
    epics = [record(f"{p}/{e}", "epic", p, "open", {}) for p, ids in plans.items() for e in ids]
    epic_of = {1: "E1", 2: "E1", 3: "E1", 5: "E2", 7: "E2", 29: "E3"}
    slices = [
        record(
            f"sn-pov/{n}", "slice", f"sn-pov/{epic_of[n]}", "closed",
            {"feature": "sn-pov", "n": n, "title": f"Slice {n}", "ends_with": f"Ends {n}", "score": 0.9},
        )
        for n in MERGED_NUMBERS
    ]
    corpus = tmp_path / "fake-corpus"
    corpus.mkdir()
    for name, rows in {"program": programs, "epics": epics, "slices": slices, "prs": []}.items():
        (corpus / f"{name}.json").write_text(json.dumps(rows), encoding="utf-8")
    (folder / ".cobuilder" / "tracker.yaml").write_text(f"adapter: fake\ncorpus: {json.dumps(str(corpus))}\n", encoding="utf-8")


# ---- the script that writes the fixture ----


def test_script_writes_the_plans_the_designs_and_the_portfolio_file(tmp_path):
    folder = write_fixture(tmp_path)
    for program in PROGRAMS:
        assert (folder / "docs" / "plans" / program / "04-slices.md").is_file(), f"the plan of {program}"
        assert (folder / "docs" / "architecture" / "designs" / program / "goal.json").is_file(), f"the design of {program}"
    data = json.loads((folder / "docs" / "architecture" / "portfolios" / NAME / "portfolio.json").read_text(encoding="utf-8"))
    assert data["name"] == NAME
    assert data["integration_branch"] == BRANCH
    assert [m["program"] for m in data["members"]] == list(PROGRAMS)
    assert {m["program"]: m.get("slice_branch") for m in data["members"]}["sn-pov"] == "claude/sn-w3-n{n}"


def test_script_writes_a_tracker_config_with_no_database(tmp_path):
    import yaml

    folder = write_fixture(tmp_path)
    assert (folder / ".cobuilder" / "tracker.yaml").is_file(), "the script writes the tracker config"
    config = yaml.safe_load((folder / ".cobuilder" / "tracker.yaml").read_text(encoding="utf-8"))
    assert config["adapter"] == "beads"
    shim = Path(config["bd"])
    assert shim.is_file() and os.access(shim, os.X_OK), "the bd key names an executable"
    assert subprocess.run([str(shim), "list"], cwd=folder, capture_output=True, check=False).returncode == 1
    assert not (folder / ".beads" / "beads.db").exists() and not list(folder.glob(".beads/*.db")), "no tracker database"
    assert not (folder / ".cobuilder-architect").exists(), "the script builds no index"


def test_script_writes_the_merge_history_of_the_integration_branch(tmp_path):
    folder = write_fixture(tmp_path)
    assert gitsup.git(folder, "rev-parse", "--is-inside-work-tree") == "true"
    merged = gitsup.git(folder, "for-each-ref", "--merged", BRANCH, "--format=%(refname:short)", "refs/heads").splitlines()
    names = {f"claude/sn-w3-n{n:02d}" for n in MERGED_NUMBERS}
    assert names <= set(merged), f"the integration branch holds {sorted(names - set(merged))} less than the history names"
    for n in UNMERGED_NUMBERS:
        branch = f"claude/sn-w3-n{n:02d}"
        assert gitsup.git(folder, "rev-parse", "--verify", branch), f"the branch {branch} exists"
        assert branch not in merged, f"the branch {branch} is not merged"
    assert gitsup.merge_count(folder) == len(MERGED_NUMBERS)


def test_script_keeps_the_custom_merge_subject_of_slice_29(tmp_path):
    folder = write_fixture(tmp_path)
    subjects = gitsup.git(folder, "log", "--merges", "--format=%s", BRANCH).splitlines()
    assert "Merge claude/sn-w3-n29 (N29 attempt 10)" in subjects


def test_script_pins_the_git_dates(tmp_path):
    folder = write_fixture(tmp_path)
    dates = set(gitsup.git(folder, "log", "--format=%aI %cI", BRANCH).replace(" ", "\n").splitlines())
    pinned = datetime.fromisoformat(gitsup.FIXED_DATE)
    assert {datetime.fromisoformat(one.replace("Z", "+00:00")) for one in dates} == {pinned}, f"got {sorted(dates)}"


def test_script_writes_the_same_history_into_two_folders(tmp_path):
    first = write_fixture(tmp_path, "first")
    second = write_fixture(tmp_path, "second")
    heads = [gitsup.git(f, "log", "--format=%s", BRANCH).splitlines() for f in (first, second)]
    assert heads[0] == heads[1]
    assert heads[0], "the integration branch holds commits"


# ---- the chain ----


def test_report_and_build_exit_zero_with_no_tracker_database(tmp_path):
    folder = write_fixture(tmp_path)
    index = run_chain(folder, tmp_path)
    assert entity_of(index)["evidence"]["tracker"] == "unreadable"
    assert entity_of(index)["status"] == "ok"


def test_index_entity_equals_the_golden_file(tmp_path):
    assert GOLDEN.is_file(), f"the golden file {GOLDEN} exists"
    folder = write_fixture(tmp_path)
    entity = entity_of(run_chain(folder, tmp_path))
    assert entity == json.loads(GOLDEN.read_text(encoding="utf-8"))


def test_entity_repeats_across_two_folders_and_two_builds(tmp_path):
    first = write_fixture(tmp_path, "first")
    second = write_fixture(tmp_path, "second")
    one = entity_of(run_chain(first, tmp_path))
    two = entity_of(run_chain(second, tmp_path))
    assert one == two, "the entity holds no value that varies"
    again = index_support.build_script(first, tmp_path / "bin-again")
    assert again.returncode == 0
    third = entity_of(json.loads((first / index_support.SELF_DATA / "index.json").read_text(encoding="utf-8")))
    assert third == one


def test_golden_holds_no_clock_value(tmp_path):
    assert GOLDEN.is_file(), f"the golden file {GOLDEN} exists"
    text = GOLDEN.read_text(encoding="utf-8")
    assert date.today().isoformat() not in text, "the golden holds the date of the clock"
    assert PINNED in text, "the golden holds the pinned date of the evidence file"
    assert not re.search(r"\b[0-9a-f]{40}\b", text), "the golden holds no commit hash"
    assert str(tmp_path) not in text and "/tmp/" not in text, "the golden holds no path"


def test_each_counted_epic_reads_one_state_in_the_entity_and_in_the_joins(tmp_path):
    folder = write_fixture(tmp_path)
    index = run_chain(folder, tmp_path)
    epics = by_id(entity_of(index)["epics"])
    assert {epic: row["state"] for epic, row in epics.items()} == EPIC_STATES
    for epic, word in EPIC_STATES.items():
        assert index["joins"]["epic_status"][epic] == word, f"joins.epic_status of {epic}"


def test_delivered_epic_counts_once_under_the_delivering_member(tmp_path):
    folder = write_fixture(tmp_path)
    entity = entity_of(run_chain(folder, tmp_path))
    assert "sn-pov/E4" not in by_id(entity["epics"]), "sn-pov/E4 counts under sn-board"
    assert not [row for row in entity["slices"] if row["epic"] == "sn-pov/E4"]
    assert "sn-board/E1" in by_id(entity["epics"])
    assert {m["program"]: m["counts_as"] for m in entity["members"]}["sn-board"] == "sn-pov/E4"


def test_slice_counts_and_totals(tmp_path):
    folder = write_fixture(tmp_path)
    entity = entity_of(run_chain(folder, tmp_path))
    totals = entity["totals"]["slices"]
    assert {state: totals[state] for state in SLICE_COUNTS} == SLICE_COUNTS
    assert totals["total"] == 17
    assert len(entity["slices"]) == 19, "the 17 counted slices and the 2 cut slices"


def test_merged_slice_branches_read_integrated_with_the_integration_label(tmp_path):
    folder = write_fixture(tmp_path)
    slices = by_id(entity_of(run_chain(folder, tmp_path))["slices"])
    for slice_id in INTEGRATED_SLICES:
        assert slices[slice_id]["state"] == "integrated", slice_id
        assert slices[slice_id]["evidence"] == "integration branch", slice_id
    for slice_id in ("sn-pov/6", "sn-pov/30"):
        assert slices[slice_id]["state"] == "unknown", f"{slice_id} is on an unmerged branch"


def test_integration_line_names_the_merge_count_beside_the_matched_count(tmp_path):
    folder = write_fixture(tmp_path)
    line = entity_of(run_chain(folder, tmp_path))["evidence"]["integration"]
    assert line == {"branch": BRANCH, "merge_commits": 6, "matched_slices": 6}


def test_merged_pull_request_reaches_the_paca_epic_and_the_other_one_lists(tmp_path):
    folder = write_fixture(tmp_path)
    entity = entity_of(run_chain(folder, tmp_path))
    assert by_id(entity["epics"])["paca/E1"]["evidence"] == "merged pull request"
    assert [row["number"] for row in entity["unmatched_pull_requests"]] == [7]
    assert entity["evidence"]["merged_pull_requests"] == PINNED


def test_cut_program_slices_read_cut_and_stay_out_of_the_total(tmp_path):
    folder = write_fixture(tmp_path)
    entity = entity_of(run_chain(folder, tmp_path))
    assert {row["state"] for row in entity["slices"] if row["member"] == "sn-spike"} == {"cut"}
    assert entity["totals"]["epics"]["cut"] == 1


def test_json_report_equals_the_index_entity_for_epics_and_slices(tmp_path):
    folder = write_fixture(tmp_path)
    index = run_chain(folder, tmp_path)
    result = run_report(folder, NAME, "--json")
    assert result.returncode == 0, result.stderr
    from_report = json.loads(result.stdout)
    entity = entity_of(index)
    for key in ("epics", "slices", "totals", "members"):
        assert from_report[key] == entity[key], key


def test_index_schema_is_1_7_and_holds_no_slice_entity_for_a_plan_with_no_tracker(tmp_path):
    folder = write_fixture(tmp_path)
    index = run_chain(folder, tmp_path)
    assert index["schema_version"] == "1.7"
    assert index["entities"]["design"] and {d["id"] for d in index["entities"]["design"]} == set(PROGRAMS)


# ---- the case with a readable fake tracker ----


def test_fake_tracker_gives_the_same_counts_for_the_slices_it_holds(tmp_path):
    degraded = entity_of(run_chain(write_fixture(tmp_path, "degraded"), tmp_path))
    folder = write_fixture(tmp_path, "readable")
    use_fake_tracker(folder, tmp_path)
    readable = entity_of(run_chain(folder, tmp_path))
    assert readable["evidence"]["tracker"] == "ok"
    assert degraded["evidence"]["tracker"] == "unreadable"
    held, before = by_id(readable["slices"]), by_id(degraded["slices"])
    for slice_id in INTEGRATED_SLICES:
        assert held[slice_id]["state"] == before[slice_id]["state"] == "integrated", slice_id
    assert readable["totals"]["slices"]["integrated"] == degraded["totals"]["slices"]["integrated"] == 6
    assert by_id(readable["epics"])["sn-pov/E1"]["state"] == "integrated"


def test_fake_tracker_removes_the_unreadable_marks(tmp_path):
    folder = write_fixture(tmp_path)
    use_fake_tracker(folder, tmp_path)
    entity = entity_of(run_chain(folder, tmp_path))
    marked = [row["id"] for row in entity["slices"] if "tracker unreadable" in row["marks"]]
    assert marked == [], f"a readable tracker marks no slice, got {marked}"
    assert entity["warnings"] == [] or all("unreadable" not in w for w in entity["warnings"])


# ---- the version bump ----

BASE_VERSIONS = {"artifact": (0, 13, 1), "implement": (0, 16, 9)}


def _version(text: str) -> tuple[int, ...]:
    return tuple(int(part) for part in text.split("."))


@pytest.mark.parametrize("plugin", sorted(BASE_VERSIONS))
def test_version_bump_reaches_the_installed_copy(plugin):
    manifest = json.loads((REPO_ROOT / "plugins" / plugin / ".claude-plugin" / "plugin.json").read_text(encoding="utf-8"))
    market = json.loads((REPO_ROOT / ".claude-plugin" / "marketplace.json").read_text(encoding="utf-8"))
    entries = [one for one in market["plugins"] if one["name"] == manifest["name"]]
    assert len(entries) == 1
    assert _version(manifest["version"]) > BASE_VERSIONS[plugin], f"{plugin} version rises above the slice base"
    assert entries[0]["version"] == manifest["version"], "plugin.json and marketplace.json match"
