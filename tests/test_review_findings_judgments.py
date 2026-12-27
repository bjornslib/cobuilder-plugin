"""Judgment files join by review key, part 1 (slice 2 of review-findings-feedback, epic E1).

Each case runs the real join CLI with --judgments on a temporary git repo. The inputs are real
entries of the 2026-11-30 judgment file. A missing option fails on the exit-code assertion.
"""
from __future__ import annotations

import copy
import json

import pytest

from _review_findings_judgment_support import (
    FINDINGS, GHOST, JUDGED, UNJUDGED, by_ident, expected, id_of, inputs, judgments, keyed, keys_of, repo, run,
)
from _review_findings_support import load_record


def test_old_shape_entry_sets_value_and_keeps_the_other_fields(tmp_path):
    root, folder = repo(tmp_path), inputs(tmp_path, FINDINGS)
    out = tmp_path / "record.json"
    proc = run(root, folder, out, [judgments(tmp_path, "j.json", JUDGED)])
    assert proc.returncode == 0, proc.stderr
    found = by_ident(load_record(out))
    for entry in JUDGED:
        assert id_of(entry) in found, id_of(entry)
        assert found[id_of(entry)]["judgment"] == expected(entry), id_of(entry)


def test_keyed_entry_gives_the_same_judgment_as_the_old_shape(tmp_path):
    root, folder = repo(tmp_path), inputs(tmp_path, FINDINGS)
    keys = keys_of(root, folder, tmp_path)
    keyed_file = judgments(tmp_path, "keyed.json", [keyed(keys[id_of(e)], e) for e in JUDGED])
    out = tmp_path / "keyed-record.json"
    proc = run(root, folder, out, [keyed_file])
    assert proc.returncode == 0, proc.stderr
    found = by_ident(load_record(out))
    for entry in JUDGED:
        assert found[id_of(entry)]["key"] == keys[id_of(entry)], id_of(entry)
        assert found[id_of(entry)]["judgment"] == expected(entry), id_of(entry)


def test_finding_with_no_entry_keeps_unjudged(tmp_path):
    root, folder = repo(tmp_path), inputs(tmp_path, FINDINGS)
    out = tmp_path / "record.json"
    proc = run(root, folder, out, [judgments(tmp_path, "j.json", JUDGED)])
    assert proc.returncode == 0, proc.stderr
    unjudged = by_ident(load_record(out))[id_of(UNJUDGED)]
    assert unjudged["judgment"]["value"] == "unjudged", unjudged["judgment"]
    assert unjudged["mark"] is None, unjudged["mark"]


def test_unmatched_judgment_is_listed_and_judged_counts_the_matches(tmp_path):
    root, folder = repo(tmp_path), inputs(tmp_path, FINDINGS)
    out = tmp_path / "record.json"
    proc = run(root, folder, out, [judgments(tmp_path, "j.json", JUDGED + [GHOST])])
    assert proc.returncode == 0, proc.stderr
    summary = json.loads(proc.stdout)
    assert summary["judged"] == len(JUDGED), summary
    assert summary["unmatched"] == ["explicit-any|shared/ghost.py|L1"], summary
    assert out.exists(), "an unmatched judgment must not stop the record"


@pytest.mark.parametrize("value", ["maybe", "Debt"])
def test_value_outside_the_allowed_set_exits_1_and_writes_no_record(tmp_path, value):
    root, folder = repo(tmp_path), inputs(tmp_path, FINDINGS)
    entries = copy.deepcopy(JUDGED)
    entries[0]["judgment"]["judgment"] = value
    out = tmp_path / "record.json"
    proc = run(root, folder, out, [judgments(tmp_path, "j.json", entries)])
    assert proc.returncode == 1, proc.stderr
    assert not out.exists(), out


def test_repeated_key_in_the_judgment_input_exits_1_and_writes_no_record(tmp_path):
    root, folder = repo(tmp_path), inputs(tmp_path, FINDINGS)
    key = keys_of(root, folder, tmp_path)[id_of(JUDGED[0])]
    repeated = judgments(tmp_path, "repeated.json", [keyed(key, JUDGED[0]), keyed(key, JUDGED[0])])
    out = tmp_path / "repeated-record.json"
    proc = run(root, folder, out, [repeated])
    assert proc.returncode == 1, proc.stderr
    assert not out.exists(), out


def test_old_shape_matches_by_key_and_never_by_id(tmp_path):
    root, folder = repo(tmp_path), inputs(tmp_path, FINDINGS)
    ids = [e["id"] for e in JUDGED][::-1]
    scrambled = [{**entry, "id": new_id} for entry, new_id in zip(JUDGED, ids)]
    out = tmp_path / "record.json"
    proc = run(root, folder, out, [judgments(tmp_path, "scrambled.json", scrambled)])
    assert proc.returncode == 0, proc.stderr
    found = by_ident(load_record(out))
    for entry in JUDGED:
        assert found[id_of(entry)]["judgment"] == expected(entry), id_of(entry)


def test_input_order_does_not_change_keys_or_judgments(tmp_path):
    root = repo(tmp_path)
    forward = inputs(tmp_path, FINDINGS, "in")
    backward = inputs(tmp_path, list(reversed(FINDINGS)), "in-reversed")
    first, second = tmp_path / "first.json", tmp_path / "second.json"
    proc = run(root, forward, first, [judgments(tmp_path, "j.json", JUDGED)])
    assert proc.returncode == 0, proc.stderr
    proc = run(root, backward, second, [judgments(tmp_path, "j-reversed.json", list(reversed(JUDGED)))])
    assert proc.returncode == 0, proc.stderr

    def view(path):
        return {key: (f["key"], f["file_sha"], f["judgment"]) for key, f in by_ident(load_record(path)).items()}

    assert len(view(first)) == len(FINDINGS), view(first)
    assert view(second) == view(first)
