"""Review repair R1: an invalid portfolio file gives an entity that holds each key, with empty values.

The viewer reads `members`, `drift`, `warnings`, and `unmatched_pull_requests` of every portfolio on every page.
An entity with only `id`, `name`, `status`, and `reason` stopped each page. The fold now writes empty defaults.
The golden file `invalidEntity.json` is the entity that the viewer test `InvalidEntity.test.tsx` loads.

Readings that this file pins where the spec is silent:
- `title` is the folder name, `outcome` is the empty text, and `evidence` holds the contract shape with
  `tracker: "none"` and two null values. The viewer type `PortfolioEvidence` is not null, so `null` is not used.
"""
from __future__ import annotations

import json

import pytest

import _portfolio_index_support as support
from _portfolio_corpus import PORTFOLIO
from _tracker_port_support import REPO_ROOT

GOLDEN = REPO_ROOT / "plugins" / "artifact" / "viewer" / "src" / "data" / "testSupport" / "portfolio" / "invalidEntity.json"
FOLDER = "legacy-sn"
WRONG_NAME = json.dumps({"name": "other-name", "title": "Legacy", "outcome": "x", "members": []})
NO_MEMBERS = json.dumps({"name": FOLDER, "title": "Legacy", "outcome": "x"})
NOT_JSON = "{ this is not json"
EMPTY_KEYS = ("members", "slices", "epics", "drift", "unmatched_pull_requests", "warnings")
NULL_KEYS = ("totals", "score", "hours")


def _entity(tmp_path, monkeypatch, text: str = WRONG_NAME) -> dict:
    repo = support.make_index_repo(tmp_path)
    support.write_portfolio(repo, FOLDER, text)
    index, failures = support.build(repo, monkeypatch)
    assert failures == [], failures
    return support.portfolios_of(index)[FOLDER]


def test_the_invalid_entity_equals_the_golden_file_of_the_viewer(tmp_path, monkeypatch) -> None:
    assert GOLDEN.is_file(), f"the golden file {GOLDEN} exists"
    assert _entity(tmp_path, monkeypatch) == json.loads(GOLDEN.read_text(encoding="utf-8"))


@pytest.mark.parametrize("text", [WRONG_NAME, NO_MEMBERS, NOT_JSON], ids=["wrong name", "no members", "not json"])
def test_an_invalid_entity_holds_an_empty_list_for_each_list_key(tmp_path, monkeypatch, text) -> None:
    entity = _entity(tmp_path, monkeypatch, text)
    assert entity["status"] == "invalid"
    assert {key: entity.get(key) for key in EMPTY_KEYS} == {key: [] for key in EMPTY_KEYS}, entity


@pytest.mark.parametrize("text", [WRONG_NAME, NO_MEMBERS, NOT_JSON], ids=["wrong name", "no members", "not json"])
def test_an_invalid_entity_holds_no_total_score_or_hours(tmp_path, monkeypatch, text) -> None:
    entity = _entity(tmp_path, monkeypatch, text)
    for key in NULL_KEYS:
        assert key in entity and entity[key] is None, f"{key} is {entity.get(key, 'missing')}"


@pytest.mark.parametrize("text", [WRONG_NAME, NO_MEMBERS, NOT_JSON], ids=["wrong name", "no members", "not json"])
def test_an_invalid_entity_takes_the_folder_name_as_its_title_and_an_empty_outcome(tmp_path, monkeypatch, text) -> None:
    entity = _entity(tmp_path, monkeypatch, text)
    assert entity["title"] == FOLDER
    assert entity["outcome"] == ""


@pytest.mark.parametrize("text", [WRONG_NAME, NO_MEMBERS, NOT_JSON], ids=["wrong name", "no members", "not json"])
def test_an_invalid_entity_holds_the_evidence_shape_of_the_contract(tmp_path, monkeypatch, text) -> None:
    entity = _entity(tmp_path, monkeypatch, text)
    assert entity.get("evidence") == {"tracker": "none", "reason": None, "merged_pull_requests": None}


def test_the_valid_portfolio_beside_an_invalid_one_keeps_every_key(tmp_path, monkeypatch) -> None:
    repo = support.make_index_repo(tmp_path)
    support.write_portfolio(repo, FOLDER, WRONG_NAME)
    index, _ = support.build(repo, monkeypatch)
    valid = support.portfolios_of(index)[PORTFOLIO]
    invalid = support.portfolios_of(index)[FOLDER]
    assert valid["status"] == "ok"
    assert set(valid) <= set(invalid), f"the invalid entity lacks {sorted(set(valid) - set(invalid))}"
    assert invalid["reason"], "the invalid entity keeps its reason"
