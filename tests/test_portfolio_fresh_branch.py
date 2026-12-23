"""Review repair R4: a fresh slice branch is not integration evidence.

`git for-each-ref --merged <branch>` lists a branch that an engineer cut from the tip of the integration
branch and has not committed to. The branch tip is a commit of the integration branch, so git calls it merged.
Such a branch holds no work, so it must not read integrated, and it must not give a "close this slice" drift
line. A branch whose tip sits on `git rev-list --first-parent <integration branch>` is a fresh branch.
A slice branch that a merge commit joined has its tip on the second parent, so it stays evidence.
The fixture is the repo of `_portfolio_corpus.py`, as `test_portfolio_integration_evidence.py` sets it up.
"""
from __future__ import annotations

import json

import _portfolio_corpus as corpus
import _portfolio_git_support as gitsup
from _portfolio_corpus import PORTFOLIO

EVIDENCE_FILE = ".cobuilder/merged-pull-requests.json"


def _repo(tmp_path):
    repo = corpus.make_portfolio_repo(tmp_path)
    path = repo / "docs" / "architecture" / "portfolios" / PORTFOLIO / "portfolio.json"
    data = json.loads(path.read_text(encoding="utf-8"))
    data["integration_branch"] = gitsup.INTEGRATION
    patterns = {"alpha": "claude/sn-w3-n{n}", "beta": "claude/sn-w4-n{n}"}
    for member in data["members"]:
        if member["program"] in patterns:
            member["slice_branch"] = patterns[member["program"]]
    path.write_text(json.dumps(data, indent=2), encoding="utf-8")
    gitsup.git(repo, "add", ".")
    gitsup.git(repo, "commit", "-q", "-m", "portfolio file names the integration branch")
    gitsup.start_integration(repo)
    return repo


def _refs(repo) -> list[str]:
    result = corpus.run_report(repo, "integration")
    assert result.returncode == 0, f"integration exit {result.returncode}: {result.stderr}{result.stdout}"
    return json.loads((repo / EVIDENCE_FILE).read_text(encoding="utf-8"))["integration"]["merged_refs"]


def _entity(repo) -> dict:
    result = corpus.run_report(repo, PORTFOLIO, "--json")
    assert result.returncode == 0, f"--json exit {result.returncode}: {result.stderr}{result.stdout}"
    return json.loads(result.stdout)


def _row(entity: dict, slice_id: str) -> dict:
    return next(row for row in entity["slices"] if row["id"] == slice_id)


def test_a_fresh_branch_is_not_in_the_merged_refs(tmp_path):
    repo = _repo(tmp_path)
    gitsup.git(repo, "branch", "claude/sn-w3-n3", gitsup.INTEGRATION)
    assert "claude/sn-w3-n3" not in _refs(repo)


def test_a_fresh_branch_stays_out_when_the_integration_branch_moves_on(tmp_path):
    repo = _repo(tmp_path)
    gitsup.git(repo, "branch", "claude/sn-w3-n3", gitsup.INTEGRATION)
    gitsup.merge_branch(repo, "claude/sn-w3-n1", "Merge claude/sn-w3-n1")
    gitsup.merge_branch(repo, "claude/sn-w4-n11", "Merge claude/sn-w4-n11")
    refs = _refs(repo)
    assert "claude/sn-w3-n3" not in refs, refs
    assert {"claude/sn-w3-n1", "claude/sn-w4-n11"} <= set(refs), "a branch that a merge joined stays in the list"


def test_a_remote_ref_of_a_fresh_branch_is_not_in_the_merged_refs(tmp_path):
    repo = _repo(tmp_path)
    gitsup.git(repo, "branch", "claude/sn-w3-n3", gitsup.INTEGRATION)
    gitsup.add_remote_ref(repo, "claude/sn-w3-n3")
    assert "origin/claude/sn-w3-n3" not in _refs(repo)


def test_a_merged_slice_branch_stays_in_the_merged_refs_beside_a_fresh_one(tmp_path):
    repo = _repo(tmp_path)
    gitsup.merge_branch(repo, "claude/sn-w3-n1", "Merge claude/sn-w3-n1")
    gitsup.git(repo, "branch", "claude/sn-w4-n13", gitsup.INTEGRATION)
    refs = _refs(repo)
    assert "claude/sn-w3-n1" in refs
    assert "claude/sn-w4-n13" not in refs


def test_a_fresh_branch_leaves_a_closed_slice_validated(tmp_path):
    repo = _repo(tmp_path)
    gitsup.git(repo, "branch", "claude/sn-w3-n1", gitsup.INTEGRATION)
    _refs(repo)
    row = _row(_entity(repo), "alpha/1")
    assert row["state"] == "validated", f"alpha/1 is closed in the tracker, and its branch holds no work: {row}"
    assert row["evidence"] != "integration branch"


def test_a_fresh_branch_gives_no_drift_line_that_says_close_the_slice(tmp_path):
    repo = _repo(tmp_path)
    gitsup.git(repo, "branch", "claude/sn-w4-n13", gitsup.INTEGRATION)
    gitsup.git(repo, "branch", "claude/sn-w3-n2", gitsup.INTEGRATION)
    _refs(repo)
    lines = [
        line
        for line in _entity(repo)["drift"]
        if line["id"] in ("beta/13", "alpha/2") and line["derived"] == "integrated"
    ]
    assert lines == [], f"a fresh branch gives branch-evidence drift lines: {lines}"


def test_a_fresh_branch_adds_nothing_to_the_matched_count_of_the_integration_line(tmp_path):
    repo = _repo(tmp_path)
    gitsup.merge_branch(repo, "claude/sn-w3-n1", "Merge claude/sn-w3-n1")
    gitsup.git(repo, "branch", "claude/sn-w4-n13", gitsup.INTEGRATION)
    _refs(repo)
    line = _entity(repo)["evidence"]["integration"]
    assert (line["merge_commits"], line["matched_slices"]) == (1, 1), line


def test_a_slice_branch_that_a_merge_joined_after_a_fresh_start_gives_the_drift_line(tmp_path):
    repo = _repo(tmp_path)
    gitsup.git(repo, "branch", "claude/sn-w4-n13", gitsup.INTEGRATION)
    gitsup.git(repo, "branch", "-D", "claude/sn-w4-n13")
    gitsup.merge_branch(repo, "claude/sn-w4-n13", "Merge claude/sn-w4-n13")
    _refs(repo)
    assert _row(_entity(repo), "beta/13")["state"] == "planned", "an open tracker slice keeps its state"
    assert [line["id"] for line in _entity(repo)["drift"] if line["derived"] == "integrated"] == ["beta/13"]
