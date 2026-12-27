"""Slice 10: with no tracker database, the report labels every figure.

The report exits 0 when the tracker fails. The header names the evidence and the repair steps.
Every counted slice reads `unknown`, except a slice that a ref of the integration branch names.
That slice reads `integrated` with the label `integration branch`. An epic that a merged pull
request matches reads `merged by pull request`. The State cell word of an unknown slice shows in a
separate column headed "table says", and that column carries no count.

The fixture is the repo of `_portfolio_corpus.py`, with a `bd` shim that exits 1. The tracker.yaml
names the shim through the key `bd`, so no test changes the PATH. The member alpha holds the slice
pattern `claude/sn-w3-n{n}`. Its slices are 1 to 3 in epic E1, 4 and 5 in epic E2 (delivered by
gamma, so not counted), and 6 to 8 in epic E3. The member beta holds epics E1 and E2.

Readings that this file pins where the spec is silent:
- The member omega has the goal.json stage `superseded`. Its slices read `cut`, as rule 1 of the slice
  states says, so the tests of "every slice reads unknown" leave omega out.
- The repair steps name the section "Unreadable store" of `tracker-adapter-beads.md`, and the command
  `tracker.py doctor`. They sit in the header, above the headline and the member table.
- The reason of the tracker shows on the Evidence line of the header.
- With the tracker unreadable, each counted slice row and each epic row carries the mark
  `tracker unreadable`, and the entity holds one warning that names the unreadable tracker.
- The epic that a merged pull request matches reads `merged by pull request`, with the board state
  `done`, the evidence label `merged pull request`, and slices that stay `unknown`.
- The text report prints one row for each unknown counted slice, in a table whose header holds the cell
  "table says". The row holds the State cell word of the plan table.
"""
from __future__ import annotations

import json
import re
import stat
import subprocess

import pytest

import _portfolio_corpus as corpus
import _portfolio_git_support as gitsup
from _portfolio_corpus import PORTFOLIO, REPORT_SCRIPT

EVIDENCE_FILE = ".cobuilder/merged-pull-requests.json"
STORE_ERROR = "no beads database found in this folder"
ALPHA_PATTERN = "claude/sn-w3-n{n}"
MERGED_AT = "2026-12-10T08:30:00Z"
FETCHED = "2026-12-14"
COUNTED_PROGRAMS = ("alpha", "beta", "gamma")  # omega reads cut, and delta has left
UNREADABLE_SECTION = "Unreadable store"
BEADS_NOTE = "tracker-adapter-beads.md"


# ---- helpers ----


def _shim(tmp_path) -> str:
    path = tmp_path / "bd-shim"
    path.write_text(f"#!/bin/sh\necho '{STORE_ERROR}' >&2\nexit 1\n", encoding="utf-8")
    path.chmod(path.stat().st_mode | stat.S_IXUSR)
    return str(path)


def _degraded_repo(tmp_path):
    """The corpus repo, with a beads adapter whose `bd` exits 1, and the slice pattern of alpha."""
    repo = corpus.make_portfolio_repo(tmp_path)
    (repo / ".cobuilder" / "tracker.yaml").write_text(
        f"adapter: beads\nbd: {json.dumps(_shim(tmp_path))}\nsync: off\n", encoding="utf-8"
    )
    path = repo / "docs" / "architecture" / "portfolios" / PORTFOLIO / "portfolio.json"
    data = json.loads(path.read_text(encoding="utf-8"))
    data["integration_branch"] = gitsup.INTEGRATION
    for member in data["members"]:
        if member["program"] == "alpha":
            member["slice_branch"] = ALPHA_PATTERN
    path.write_text(json.dumps(data, indent=2), encoding="utf-8")
    gitsup.git(repo, "add", ".")
    gitsup.git(repo, "commit", "-q", "-m", "portfolio file names the integration branch")
    gitsup.start_integration(repo)
    return repo


def _integrate(repo, *numbers: int) -> None:
    for n in numbers:
        branch = f"claude/sn-w3-n{n:02d}"
        gitsup.merge_branch(repo, branch, f"Merge {branch} (attempt 10)")
    result = corpus.run_report(repo, "integration")
    assert result.returncode == 0, f"integration exit {result.returncode}: {result.stderr}{result.stdout}"


def _goal(repo, program: str, epics: list[dict]) -> None:
    folder = repo / "docs" / "architecture" / "designs" / program
    folder.mkdir(parents=True, exist_ok=True)
    goal = {"name": program, "title": program.title(), "outcome": "x", "epics": epics}
    (folder / "goal.json").write_text(json.dumps(goal), encoding="utf-8")


def _fetch(repo, heads: list[str]) -> None:
    rows = [{"number": 6 + i, "headRefName": head, "mergedAt": MERGED_AT} for i, head in enumerate(heads)]
    result = subprocess.run(
        ["uv", "run", str(REPORT_SCRIPT), "evidence"],
        cwd=repo, input=json.dumps(rows), capture_output=True, text=True, timeout=180, check=False,
    )
    assert result.returncode == 0, f"evidence exit {result.returncode}: {result.stderr}{result.stdout}"
    path = repo / EVIDENCE_FILE
    data = json.loads(path.read_text(encoding="utf-8"))
    data["fetched"] = FETCHED
    path.write_text(json.dumps(data, indent=2), encoding="utf-8")


def _entity(repo) -> dict:
    result = corpus.run_report(repo, PORTFOLIO, "--json")
    assert result.returncode == 0, f"--json exit {result.returncode}: {result.stderr}{result.stdout}"
    return json.loads(result.stdout)


def _text(repo) -> str:
    result = corpus.run_report(repo, PORTFOLIO)
    assert result.returncode == 0, f"report exit {result.returncode}: {result.stderr}{result.stdout}"
    return result.stdout


def _slice(entity: dict, slice_id: str) -> dict:
    return next(row for row in entity["slices"] if row["id"] == slice_id)


def _epic(entity: dict, epic_id: str) -> dict:
    return next(row for row in entity["epics"] if row["id"] == epic_id)


def _no_adapter_repo(tmp_path):
    repo = corpus.make_portfolio_repo(tmp_path)
    (repo / ".cobuilder" / "tracker.yaml").unlink()
    return repo


# ---- the exit code and the evidence ----


def test_a_failing_tracker_gives_exit_0_for_the_text_and_the_json_report(tmp_path):
    repo = _degraded_repo(tmp_path)

    text = corpus.run_report(repo, PORTFOLIO)
    as_json = corpus.run_report(repo, PORTFOLIO, "--json")

    assert (text.returncode, as_json.returncode) == (0, 0), f"{text.stderr}{as_json.stderr}"


def test_the_entity_names_the_tracker_as_unreadable_with_the_reason(tmp_path):
    repo = _degraded_repo(tmp_path)

    evidence = _entity(repo)["evidence"]

    assert evidence["tracker"] == "unreadable"
    assert isinstance(evidence["reason"], str) and STORE_ERROR in evidence["reason"], evidence["reason"]


def test_the_entity_holds_one_warning_that_names_the_unreadable_tracker(tmp_path):
    repo = _degraded_repo(tmp_path)

    warnings = _entity(repo)["warnings"]

    named = [w for w in warnings if "tracker" in w and "unreadable" in w]
    assert len(named) == 1, f"warnings: {warnings}"


# ---- the header and the repair steps ----


def test_the_header_line_names_the_evidence_and_the_reason(tmp_path):
    repo = _degraded_repo(tmp_path)

    lines = _text(repo).splitlines()

    header = next((line for line in lines if line.startswith("Evidence:")), "")
    assert "tracker unreadable" in header, f"header: {header!r}"
    assert STORE_ERROR in header, f"header: {header!r}"


def test_the_header_line_names_the_date_of_the_merged_pull_request_file(tmp_path):
    repo = _degraded_repo(tmp_path)
    _fetch(repo, ["feature/other"])

    header = next(line for line in _text(repo).splitlines() if line.startswith("Evidence:"))

    assert "Merged pull requests" in header, f"header: {header!r}"
    assert FETCHED in header, f"header: {header!r}"


def test_the_repair_steps_name_the_beads_note_and_the_doctor_command(tmp_path):
    repo = _degraded_repo(tmp_path)

    text = _text(repo)

    assert UNREADABLE_SECTION in text, "the repair steps do not name the section"
    assert BEADS_NOTE in text, "the repair steps do not name the adapter note"
    assert "tracker.py doctor" in text, "the repair steps do not name the doctor command"


def test_the_repair_steps_sit_in_the_header_above_the_headline_and_the_member_table(tmp_path):
    repo = _degraded_repo(tmp_path)

    text = _text(repo)

    assert UNREADABLE_SECTION in text, "the repair steps are missing"
    assert text.index(UNREADABLE_SECTION) < text.index("slices merged"), "the repair steps follow the headline"
    assert text.index(UNREADABLE_SECTION) < text.index("## Members"), "the repair steps follow the member table"
    assert text.index("Evidence:") < text.index(UNREADABLE_SECTION), "the repair steps precede the evidence line"


def test_a_readable_tracker_prints_no_repair_steps_and_no_unreadable_mark(tmp_path):
    repo = corpus.make_portfolio_repo(tmp_path)

    text = _text(repo)
    entity = _entity(repo)

    assert UNREADABLE_SECTION not in text and BEADS_NOTE not in text
    assert all("tracker unreadable" not in row["marks"] for row in [*entity["slices"], *entity["epics"]])


# ---- every slice reads unknown ----


def test_every_counted_slice_reads_unknown_with_the_label_none(tmp_path):
    repo = _degraded_repo(tmp_path)

    entity = _entity(repo)

    rows = [row for row in entity["slices"] if row["member"] in COUNTED_PROGRAMS]
    assert rows, "the fixture holds counted slices"
    assert {row["state"] for row in rows} == {"unknown"}, sorted((r["id"], r["state"]) for r in rows)
    assert {row["evidence"] for row in rows} == {"none"}, sorted((r["id"], r["evidence"]) for r in rows)


def test_the_totals_count_every_counted_slice_as_unknown_and_no_slice_in_another_state(tmp_path):
    repo = _degraded_repo(tmp_path)

    entity = _entity(repo)

    counted = [row for row in entity["slices"] if row["member"] in COUNTED_PROGRAMS]
    totals = entity["totals"]["slices"]
    assert totals["unknown"] == len(counted) > 0, totals
    for state in ("merged", "integrated", "validated", "in progress", "planned"):
        assert totals[state] == 0, f"{state}: {totals}"


def test_each_counted_slice_and_epic_carries_the_mark_tracker_unreadable(tmp_path):
    repo = _degraded_repo(tmp_path)

    entity = _entity(repo)

    rows = [row for row in [*entity["slices"], *entity["epics"]] if row["member"] in COUNTED_PROGRAMS]
    missing = [row["id"] for row in rows if "tracker unreadable" not in row["marks"]]
    assert rows and not missing, f"no mark on {missing}"


def test_an_epic_with_no_evidence_reads_unknown(tmp_path):
    repo = _degraded_repo(tmp_path)

    entity = _entity(repo)

    assert _epic(entity, "alpha/E3")["state"] == "unknown"
    assert _epic(entity, "beta/E2")["state"] == "unknown"


def test_with_no_adapter_every_counted_slice_reads_unknown_and_the_header_names_none(tmp_path):
    repo = _no_adapter_repo(tmp_path)

    entity = _entity(repo)
    text = _text(repo)

    rows = [row for row in entity["slices"] if row["member"] in COUNTED_PROGRAMS]
    assert entity["evidence"]["tracker"] == "none", entity["evidence"]
    assert {row["state"] for row in rows} == {"unknown"}, sorted((r["id"], r["state"]) for r in rows)
    assert "Evidence: tracker none" in text, text
    assert "tracker.py doctor" in text, "no repair steps for the tracker none"


# ---- the integration branch ----


def test_a_slice_that_the_integration_branch_names_reads_integrated_with_its_label(tmp_path):
    repo = _degraded_repo(tmp_path)
    _integrate(repo, 2)

    entity = _entity(repo)

    named = _slice(entity, "alpha/2")
    assert (named["state"], named["evidence"]) == ("integrated", "integration branch"), named


def test_every_other_slice_still_reads_unknown_when_the_branch_names_one(tmp_path):
    repo = _degraded_repo(tmp_path)
    _integrate(repo, 2)

    entity = _entity(repo)

    others = [row for row in entity["slices"] if row["member"] in COUNTED_PROGRAMS and row["id"] != "alpha/2"]
    assert {row["state"] for row in others} == {"unknown"}, sorted((r["id"], r["state"]) for r in others)


def test_the_totals_with_one_integrated_slice_count_one_integrated_and_the_rest_unknown(tmp_path):
    repo = _degraded_repo(tmp_path)
    before = _entity(repo)["totals"]["slices"]
    _integrate(repo, 2)

    after = _entity(repo)["totals"]["slices"]

    assert after["integrated"] == 1, after
    assert after["unknown"] == before["unknown"] - 1, (before, after)


def test_an_epic_with_one_named_slice_reads_in_progress_and_with_all_named_reads_integrated(tmp_path):
    repo = _degraded_repo(tmp_path)
    _integrate(repo, 1)
    one = _epic(_entity(repo), "alpha/E1")["state"]
    _integrate(repo, 2, 3)

    all_three = _epic(_entity(repo), "alpha/E1")["state"]

    assert (one, all_three) == ("in progress", "integrated")


def test_the_integration_line_prints_in_the_degraded_report(tmp_path):
    repo = _degraded_repo(tmp_path)
    _integrate(repo, 2)

    text = _text(repo)

    assert f"Integration branch {gitsup.INTEGRATION}" in text


# ---- the merged pull request ----


def test_an_epic_that_a_merged_pull_request_matches_reads_merged_by_pull_request(tmp_path):
    repo = _degraded_repo(tmp_path)
    _goal(repo, "beta", [{"id": "E1", "slug": "beta-first"}, {"id": "E2", "slug": "beta-second"}])
    _fetch(repo, ["design/beta/beta-first"])

    epic = _epic(_entity(repo), "beta/E1")

    assert epic["state"] == "merged by pull request", epic
    assert epic["board_state"] == "done", epic
    assert epic["evidence"] == "merged pull request", epic


def test_a_matched_epic_does_not_claim_that_its_slices_merged(tmp_path):
    repo = _degraded_repo(tmp_path)
    _goal(repo, "beta", [{"id": "E1", "slug": "beta-first"}, {"id": "E2", "slug": "beta-second"}])
    _fetch(repo, ["design/beta/beta-first"])

    entity = _entity(repo)

    assert [_slice(entity, i)["state"] for i in ("beta/11", "beta/12")] == ["unknown", "unknown"]
    assert entity["totals"]["slices"]["merged"] == 0


def test_an_epic_that_no_merged_pull_request_matches_does_not_read_merged_by_pull_request(tmp_path):
    repo = _degraded_repo(tmp_path)
    _goal(repo, "beta", [{"id": "E1", "slug": "beta-first"}, {"id": "E2", "slug": "beta-second"}])
    _fetch(repo, ["design/beta/beta-first"])

    entity = _entity(repo)

    assert _epic(entity, "beta/E2")["state"] == "unknown"
    assert _epic(entity, "alpha/E1")["state"] == "unknown"


def test_a_goal_json_epic_branch_matches_in_the_degraded_report(tmp_path):
    repo = _degraded_repo(tmp_path)
    _goal(repo, "beta", [{"id": "E1", "slug": "beta-first", "branch": "feature/beta-goal"}, {"id": "E2", "slug": "x"}])
    _fetch(repo, ["feature/beta-goal"])

    assert _epic(_entity(repo), "beta/E1")["state"] == "merged by pull request"


# ---- the "table says" column ----


def _table_rows(text: str) -> list[list[str]]:
    rows = []
    for line in text.splitlines():
        if line.startswith("|"):
            rows.append([cell.strip() for cell in line.strip().strip("|").split("|")])
    return rows


def test_the_text_report_shows_the_state_cell_word_of_each_unknown_slice_under_table_says(tmp_path):
    repo = _degraded_repo(tmp_path)

    rows = _table_rows(_text(repo))

    heads = [r for r in rows if any(cell.lower() == "table says" for cell in r)]
    assert heads, "no table has a column headed 'table says'"
    column = next(i for i, cell in enumerate(heads[0]) if cell.lower() == "table says")
    by_id = {next((c for c in r if re.fullmatch(r"[a-z]+/\d+", c)), ""): r for r in rows}
    assert by_id["alpha/3"][column] == "done", by_id["alpha/3"]
    assert by_id["alpha/1"][column] == "pending", by_id["alpha/1"]
    assert by_id["beta/11"][column] == "pending", by_id["beta/11"]


def test_the_table_says_column_changes_no_count(tmp_path):
    repo = _degraded_repo(tmp_path)
    before = _entity(repo)

    for path in (repo / "docs" / "plans").glob("*/04-slices.md"):
        path.write_text(path.read_text(encoding="utf-8").replace("| done |", "| pending |"), encoding="utf-8")
    after = _entity(repo)

    assert before["totals"] == after["totals"]
    assert [r["state"] for r in before["slices"]] == [r["state"] for r in after["slices"]]


def test_a_slice_that_the_branch_names_has_no_table_says_cell_for_an_unknown_reading(tmp_path):
    repo = _degraded_repo(tmp_path)
    _integrate(repo, 3)  # alpha/3 holds the State cell word done

    rows = _table_rows(_text(repo))

    heads = [r for r in rows if any(cell.lower() == "table says" for cell in r)]
    assert heads, "no table has a column headed 'table says'"
    listed = [r for r in rows if "alpha/3" in r and r is not heads[0]]
    assert not listed, f"an integrated slice sits in the table of unknown slices: {listed}"


@pytest.mark.parametrize("flag", [[], ["--json"]])
def test_the_report_writes_nothing_in_the_degraded_case(tmp_path, flag):
    repo = _degraded_repo(tmp_path)
    before = gitsup.git(repo, "status", "--porcelain")

    result = corpus.run_report(repo, PORTFOLIO, *flag)

    assert result.returncode == 0, result.stderr
    assert gitsup.git(repo, "status", "--porcelain") == before
