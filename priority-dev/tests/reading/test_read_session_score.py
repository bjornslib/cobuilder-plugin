"""Slice 8, E4: `read_session` sets `score_holds` from `program_scores`.

Contract, per `epic-E4-design.md` (slice 8, step 3) and `03-program-design.md` (the `priority read` call stack):
`read_session` sets `score_holds` to `score_holds(program_hash(program), dialect)`, where the dialect is the one of
the session file. The Reading of a Claude Code file read with the saved D1 program holds; a Pi or OMP file does not
(before slice 9); a file read with another program, or with no program, does not.

Two cases need the saved D1 program, which is Git-ignored (`probes/programs/`). They skip when it is absent. The
wiring case replaces the lookup with a recorder, so it runs everywhere: it fails unless `read_session` asks the
lookup with the hash of the program file and the dialect of the session file, and returns the answer.

The design lists these cases in `test_read_session.py`; they sit in this file because slice 8 may not edit the test
files of slice 7.
"""
from __future__ import annotations

import json
from pathlib import Path

import pytest

from brief_support import FIXTURES, require
from pi_session_support import OMP_FIXTURES, PI_FIXTURES
from read_support import Rig, read, run_cli, write_program

CLAUDE = FIXTURES / "waiting-question.jsonl"
PI = PI_FIXTURES / "branched-session.jsonl"
OMP = OMP_FIXTURES / "session.jsonl"
D1_FILE = Path(__file__).resolve().parents[2] / "probes" / "programs" / "gepa-armC3s-seeded-budget5-seed7.json"
needs_d1 = pytest.mark.skipif(not D1_FILE.is_file(), reason="the D1 program file is Git-ignored and absent here")


def _holds(reading: dict) -> object:
    return reading.get("score_holds", "missing")


@needs_d1
def test_a_claude_code_file_read_with_d1_holds(monkeypatch):
    reading = read(monkeypatch, Rig(), CLAUDE, program=D1_FILE)
    assert _holds(reading) is True, f"score_holds is {_holds(reading)!r}"


@needs_d1
@pytest.mark.parametrize("path", [PI, OMP], ids=["pi", "omp"])
def test_a_pi_or_omp_file_read_with_d1_does_not_hold(monkeypatch, path):
    reading = read(monkeypatch, Rig(), path, program=D1_FILE)
    assert _holds(reading) is False, f"score_holds is {_holds(reading)!r}"


@pytest.mark.parametrize("path", [CLAUDE, PI, OMP], ids=["claude-code", "pi", "omp"])
def test_a_file_read_with_another_program_does_not_hold(monkeypatch, tmp_path, path):
    program = write_program(tmp_path / "other.json")
    reading = read(monkeypatch, Rig(), path, program=program)
    assert _holds(reading) is False, f"score_holds is {_holds(reading)!r}"


def test_a_claude_code_file_read_with_no_program_does_not_hold(monkeypatch):
    reading = read(monkeypatch, Rig(), CLAUDE)
    assert _holds(reading) is False, f"score_holds is {_holds(reading)!r}"


@pytest.mark.parametrize("path, dialect", [(CLAUDE, "claude-code"), (PI, "pi"), (OMP, "pi")],
                         ids=["claude-code", "pi", "omp"])
def test_the_reading_asks_the_lookup_with_the_program_hash_and_the_dialect_of_the_file(monkeypatch, tmp_path,
                                                                                       path, dialect):
    scores = require("priority.reading.program_scores")
    read_session = require("priority.reading.read_session")
    program = write_program(tmp_path / "saved.json")
    asked: list[tuple] = []

    def lookup(program_hash, asked_dialect, *rest, **named):
        asked.append((program_hash, asked_dialect))
        return True

    monkeypatch.setattr(scores, "score_holds", lookup)
    monkeypatch.setattr(read_session, "score_holds", lookup, raising=False)  # when it imports the name
    reading = read(monkeypatch, Rig(), path, program=program)
    assert asked == [(scores.program_hash(program), dialect)], f"the lookup was asked {asked}"
    assert _holds(reading) is True, f"score_holds is {_holds(reading)!r}, not the answer of the lookup"


def test_the_reading_asks_the_lookup_with_no_hash_when_there_is_no_program(monkeypatch):
    scores = require("priority.reading.program_scores")
    read_session = require("priority.reading.read_session")
    asked: list[tuple] = []

    def lookup(program_hash, asked_dialect, *rest, **named):
        asked.append((program_hash, asked_dialect))
        return False

    monkeypatch.setattr(scores, "score_holds", lookup)
    monkeypatch.setattr(read_session, "score_holds", lookup, raising=False)
    read(monkeypatch, Rig(), CLAUDE)
    assert asked == [(None, "claude-code")], f"the lookup was asked {asked}"


@needs_d1
def test_the_command_prints_score_holds_true_for_a_claude_code_file_with_d1(monkeypatch, capsys):
    code, out, err = run_cli(monkeypatch, capsys, Rig(), str(CLAUDE), "--program", str(D1_FILE))
    assert code in (0, None), f"exit {code}: {err}"
    assert json.loads(out).get("score_holds") is True


@needs_d1
def test_the_command_prints_score_holds_false_for_a_pi_file_with_d1(monkeypatch, capsys):
    code, out, err = run_cli(monkeypatch, capsys, Rig(), str(PI), "--program", str(D1_FILE))
    assert code in (0, None), f"exit {code}: {err}"
    assert json.loads(out).get("score_holds") is False
