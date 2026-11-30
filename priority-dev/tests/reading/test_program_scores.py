"""Slice 8, E4: `program_scores` says whether the score of a program holds for a dialect.

Contract, per `03-program-design.md` (E4, "Types & signatures", the `score_holds` table) and `epic-E4-design.md`:

- `program_hash(program)` is the sha256 of the file bytes, or None for no file.
- `score_holds(program_hash, dialect, scores_path=SCORES_PATH)` reads `program-scores.json`: no entry or a None
  hash gives False; `baseline: true` gives True; fewer than `MIN_SESSIONS` sessions or no `diff_interval` gives
  False; else `diff_interval[1] >= 0`. A missing file, a missing program, and a missing dialect give False.
- The committed `priority-dev/program-scores.json` holds the `claude-code` entry of D1 (sha256 94e744...):
  baseline, 24 sessions, 56 stops, score 0.654. Slice 9 adds the `pi` entry, so no case here pins the committed
  file to hold no `pi` entry: the `pi` cases use a tmp_path copy.

D1 itself (`probes/programs/gepa-armC3s-seeded-budget5-seed7.json`) and the stored eval output
(`fixtures/real/runs/limit64k/holdD1.txt`) are Git-ignored. The cases that need them skip when they are absent.

1. The program hash
2. The committed scores file
3. The table of `score_holds`
"""
from __future__ import annotations

import hashlib
import inspect
import json
import re
from pathlib import Path

import pytest

from brief_support import require

PRIORITY_DEV = Path(__file__).resolve().parents[2]
D1_FILE = PRIORITY_DEV / "probes" / "programs" / "gepa-armC3s-seeded-budget5-seed7.json"
D1_HASH = "94e74499ed5c9eb22f86daecbf2578a04f0c10f7ef9eef17f5c3f9c1f64e0bc9"
HOLD_D1_OUTPUT = PRIORITY_DEV / "fixtures" / "real" / "runs" / "limit64k" / "holdD1.txt"
OTHER_HASH = "f" * 64
CLAUDE_ENTRY = {"baseline": True, "sessions": 24, "stops": 56, "score": 0.654}


def module():
    return require("priority.reading.program_scores")


def scores_file(tmp_path: Path, dialects: dict, program_hash: str = D1_HASH, name: str = "scores.json") -> Path:
    """A program-scores file of the shape in `03-program-design.md`, with one program."""
    path = tmp_path / name
    path.write_text(json.dumps({"version": 1, "baseline": 0.654,
                                "programs": {program_hash: {"name": "D1", "dialects": dialects}}}), encoding="utf-8")
    return path


def pi_entry(sessions: int, interval: list[float] | None, **extra) -> dict:
    entry = {"baseline": False, "sessions": sessions, "stops": 40, "score": 0.61, **extra}
    if interval is not None:
        entry["diff_interval"] = interval
    return entry


# ---- 1. The program hash --------------------------------------------------------

def test_the_module_has_the_two_functions_the_path_and_the_minimum_of_five_sessions():
    found = module()
    assert list(inspect.signature(found.program_hash).parameters) == ["program"]
    parameters = inspect.signature(found.score_holds).parameters
    assert list(parameters) == ["program_hash", "dialect", "scores_path"]
    assert parameters["scores_path"].default == found.SCORES_PATH
    assert found.MIN_SESSIONS == 5


def test_the_scores_path_is_program_scores_json_in_priority_dev():
    path = module().SCORES_PATH
    assert isinstance(path, Path)
    assert path.resolve() == (PRIORITY_DEV / "program-scores.json").resolve(), f"SCORES_PATH is {path}"
    assert path.is_file(), f"no file at {path}"


def test_no_program_gives_no_hash():
    assert module().program_hash(None) is None


def test_the_hash_is_the_sha256_of_the_file_bytes(tmp_path):
    program = tmp_path / "saved.json"
    program.write_bytes(b'{"a": 1}\r\n\x00 bytes, not text')
    assert module().program_hash(program) == hashlib.sha256(program.read_bytes()).hexdigest()


def test_the_hash_depends_on_the_bytes_and_not_on_the_name_or_the_place(tmp_path):
    (tmp_path / "one").mkdir()
    (tmp_path / "two").mkdir()
    first, same, other = tmp_path / "one" / "a.json", tmp_path / "two" / "b.json", tmp_path / "c.json"
    first.write_bytes(b"same bytes")
    same.write_bytes(b"same bytes")
    other.write_bytes(b"same bytes!")
    found = module()
    assert found.program_hash(first) == found.program_hash(same)
    assert found.program_hash(first) != found.program_hash(other)


@pytest.mark.skipif(not D1_FILE.is_file(), reason="the D1 program file is Git-ignored and absent here")
def test_the_hash_of_the_saved_d1_program_is_the_key_of_the_scores_file():
    assert module().program_hash(D1_FILE) == D1_HASH


# ---- 2. The committed scores file ------------------------------------------------

def committed() -> dict:
    return json.loads(module().SCORES_PATH.read_text(encoding="utf-8"))


def test_the_committed_file_holds_the_56_stop_claude_code_score_of_d1():
    data = committed()
    assert data["version"] == 1 and data["baseline"] == 0.654
    assert D1_HASH in data["programs"], f"the programs are {sorted(data['programs'])}"
    program = data["programs"][D1_HASH]
    assert program["name"] == "D1"
    assert program["dialects"]["claude-code"] == CLAUDE_ENTRY


@pytest.mark.skipif(not HOLD_D1_OUTPUT.is_file(), reason="the stored D1 eval output is Git-ignored and absent here")
def test_the_claude_code_entry_agrees_with_the_stored_eval_output_of_d1():
    lines = [line for line in HOLD_D1_OUTPUT.read_text(encoding="utf-8").splitlines()
             if line.startswith("score stop ")]
    overall = [float(re.search(r"overall=([\d.]+)", line).group(1)) for line in lines]
    sessions = {re.search(r"session=(\S+)", line).group(1) for line in lines}
    entry = committed()["programs"][D1_HASH]["dialects"]["claude-code"]
    assert (entry["stops"], entry["sessions"]) == (len(overall), len(sessions))
    assert entry["score"] == round(sum(overall) / len(overall), 3)


# ---- 3. The table of `score_holds` ------------------------------------------------

def test_d1_and_claude_code_holds_with_the_committed_file():
    assert module().score_holds(D1_HASH, "claude-code") is True


def test_d1_and_claude_code_holds_when_the_scores_path_is_given(tmp_path):
    path = scores_file(tmp_path, {"claude-code": CLAUDE_ENTRY})
    assert module().score_holds(D1_HASH, "claude-code", path) is True


def test_d1_and_pi_before_slice_9_does_not_hold(tmp_path):
    path = scores_file(tmp_path, {"claude-code": CLAUDE_ENTRY})
    assert module().score_holds(D1_HASH, "pi", path) is False


def test_another_program_hash_does_not_hold(tmp_path):
    path = scores_file(tmp_path, {"claude-code": CLAUDE_ENTRY})
    assert module().score_holds(OTHER_HASH, "claude-code", path) is False
    assert module().score_holds(OTHER_HASH, "claude-code") is False


def test_the_entry_of_the_program_asked_for_is_the_one_used(tmp_path):
    other = {"baseline": False, "sessions": 5, "stops": 30, "score": 0.9, "diff_interval": [0.1, 0.3]}
    path = tmp_path / "two.json"
    path.write_text(json.dumps({"version": 1, "baseline": 0.654, "programs": {
        D1_HASH: {"name": "D1", "dialects": {"claude-code": CLAUDE_ENTRY}},
        OTHER_HASH: {"name": "X", "dialects": {"pi": other}}}}), encoding="utf-8")
    assert module().score_holds(OTHER_HASH, "pi", path) is True
    assert module().score_holds(D1_HASH, "pi", path) is False
    assert module().score_holds(OTHER_HASH, "claude-code", path) is False


def test_a_none_hash_does_not_hold(tmp_path):
    path = scores_file(tmp_path, {"claude-code": CLAUDE_ENTRY})
    assert module().score_holds(None, "claude-code", path) is False
    assert module().score_holds(None, "claude-code") is False


def test_four_sessions_with_an_interval_do_not_hold(tmp_path):
    path = scores_file(tmp_path, {"pi": pi_entry(4, [-0.05, 0.2])})
    assert module().score_holds(D1_HASH, "pi", path) is False


def test_five_sessions_with_an_interval_that_reaches_zero_hold(tmp_path):
    path = scores_file(tmp_path, {"pi": pi_entry(5, [-0.12, 0.03])})
    assert module().score_holds(D1_HASH, "pi", path) is True


def test_five_sessions_with_an_interval_wholly_below_zero_do_not_hold(tmp_path):
    path = scores_file(tmp_path, {"pi": pi_entry(5, [-0.2, -0.01])})
    assert module().score_holds(D1_HASH, "pi", path) is False


def test_an_interval_that_ends_at_zero_holds(tmp_path):
    path = scores_file(tmp_path, {"pi": pi_entry(6, [-0.3, 0.0])})
    assert module().score_holds(D1_HASH, "pi", path) is True


def test_an_entry_with_enough_sessions_and_no_interval_does_not_hold(tmp_path):
    path = scores_file(tmp_path, {"pi": pi_entry(8, None)})
    assert module().score_holds(D1_HASH, "pi", path) is False


def test_an_entry_with_a_null_interval_does_not_hold(tmp_path):
    path = scores_file(tmp_path, {"pi": pi_entry(8, None, diff_interval=None)})
    assert module().score_holds(D1_HASH, "pi", path) is False


def test_a_dialect_with_no_entry_does_not_hold(tmp_path):
    path = scores_file(tmp_path, {"claude-code": CLAUDE_ENTRY})
    assert module().score_holds(D1_HASH, "pi", path) is False
    path = scores_file(tmp_path, {"pi": pi_entry(6, [-0.12, 0.03])}, name="pi-only.json")
    assert module().score_holds(D1_HASH, "claude-code", path) is False


def test_a_program_with_no_dialects_does_not_hold(tmp_path):
    path = scores_file(tmp_path, {})
    assert module().score_holds(D1_HASH, "claude-code", path) is False


def test_a_missing_scores_file_does_not_hold(tmp_path):
    assert module().score_holds(D1_HASH, "claude-code", tmp_path / "none.json") is False


def test_the_result_is_a_bool_for_every_case(tmp_path):
    cases = [{"claude-code": CLAUDE_ENTRY}, {"pi": pi_entry(5, [-0.12, 0.03])}, {"pi": pi_entry(5, [-0.2, -0.01])}]
    for index, dialects in enumerate(cases):
        path = scores_file(tmp_path, dialects, name=f"s{index}.json")
        for dialect in ("claude-code", "pi"):
            assert type(module().score_holds(D1_HASH, dialect, path)) is bool
