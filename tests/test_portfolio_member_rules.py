"""Review repair R3, R5, and R7: three rules of the members of one portfolio file.

R3: a program that one file lists twice counts twice, so the file is invalid (exit 4, with a reason).
R5: two counted members that hold a slice with the same number give a warning (ADR-0055 section 4).
R7: a `counts_as` that names an epic of the member itself counts nothing, so the file is invalid.

Readings that this file pins where the spec is silent:
- The reason of R3 and R7 names the program, or the epic. The wording of the rest is free.
- The clash warning names the number and the two slice ids. The ids differ, so the counts stay separate.
- A left member and a delivered epic hold no counted slice, so they give no clash warning.
"""
from __future__ import annotations

import copy
import json

import pytest

import _portfolio_corpus as corpus
import _portfolio_index_support as support
from _portfolio_corpus import PORTFOLIO, PORTFOLIO_FILE

EXIT_INVALID = 4


def _write(repo, data) -> None:
    path = repo / "docs" / "architecture" / "portfolios" / PORTFOLIO / "portfolio.json"
    path.write_text(json.dumps(data, indent=2), encoding="utf-8")


def _file_with(extra_members=(), **by_program) -> dict:
    data = copy.deepcopy(PORTFOLIO_FILE)
    for member in data["members"]:
        member.update(by_program.get(member["program"], {}))
    data["members"] = [*data["members"], *extra_members]
    return data


def _renumber(repo, program: str, epic: str, old: int, new: int) -> None:
    path = repo / "docs" / "plans" / program / "04-slices.md"
    text = path.read_text(encoding="utf-8")
    before = f"| {old} | `{program}/{epic}` |"
    assert before in text, f"the plan of {program} holds no row {before}"
    path.write_text(text.replace(before, f"| {new} | `{program}/{epic}` |"), encoding="utf-8")


def _json(repo) -> dict:
    result = corpus.run_report(repo, PORTFOLIO, "--json")
    assert result.returncode == 0, f"exit {result.returncode}: {result.stderr}{result.stdout}"
    return json.loads(result.stdout)


def _clash_lines(entity: dict, *ids: str) -> list[str]:
    return [line for line in entity["warnings"] if all(one in line for one in ids)]


# ---- R3: a program that one file lists twice ----


@pytest.mark.parametrize(
    "second",
    [{"program": "alpha"}, {"program": "alpha", "slice_branch": "claude/other-n{n}"}],
    ids=["same entry", "other branch pattern"],
)
def test_a_program_that_one_file_lists_twice_exits_4_and_names_the_program(tmp_path, second):
    repo = corpus.make_portfolio_repo(tmp_path)
    _write(repo, _file_with(extra_members=[second]))
    result = corpus.run_report(repo, PORTFOLIO)
    assert result.returncode == EXIT_INVALID, f"exit {result.returncode}: {result.stderr}{result.stdout}"
    assert "alpha" in result.stderr, result.stderr
    assert "Traceback" not in result.stderr, result.stderr


def test_a_program_that_one_file_lists_twice_makes_the_entity_invalid_in_the_index(tmp_path, monkeypatch):
    repo = support.make_index_repo(tmp_path)
    _write(repo, _file_with(extra_members=[{"program": "alpha"}]))
    index, failures = support.build(repo, monkeypatch)
    assert failures == [], failures
    entity = support.portfolios_of(index)[PORTFOLIO]
    assert entity["status"] == "invalid", f"status {entity['status']}, epics {len(entity.get('epics', []))}"
    assert "alpha" in entity["reason"]


def test_a_program_that_one_file_lists_twice_counts_no_slice_twice(tmp_path, monkeypatch):
    repo = support.make_index_repo(tmp_path)
    _write(repo, _file_with(extra_members=[{"program": "alpha"}]))
    index, _ = support.build(repo, monkeypatch)
    ids = [row["id"] for row in support.portfolios_of(index)[PORTFOLIO].get("slices", [])]
    assert len(ids) == len(set(ids)), f"a slice counts twice: {sorted(i for i in ids if ids.count(i) > 1)}"
    assert ids == [], "an invalid file counts nothing"


# ---- R7: a counts_as that names the epic of the member itself ----


@pytest.mark.parametrize(
    ("program", "target"), [("gamma", "gamma/E1"), ("alpha", "alpha/E1"), ("beta", "beta/E2")],
)
def test_counts_as_that_names_an_epic_of_the_member_itself_exits_4_and_names_it(tmp_path, program, target):
    repo = corpus.make_portfolio_repo(tmp_path)
    _write(repo, _file_with(**{program: {"counts_as": target}}))
    result = corpus.run_report(repo, PORTFOLIO)
    assert result.returncode == EXIT_INVALID, f"exit {result.returncode}: {result.stderr}{result.stdout}"
    assert target in result.stderr, result.stderr


def test_counts_as_that_names_an_epic_of_the_member_itself_makes_the_entity_invalid_in_the_index(tmp_path, monkeypatch):
    repo = support.make_index_repo(tmp_path)
    _write(repo, _file_with(gamma={"counts_as": "gamma/E1"}))
    index, _ = support.build(repo, monkeypatch)
    entity = support.portfolios_of(index)[PORTFOLIO]
    assert entity["status"] == "invalid", f"gamma/E1 counts as itself and nothing counts: {entity['status']}"
    assert "gamma/E1" in entity["reason"]


def test_counts_as_that_names_an_epic_of_another_member_stays_valid(tmp_path):
    repo = corpus.make_portfolio_repo(tmp_path)
    _write(repo, _file_with(gamma={"counts_as": "beta/E1"}))
    result = corpus.run_report(repo, PORTFOLIO)
    assert result.returncode == 0, f"exit {result.returncode}: {result.stderr}"


# ---- R5: two counted members hold a slice with the same number ----


def test_the_default_fixture_holds_no_clash_warning(tmp_path):
    repo = corpus.make_portfolio_repo(tmp_path)
    assert _json(repo)["warnings"] == []


def test_two_counted_members_with_one_slice_number_give_a_warning_that_names_both_slices(tmp_path):
    repo = corpus.make_portfolio_repo(tmp_path)
    _renumber(repo, "beta", "E1", 11, 1)
    entity = _json(repo)
    assert _clash_lines(entity, "alpha/1", "beta/1"), f"no warning names alpha/1 and beta/1: {entity['warnings']}"


def test_the_clash_warning_gives_one_line_for_one_number(tmp_path):
    repo = corpus.make_portfolio_repo(tmp_path)
    _renumber(repo, "beta", "E1", 11, 1)
    assert len(_clash_lines(_json(repo), "alpha/1", "beta/1")) == 1


def test_the_clash_warning_leaves_the_slices_separate_in_the_counts(tmp_path):
    repo = corpus.make_portfolio_repo(tmp_path)
    _renumber(repo, "beta", "E1", 11, 1)
    entity = _json(repo)
    ids = [row["id"] for row in entity["slices"]]
    assert "alpha/1" in ids and "beta/1" in ids
    assert len(ids) == len(set(ids))
    assert entity["totals"]["slices"]["total"] == 11, "the clash changes no count"


def test_the_text_report_prints_the_clash_warning(tmp_path):
    repo = corpus.make_portfolio_repo(tmp_path)
    _renumber(repo, "beta", "E1", 11, 1)
    result = corpus.run_report(repo, PORTFOLIO)
    assert result.returncode == 0, result.stderr
    lines = [line for line in result.stdout.splitlines() if "alpha/1" in line and "beta/1" in line]
    assert lines, f"the report names no clash:\n{result.stdout}"


def test_a_left_member_with_the_same_number_gives_no_clash_warning(tmp_path):
    repo = corpus.make_portfolio_repo(tmp_path)
    _renumber(repo, "delta", "E1", 31, 1)
    assert _clash_lines(_json(repo), "delta/1") == []


def test_a_slice_of_a_delivered_epic_with_the_same_number_gives_no_clash_warning(tmp_path):
    repo = corpus.make_portfolio_repo(tmp_path)
    _renumber(repo, "beta", "E2", 14, 4)
    assert _clash_lines(_json(repo), "alpha/4", "beta/4") == [], "alpha/E2 is delivered by gamma and counts nothing"
