"""Slice 11 of portfolio-status/E2: the epic state words that the index emits, and the viewer test that reads them.

The list of the eight epic state words sits in `contracts.md` (the seven slice states, and `merged by pull request`).
The tests below check that the list equals the literal, that the index emits only words of the list, that the
builds of this file together emit each word, and that the viewer test `programEpicStateWords.test.ts` names each word.
The viewer test and this file read one list, by hand. A change to one needs a change to both.

Run with: uv run pytest tests/test_portfolio_epic_state_words.py -q
"""
from __future__ import annotations

import re

import pytest

import _portfolio_corpus as corpus
import _portfolio_index_support as support
from _portfolio_corpus import PORTFOLIO
from _tracker_port_support import REPO_ROOT

CONTRACTS = REPO_ROOT / "docs" / "architecture" / "designs" / "portfolio-status" / "contracts.md"
VIEWER_TEST = REPO_ROOT / "plugins" / "artifact" / "viewer" / "src" / "shell" / "board" / "programEpicStateWords.test.ts"
WORDS = (
    "cut", "merged", "integrated", "validated", "in progress", "planned", "unknown", "merged by pull request",
)


def contract_words() -> list[str]:
    """The backticked words of the section "Seven slice states", and the degraded word."""
    text = CONTRACTS.read_text(encoding="utf-8")
    section = text.split("### Seven slice states", 1)[1].split("\n", 2)[2]
    first_paragraph = section.split("\n\n", 1)[0]
    return [*re.findall(r"`([^`]+)`", first_paragraph), "merged by pull request"]


def test_the_word_list_of_contracts_equals_the_list_of_this_file() -> None:
    assert sorted(contract_words()) == sorted(WORDS)


def test_the_slice_state_rule_holds_the_same_seven_states() -> None:
    import slice_state_rule

    assert sorted(slice_state_rule.SLICE_STATES) == sorted(WORDS[:-1])


def test_the_viewer_test_names_each_word_of_the_list() -> None:
    assert VIEWER_TEST.is_file(), f"{VIEWER_TEST} does not exist"
    text = VIEWER_TEST.read_text(encoding="utf-8")
    absent = [word for word in WORDS if f'"{word}"' not in text]
    assert absent == [], f"the viewer test names no word {absent}"


@pytest.fixture()
def emitted(tmp_path_factory, monkeypatch) -> dict[str, set[str]]:
    """The epic state words of four builds: a plain one, a merged one, an integrated one, and an unreadable tracker."""
    held: dict[str, set[str]] = {}
    builds = {
        "plain": lambda repo, tmp: None,
        "merged": lambda repo, tmp: support.add_merged_pull_request(repo),
        "integrated": lambda repo, tmp: support.add_integration(repo, ["claude/sn-w3-n11", "claude/sn-w3-n12"]),
        "unreadable": lambda repo, tmp: (support.make_tracker_unreadable(repo, tmp), support.add_merged_pull_request(repo)),
    }
    for name, prepare in builds.items():
        tmp = tmp_path_factory.mktemp(name)
        repo = support.make_index_repo(tmp)
        prepare(repo, tmp)
        index, _ = support.build(repo, monkeypatch)
        counted = {row["id"] for row in support.portfolios_of(index).get(PORTFOLIO, {}).get("epics", [])}
        held[name] = {word for key, word in index["joins"]["epic_status"].items() if key in counted}
    return held


def test_each_counted_epic_of_the_index_reads_a_word_of_the_list(emitted) -> None:
    every = set().union(*emitted.values())

    assert every, "no build gave a counted epic a word in joins.epic_status"
    assert every <= set(WORDS), sorted(every - set(WORDS))


def test_the_four_builds_emit_each_word_of_the_list(emitted) -> None:
    assert set().union(*emitted.values()) == set(WORDS)


def test_the_corpus_states_are_the_seven_slice_states() -> None:
    assert corpus.SLICE_STATES == tuple(WORDS[:-1])
