"""Review repair R14: a member that has left gives no "unknown member" warning.

A left member counts for nothing and the page lists it under Left. A member that left because its design
and its plan folder are gone is no cause for a warning. A member that stays and that no record holds still warns.
"""
from __future__ import annotations

import copy
import json

import _portfolio_corpus as corpus
from _portfolio_corpus import PORTFOLIO, PORTFOLIO_FILE

GHOST = "ghost-left"
LEFT = {"date": "2026-12-01", "reason": "Cut from the build"}


def _run(tmp_path, member: dict):
    repo = corpus.make_portfolio_repo(tmp_path)
    data = copy.deepcopy(PORTFOLIO_FILE)
    data["members"].append(member)
    path = repo / "docs" / "architecture" / "portfolios" / PORTFOLIO / "portfolio.json"
    path.write_text(json.dumps(data, indent=2), encoding="utf-8")
    return json.loads(corpus.run_report(repo, PORTFOLIO, "--json").stdout), corpus.run_report(repo, PORTFOLIO)


def test_a_left_member_with_no_design_and_no_plan_gives_no_warning_in_the_entity(tmp_path):
    entity, _ = _run(tmp_path, {"program": GHOST, "left": LEFT})
    assert [line for line in entity["warnings"] if GHOST in line] == []


def test_a_left_member_with_no_design_and_no_plan_gives_no_warning_in_the_text_report(tmp_path):
    _, text = _run(tmp_path, {"program": GHOST, "left": LEFT})
    assert text.returncode == 0, text.stderr
    assert [line for line in (text.stdout + text.stderr).splitlines() if "warning" in line.lower() and GHOST in line] == []


def test_a_left_member_with_no_design_and_no_plan_still_shows_under_left(tmp_path):
    entity, text = _run(tmp_path, {"program": GHOST, "left": LEFT})
    row = next(m for m in entity["members"] if m["program"] == GHOST)
    assert row["left"] == LEFT
    assert GHOST in text.stdout


def test_a_member_that_stays_and_no_record_holds_still_warns(tmp_path):
    entity, _ = _run(tmp_path, {"program": GHOST})
    assert [line for line in entity["warnings"] if GHOST in line], entity["warnings"]
