"""The edge keys of the join: a jscpd path and a duplicated-code group (slice 1 of review-findings-feedback, epic E1).

Each case runs the real join CLI on a temporary git repo with real commits.
A missing CLI fails on the exit-code assertion.
"""
from __future__ import annotations

import hashlib

from _review_findings_support import (
    ALPHA,
    BETA,
    git,
    habit_issue,
    habit_record,
    head,
    load_record,
    make_repo,
    run_join,
    structure_record,
)

PLUGIN_DOC = "plugins/x/d.md"
DOC_TEXT = "# Title\n\nSome text.\n"
CLONE_ALPHA = "a = 1\nb = 2\nc = 3\nd = 4\n"
CLONE_BETA = "w = 0\na = 1\nb = 2\nc = 3\n"


def _sha12(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()[:12]


def _range_issue(path: str, start: int, end: int) -> dict:
    """One member of a duplicated-code group. jscpd names a range, with startLine and endLine."""
    details = {"file": path, "startLine": start, "endLine": end, "message": "duplicated block", "source": "jscpd"}
    return {"key": path, "details": details}


def _clone_habit(issues: list[dict], lines: int, tokens: int) -> dict:
    """A habit record with one duplicated-code group. Its details hold the lines and tokens of the clone."""
    habit = habit_record([])
    habit["findings"] = [{"smell": "duplicated-code", "details": {"lines": lines, "tokens": tokens},
                          "issues": issues}]
    return habit


def test_jscpd_path_resolves_under_plugins(tmp_path):
    root = make_repo(tmp_path, {PLUGIN_DOC: DOC_TEXT})
    habit = habit_record([("empty-block", [
        habit_issue("x/d.md:markdown", 1, "copied text"),
        habit_issue("nowhere/e.md:markdown", 1, "copied text"),
    ])])
    proc, out = run_join(root, habit, structure_record([]), tmp_path / "jscpd")
    assert proc.returncode == 0, proc.stderr
    rows = {f["raw"]["file"]: f for f in load_record(out)["findings"]}
    found = rows["x/d.md:markdown"]
    assert found["key"] == f"empty-block|{PLUGIN_DOC}|{_sha12('# Title')}", found["key"]
    assert found["file_sha"] == git(root, "rev-parse", f"{head(root)}:{PLUGIN_DOC}"), found["file_sha"]
    missing = rows["nowhere/e.md:markdown"]
    assert missing["file_sha"] is None, missing["file_sha"]
    assert missing["key"].endswith("|L1"), missing["key"]


def test_duplicated_code_group_is_one_finding(tmp_path):
    root = make_repo(tmp_path, {ALPHA: CLONE_ALPHA, BETA: CLONE_BETA})
    habit = _clone_habit([_range_issue(ALPHA, 1, 3), _range_issue(BETA, 2, 4)], lines=3, tokens=25)
    proc, out = run_join(root, habit, structure_record([]), tmp_path / "clone")
    assert proc.returncode == 0, proc.stderr
    clones = [f for f in load_record(out)["findings"] if f["type"] == "duplicated-code"]
    assert len(clones) == 1, [f["key"] for f in clones]
    raw = clones[0]["raw"]
    assert {"lines", "tokens", "locations"} <= set(raw), sorted(raw)
    assert raw["lines"] == 3 and raw["tokens"] == 25, raw
    spans = sorted((loc.get("key"), loc.get("start"), loc.get("end")) for loc in raw["locations"])
    assert spans == [(ALPHA, 1, 3), (BETA, 2, 4)], spans
