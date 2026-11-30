"""Slice 9, E4: the committed evidence of the Pi and OMP score.

Contract, per `epic-E4-design.md` (slice 9) and `04-slices.md`:

- `fixtures/pi-set-manifest.json` is committed. It has the shape of `fixtures/set-manifest.json` with one more key for
  each session, `host` (`"pi"` or `"omp"`). It names at least 5 sessions and 30 stops, from both hosts, and holds no text.
- `program-scores.json` gets the `pi` entry of D1. The entry counts the manifest, and `score_holds(D1, "pi")` follows
  its interval. The `claude-code` entry stays as slice 8 wrote it.
- `reports/pi-score-report.md` is committed. It states one result, quotes the counts and numbers of the entry, and for
  the result "abort gate 3 fires" quotes the wording of `goal.json`.

The labels, the session copies, and the eval output are Git-ignored. The cases that read them skip when they are absent.
No case here makes a model call.
"""
from __future__ import annotations

import json
import subprocess

import pytest

from brief_support import require
from fixtures_support import PRIORITY_DEV, combined, make_labels, make_manifest, run_check, write_set
from pi_score_support import (BASELINE, CLAUDE_ENTRY, COMMITTED_MANIFEST, COMMITTED_REPORT, COMMITTED_SCORES,
                              D1_FILE, D1_HASH, RESULTS, TOLERANCE, facts, gate3_wording, interval_of, number)
from read_support import Rig, read

REAL_DIR = PRIORITY_DEV / "fixtures" / "real"
MANIFEST_KEYS = {"session", "host", "stops_in_session", "stops", "skipped"}
needs_d1 = pytest.mark.skipif(not D1_FILE.is_file(), reason="the D1 program file is Git-ignored and absent here")


def manifest() -> list[dict]:
    assert COMMITTED_MANIFEST.is_file(), f"{COMMITTED_MANIFEST} is not committed yet"
    return json.loads(COMMITTED_MANIFEST.read_text(encoding="utf-8"))


def pi_entry() -> dict:
    data = json.loads(COMMITTED_SCORES.read_text(encoding="utf-8"))
    dialects = data["programs"][D1_HASH]["dialects"]
    assert "pi" in dialects, f"D1 has the dialects {sorted(dialects)}, and no pi"
    return dialects["pi"]


def committed_report() -> str:
    assert COMMITTED_REPORT.is_file(), f"{COMMITTED_REPORT} is not committed yet"
    return COMMITTED_REPORT.read_text(encoding="utf-8")


# ---- 1. The manifest -------------------------------------------------------------------

def test_the_manifest_has_the_shape_of_the_claude_code_manifest_and_a_host():
    entries = manifest()
    assert isinstance(entries, list) and entries
    for entry in entries:
        assert set(entry) == MANIFEST_KEYS, f"the keys of {entry.get('session')} are {sorted(entry)}"
        assert entry["host"] in ("pi", "omp")
        assert isinstance(entry["session"], str) and entry["session"]
        assert isinstance(entry["stops_in_session"], int) and entry["stops_in_session"] >= 1
        assert isinstance(entry["skipped"], list)


def test_the_manifest_stops_are_sorted_distinct_numbers_inside_the_session():
    for entry in manifest():
        stops = entry["stops"]
        assert stops and stops == sorted(set(stops)), f"{entry['session']}: stops {stops}"
        assert all(isinstance(n, int) and 1 <= n <= entry["stops_in_session"] for n in stops), \
            f"{entry['session']}: stops {stops} of {entry['stops_in_session']}"


def test_the_manifest_names_at_least_five_sessions_and_thirty_stops_of_both_hosts():
    entries = manifest()
    assert len({entry["session"] for entry in entries}) == len(entries), "a session is listed twice"
    assert len(entries) >= 5, f"{len(entries)} sessions"
    assert sum(len(entry["stops"]) for entry in entries) >= 30
    assert {entry["host"] for entry in entries} == {"pi", "omp"}


def test_a_manifest_with_a_host_key_passes_fixtures_check(tmp_path):
    ids = [f"pi-made-up-{i}" for i in range(7)]
    entries = make_manifest(ids, 5)
    for entry in entries:
        entry["host"] = "pi" if entry["session"] < "pi-made-up-4" else "omp"
    manifest_path, labels_path = write_set(tmp_path, labels=make_labels(ids, 5), manifest=entries)
    (tmp_path / "real").mkdir()
    result = run_check("--manifest", str(manifest_path), "--labels", str(labels_path),
                       "--real-dir", str(tmp_path / "real"))
    assert result.returncode == 0, combined(result)


@pytest.mark.skipif(not REAL_DIR.is_dir(), reason="fixtures/real is Git-ignored and absent here")
def test_each_session_copy_has_the_host_that_the_manifest_names():
    host_name = require("priority.transcripts.host_transcript_dialect")
    for entry in manifest():
        path = REAL_DIR / f"{entry['session']}.jsonl"
        assert path.is_file(), f"no copy of session {entry['session']} in fixtures/real"
        dialect = host_name.host_transcript_dialect(path)
        assert dialect == "pi", f"{path.name} is a {dialect} file"
        assert host_name.host_name(path, dialect) == entry["host"], f"{path.name} is not a {entry['host']} file"


def test_the_manifest_sessions_are_git_ignored_when_copied():
    for entry in manifest():
        result = subprocess.run(["git", "check-ignore", "-q", f"fixtures/real/{entry['session']}.jsonl"],
                                cwd=PRIORITY_DEV, capture_output=True)
        assert result.returncode == 0, f"fixtures/real/{entry['session']}.jsonl is not ignored by Git"


# ---- 2. The pi entry ---------------------------------------------------------------------

def test_the_claude_code_entry_stays_as_slice_8_wrote_it():
    data = json.loads(COMMITTED_SCORES.read_text(encoding="utf-8"))
    assert data["baseline"] == BASELINE
    assert data["programs"][D1_HASH]["dialects"]["claude-code"] == CLAUDE_ENTRY


def test_the_pi_entry_counts_the_manifest_and_is_not_the_baseline():
    entry, entries = pi_entry(), manifest()
    assert entry.get("baseline") is not True
    assert entry["sessions"] == len(entries)
    assert entry["stops"] == sum(len(item["stops"]) for item in entries)
    assert 0.0 <= entry["score"] <= 1.0


def test_the_pi_entry_difference_is_the_score_minus_the_baseline():
    entry = pi_entry()
    assert entry["diff"] == pytest.approx(entry["score"] - BASELINE, abs=2 * TOLERANCE)


def test_the_pi_entry_has_an_interval_from_five_sessions_and_none_under_five():
    entry = pi_entry()
    if entry["sessions"] < 5:
        assert entry["diff_interval"] is None
        return
    low, high = entry["diff_interval"]
    assert low <= high


def test_the_lookup_follows_the_pi_entry_for_pi_and_omp_files():
    scores = require("priority.reading.program_scores")
    entry = pi_entry()
    interval = entry.get("diff_interval")
    expected = bool(entry["sessions"] >= scores.MIN_SESSIONS and interval is not None and interval[1] >= 0)
    assert scores.score_holds(D1_HASH, "pi") is expected


@needs_d1
def test_the_reading_of_a_pi_file_with_d1_prints_the_score_holds_of_the_pi_entry(monkeypatch):
    from pi_session_support import PI_FIXTURES
    scores = require("priority.reading.program_scores")
    expected = scores.score_holds(D1_HASH, "pi")
    assert pi_entry()["sessions"] >= 1
    reading = read(monkeypatch, Rig(), PI_FIXTURES / "branched-session.jsonl", program=D1_FILE)
    assert reading.get("score_holds") is expected


# ---- 3. The report -----------------------------------------------------------------------

def result_of(entry: dict) -> str:
    interval = entry.get("diff_interval")
    if entry["sessions"] < 5 or interval is None:
        return "no interval"
    return "abort gate 3 fires" if interval[1] < 0 else "holds"


def test_the_report_states_the_result_that_the_pi_entry_gives():
    found = facts(committed_report())
    assert found.get("result") in RESULTS, f"the result line is {found.get('result')!r}"
    assert found["result"] == result_of(pi_entry())


def test_the_report_quotes_the_counts_and_the_numbers_of_the_pi_entry():
    found, entry = facts(committed_report()), pi_entry()
    assert (found["sessions"], found["stops"]) == (str(entry["sessions"]), str(entry["stops"]))
    assert number(found["score"]) == pytest.approx(entry["score"], abs=TOLERANCE)
    assert number(found["baseline"]) == pytest.approx(BASELINE)
    assert number(found["difference"]) == pytest.approx(entry["diff"], abs=TOLERANCE)
    interval = interval_of(found["interval"])
    if entry["diff_interval"] is None:
        assert (interval, found["interval width"]) == (None, "n/a")
    else:
        assert interval == pytest.approx(entry["diff_interval"], abs=TOLERANCE)
        assert number(found["interval width"]) == pytest.approx(
            entry["diff_interval"][1] - entry["diff_interval"][0], abs=2 * TOLERANCE)


def test_the_report_counts_the_sessions_of_each_host_of_the_manifest():
    found, entries = facts(committed_report()), manifest()
    for host in ("pi", "omp"):
        assert found[f"{host} sessions"] == str(sum(1 for entry in entries if entry["host"] == host))


def test_the_report_quotes_the_goal_json_wording_exactly_when_gate_3_fires():
    report = committed_report()
    assert (gate3_wording() in report) is (facts(report).get("result") == "abort gate 3 fires")
