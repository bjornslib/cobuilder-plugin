"""Review repair R8: the epic that a `counts_as` member delivers reads the word of the fold on its own epic page.

The fold skips the epic that a member delivers for another member, and it counts the epics of the delivering
member. `apply_portfolio_epic_states` wrote only the counted epic ids into `joins.epic_status`, so the page of
the owning epic kept an older word. The decision: `joins.epic_status[<owning epic id>]` holds the word that the
fold gives to the epic of the delivering member. The fixture makes `gamma` deliver `beta/E1`. The member gamma
holds one epic, `gamma/E1`, so the reading is the word of that epic.
"""
from __future__ import annotations

import pytest

import _portfolio_index_support as support
from _portfolio_corpus import PORTFOLIO

OWNING = "beta/E1"
DELIVERING = "gamma/E1"


def _index(tmp_path, monkeypatch, unreadable: bool = False) -> dict:
    repo = support.make_index_repo(tmp_path)
    support.edit_portfolio(repo, lambda data: [m.update(counts_as=OWNING) for m in data["members"] if m["program"] == "gamma"])
    if unreadable:
        support.make_tracker_unreadable(repo, tmp_path)
    index, failures = support.build(repo, monkeypatch)
    assert failures == [], failures
    return index


def _epics(index: dict) -> dict[str, dict]:
    return {row["id"]: row for row in support.portfolios_of(index)[PORTFOLIO]["epics"]}


def test_the_fixture_counts_the_delivering_epic_and_skips_the_owning_epic(tmp_path, monkeypatch) -> None:
    epics = _epics(_index(tmp_path, monkeypatch))
    assert DELIVERING in epics and OWNING not in epics, sorted(epics)


def test_the_owning_epic_reads_the_word_of_the_delivering_epic_in_the_join(tmp_path, monkeypatch) -> None:
    index = _index(tmp_path, monkeypatch)
    word = _epics(index)[DELIVERING]["state"]
    assert word == "planned", "the fixture reads planned for gamma/E1"
    assert index["joins"]["epic_status"].get(OWNING) == word, f"epic_status of {OWNING}: {index['joins']['epic_status'].get(OWNING)}"


def test_the_owning_epic_reads_the_degraded_word_of_the_delivering_epic(tmp_path, monkeypatch) -> None:
    index = _index(tmp_path, monkeypatch, unreadable=True)
    word = _epics(index)[DELIVERING]["state"]
    assert word == "unknown", "an unreadable tracker gives gamma/E1 no evidence"
    assert index["joins"]["epic_status"].get(OWNING) == word, f"epic_status of {OWNING}: {index['joins']['epic_status'].get(OWNING)}"


@pytest.mark.parametrize("epic", ["beta/E2", "gamma/E1", "alpha/E1"])
def test_each_counted_epic_keeps_its_own_word_in_the_join(tmp_path, monkeypatch, epic) -> None:
    index = _index(tmp_path, monkeypatch)
    assert index["joins"]["epic_status"][epic] == _epics(index)[epic]["state"]


def test_an_epic_outside_every_portfolio_keeps_its_word(tmp_path, monkeypatch) -> None:
    held = _index(tmp_path, monkeypatch)["joins"]["epic_status"]
    assert held["outside/E1"] == "completed", "outside/E1 is closed in the tracker and in no portfolio"
