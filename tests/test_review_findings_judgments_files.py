"""Judgment files join by review key, part 2 (slice 2 of review-findings-feedback, epic E1).

These cases cover the stdout summary, several judgment files in one call, a conflict between
two files, and the duplicated-code and structure findings. Each runs the real join CLI.
"""
from __future__ import annotations

import copy
import json
from collections import Counter

from _review_findings_judgment_support import (
    DUP, FINDINGS, JUDGED, by_ident, expected, id_of, inputs, judgments, repo, run,
)
from _review_findings_support import load_record


def test_stdout_holds_exactly_the_summary_keys_with_judgments(tmp_path):
    root, folder = repo(tmp_path), inputs(tmp_path, FINDINGS)
    proc = run(root, folder, tmp_path / "record.json", [judgments(tmp_path, "j.json", JUDGED)])
    assert proc.returncode == 0, proc.stderr
    summary = json.loads(proc.stdout)
    assert set(summary) == {"ok", "findings", "types", "judged", "unmatched"}, sorted(summary)
    assert summary["ok"] is True, summary
    assert summary["findings"] == len(FINDINGS), summary
    assert summary["types"] == dict(Counter(f["type"] for f in FINDINGS)), summary
    assert summary["judged"] == len(JUDGED), summary
    assert summary["unmatched"] == [], summary


def test_several_judgment_files_in_one_call_are_all_applied(tmp_path):
    root, folder = repo(tmp_path), inputs(tmp_path, FINDINGS)
    files = [judgments(tmp_path, "a.json", JUDGED[:3]), judgments(tmp_path, "b.json", JUDGED[3:])]
    out = tmp_path / "record.json"
    proc = run(root, folder, out, files)
    assert proc.returncode == 0, proc.stderr
    found = by_ident(load_record(out))
    for entry in JUDGED:
        assert found[id_of(entry)]["judgment"] == expected(entry), id_of(entry)
    assert json.loads(proc.stdout)["judged"] == len(JUDGED)


def test_two_files_that_judge_one_key_exit_1_and_write_no_record(tmp_path):
    root, folder = repo(tmp_path), inputs(tmp_path, FINDINGS)
    flipped = copy.deepcopy(JUDGED[0])
    flipped["judgment"]["judgment"] = "accepted" if flipped["judgment"]["judgment"] != "accepted" else "debt"
    files = [judgments(tmp_path, "a.json", [JUDGED[0]]), judgments(tmp_path, "b.json", [flipped])]
    out = tmp_path / "record.json"
    proc = run(root, folder, out, files)
    assert proc.returncode == 1, proc.stderr
    assert not out.exists(), out


def test_duplicated_code_and_structure_take_their_judgment_by_key(tmp_path):
    root, folder = repo(tmp_path), inputs(tmp_path, FINDINGS)
    out = tmp_path / "record.json"
    proc = run(root, folder, out, [judgments(tmp_path, "j.json", JUDGED)])
    assert proc.returncode == 0, proc.stderr
    found = by_ident(load_record(out))
    group = next(e for e in JUDGED if e["type"] == DUP)
    structure = next(e for e in JUDGED if e["type"] == "structure:crowded-folder")
    for entry in (group, structure):
        assert found[id_of(entry)]["type"] == entry["type"], id_of(entry)
        assert found[id_of(entry)]["judgment"] == expected(entry), id_of(entry)
