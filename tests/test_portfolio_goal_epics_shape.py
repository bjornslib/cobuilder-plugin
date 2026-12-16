"""Review repair R13: a `goal.json` with an `epics` value that is not a list gives a warning and stops nothing.

`goal_epic_maps` raised a TypeError on `"epics": 5`, so the report and the index build stopped. A goal.json that a
person wrote by hand can hold any value. The fold now ignores the epics of that goal.json, adds one warning that
names the program and the key `epics`, and counts the rest of the portfolio as before.
"""
from __future__ import annotations

import json

import pytest

import _portfolio_corpus as corpus
import _portfolio_index_support as support
from _portfolio_corpus import PORTFOLIO

BAD_VALUES = [5, True, "E1", {"id": "E1"}]
IDS = ["number", "boolean", "text", "object"]


def _write_goal(repo, epics) -> None:
    folder = repo / "docs" / "architecture" / "designs" / "alpha"
    folder.mkdir(parents=True, exist_ok=True)
    (folder / "goal.json").write_text(
        json.dumps({"name": "alpha", "title": "Alpha", "outcome": "x", "stage": "approved", "epics": epics}), encoding="utf-8",
    )


@pytest.mark.parametrize("epics", BAD_VALUES, ids=IDS)
def test_the_report_runs_on_a_goal_with_epics_that_is_not_a_list(tmp_path, epics):
    repo = corpus.make_portfolio_repo(tmp_path)
    _write_goal(repo, epics)
    result = corpus.run_report(repo, PORTFOLIO, "--json")
    assert result.returncode == 0, f"exit {result.returncode}: {result.stderr[-600:]}"
    assert "Traceback" not in result.stderr, result.stderr[-600:]


@pytest.mark.parametrize("epics", BAD_VALUES, ids=IDS)
def test_the_entity_warns_once_and_names_the_program_and_the_key(tmp_path, epics):
    repo = corpus.make_portfolio_repo(tmp_path)
    _write_goal(repo, epics)
    result = corpus.run_report(repo, PORTFOLIO, "--json")
    assert result.returncode == 0, result.stderr[-600:]
    lines = [line for line in json.loads(result.stdout)["warnings"] if "alpha" in line and "epics" in line]
    assert len(lines) == 1, json.loads(result.stdout)["warnings"]


def test_the_counts_do_not_change_for_a_goal_with_epics_that_is_not_a_list(tmp_path):
    (tmp_path / "held").mkdir()
    (tmp_path / "bad").mkdir()
    held = corpus.make_portfolio_repo(tmp_path / "held")
    bad = corpus.make_portfolio_repo(tmp_path / "bad")
    _write_goal(bad, 5)
    first = json.loads(corpus.run_report(held, PORTFOLIO, "--json").stdout)
    second = json.loads(corpus.run_report(bad, PORTFOLIO, "--json").stdout)
    assert second["totals"] == first["totals"]
    assert [row["id"] for row in second["epics"]] == [row["id"] for row in first["epics"]]


def test_a_goal_with_a_list_of_epics_gives_no_warning(tmp_path):
    repo = corpus.make_portfolio_repo(tmp_path)
    _write_goal(repo, [{"id": "E1"}])
    result = corpus.run_report(repo, PORTFOLIO, "--json")
    assert result.returncode == 0, result.stderr[-600:]
    assert [line for line in json.loads(result.stdout)["warnings"] if "epics" in line] == []


def test_the_index_build_keeps_the_valid_portfolio_for_a_goal_with_epics_that_is_not_a_list(tmp_path, monkeypatch):
    repo = support.make_index_repo(tmp_path)
    _write_goal(repo, 5)
    index, failures = support.build(repo, monkeypatch)
    goal_failures = [
        line
        for line in failures
        if line.startswith("docs/architecture/designs/alpha/goal.json:") and "`epics` must be an array" in line
    ]
    assert goal_failures, failures
    assert failures == goal_failures, failures
    assert support.portfolios_of(index)[PORTFOLIO]["status"] == "ok"
