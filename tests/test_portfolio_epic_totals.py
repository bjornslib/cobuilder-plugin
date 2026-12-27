"""Review repair R2: an epic that reads `merged by pull request` is in the epic counts and in the epic total.

With an unreadable tracker and a merged pull request that matches an epic, the epic reads
`merged by pull request`. The counts of the epic totals ran only over the seven slice states, so that epic
was in no count and not in the total. The word is the eighth key of `totals.epics`. The slice totals keep
seven states, because no slice reads this word.
"""
from __future__ import annotations

import _portfolio_index_support as support
from _portfolio_corpus import PORTFOLIO, SLICE_STATES

WORD = "merged by pull request"


def _entity(tmp_path, monkeypatch) -> dict:
    repo = support.make_index_repo(tmp_path)
    support.make_tracker_unreadable(repo, tmp_path)
    support.add_merged_pull_request(repo)
    index, failures = support.build(repo, monkeypatch)
    assert failures == [], failures
    return support.portfolios_of(index)[PORTFOLIO]


def test_the_fixture_holds_one_epic_that_reads_merged_by_pull_request(tmp_path, monkeypatch) -> None:
    entity = _entity(tmp_path, monkeypatch)
    assert [row["id"] for row in entity["epics"] if row["state"] == WORD] == ["beta/E1"]


def test_the_epic_counts_hold_the_epic_that_reads_merged_by_pull_request(tmp_path, monkeypatch) -> None:
    epics = _entity(tmp_path, monkeypatch)["totals"]["epics"]
    assert epics.get(WORD) == 1, f"totals.epics: {epics}"


def test_the_epic_total_holds_the_epic_that_reads_merged_by_pull_request(tmp_path, monkeypatch) -> None:
    entity = _entity(tmp_path, monkeypatch)
    counted = [row for row in entity["epics"] if row["state"] != "cut"]
    assert entity["totals"]["epics"]["total"] == len(counted), f"totals.epics: {entity['totals']['epics']}"


def test_the_epic_counts_agree_with_the_epic_rows_for_each_of_the_eight_words(tmp_path, monkeypatch) -> None:
    entity = _entity(tmp_path, monkeypatch)
    for state in (*SLICE_STATES, WORD):
        in_rows = sum(1 for row in entity["epics"] if row["state"] == state)
        assert entity["totals"]["epics"].get(state) == in_rows, state


def test_the_slice_totals_keep_the_seven_states(tmp_path, monkeypatch) -> None:
    slices = _entity(tmp_path, monkeypatch)["totals"]["slices"]
    assert set(slices) == {*SLICE_STATES, "total"}, sorted(slices)


def test_the_epic_row_of_the_merged_epic_keeps_the_seven_slice_counts(tmp_path, monkeypatch) -> None:
    row = next(r for r in _entity(tmp_path, monkeypatch)["epics"] if r["id"] == "beta/E1")
    assert set(row["slices"]) == set(SLICE_STATES)
