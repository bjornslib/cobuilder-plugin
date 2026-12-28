"""Review repair R6: an epic with no slice row reads from its own lifecycle and the pull request evidence.

ADR-0055 section 3: "An epic with no slice records reads from its own lifecycle and the pull request evidence.
It reads `unknown` when the files adapter is the only source of that lifecycle." The rule that reads an epic
from its slices gave `planned` for an epic with no slice, which claims a fact that no record holds.

Readings that this file pins where the spec is silent:
- A readable tracker that holds the epic as open reads `planned`, and as closed reads `validated`.
  A closed epic with a matched merged pull request reads `merged`.
- A readable tracker that holds no record of the epic reads `unknown`.
- A tracker that is `none` (the files adapter only) or `unreadable` reads `unknown`, unless a merged pull
  request matches. The matched epic reads `merged by pull request`, as the degraded rule says.
The fixture adds the epic `alpha/E4` to the plan of alpha, with a header row and no slice row.
"""
from __future__ import annotations

import json

import pytest

import _portfolio_corpus as corpus
import _portfolio_index_support as support
from _portfolio_corpus import PORTFOLIO

EPIC = "alpha/E4"
HEADER = "| | **`alpha/E4` — An epic with no slice** | | | | |\n"
BRANCH = "design/alpha/alpha-four"


def _repo(tmp_path, lifecycle: str | None = "open", adapter: str = "fake", merged: bool = False):
    """The corpus repo plus the epic `alpha/E4`. `lifecycle` None means the tracker holds no record of the epic."""
    repo = corpus.make_portfolio_repo(tmp_path)
    with (repo / "docs" / "plans" / "alpha" / "04-slices.md").open("a", encoding="utf-8") as plan:
        plan.write(HEADER)
    if lifecycle is not None:
        path = tmp_path / "corpus" / "epics.json"
        rows = json.loads(path.read_text(encoding="utf-8"))
        rows.append({
            "id": EPIC, "kind": "epic", "parent": "alpha", "blocked_by": [], "lifecycle": lifecycle,
            "assignee": None, "envelope": {}, "external_ref": None,
        })
        path.write_text(json.dumps(rows), encoding="utf-8")
    if adapter == "files":
        (repo / ".cobuilder" / "tracker.yaml").unlink()
    if adapter == "unreadable":
        support.make_tracker_unreadable(repo, tmp_path)
    if merged:
        goal = repo / "docs" / "architecture" / "designs" / "alpha"
        goal.mkdir(parents=True, exist_ok=True)
        (goal / "goal.json").write_text(
            json.dumps({"name": "alpha", "title": "Alpha", "outcome": "x", "stage": "approved",
                        "epics": [{"id": "E4", "slug": "alpha-four"}]}), encoding="utf-8",
        )
        support.add_merged_pull_request(repo, BRANCH)
    return repo


def _epic(repo) -> dict:
    result = corpus.run_report(repo, PORTFOLIO, "--json")
    assert result.returncode == 0, f"exit {result.returncode}: {result.stderr}{result.stdout}"
    return next(row for row in json.loads(result.stdout)["epics"] if row["id"] == EPIC)


def test_the_fixture_epic_has_no_slice_row(tmp_path):
    row = _epic(_repo(tmp_path))
    assert sum(row["slices"].values()) == 0, row


@pytest.mark.parametrize("adapter", ["files", "unreadable"])
def test_an_empty_epic_reads_unknown_when_no_tracker_gives_its_lifecycle(tmp_path, adapter):
    row = _epic(_repo(tmp_path, lifecycle=None, adapter=adapter))
    assert row["state"] == "unknown", row


def test_an_empty_epic_reads_unknown_when_the_readable_tracker_holds_no_record_of_it(tmp_path):
    row = _epic(_repo(tmp_path, lifecycle=None))
    assert row["state"] == "unknown", row


def test_an_empty_epic_that_the_tracker_holds_as_open_reads_planned(tmp_path):
    row = _epic(_repo(tmp_path, lifecycle="open"))
    assert row["state"] == "planned", row
    assert row["evidence"] == "tracker", row


def test_an_empty_epic_that_the_tracker_holds_as_closed_reads_validated(tmp_path):
    row = _epic(_repo(tmp_path, lifecycle="closed"))
    assert row["state"] == "validated", row


def test_an_empty_epic_that_the_tracker_closed_and_a_pull_request_matched_reads_merged(tmp_path):
    row = _epic(_repo(tmp_path, lifecycle="closed", merged=True))
    assert row["state"] == "merged", row


def test_an_empty_epic_with_an_unreadable_tracker_and_a_matched_pull_request_reads_merged_by_pull_request(tmp_path):
    row = _epic(_repo(tmp_path, lifecycle=None, adapter="unreadable", merged=True))
    assert row["state"] == "merged by pull request", row


def test_an_empty_epic_is_not_planned_in_the_epic_totals_of_a_build_with_no_tracker_record(tmp_path):
    repo = _repo(tmp_path, lifecycle=None)
    result = corpus.run_report(repo, PORTFOLIO, "--json")
    totals = json.loads(result.stdout)["totals"]["epics"]
    assert totals["planned"] == 2, f"the epic alpha/E4 adds no planned epic: {totals}"
    assert totals["unknown"] == 1, f"the epic alpha/E4 reads unknown: {totals}"
