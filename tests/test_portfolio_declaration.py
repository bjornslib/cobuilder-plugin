"""Slice 5: an invalid portfolio file exits 4 with its reason.

Four errors make a file invalid: a bad shape, a name that differs from the folder, a program in
two portfolios, and a counts_as that names no epic of a member. Each test runs the report as a
process, as a session does. An unknown member gives a warning and counts nothing.
"""
from __future__ import annotations

import copy
import json
import re
import sys

import pytest

import _portfolio_corpus as corpus
from _portfolio_corpus import PORTFOLIO, PORTFOLIO_FILE, REPO_ROOT

EXIT_INVALID = 4
SECOND = "second-pov"
GHOST = "ghost-program"


def _portfolio_path(repo, folder: str = PORTFOLIO):
    return repo / "docs" / "architecture" / "portfolios" / folder / "portfolio.json"


def _write_file(repo, data, folder: str = PORTFOLIO) -> None:
    path = _portfolio_path(repo, folder)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(data if isinstance(data, str) else json.dumps(data, indent=2), encoding="utf-8")


def _edited(**changes) -> dict:
    data = copy.deepcopy(PORTFOLIO_FILE)
    data.update(changes)
    return data


def _members_with(**by_program) -> list[dict]:
    members = copy.deepcopy(PORTFOLIO_FILE["members"])
    for member in members:
        member.update(by_program.get(member["program"], {}))
    return members


def _assert_invalid(result, *needles: str) -> None:
    assert result.returncode == EXIT_INVALID, f"exit {result.returncode}: {result.stderr}{result.stdout}"
    for needle in needles:
        assert needle in result.stderr, f"stderr lacks {needle!r}:\n{result.stderr}"
    assert "Traceback" not in result.stderr, result.stderr
    assert not re.search(r"\d+ of \d+ slices", result.stdout), f"a report printed:\n{result.stdout}"


# ---- one: a bad shape ----


@pytest.mark.parametrize(
    ("change", "key"),
    [
        ({"members": "alpha"}, "members"),
        ({"members": {"program": "alpha"}}, "members"),
        ({"outcome": None}, "outcome"),
        ({"title": 7}, "title"),
        ({"members": [{"program": "alpha"}, {"counts_as": "alpha/E2"}]}, "program"),
        ({"members": [{"program": "alpha", "left": {"date": "2026-11-30"}}]}, "reason"),
    ],
)
def test_bad_shape_exits_4_and_names_the_problem(tmp_path, change, key):
    repo = corpus.make_portfolio_repo(tmp_path)
    _write_file(repo, _edited(**change))
    _assert_invalid(corpus.run_report(repo, PORTFOLIO), key)


def test_a_file_that_is_not_json_exits_4_with_a_reason(tmp_path):
    repo = corpus.make_portfolio_repo(tmp_path)
    _write_file(repo, '{"name": "demo-pov", "members": [')
    result = corpus.run_report(repo, PORTFOLIO)
    _assert_invalid(result)
    assert result.stderr.strip(), "no reason on stderr"


def test_a_file_that_holds_a_list_exits_4_with_a_reason(tmp_path):
    repo = corpus.make_portfolio_repo(tmp_path)
    _write_file(repo, "[]")
    result = corpus.run_report(repo, PORTFOLIO)
    _assert_invalid(result)
    assert result.stderr.strip(), "no reason on stderr"


# ---- two: a name that differs from the folder ----


def test_name_that_differs_from_the_folder_exits_4_and_names_both(tmp_path):
    repo = corpus.make_portfolio_repo(tmp_path)
    _write_file(repo, _edited(name="other-name"))
    _assert_invalid(corpus.run_report(repo, PORTFOLIO), PORTFOLIO, "other-name")


def test_name_that_differs_also_exits_4_for_the_json_output(tmp_path):
    repo = corpus.make_portfolio_repo(tmp_path)
    _write_file(repo, _edited(name="other-name"))
    result = corpus.run_report(repo, PORTFOLIO, "--json")
    assert result.returncode == EXIT_INVALID, f"exit {result.returncode}: {result.stderr}{result.stdout}"
    assert "other-name" in result.stderr


# ---- three: a program in two portfolios ----


def _second_portfolio(repo, program: str = "alpha") -> None:
    _write_file(
        repo,
        {"name": SECOND, "title": "Second", "outcome": "Any outcome", "members": [{"program": program}]},
        SECOND,
    )


def test_program_in_two_portfolios_makes_the_first_invalid(tmp_path):
    repo = corpus.make_portfolio_repo(tmp_path)
    _second_portfolio(repo)
    _assert_invalid(corpus.run_report(repo, PORTFOLIO), "alpha", SECOND)


def test_program_in_two_portfolios_makes_the_second_invalid(tmp_path):
    repo = corpus.make_portfolio_repo(tmp_path)
    _second_portfolio(repo)
    _assert_invalid(corpus.run_report(repo, SECOND), "alpha", PORTFOLIO)


def test_two_portfolios_with_no_shared_program_both_report(tmp_path):
    repo = corpus.make_portfolio_repo(tmp_path)
    _second_portfolio(repo, GHOST)
    assert corpus.run_report(repo, PORTFOLIO).returncode == 0
    assert corpus.run_report(repo, SECOND).returncode == 0


# ---- four: a counts_as that names no epic ----


@pytest.mark.parametrize("target", ["alpha/E9", "nosuch/E1", "alpha/E", "E2"])
def test_counts_as_that_names_no_epic_exits_4_and_names_it(tmp_path, target):
    repo = corpus.make_portfolio_repo(tmp_path)
    _write_file(repo, _edited(members=_members_with(gamma={"counts_as": target})))
    _assert_invalid(corpus.run_report(repo, PORTFOLIO), target)


def test_counts_as_that_names_an_epic_of_a_member_stays_valid(tmp_path):
    repo = corpus.make_portfolio_repo(tmp_path)
    result = corpus.run_report(repo, PORTFOLIO)
    assert result.returncode == 0, result.stderr


# ---- the reader returns a reason and raises nothing ----


def _read_files(repo):
    sys.path.insert(0, str(REPO_ROOT / "shared"))
    try:
        import portfolio

        return portfolio.read_portfolio_files(repo)
    finally:
        sys.path.remove(str(REPO_ROOT / "shared"))


def test_reader_gives_a_reason_for_a_bad_shape_and_raises_nothing(tmp_path):
    repo = corpus.make_portfolio_repo(tmp_path)
    _write_file(repo, _edited(members="alpha"))
    found = _read_files(repo)
    assert [f.folder for f in found] == [PORTFOLIO]
    assert found[0].portfolio is None
    assert found[0].reason and "members" in found[0].reason


def test_reader_gives_a_reason_for_a_file_that_is_not_json_and_raises_nothing(tmp_path):
    repo = corpus.make_portfolio_repo(tmp_path)
    _write_file(repo, "{not json")
    found = _read_files(repo)
    assert found[0].portfolio is None
    assert found[0].reason


def test_reader_gives_a_reason_for_a_name_that_differs_from_the_folder(tmp_path):
    repo = corpus.make_portfolio_repo(tmp_path)
    _write_file(repo, _edited(name="other-name"))
    found = _read_files(repo)
    assert found[0].portfolio is None, "a name that differs from the folder parsed as valid"
    assert found[0].reason and "other-name" in found[0].reason and PORTFOLIO in found[0].reason


def test_reader_gives_no_reason_for_a_valid_file(tmp_path):
    repo = corpus.make_portfolio_repo(tmp_path)
    found = _read_files(repo)
    assert found[0].reason is None
    assert found[0].portfolio is not None and found[0].portfolio.name == PORTFOLIO


# ---- an unknown member: a warning and no count ----


@pytest.fixture(scope="module")
def baseline(tmp_path_factory):
    repo = corpus.make_portfolio_repo(tmp_path_factory.mktemp("baseline"))
    result = corpus.run_report(repo, PORTFOLIO, "--json")
    assert result.returncode == 0, result.stderr
    return json.loads(result.stdout)


@pytest.fixture(scope="module")
def with_ghost(tmp_path_factory):
    repo = corpus.make_portfolio_repo(tmp_path_factory.mktemp("ghost"))
    data = _edited(members=[*PORTFOLIO_FILE["members"], {"program": GHOST}])
    _write_file(repo, data)
    return {
        "text": corpus.run_report(repo, PORTFOLIO),
        "json": corpus.run_report(repo, PORTFOLIO, "--json"),
    }


def test_unknown_member_still_exits_0(with_ghost):
    assert with_ghost["text"].returncode == 0, with_ghost["text"].stderr
    assert with_ghost["json"].returncode == 0, with_ghost["json"].stderr


def test_unknown_member_prints_a_warning_that_names_it(with_ghost):
    shown = with_ghost["text"].stdout + with_ghost["text"].stderr
    lines = [line for line in shown.splitlines() if GHOST in line]
    assert lines, f"no line names {GHOST}:\n{shown}"
    assert any("warning" in line.lower() or "unknown" in line.lower() for line in lines), lines


def test_unknown_member_warning_sits_in_the_entity_warnings(with_ghost):
    entity = json.loads(with_ghost["json"].stdout)
    warnings = entity.get("warnings") or []
    assert any(GHOST in warning for warning in warnings), f"warnings: {warnings}"


def test_unknown_member_counts_nothing(with_ghost, baseline):
    entity = json.loads(with_ghost["json"].stdout)
    assert entity["status"] == "ok"
    assert entity["totals"] == baseline["totals"]
    assert entity["slices"] == baseline["slices"]
    assert entity["epics"] == baseline["epics"]
    rows = [m for m in entity["members"] if m["program"] == GHOST]
    for row in rows:
        assert not any(row["slices"].values()), row


def test_a_report_with_no_unknown_member_prints_no_warning(baseline):
    assert not baseline.get("warnings"), baseline.get("warnings")
