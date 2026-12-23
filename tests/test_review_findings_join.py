"""The join of the habit and structure records (slice 1 of review-findings-feedback, epic E1).

Each case runs the real join CLI on a temporary git repo with real commits.
A missing CLI fails on the exit-code assertion.
"""
from __future__ import annotations

import json

from _review_findings_support import (
    ALPHA,
    BETA,
    commit_files,
    git,
    habit_issue,
    habit_record,
    head,
    load_record,
    make_repo,
    run_join,
    structure_finding,
    structure_record,
)

ALPHA_TEXT = "import os\nvalue = eval(first)\npass\nother = eval(second)\npass\n"
BETA_TEXT = "def run():\n    try:\n        pass\n    except:\n        pass\n"
STRUCTURE_KEY = "name-stem-cluster|shared|alpha"


def sample_habit(reverse: bool = False) -> dict:
    groups = [
        ("unsafe-eval", [habit_issue(ALPHA, 2, "eval of input"), habit_issue(ALPHA, 4, "eval of input")]),
        ("empty-block", [habit_issue(ALPHA, 3, "empty block"), habit_issue(ALPHA, 5, "empty block")]),
        ("bare-except", [habit_issue(BETA, 4, "bare except")]),
    ]
    if reverse:
        groups = [(smell, list(reversed(issues))) for smell, issues in reversed(groups)]
    return habit_record(groups)


def sample_structure() -> dict:
    return structure_record([structure_finding(STRUCTURE_KEY, "name-stem-cluster", ALPHA)])


def sample_repo(tmp_path):
    return make_repo(tmp_path, {ALPHA: ALPHA_TEXT, BETA: BETA_TEXT})


def test_each_raw_finding_appears_once(tmp_path):
    root = sample_repo(tmp_path)
    proc, out = run_join(root, sample_habit(), sample_structure(), tmp_path / "once")
    assert proc.returncode == 0, proc.stderr
    findings = load_record(out)["findings"]
    assert len(findings) == 6, len(findings)
    habit_raw = sorted((f["raw"]["file"], f["raw"]["line"], f["raw"]["message"])
                       for f in findings if f["family"] == "habit")
    expected = sorted([
        (ALPHA, 2, "eval of input"),
        (ALPHA, 4, "eval of input"),
        (ALPHA, 3, "empty block"),
        (ALPHA, 5, "empty block"),
        (BETA, 4, "bare except"),
    ])
    assert habit_raw == expected, habit_raw
    structure_raw = [f["raw"] for f in findings if f["family"] == "structure"]
    assert structure_raw == sample_structure()["findings"], structure_raw


def test_record_holds_schema_commit_sources_and_unjudged_findings(tmp_path):
    root = sample_repo(tmp_path)
    proc, out = run_join(root, sample_habit(), sample_structure(), tmp_path / "shape")
    assert proc.returncode == 0, proc.stderr
    record = load_record(out)
    assert record["schema"] == 1, record["schema"]
    assert record["commit"] == head(root), record["commit"]
    assert record["sources"] == {"habit": "habit-smells.json", "structure": "structure-findings.json"}
    assert record["marks"] is None, record["marks"]
    keys = [f["key"] for f in record["findings"]]
    assert len(set(keys)) == len(keys), keys
    for finding in record["findings"]:
        assert finding["mark"] is None, finding["key"]
        assert finding["judgment"]["value"] == "unjudged", finding["key"]


def test_second_join_of_one_commit_keeps_keys_and_file_shas(tmp_path):
    root = sample_repo(tmp_path)
    first, first_out = run_join(root, sample_habit(), sample_structure(), tmp_path / "first")
    assert first.returncode == 0, first.stderr
    second, second_out = run_join(root, sample_habit(reverse=True), sample_structure(), tmp_path / "second")
    assert second.returncode == 0, second.stderr

    def keyed(path):
        return {(f["raw"]["file"], f["raw"]["line"], f["raw"]["message"]): (f["key"], f["file_sha"])
                for f in load_record(path)["findings"] if f["family"] == "habit"}

    first_keyed = keyed(first_out)
    assert any(key.endswith("#2") for key, _ in first_keyed.values()), first_keyed
    assert keyed(second_out) == first_keyed


def test_file_sha_is_the_blob_hash_at_the_commit(tmp_path):
    root = sample_repo(tmp_path)
    proc, out = run_join(root, sample_habit(), sample_structure(), tmp_path / "sha")
    assert proc.returncode == 0, proc.stderr
    commit = head(root)
    habit_rows = [f for f in load_record(out)["findings"] if f["family"] == "habit"]
    assert habit_rows, "no habit findings in the record"
    for finding in habit_rows:
        path = finding["raw"]["file"]
        expected = git(root, "rev-parse", f"{commit}:{path}")
        assert finding["file_sha"] == expected, (path, finding["file_sha"], expected)


def test_incomplete_habit_record_exits_1_and_writes_no_record(tmp_path):
    root = make_repo(tmp_path, {ALPHA: ALPHA_TEXT})
    habit = habit_record([("unsafe-eval", [habit_issue(ALPHA, 2, "eval of input")])], run_complete=False)
    proc, out = run_join(root, habit, structure_record([]), tmp_path / "incomplete")
    assert proc.returncode == 1, proc.stderr
    assert not out.exists(), out


def test_unavailable_habit_record_exits_1_and_writes_no_record(tmp_path):
    root = make_repo(tmp_path, {ALPHA: "value = eval(first)\n"})
    habit = habit_record([("unsafe-eval", [habit_issue(ALPHA, 1, "eval of input")])])
    habit["available"] = False
    proc, out = run_join(root, habit, structure_record([]), tmp_path / "unavailable")
    assert proc.returncode == 1, proc.stderr
    assert not out.exists(), out


def test_record_commit_is_the_structure_commit_when_it_is_set(tmp_path):
    root = make_repo(tmp_path, {ALPHA: "value = 1\n"})
    earlier = head(root)
    commit_files(root, {ALPHA: "value = 2\n"})
    assert head(root) != earlier
    proc, out = run_join(root, habit_record([]), structure_record([], commit=earlier), tmp_path / "commit")
    assert proc.returncode == 0, proc.stderr
    assert load_record(out)["commit"] == earlier, load_record(out)["commit"]


def test_join_stdout_has_the_summary_keys_only(tmp_path):
    root = sample_repo(tmp_path)
    proc, _ = run_join(root, sample_habit(), sample_structure(), tmp_path / "stdout")
    assert proc.returncode == 0, proc.stderr
    summary = json.loads(proc.stdout)
    assert set(summary) == {"ok", "findings", "types", "judged", "unmatched"}, sorted(summary)
    assert summary["judged"] == 0, summary
    assert summary["unmatched"] == [], summary
