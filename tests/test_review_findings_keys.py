"""The review keys of the join (slice 1 of review-findings-feedback, epic E1).

Each case runs the real join CLI on a temporary git repo with real commits.
A missing CLI fails on the exit-code assertion.
"""
from __future__ import annotations

import hashlib

from _review_findings_support import (
    ALPHA,
    commit_files,
    habit_issue,
    habit_record,
    load_record,
    make_repo,
    run_join,
    structure_finding,
    structure_record,
)


def test_two_findings_with_one_message_get_different_keys(tmp_path):
    root = make_repo(tmp_path, {ALPHA: "import os\nvalue = eval(first)\nother = eval(second)\n"})
    habit = habit_record([("unsafe-eval", [
        habit_issue(ALPHA, 2, "eval of input"),
        habit_issue(ALPHA, 3, "eval of input"),
    ])])
    proc, out = run_join(root, habit, structure_record([]), tmp_path / "one")
    assert proc.returncode == 0, proc.stderr
    keys = [f["key"] for f in load_record(out)["findings"] if f["type"] == "unsafe-eval"]
    assert len(keys) == 2, keys
    assert len(set(keys)) == 2, keys


def test_edited_source_line_gets_a_new_key(tmp_path):
    root = make_repo(tmp_path, {ALPHA: "value = eval(first)\n"})
    habit = habit_record([("unsafe-eval", [habit_issue(ALPHA, 1, "eval of input")])])
    before, before_out = run_join(root, habit, structure_record([]), tmp_path / "before")
    assert before.returncode == 0, before.stderr
    old_key = load_record(before_out)["findings"][0]["key"]

    commit_files(root, {ALPHA: "value = eval(second)\n"})
    after, after_out = run_join(root, habit, structure_record([]), tmp_path / "after")
    assert after.returncode == 0, after.stderr
    new_key = load_record(after_out)["findings"][0]["key"]
    assert new_key != old_key, (old_key, new_key)


def test_three_equal_findings_get_suffixes_in_line_order(tmp_path):
    text = "import os\npass\nx = 1\nx = 2\npass\nx = 3\nx = 4\nx = 5\npass\n"
    root = make_repo(tmp_path, {ALPHA: text})
    # The input lists the lines out of order. The suffix must follow the line, not the input.
    issues = [
        habit_issue(ALPHA, 9, "empty block"),
        habit_issue(ALPHA, 2, "empty block"),
        habit_issue(ALPHA, 5, "empty block"),
    ]
    proc, out = run_join(root, habit_record([("empty-block", issues)]), structure_record([]), tmp_path / "three")
    assert proc.returncode == 0, proc.stderr
    by_line = {f["raw"]["line"]: f["key"] for f in load_record(out)["findings"]}
    base = by_line[2]
    assert "#" not in base, base
    assert by_line == {2: base, 5: f"{base}#2", 9: f"{base}#3"}, by_line


def test_structure_key_stays_the_same(tmp_path):
    root = make_repo(tmp_path, {ALPHA: "value = 1\n"})
    key = "name-stem-cluster|shared|alpha"
    finding = structure_finding(key, "name-stem-cluster", ALPHA)
    proc, out = run_join(root, habit_record([]), structure_record([finding]), tmp_path / "structure")
    assert proc.returncode == 0, proc.stderr
    rows = [f for f in load_record(out)["findings"] if f["family"] == "structure"]
    assert [f["key"] for f in rows] == [key], rows
    assert rows[0]["raw"] == finding, rows[0]["raw"]


def _sha12(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()[:12]


def test_key_hashes_the_stripped_source_line(tmp_path):
    root = make_repo(tmp_path, {ALPHA: "import os\n    value = eval(first)   \n"})
    habit = habit_record([("unsafe-eval", [habit_issue(ALPHA, 2, "eval of input")])])
    proc, out = run_join(root, habit, structure_record([]), tmp_path / "hash")
    assert proc.returncode == 0, proc.stderr
    keys = [f["key"] for f in load_record(out)["findings"]]
    assert keys == [f"unsafe-eval|{ALPHA}|{_sha12('value = eval(first)')}"], keys


def test_oversized_file_finding_gets_the_dash_anchor(tmp_path):
    root = make_repo(tmp_path, {ALPHA: "x = 1\n" * 300})
    issue = {"key": ALPHA, "details": {"file": ALPHA, "message": "file has 300 lines", "source": "line-count"}}
    proc, out = run_join(root, habit_record([("oversized-file", [issue])]), structure_record([]), tmp_path / "dash")
    assert proc.returncode == 0, proc.stderr
    keys = [f["key"] for f in load_record(out)["findings"]]
    assert keys == [f"oversized-file|{ALPHA}|-"], keys


def test_line_past_the_end_of_the_file_gets_the_l_anchor(tmp_path):
    root = make_repo(tmp_path, {ALPHA: "value = eval(first)\n"})
    habit = habit_record([("unsafe-eval", [habit_issue(ALPHA, 50, "eval of input")])])
    proc, out = run_join(root, habit, structure_record([]), tmp_path / "past")
    assert proc.returncode == 0, proc.stderr
    keys = [f["key"] for f in load_record(out)["findings"]]
    assert keys == [f"unsafe-eval|{ALPHA}|L50"], keys
