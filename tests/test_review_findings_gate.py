"""The marks gate checks a marks file (slice 7 of review-findings-feedback, epic E3).

One case for each row of the gate table in contracts.md. Each case joins a real record on a
temporary repo, writes a marks file against its keys, and runs the real `gate` CLI. The
failure cases compare the record bytes. The undecided cases show that the gate never turns a
finding into `fix`, with or without an entry. The round-trip case builds the marks file with
the page script of slice 5 and reads it with `gate`; it runs only when node is on PATH.

Run with: uv run pytest tests/test_review_findings_gate.py -q
"""
from __future__ import annotations

import json
import shutil
from pathlib import Path

import pytest

from _review_findings_dom_support import call_copy_flow, dom_row_from_parsed
from _review_findings_gate_support import (GHOST_KEY, RECORD_NAME, assert_gate_failure,
                                           duplicate_marks_text, entry, gate_result, joined,
                                           keys_of_type, marks_file, marks_of, raw_marks_file,
                                           run_gate, sha_of)
from _review_findings_html_support import parse
from _review_findings_render_support import build_record, make_report, run_render
from _review_findings_support import load_record, write_json

NEEDS_NODE = pytest.mark.skipif(shutil.which("node") is None, reason="node is not on PATH")


# ---- The gate table of contracts.md ----


def test_a_repeated_key_in_the_marks_file_fails_the_gate_and_the_record_stays_the_same(tmp_path):
    _root, record_path, record = joined(tmp_path)
    key = keys_of_type(record, "unsafe-eval")[0]
    marks = raw_marks_file(tmp_path, duplicate_marks_text(key, sha_of(record, key), record["commit"]))
    assert_gate_failure(record_path, marks)


def test_a_mark_value_outside_the_allowed_values_fails_the_gate_and_the_record_stays_the_same(tmp_path):
    _root, record_path, record = joined(tmp_path)
    key = keys_of_type(record, "bare-except")[0]
    marks = marks_file(tmp_path, {key: entry("keep", sha_of(record, key))}, record["commit"])
    assert_gate_failure(record_path, marks)


def test_a_marks_file_with_no_marks_object_fails_the_gate_and_the_record_stays_the_same(tmp_path):
    _root, record_path, record = joined(tmp_path)
    marks = write_json(tmp_path / "review-marks-nomarks.json",
                       {"schema": 1, "record": RECORD_NAME, "record_commit": record["commit"]})
    assert_gate_failure(record_path, marks)


def test_a_record_whose_findings_is_not_a_list_fails_the_gate_and_the_record_stays_the_same(tmp_path):
    _root, record_path, record = joined(tmp_path)
    key = keys_of_type(record, "unsafe-eval")[0]
    marks = marks_file(tmp_path, {key: entry("fix", sha_of(record, key))}, record["commit"])
    broken = json.loads(record_path.read_text(encoding="utf-8"))
    broken["findings"] = 3
    write_json(record_path, broken)
    before = record_path.read_bytes()
    proc = run_gate(record_path, marks)
    assert proc.returncode == 1, f"gate exits {proc.returncode}, want 1: {proc.stderr}"
    result = json.loads(proc.stdout) if proc.stdout.strip() else {}
    assert result.get("ok") is False, f"the result is not ok false: {proc.stdout!r}"
    assert "Traceback" not in proc.stderr, f"the gate raised on stderr: {proc.stderr}"
    assert record_path.read_bytes() == before, "the gate wrote the record on a failure"


def test_an_unknown_key_goes_in_stale_and_the_other_marks_apply(tmp_path):
    _root, record_path, record = joined(tmp_path)
    fix_key = keys_of_type(record, "unsafe-eval")[0]
    drop_key = keys_of_type(record, "empty-block")[0]
    marks = marks_file(tmp_path, {
        fix_key: entry("fix", sha_of(record, fix_key), note="a test stub"),
        drop_key: entry("drop", sha_of(record, drop_key)),
        GHOST_KEY: entry("fix", "f" * 40),
    }, record["commit"])
    proc = run_gate(record_path, marks)
    assert proc.returncode == 0, proc.stderr
    result = gate_result(proc)
    assert set(result) == {"ok", "applied", "stale", "warnings"}, sorted(result)
    assert result["ok"] is True, result
    assert result["stale"] == [GHOST_KEY], result
    assert result["applied"] == 2, result
    written = load_record(record_path)
    marks_now = marks_of(written)
    assert marks_now[fix_key] == "fix", marks_now
    assert marks_now[drop_key] == "drop", marks_now
    assert written["marks"]["record_commit"] == record["commit"], written["marks"]
    assert {"file", "record_commit", "checked_on"} <= set(written["marks"]), written["marks"]


def test_a_changed_file_sha_goes_in_stale_and_its_finding_stays_undecided(tmp_path):
    _root, record_path, record = joined(tmp_path)
    fresh_key = keys_of_type(record, "unsafe-eval")[0]
    changed_key = keys_of_type(record, "bare-except")[0]
    other_key = keys_of_type(record, "empty-block")[0]
    marks = marks_file(tmp_path, {
        fresh_key: entry("fix", sha_of(record, fresh_key)),
        changed_key: entry("drop", "9" * 40),
        other_key: entry("fix", sha_of(record, other_key)),
    }, record["commit"])
    proc = run_gate(record_path, marks)
    assert proc.returncode == 0, proc.stderr
    result = gate_result(proc)
    assert result["stale"] == [changed_key], result
    marks_now = marks_of(load_record(record_path))
    assert marks_now[changed_key] == "undecided", marks_now
    assert marks_now[fresh_key] == "fix", marks_now
    assert marks_now[other_key] == "fix", marks_now


def test_a_different_record_commit_gives_one_warning_and_the_marks_still_apply(tmp_path):
    _root, record_path, record = joined(tmp_path)
    key = keys_of_type(record, "bare-except")[0]
    marks = marks_file(tmp_path, {key: entry("fix", sha_of(record, key))}, "f" * 40)
    proc = run_gate(record_path, marks)
    assert proc.returncode == 0, proc.stderr
    result = gate_result(proc)
    assert result["ok"] is True, result
    assert len(result["warnings"]) == 1, result
    assert marks_of(load_record(record_path))[key] == "fix", result


def test_an_undecided_entry_never_gives_fix(tmp_path):
    _root, record_path, record = joined(tmp_path)
    undecided_key = keys_of_type(record, "unsafe-eval")[0]
    fix_key = keys_of_type(record, "bare-except")[0]
    marks = marks_file(tmp_path, {
        undecided_key: entry("undecided", sha_of(record, undecided_key)),
        fix_key: entry("fix", sha_of(record, fix_key)),
    }, record["commit"])
    proc = run_gate(record_path, marks)
    assert proc.returncode == 0, proc.stderr
    result = gate_result(proc)
    assert result["applied"] == 1, result
    marks_now = marks_of(load_record(record_path))
    assert marks_now[undecided_key] == "undecided", marks_now
    assert marks_now[fix_key] == "fix", marks_now


def test_a_finding_judged_debt_with_no_entry_stays_undecided(tmp_path):
    _root, record_path, record = joined(tmp_path, debt=1)
    debt_key = record["findings"][0]["key"]
    assert record["findings"][0]["judgment"]["value"] == "debt", record["findings"][0]
    fix_key = keys_of_type(record, "unsafe-eval")[0]
    marks = marks_file(tmp_path, {fix_key: entry("fix", sha_of(record, fix_key))}, record["commit"])
    proc = run_gate(record_path, marks)
    assert proc.returncode == 0, proc.stderr
    marks_now = marks_of(load_record(record_path))
    assert marks_now[debt_key] == "undecided", marks_now
    assert marks_now[fix_key] == "fix", marks_now


# ---- The round trip: the page script builds the marks file, the gate reads it ----


def _marks_from_rendered_rows(tmp_path: Path, record_path: Path, picks: dict[str, str]) -> dict:
    """Render the record, set one mark per key of `picks` on its rows, run the Copy flow
    under node, and return the marks file the page script built."""
    report = make_report(tmp_path)
    proc = run_render(record_path, report)
    assert proc.returncode == 0, proc.stderr
    parsed = parse(report.read_text(encoding="utf-8"))
    stubs = []
    for item in parsed.rows:
        mark = picks.get(item["attrs"]["data-key"], "")
        item["radios"] = [{**r, "checked": bool(mark) and r["value"] == mark} for r in item["radios"]]
        stubs.append(dom_row_from_parsed(item))
    root = parsed.roots[0]["attrs"]
    out = call_copy_flow(tmp_path, stubs, root["data-record"], root["data-record-commit"])
    return json.loads(out["text"])


@NEEDS_NODE
def test_build_marks_sets_three_marks_on_rendered_rows_and_gate_applies_all_three(tmp_path):
    record_path = build_record(tmp_path)
    findings = load_record(record_path)["findings"]
    picks = {findings[0]["key"]: "fix", findings[1]["key"]: "drop", findings[10]["key"]: "fix"}
    marks_file_obj = _marks_from_rendered_rows(tmp_path, record_path, picks)
    assert set(marks_file_obj["marks"]) == set(picks), marks_file_obj
    marks_path = write_json(tmp_path / "roundtrip-marks.json", marks_file_obj)
    proc = run_gate(record_path, marks_path)
    assert proc.returncode == 0, proc.stderr
    result = gate_result(proc)
    assert result["ok"] is True, result
    assert result["applied"] == 3, result
    assert result["stale"] == [], result
    assert result["warnings"] == [], result
    marks_now = marks_of(load_record(record_path))
    for key, mark in picks.items():
        assert marks_now[key] == mark, (key, marks_now[key])
    assert all(marks_now[k] == "undecided" for k in marks_now if k not in picks), marks_now